import { afterEach, expect, it, vi } from "vitest";
import { getProvider } from "./index";
import { http } from "./http";
import { empty } from "../core/draft";
const repo = "team/demo",
  branch = "main";
const draft = {
  ...empty,
  repo,
  branch,
  items: ["src/a", "src/b"].map((path) => ({ path, file: new Blob() })),
};
const changes = {
  expectedHead: "abc",
  message: "update",
  upserts: [{ path: "new", base64: new Blob(["Yg=="]) }],
  deletions: [],
};
const json = (body: unknown, status = 200, headers?: HeadersInit) =>
  new Response(JSON.stringify(body), { status, headers });
afterEach(() => {
  vi.unstubAllGlobals();
});
it.each([
  [403, { "retry-after": "35" }, "35 seconds"],
  [
    403,
    {
      "x-ratelimit-remaining": "0",
      "x-ratelimit-reset": String(Math.ceil(Date.now() / 1000) + 89),
    },
    "2 minutes",
  ],
  [403, { "x-github-sso": "required" }, "SSO"],
  [429, { "retry-after": "60" }, "1 minute"],
  [422, {}, "paths"],
  [401, {}, "Reconnect"],
  [413, {}, "size limit"],
] as [number, Record<string, string>, string][])(
  "maps provider error %i %j",
  async (status, headers, message) => {
    vi.stubGlobal("fetch", async () =>
      json({ message: "private detail" }, status, headers),
    );
    await expect(getProvider("GitHub", "").login()).rejects.toThrow(message);
  },
);
it("supports explicit HTTP methods and empty replies", async () => {
  const mock = vi.fn(
    async (_url: string, _init: RequestInit) =>
      new Response(null, { status: 204 }),
  );
  vi.stubGlobal("fetch", mock);
  for (const method of ["PUT", "DELETE", "PATCH"] as const)
    await http("GitHub", "").request(method, "/path");
  expect(mock.mock.calls.map((call) => call[1].method)).toEqual([
    "PUT",
    "DELETE",
    "PATCH",
  ]);
});
it("walks only relevant trees once and never requests a recursive listing", async () => {
  const paths: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    paths.push(url);
    return json(
      url.includes("/branches/")
        ? { commit: { sha: "abc" } }
        : {
            tree: url.endsWith("abc")
              ? [
                  { path: "src", sha: "child", mode: "040000" },
                  { path: "other", sha: "skip", mode: "040000" },
                ]
              : [{ path: "a", sha: "f", mode: "100644" }],
          },
    );
  });
  expect(await getProvider("GitHub", "").review(draft)).toEqual({
    sha: "abc",
    existing: new Set(["src/a"]),
  });
  expect(paths.map((p) => p.split("/").pop())).toEqual([
    "main",
    "abc",
    "child",
  ]);
});
it("blocks symlink traversal", async () => {
  vi.stubGlobal("fetch", async (url: string) =>
    json(
      url.includes("/branches/")
        ? { commit: { sha: "abc" } }
        : { tree: [{ path: "src", mode: "120000" }] },
    ),
  );
  await expect(getProvider("GitHub", "").review(draft)).rejects.toThrow(
    "conflict",
  );
});
it.each(["GitLab", "GitHub"])(
  "refuses to write to a moved %s head",
  async (name) => {
    const mock = vi.fn(async () => json({ commit: { sha: "new", id: "new" } }));
    vi.stubGlobal("fetch", mock);
    await expect(
      getProvider(name, "").commit(repo, branch, changes, new Set()),
    ).rejects.toThrow("Branch changed");
    expect(mock).toHaveBeenCalledTimes(1);
  },
);
it.each(["GitLab", "GitHub"])(
  "uses a single first commit request on %s only after checking for branches",
  async (name) => {
    const writes: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (init.method === "GET")
        return new URL(url).pathname.endsWith("/branches")
          ? json([])
          : json({}, 404);
      writes.push(init.method!);
      return json({
        commit: { sha: "first", html_url: "ok" },
        id: "first",
        web_url: "ok",
      });
    });
    const result = await getProvider(name, "").commit(
      repo,
      branch,
      { ...changes, expectedHead: null },
      new Set(),
    );
    expect(result.sha).toBe("first");
    expect(writes).toEqual([name === "GitHub" ? "PUT" : "POST"]);
  },
);
it("limits GitLab revision checks to six and sends one commit", async () => {
  let active = 0,
    peak = 0,
    writes = 0;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (init.method === "POST") {
      writes++;
      return json({ web_url: "url", id: "new" });
    }
    if (url.includes("/branches/")) return json({ commit: { id: "abc" } });
    peak = Math.max(peak, ++active);
    await new Promise((resolve) => setTimeout(resolve, 2));
    active--;
    return json([{ id: "last" }]);
  });
  const deletions = Array.from({ length: 15 }, (_, i) => String(i));
  await getProvider("GitLab", "").commit(
    repo,
    branch,
    { ...changes, deletions },
    new Set(deletions),
  );
  expect(peak).toBe(6);
  expect(writes).toBe(1);
});
it.each(["GitLab", "GitHub"])(
  "does not treat a missing branch on %s as an empty repo",
  async (name) => {
    vi.stubGlobal("fetch", async (url: string) =>
      url.includes("/branches?") ? json([{ name: "other" }]) : json({}, 404),
    );
    await expect(getProvider(name, "").review(draft)).rejects.toThrow(
      "not found",
    );
  },
);
it("rejects a multi-file GitHub bootstrap before sending any file", async () => {
  vi.stubGlobal("fetch", async (url: string) =>
    url.includes("/branches?") ? json([]) : json({}, 409),
  );
  await expect(getProvider("GitHub", "").review(draft)).rejects.toThrow(
    "one file",
  );
});
it("uses the original commit for every GitLab subtree and encodes paths", async () => {
  const paths: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    if (url.includes("/branches/")) return json({ commit: { id: "abc" } });
    const query = new URL(url).searchParams;
    expect(query.get("ref")).toBe("abc");
    const path = query.get("path")!;
    paths.push(path);
    return json(
      path
        ? [{ path: "src/b", mode: "100644", id: "blob" }]
        : [{ path: "src", mode: "040000", id: "dir" }],
    );
  });
  expect((await getProvider("GitLab", "").review(draft)).existing).toEqual(
    new Set(["src/b"]),
  );
  expect(paths).toEqual(["", "src"]);
});
