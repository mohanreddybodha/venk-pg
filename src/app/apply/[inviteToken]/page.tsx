import { TenantApplyForm } from "@/components/apply/tenant-apply-form";

export default async function ApplyPage({
  params,
}: {
  params: Promise<{ inviteToken: string }>;
}) {
  const { inviteToken } = await params;
  return <TenantApplyForm inviteToken={inviteToken} />;
}
