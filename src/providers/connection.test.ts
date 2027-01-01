import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { begin, end, Interrupted } from "../core/net";
import { hash } from "../core/hash";
import { http } from "./http";
import { getProvider } from "./index";
import { openRequest } from "./landing";

const repo = "team/demo";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const caught = (job: Promise<unknown>) => job.catch((e: unknown) => e);
const file = new Blob(["b"]);
const changes = {
  expectedHead: "abc",
  message: "Update new",
  upserts: [{ path: "new", base64: new Blob(["Yg=="]), file }],
  deletions: [],
};

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("retries a dropped read", async () => {
  const fetcher = vi.fn().mockRejectedValueOnce(new TypeError("network")).mockResolvedValue(json({ login: "mira" }));
  vi.stubGlobal("fetch", fetcher);
  const job = getProvider("GitHub", "").login();
  await vi.advanceTimersByTimeAsync(1000);
  await expect(job).resolves.toBe("mira");
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("never repeats a write whose reply was lost", async () => {
  const fetcher = vi.fn().mockRejectedValue(new TypeError("network"));
  vi.stubGlobal("fetch", fetcher);
  const error = await caught(http("GitHub", "").request("POST", "/x", {}));
  expect(error).toBeInstanceOf(Interrupted);
  expect((error as Interrupted).sent).toBe(true);
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("gives up on requests that never answer", async () => {
  vi.stubGlobal("fetch", () => new Promise(() => {}));
  const job = caught(http("GitHub", "").request("GET", "/x"));
  await vi.advanceTimersByTimeAsync(240000);
  expect(await job).toBeInstanceOf(Interrupted);
});

it("keeps waiting while the browser is offline", async () => {
  vi.stubGlobal("navigator", { onLine: false });
  const fetcher = vi.fn().mockRejectedValue(new TypeError("network"));
  vi.stubGlobal("fetch", fetcher);
  const job = http("GitHub", "").request("GET", "/x");
  await vi.advanceTimersByTimeAsync(300000);
  fetcher.mockResolvedValue(json({ ok: true }));
  await vi.advanceTimersByTimeAsync(20000);
  await expect(job).resolves.toEqual({ ok: true });
});

it("stops a hanging request at once", async () => {
  vi.stubGlobal("fetch", () => new Promise(() => {}));
  const task = begin();
  const job = caught(http("GitHub", "").request("GET", "/x"));
  task.abort();
  const error = await job;
  end(task);
  expect(error).toBeInstanceOf(Interrupted);
  expect((error as Interrupted).stopped).toBe(true);
});

function host(lands: boolean) {
  let head = "abc";
  let writes = 0;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (init.method === "POST") {
      writes++;
      if (lands) head = "def";
      throw new TypeError("network");
    }
    if (url.includes("/branches/")) return json({ commit: { sha: head } });
    if (url.includes("/commits?"))
      return json([
        {
          sha: "def",
          html_url: "https://github.com/team/demo/commit/def",
          parents: [{ sha: "abc" }],
          commit: { message: "Update new", author: { name: "mira", date: "2027-01-01T00:00:00Z" } },
        },
      ]);
    return json({ tree: [{ path: "new", mode: "100644", sha: await hash(file) }], truncated: false });
  });
  return () => writes;
}

it("recognises a commit that arrived without a reply", async () => {
  vi.useRealTimers();
  const writes = host(true);
  const result = await getProvider("GitHub", "").commit(repo, "main", changes, new Set());
  expect(result).toEqual({ sha: "def", url: "https://github.com/team/demo/commit/def" });
  expect(writes()).toBe(1);
});

it("says so when the commit did not arrive, without sending it again", async () => {
  const writes = host(false);
  const job = caught(getProvider("GitHub", "").commit(repo, "main", changes, new Set()));
  await vi.advanceTimersByTimeAsync(10000);
  expect((await job as Error).message).toContain("did not arrive");
  expect(writes()).toBe(1);
});

it("returns the pull request an interrupted attempt already opened", async () => {
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    if (init.method === "POST") throw new TypeError("network");
    return json([
      { number: 1, title: "Docs", state: "open", head: { ref: "lift/docs", sha: "def" }, base: { ref: "main" }, mergeable: null, html_url: "https://github.com/team/demo/pull/1" },
    ]);
  });
  const url = await openRequest(getProvider("GitHub", ""), repo, "main", { source: "lift/docs", title: "Docs", description: "" });
  expect(url).toBe("https://github.com/team/demo/pull/1");
});
