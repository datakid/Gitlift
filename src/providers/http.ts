import { payload } from "../core/encode";
import { Interrupted, away, lull, pause, stopSignal, transfer } from "../core/net";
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
    public detail?: string,
    public code?: string,
  ) {
    super(message);
  }
}
export const protectedDetail =
  /protected branch|rule violation|through a pull request|required status check|not authorized to push/i;
export function redacted(message: string, token: string) {
  const clean = token ? message.split(token).join("[redacted]") : message;
  return clean.slice(0, 200);
}
export function detailLine(error: unknown) {
  return error instanceof ProviderError && error.detail
    ? `\n${error.provider} said: ${error.detail}`
    : "";
}
export function needsReview(error: unknown) {
  return error instanceof ProviderError && error.code === "protected";
}
const OFFLINE_LIMIT = 600000;
type Options = {
  /** Repeatable, and waits out provider rate limits. */
  patient?: (text: string) => void;
  /** A write that is harmless to repeat. */
  again?: boolean;
  /** A POST that only reads. */
  read?: boolean;
};
function seconds(headers: Headers) {
  const retry = headers.get("retry-after");
  const reset =
    headers.get("x-ratelimit-remaining") === "0"
      ? Number(headers.get("x-ratelimit-reset"))
      : 0;
  const raw = retry
    ? /^\d+$/.test(retry)
      ? Number(retry)
      : (Date.parse(retry) - Date.now()) / 1000
    : reset
      ? reset - Date.now() / 1000
      : 60;
  return Math.max(1, Math.ceil(raw || 60));
}
function delay(headers: Headers) {
  const wait = seconds(headers);
  const n = wait >= 60 ? Math.ceil(wait / 60) : wait;
  return `${n} ${wait >= 60 ? "minute" : "second"}${n === 1 ? "" : "s"}`;
}
function limited({ status, headers }: Response, detail: string) {
  return (
    status === 429 ||
    (status === 403 &&
      (headers.get("x-ratelimit-remaining") === "0" ||
        headers.has("retry-after"))) ||
    /rate limit/i.test(detail)
  );
}
function reason(response: Response, detail: string, guarded: boolean) {
  const { status, headers } = response;
  if (status === 401) return "Token rejected. Reconnect with a valid token.";
  if (status === 413)
    return "Provider size limit reached. Try smaller commits or use Git LFS.";
  if (limited(response, detail))
    return `Rate limit reached. Wait ${delay(headers)} before trying again.`;
  if (
    status === 403 &&
    (headers.has("x-github-sso") || /saml|sso/i.test(detail))
  )
    return "Your organization requires single sign-on. Authorize your token through SSO and reconnect.";
  if (guarded)
    return "This branch only accepts reviewed changes. Send for review instead.";
  if (status === 403)
    return "Access denied. Check token permissions and branch protection.";
  if (/expectedHeadOid|expected.*(?:oid|head)|head.*changed|last_commit_id|file has changed since|fast.?forward/i.test(detail))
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
    opts?: Options,
  ): Promise<T> {
    const reading = method === "GET" || !!opts?.read;
    const repeatable = reading || !!opts?.patient || !!opts?.again;
    const content = body === undefined ? undefined : payload(body);
    // Uploads get a minute plus time for their size at about 50 KB/s.
    const limit = reading ? 30000 : Math.min(180000, 60000 + (content?.size ?? 0) / 50);
    const stop = stopSignal();
    const init: RequestInit = {
      method,
      headers: {
        Authorization: `${provider==='Codeberg'?'token':'Bearer'} ${token}`,
        ...(content ? { "Content-Type": "application/json" } : {}),
      },
      body: content,
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      redirect: "error",
    };
    let sent = false,
      drops = 0,
      failures = 0,
      limits = 0,
      since = 0;
    for (;;) {
      if (stop?.aborted) throw new Interrupted(sent, true);
      if (!reading) sent = true;
      const reply = await transfer(root + path, init, limit, stop).catch(() => null);
      if (!reply) {
        if (stop?.aborted) throw new Interrupted(sent, true);
        since ||= Date.now();
        const offline = away();
        if (!repeatable || (offline ? Date.now() - since > OFFLINE_LIMIT : drops >= 5))
          throw new Interrupted(sent);
        await lull(offline ? 15000 : 500 * 2 ** drops++, stop);
        continue;
      }
      since = 0;
      const { response, data } = reply;
      if (response.status === 204) return undefined as T;
      if (repeatable && failures < 3 && response.status >= 500) {
        await lull(500 * 2 ** failures++, stop);
        continue;
      }
      const issue = data as {
        errors?: { message?: string }[];
        message?: string;
      } | null;
      if (response.ok && data && !issue?.errors) return data as T;
      const detail = String(
        issue?.errors?.[0]?.message ?? issue?.message ?? "",
      );
      const wait = seconds(response.headers);
      if (
        opts?.patient &&
        limits++ < 12 &&
        wait <= 900 &&
        limited(response, detail)
      ) {
        opts.patient(`provider limit reached, resuming in ${delay(response.headers)}`);
        await pause(wait * 1000 + 500, stop);
        continue;
      }
      const guarded = provider === "GitHub" && protectedDetail.test(detail);
      throw new ProviderError(
        response.status,
        provider,
        reason(response, detail, guarded),
        redacted(detail, token),
        guarded ? "protected" : undefined,
      );
    }
  }
  async function list<T>(url: string, max = Infinity) {
    const all: T[] = [];
    for (let page = 1; ; page++) {
      const rows = await request<T[]>(
        "GET",
        `${url}${url.includes("?") ? "&" : "?"}${provider==='Codeberg'?'limit=30':'per_page=100'}&page=${page}`,
      );
      if (!Array.isArray(rows))
        throw Error("Could not load the list. Try again.");
      all.push(...rows);
      if (page >= max) throw Error("This list is too long to load at once.");
      if (rows.length < (provider==='Codeberg'?30:100)) return all;
    }
  }
  return { request, list };
}
