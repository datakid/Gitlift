import { payload } from "../core/encode";
type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export class ProviderError extends Error {
  constructor(
    public status: number,
    public provider: string,
    message: string,
  ) {
    super(message);
  }
}
function delay(headers: Headers) {
  const retry = headers.get("retry-after");
  const reset = Number(headers.get("x-ratelimit-reset"));
  const raw = retry
    ? /^\d+$/.test(retry)
      ? Number(retry)
      : (Date.parse(retry) - Date.now()) / 1000
    : reset
      ? reset - Date.now() / 1000
      : 60;
  const seconds = Math.max(1, Math.ceil(raw || 60));
  const n = seconds >= 60 ? Math.ceil(seconds / 60) : seconds;
  return `${n} ${seconds >= 60 ? "minute" : "second"}${n === 1 ? "" : "s"}`;
}
function reason({ status, headers }: Response, detail: string) {
  if (status === 401) return "Token rejected. Reconnect with a valid token.";
  if (status === 413)
    return "Provider size limit reached. Try smaller commits or use Git LFS.";
  if (
    status === 429 ||
    (status === 403 &&
      (headers.get("x-ratelimit-remaining") === "0" ||
        headers.has("retry-after"))) ||
    /rate limit/i.test(detail)
  )
    return `Rate limit reached. Wait ${delay(headers)} before trying again.`;
  if (
    status === 403 &&
    (headers.has("x-github-sso") || /saml|sso/i.test(detail))
  )
    return "Your organization requires single sign-on. Authorize your token through SSO and reconnect.";
  if (status === 403)
    return "Access denied. Check token permissions and branch protection.";
  if (status === 422)
    return "The provider rejected the change. Check the branch, file paths and repository rules.";
  if (status === 404)
    return "Repository or branch not found. Check access and select it again.";
  if (status === 409 || /expected.*(oid|head)|head.*changed/i.test(detail))
    return "Branch changed. Review your changes again.";
  return "Provider could not complete the request. Check permissions, branch rules and request size, then retry.";
}
export function http(provider: "GitHub" | "GitLab", token: string) {
  const root =
    provider === "GitHub"
      ? "https://api.github.com"
      : "https://gitlab.com/api/v4";
  async function request<T>(
    method: Method,
    path: string,
    body?: unknown,
    opts?: { signal?: AbortSignal },
  ): Promise<T> {
    const response = await fetch(root + path, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body === undefined ? undefined : payload(body),
      credentials: "omit",
      cache: "no-store",
      signal: opts?.signal ?? AbortSignal.timeout(180000),
      referrerPolicy: "no-referrer",
      redirect: "error",
    }).catch(() => {
      throw Error(
        "Connection interrupted. Check your network and remote history before retrying.",
      );
    });
    if (response.status === 204) return undefined as T;
    const data: unknown = await response.json().catch(() => null);
    const issue = data as {
      errors?: { message?: string }[];
      message?: string;
    } | null;
    if (!response.ok || !data || issue?.errors)
      throw new ProviderError(
        response.status,
        provider,
        reason(
          response,
          String(issue?.errors?.[0]?.message ?? issue?.message ?? ""),
        ),
      );
    return data as T;
  }
  async function list<T>(url: string) {
    const all: T[] = [];
    for (let page = 1; ; page++) {
      const rows = await request<T[]>(
        "GET",
        `${url}${url.includes("?") ? "&" : "?"}per_page=100&page=${page}`,
      );
      if (!Array.isArray(rows))
        throw Error("Could not load the list. Try again.");
      all.push(...rows);
      if (rows.length < 100) return all;
    }
  }
  return { request, list };
}
