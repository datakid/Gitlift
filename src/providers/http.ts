import { payload } from "../core/encode";
export async function exchange(lab:boolean,body:URLSearchParams){
  const response=await fetch(lab?'https://gitlab.com/oauth/token':'/oauth/github',{method:'POST',body,credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(30000)});
  if(!response.ok) throw Error('Sign-in rejected. Check the app registration and retry.');
  const data:unknown=await response.json();
  if(!data||typeof data!=='object'||!('access_token' in data)||typeof data.access_token!=='string'||!data.access_token)throw Error('No token received. Reconnect.');
  return data.access_token;
}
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
  if (/expectedHeadOid|expected.*(?:oid|head)|head.*changed|last_commit_id|file has changed since/i.test(detail))
    return "Branch changed. Review your changes again.";
  if (status === 422)
    return "The provider rejected the change. Check the branch, file paths and repository rules.";
  if (status === 404)
    return "Repository or branch not found. Check access and select it again.";
  if (status === 409)
    return "Branch changed. Review your changes again.";
  return "Provider could not complete the request. Check permissions, branch rules and request size, then retry.";
}
export function http(provider: "GitHub" | "GitLab" | "Codeberg", token: string) {
  const root =
    provider === "GitHub"
      ? "https://api.github.com"
      : provider==='Codeberg'?'https://codeberg.org/api/v1':'https://gitlab.com/api/v4';
  async function request<T>(
    method: Method,
    path: string,
    body?: unknown,
    opts?: { signal?: AbortSignal },
  ): Promise<T> {
    const response = await fetch(root + path, {
      method,
      headers: {
        Authorization: `${provider==='Codeberg'?'token':'Bearer'} ${token}`,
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
        `${url}${url.includes("?") ? "&" : "?"}${provider==='Codeberg'?'limit=30':'per_page=100'}&page=${page}`,
      );
      if (!Array.isArray(rows))
        throw Error("Could not load the list. Try again.");
      all.push(...rows);
      if (rows.length < (provider==='Codeberg'?30:100)) return all;
    }
  }
  return { request, list };
}
