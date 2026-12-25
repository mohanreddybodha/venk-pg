import { Resend } from "resend";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Best-effort, non-blocking owner notification email via Resend.
 * Failures are logged without PII and never fail a tenant submission.
 */
export async function sendNewApplicationEmail(input: {
  pgName: string;
  tenantName: string;
  mobileNumber: string;
  roomNumber: string;
  roomType: "AC" | "NON_AC";
  joiningDate: string;
  stayId: string;
}): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const toEmail = process.env.OWNER_ALLOWED_EMAIL;
  const fromEmail = process.env.RESEND_FROM_EMAIL || "onboarding@resend.dev";
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(
    /\/$/,
    "",
  );

  if (!apiKey || !toEmail) {
    return;
  }

  try {
    const resend = new Resend(apiKey);
    const roomLabel = `${escapeHtml(input.roomNumber)} (${input.roomType === "AC" ? "AC" : "Non-AC"})`;

    await resend.emails.send({
      from: fromEmail,
      to: toEmail,
      subject: `New Tenant Request: ${input.tenantName} — ${input.pgName}`,
      html: `
        <div style="font-family:system-ui,-apple-system,sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
          <h2 style="margin:0 0 8px;color:#0f172a;">New Tenant Application</h2>
          <p style="margin:0 0 16px;color:#475569;font-size:14px;">
            A new tenant has submitted their application for <strong>${escapeHtml(input.pgName)}</strong>.
          </p>
          <table style="width:100%;border-collapse:collapse;font-size:14px;color:#0f172a;">
            <tr><td style="padding:6px 0;color:#475569;">Name</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(input.tenantName)}</td></tr>
            <tr><td style="padding:6px 0;color:#475569;">Mobile</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(input.mobileNumber)}</td></tr>
            <tr><td style="padding:6px 0;color:#475569;">Requested Room</td><td style="padding:6px 0;font-weight:600;">Room ${roomLabel}</td></tr>
            <tr><td style="padding:6px 0;color:#475569;">Joining Date</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(input.joiningDate)}</td></tr>
          </table>
          <div style="margin-top:20px;">
            <a href="${escapeHtml(appUrl)}/owner" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600;font-size:14px;">
              Review in Dashboard
            </a>
          </div>
        </div>
      `,
    });
  } catch (err) {
    console.error(
      JSON.stringify({
        level: "warn",
        event: "resend_email_failed",
        stayId: input.stayId,
        errorName: err instanceof Error ? err.name : typeof err,
      }),
    );
  }
}
