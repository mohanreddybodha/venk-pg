export interface ApiErrorPayload {
  error?: {
    code?: string;
    message?: string;
    fieldErrors?: Record<string, string>;
  };
}

export class ClientApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fieldErrors?: Record<string, string>;

  constructor(
    status: number,
    code: string,
    message: string,
    fieldErrors?: Record<string, string>,
  ) {
    super(message);
    this.name = "ClientApiError";
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

export async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body ? { "content-type": "application/json" } : {}),
      accept: "application/json",
      ...init?.headers,
    },
    credentials: "include",
    cache: "no-store",
  });

  const data = (await res.json().catch(() => null)) as (T & ApiErrorPayload) | null;
  if (!res.ok) {
    throw new ClientApiError(
      res.status,
      data?.error?.code ?? "INTERNAL_ERROR",
      data?.error?.message ?? "Request failed. Please try again.",
      data?.error?.fieldErrors,
    );
  }
  return data as T;
}
