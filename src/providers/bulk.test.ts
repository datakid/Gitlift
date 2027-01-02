import { afterEach, expect, it, vi } from "vitest";
import { getProvider } from ".";

afterEach(() => vi.unstubAllGlobals());

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
const upserts = Array.from({ length: 360 }, (_, i) => ({
  path: `f/${i}.txt`,
  file: new Blob([`${i}`]),
  base64: new Blob([btoa(`${i}`)]),
}));
const changes = { expectedHead: "abc", message: "Bulk", upserts, deletions: [] };

it("pushes 360 files as one commit in batches, splitting heavy ones", async () => {
  const accepted: string[] = [];
  let commits = 0;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    if (path === "/graphql") return json({ message: "Something went wrong" }, 502);
    if (path.includes("/branches/")) return json({ commit: { sha: "abc" } });
    if (path.endsWith("/git/commits/abc")) return json({ tree: { sha: "t" } });
    if (path.endsWith("/git/trees")) {
      const { tree } = JSON.parse(await (init.body as Blob).text());
      expect(tree.length).toBeLessThanOrEqual(200);
      if (tree.length > 40) return json({ message: "too large" }, 413);
      accepted.push(...tree.map((node: { path: string }) => node.path));
      return json({ sha: "t" + accepted.length }, 201);
    }
    if (path.endsWith("/git/commits")) {
      commits++;
      return json({ sha: "new", html_url: "ok" }, 201);
    }
    return json({});
  });
  const result = await getProvider("GitHub", "").commit("team/demo", "main", changes, new Set());
  expect(result.sha).toBe("new");
  expect(accepted).toEqual(upserts.map((item) => item.path));
  expect(commits).toBe(1);
});

it("does not upload the same file again after a failed push", async () => {
  let blobs = 0;
  let broken = true;
  vi.stubGlobal("fetch", async (url: string) => {
    const path = new URL(url).pathname;
    if (path.includes("/branches/")) return json({ commit: { sha: "abc" } });
    if (path.endsWith("/git/commits/abc")) return json({ tree: { sha: "t" } });
    if (path.endsWith("/git/blobs")) {
      blobs++;
      return json({ sha: "53ab9f6a3c5d2b0a7f8d6a1e4b2c9d0e1f2a3b4c" }, 201);
    }
    if (path.endsWith("/git/trees")) return broken ? json({ message: "no" }, 422) : json({ sha: "t2" }, 201);
    if (path.endsWith("/git/commits")) return json({ sha: "new", html_url: "ok" }, 201);
    return json({});
  });
  const bytes = new Uint8Array([0, 255, 254, 1]);
  const { hash } = await import("../core/hash");
  const file = new Blob([bytes]);
  const sha = await hash(file);
  vi.stubGlobal("fetch", ((inner) => async (url: string) => {
    const reply = await inner(url);
    return url.endsWith("/git/blobs") ? json({ sha }, 201) : reply;
  })(globalThis.fetch as unknown as (url: string) => Promise<Response>));
  const binary = {
    ...changes,
    upserts: [{ path: "a.bin", file, base64: new Blob([btoa(String.fromCharCode(...bytes))]), mode: "100755" }],
  };
  const api = getProvider("GitHub", "");
  await expect(api.commit("team/demo", "main", binary, new Set())).rejects.toThrow();
  broken = false;
  await expect(api.commit("team/demo", "main", binary, new Set())).resolves.toMatchObject({ sha: "new" });
  expect(blobs).toBe(1);
});

it("retries a download that drops part way and verifies it", async () => {
  const { hash } = await import("../core/hash");
  const sha = await hash(new Blob(["hello"]));
  let calls = 0;
  vi.stubGlobal("fetch", async () =>
    ++calls === 1
      ? new Response(new ReadableStream({ start: (c) => c.error(new Error("dropped")) }))
      : json({ content: btoa("hello"), size: 5, encoding: "base64" }),
  );
  const blob = await getProvider("GitHub", "").readBlob("team/demo", sha);
  expect(await blob.text()).toBe("hello");
  expect(calls).toBe(2);
});
