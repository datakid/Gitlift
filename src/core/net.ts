export type Link = "online" | "offline" | "retrying";

const messages = {
  stopped: "Stopped.",
  stoppedSending: "Stopped while sending. It may still have gone through, so check before trying again.",
  lost: "No connection. Check your network, then try again.",
  lostSending: "Connection lost while sending. It may have gone through, so check before trying again.",
};

/** The request got no usable reply. `sent` means a write may still have reached the provider. */
export class Interrupted extends Error {
  constructor(
    public sent: boolean,
    public stopped = false,
    message?: string,
  ) {
    super(
      message ??
        messages[stopped ? (sent ? "stoppedSending" : "stopped") : sent ? "lostSending" : "lost"],
    );
  }
}

// Some browsers report offline while requests still work, so this only changes how long we retry.
export const away = () =>
  typeof navigator !== "undefined" && navigator.onLine === false;

let waiting = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((tell) => tell());
export function linkState(): Link {
  return away() ? "offline" : waiting ? "retrying" : "online";
}
export function watchLink(tell: () => void) {
  listeners.add(tell);
  window.addEventListener("online", tell);
  window.addEventListener("offline", tell);
  return () => {
    listeners.delete(tell);
    window.removeEventListener("online", tell);
    window.removeEventListener("offline", tell);
  };
}

// One user action runs at a time. Requests it starts share its stop signal.
let task: AbortController | undefined;
export function begin() {
  task = new AbortController();
  return task;
}
export function end(finished: AbortController) {
  if (task === finished) task = undefined;
}
export const stopSignal = () => task?.signal;
export function checkStopped() {
  if (task?.signal.aborted) throw new Interrupted(false, true);
}
/** Lets Stop release an action that is waiting on a request another part of the app started. */
export function stoppable<T>(job: Promise<T>): Promise<T> {
  const stop = stopSignal();
  if (!stop) return job;
  return new Promise<T>((resolve, reject) => {
    const halt = () => reject(new Interrupted(false, true));
    const done = () => stop.removeEventListener("abort", halt);
    if (stop.aborted) halt();
    stop.addEventListener("abort", halt, { once: true });
    job.then(
      (value) => {
        done();
        resolve(value);
      },
      (error) => {
        done();
        reject(error);
      },
    );
  });
}

/** Resolves after `ms`, or sooner when stopped or (with `wake`) when the connection returns. */
export function pause(ms: number, stop?: AbortSignal, wake = false) {
  return new Promise<void>((resolve) => {
    const page = wake && typeof window !== "undefined" ? window : undefined;
    const done = () => {
      clearTimeout(timer);
      stop?.removeEventListener("abort", done);
      page?.removeEventListener("online", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    stop?.addEventListener("abort", done, { once: true });
    page?.addEventListener("online", done);
    if (stop?.aborted) done();
  });
}
/** A pause between attempts, shown to the user as reconnecting. */
export async function lull(ms: number, stop?: AbortSignal) {
  waiting++;
  emit();
  try {
    await pause(ms, stop, true);
  } finally {
    waiting--;
    emit();
  }
}

const IDLE = 30000;
const GRACE = 5000;
async function readText(response: Response, alive: () => void) {
  const reader = response.body?.getReader();
  if (!reader) return response.text();
  const decoder = new TextDecoder();
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    alive();
    text += decoder.decode(value, { stream: true });
  }
}
/**
 * One attempt. Fails when no reply starts within `limit`, when the body stalls,
 * shortly after the browser goes offline, or as soon as `stop` fires.
 */
export async function transfer(
  url: string,
  init: RequestInit,
  limit: number,
  stop?: AbortSignal,
): Promise<{ response: Response; data: unknown }> {
  const control = new AbortController();
  let fail: (error: Error) => void = () => {};
  const broken = new Promise<never>((_, reject) => {
    fail = reject;
  });
  const cut = (why: string) => {
    fail(Error(why));
    control.abort();
  };
  const halt = () => cut("stopped");
  let grace: ReturnType<typeof setTimeout> | undefined;
  const dropped = () => {
    clearTimeout(grace);
    grace = setTimeout(() => {
      if (away()) cut("offline");
    }, GRACE);
  };
  let timer = setTimeout(() => cut("no reply"), limit);
  const alive = () => {
    clearTimeout(timer);
    timer = setTimeout(() => cut("stalled"), IDLE);
  };
  const page = typeof window === "undefined" ? undefined : window;
  page?.addEventListener("offline", dropped);
  stop?.addEventListener("abort", halt, { once: true });
  const work = async () => {
    const response = await fetch(url, { ...init, signal: control.signal });
    if (response.status === 204) return { response, data: undefined };
    alive();
    const text = await readText(response, alive);
    let data: unknown = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
    return { response, data };
  };
  try {
    return await Promise.race([broken, work()]);
  } finally {
    clearTimeout(timer);
    clearTimeout(grace);
    page?.removeEventListener("offline", dropped);
    stop?.removeEventListener("abort", halt);
  }
}
