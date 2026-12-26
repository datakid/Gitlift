import { afterEach, expect, it, vi } from "vitest";
import { getProvider } from "./index";
import { http, detailLine, ProviderError } from "./http";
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
it('reads proposal details and rejects stale closed requests',async()=>{
  const api=getProvider('GitLab','');
  const fetcher=vi.fn().mockResolvedValueOnce(json({iid:2,state:'opened',sha:'abc',description:'Details',head_pipeline:{status:'pending'},detailed_merge_status:'checking'})).mockResolvedValueOnce(json({state:'closed'}));
  vi.stubGlobal('fetch',fetcher);
  await expect(api.proposal(repo,2)).resolves.toMatchObject({id:2,description:'Details',checks:'pending',sha:'abc'});
  expect(fetcher.mock.calls[0][0]).toBe('https://gitlab.com/api/v4/projects/team%2Fdemo/merge_requests/2');
  await expect(api.proposal(repo,2)).rejects.toThrow('no longer open');
});
it('recognizes a stale revision before generic validation errors',async()=>{
  vi.stubGlobal('fetch',async()=>json({message:'The file has changed since you started editing it'},422));
  await expect(http('GitLab','').request('POST','/test',{})).rejects.toThrow('Branch changed');
});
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
    blobs: new Map([["src/a", "f"]]),
    modes: new Map([["src/a", "100644"]]),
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
        : { tree: [{ path: "src", sha: "link", mode: "120000" }] },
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
it("fills an empty GitHub repository with one starter commit and one full commit", async () => {
  const writes: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (init.method === "GET")
      return url.includes("/branches?") ? json([]) : json({}, 409);
    writes.push(init.method + " " + new URL(url).pathname);
    return url.endsWith("/graphql")
      ? json({ data: { createCommitOnBranch: { commit: { url: "ok", oid: "done" } } } })
      : json({ commit: { sha: "first", html_url: "ok" } });
  });
  const api = getProvider("GitHub", "");
  expect((await api.review(draft)).sha).toBeNull();
  const upserts = ["app.js", "README.md"].map((path) => ({ path, base64: new Blob(["Yg=="]) }));
  const result = await api.commit(repo, branch, { ...changes, expectedHead: null, upserts }, new Set());
  expect(result.sha).toBe("done");
  expect(writes).toEqual(["PUT /repos/team/demo/contents/README.md", "POST /graphql"]);
});
it.each([
  [422, "protected branch hook declined"],
  [422, "Required status check is expected"],
  [403, "You're not authorized to push to this branch"],
  [403, "Repository rule violation"],
  [422, "Changes must be made through a pull request"],
])(
  "marks a protected rejection (%i %s) without losing the staged change",
  async (status, message) => {
    const staged = draft.items.map((item) => ({ ...item }));
    const writes: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      writes.push(init.method + " " + new URL(url).pathname);
      if (init.method === "GET") return json({ commit: { sha: "abc" } });
      return json({ message }, status, status === 403 ? { "x-ratelimit-remaining": "5" } : undefined);
    });
    const error = await getProvider("GitHub", "")
      .commit(repo, branch, changes, new Set())
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProviderError);
    const failure = error as ProviderError;
    expect(failure.code).toBe("protected");
    expect(failure.message).toBe("This branch only accepts reviewed changes. Send for review instead.");
    expect(writes.filter((call) => call.startsWith("POST"))).toHaveLength(1);
    expect(draft.items).toEqual(staged);
    expect(draft.items.map((item) => item.path)).toEqual(["src/a", "src/b"]);
  },
);
it("reports a stale head as a moved branch, not a protected one", async () => {
  vi.stubGlobal("fetch", async () => json({ message: "is at 001 but expected 002" }, 422));
  const error = await http("GitHub", "").request("POST", "/graphql", {}).catch((e: unknown) => e);
  const failure = error as ProviderError;
  expect(failure.code).toBeUndefined();
  expect(failure.detail).toBe("is at 001 but expected 002");
});
it.each(["GitLab", "Codeberg"] as const)("keeps today's behaviour for a %s protected branch error", async (name) => {
  vi.stubGlobal("fetch", async () => json({ message: "protected branch hook declined" }, 403, { "x-ratelimit-remaining": "5" }));
  const error = await http(name, "").request("POST", "/x", {}).catch((e: unknown) => e);
  expect((error as ProviderError).code).toBeUndefined();
  expect((error as ProviderError).message).toContain("Access denied");
});
it("keeps the generic 403 message for ordinary access errors", async () => {
  vi.stubGlobal("fetch", async () => json({ message: "Resource not accessible" }, 403, { "x-ratelimit-remaining": "5" }));
  const error = await http("GitHub", "").request("POST", "/graphql", {}).catch((e: unknown) => e);
  const failure = error as ProviderError;
  expect(failure.code).toBeUndefined();
  expect(failure.message).toContain("Access denied");
});
it("reads the branch gate in one request and treats a failed check as unknown", async () => {
  const gate = (body: unknown, status = 200) => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push(init.method + " " + new URL(url).pathname);
      const sent = JSON.parse(await (init.body as Blob).text());
      expect(sent.query).toContain("refUpdateRule");
      expect(sent.query).toContain("rules(first: 50)");
      expect(sent.variables).toEqual({ owner: "team", name: "demo", ref: "refs/heads/main" });
      return json(body, status);
    });
    return calls;
  };
  const api = getProvider("GitHub", "");
  const calls = gate({ data: { repository: { ref: { refUpdateRule: { viewerCanPush: true }, rules: { nodes: [{ type: "DELETION" }] } } } } });
  await expect(api.gate!(repo, branch)).resolves.toBe("open");
  expect(calls).toEqual(["POST /graphql"]);
  gate({ data: { repository: { ref: { refUpdateRule: { viewerCanPush: false }, rules: { nodes: [] } } } } });
  await expect(api.gate!(repo, branch)).resolves.toBe("review");
  gate({ data: { repository: { ref: { refUpdateRule: { viewerCanPush: true }, rules: { nodes: [{ type: "PULL_REQUEST" }] } } } } });
  await expect(api.gate!(repo, branch)).resolves.toBe("review");
  gate({ errors: [{ message: "Resource not accessible by integration" }] });
  await expect(api.gate!(repo, branch)).resolves.toBe("unknown");
});
it("still pushes when the branch gate check failed", async () => {
  const api = getProvider("GitHub", "");
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const body = init.body ? await (init.body as Blob).text() : "";
    if (url.endsWith("/graphql") && body.includes("BranchGate"))
      return json({ errors: [{ message: "Resource not accessible by integration" }] });
    if (init.method === "GET") return json({ commit: { sha: "abc" } });
    return json({ data: { createCommitOnBranch: { commit: { url: "ok", oid: "done" } } } });
  });
  await expect(api.gate!(repo, branch)).resolves.toBe("unknown");
  const result = await api.commit(repo, branch, changes, new Set());
  expect(result.sha).toBe("done");
});
it("sends for review as branch, one commit, pull request, never writing to main", async () => {
  vi.stubGlobal("navigator", { platform: "Linux" });
  const { reviewPitch, sendForReview } = await import("../state/useWorkspace");
  const calls: string[] = [];
  let pushedTo = "";
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    calls.push(init.method + " " + path);
    if (path.endsWith("/git/refs") && init.method === "POST") {
      const body = JSON.parse(await (init.body as Blob).text());
      expect(body).toEqual({ ref: "refs/heads/lift/update-docs-0312-1420", sha: "abc" });
      return json({}, 201);
    }
    if (path.endsWith("/graphql")) {
      pushedTo = JSON.parse(await (init.body as Blob).text()).variables.input.branch.branchName;
      return json({ data: { createCommitOnBranch: { commit: { url: "ok", oid: "done" } } } });
    }
    if (path.endsWith("/pulls")) {
      const body = JSON.parse(await (init.body as Blob).text());
      expect(body).toMatchObject({ head: "lift/update-docs-0312-1420", base: "main", title: "Update docs" });
      return json({ html_url: "https://github.com/team/demo/pull/1" });
    }
    return json({ commit: { sha: "abc" } });
  });
  const api = getProvider("GitHub", "");
  const pitch = reviewPitch("Update docs\nMore detail", new Date(2026, 2, 12, 14, 20).getTime());
  const url = await sendForReview(
    {
      createBranch: (source, from) => api.createBranch(repo, source, from),
      commit: (source) => api.commit(repo, source, changes, new Set()),
      openProposal: (p) => api.openProposal(repo, "main", p),
    },
    pitch,
    "abc",
  );
  expect(url).toBe("https://github.com/team/demo/pull/1");
  expect(pushedTo).toBe("lift/update-docs-0312-1420");
  expect(calls).toEqual([
    "POST /repos/team/demo/git/refs",
    "GET /repos/team/demo/branches/lift%2Fupdate-docs-0312-1420",
    "POST /graphql",
    "POST /repos/team/demo/pulls",
  ]);
  expect(calls.some((call) => call.includes("main"))).toBe(false);
});
it("sends very large GitHub commits in chunks but moves the branch once", async () => {
  const writes: string[] = [];
  const sizes: number[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (init.method === "GET")
      return json({ commit: { sha: "abc" }, tree: { sha: "base" } });
    const name = new URL(url).pathname.split("/git/")[1];
    writes.push(init.method + " " + name);
    if (name === "trees") sizes.push(JSON.parse(await (init.body as Blob).text()).tree.length);
    return json({ sha: name, html_url: "ok" });
  });
  const upserts = Array.from({ length: 1000 }, (_, i) => ({ path: "f" + i, base64: new Blob(["Yg=="]), file: new Blob(["b"]) }));
  await getProvider("GitHub", "").commit(repo, branch, { ...changes, upserts }, new Set());
  expect(sizes).toEqual([200, 200, 200, 200, 200]);
  expect(writes.slice(-2)).toEqual(["POST commits", "PATCH refs/heads/main"]);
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

it.each(["GitHub", "GitLab"])("blocks unreviewed deletions on %s", async (name) => {
  const network = vi.fn();
  vi.stubGlobal("fetch", network);
  await expect(getProvider(name, "").commit(repo, branch,
    { ...changes, deletions: ["unknown"] }, new Set())).rejects.toThrow("verify");
  expect(network).not.toHaveBeenCalled();
});

it.each(["GitHub", "GitLab"])("rechecks %s before a first commit", async (name) => {
  const methods: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    methods.push(init.method!);
    return url.includes("branches?") ? json([{name: "other"}]) : json({}, 404);
  });
  await expect(getProvider(name, "").commit(repo, branch,
    {...changes, expectedHead: null}, new Set())).rejects.toThrow("not found");
  expect(methods).toEqual(["GET", "GET"]);
});

it.each(["GitHub", "GitLab"])("fails closed on incomplete %s entries", async (name) => {
  vi.stubGlobal("fetch", async (url: string) => {
    if (url.includes("branches/")) return json({commit:{sha: "abc", id: "abc"}});
    const tree = [{path: "src", mode: "040000"}];
    return json(name === "GitHub" ? {tree} : tree);
  });
  await expect(getProvider(name, "").review(draft)).rejects.toThrow("Incomplete");
});

it("does not continue on a truncated single GitHub directory", async () => {
  vi.stubGlobal("fetch", async () => json({tree: [], truncated: true}));
  await expect(getProvider("GitHub", "").tree(repo, "abc")).rejects.toThrow("directory");
});

it("sends only repositoryNameWithOwner and branchName to GitHub", async () => {
  type Body = { variables: { input: { branch: Record<string, string> } } };
  const sent: Body[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (init.method === "GET") return json({ commit: { sha: "abc" } });
    expect(url).toBe("https://api.github.com/graphql");
    sent.push(JSON.parse(await (init.body as Blob).text()) as Body);
    return json({ data: { createCommitOnBranch: { commit: { url: "ok", oid: "done" } } } });
  });
  const result = await getProvider("GitHub", "").commit(repo, branch, changes, new Set());
  expect(result.sha).toBe("done");
  expect(sent).toHaveLength(1);
  expect(sent[0].variables.input.branch).toEqual({
    repositoryNameWithOwner: repo,
    branchName: branch,
  });
  expect(Object.keys(sent[0].variables.input.branch).sort()).toEqual([
    "branchName",
    "repositoryNameWithOwner",
  ]);
});
it("uses the tree path and keeps the mode for a 100755 file", async () => {
  type TreeBody = { tree: { path: string; mode: string; type: string; content?: string }[] };
  const paths: string[] = [];
  let treeBody: TreeBody | undefined;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (init.method === "GET")
      return json(
        url.includes("/commits/")
          ? { tree: { sha: "base" } }
          : { commit: { sha: "abc" } },
      );
    const name = new URL(url).pathname.split("/git/")[1];
    paths.push(init.method + " " + name);
    if (name === "trees")
      treeBody = JSON.parse(await (init.body as Blob).text()) as TreeBody;
    return json({ sha: name, html_url: "ok" });
  });
  const upserts = [
    {
      path: "bin/run.sh",
      base64: new Blob(["IyEvYmluL3No"]),
      file: new Blob(["#!/bin/sh"]),
      mode: "100755",
    },
  ];
  await getProvider("GitHub", "").commit(
    repo,
    branch,
    { ...changes, upserts },
    new Set(),
  );
  expect(paths).not.toContain("POST graphql");
  expect(treeBody?.tree).toMatchObject([
    { path: "bin/run.sh", mode: "100755", type: "blob", content: "#!/bin/sh" },
  ]);
  expect(paths.slice(-2)).toEqual(["POST commits", "PATCH refs/heads/main"]);
});
it("keeps the friendly message first and a redacted provider detail after it", async () => {
  const token = "ghp_" + "s".repeat(36);
  vi.stubGlobal("fetch", async () =>
    json({ message: "refName " + token + " " + "x".repeat(400) }, 422),
  );
  const error = await getProvider("GitHub", token).login().catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ProviderError);
  const failure = error as ProviderError;
  expect(failure.message).toMatch(/rejected the change/);
  expect(failure.detail).toContain("[redacted]");
  expect(failure.detail).not.toContain(token);
  expect(failure.detail!.length).toBeLessThanOrEqual(200);
  expect(detailLine(failure)).toContain("GitHub said: ");
  expect(detailLine(failure)).not.toContain(token);
  expect(detailLine(new Error("plain"))).toBe("");
});
it("sends one GitHub mutation for a reviewed mixed commit", async () => {
  const writes: unknown[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (init.method === "GET") return json({commit: {sha: "abc"}});
    expect(url).toBe("https://api.github.com/graphql");
    writes.push(JSON.parse(await (init.body as Blob).text()));
    return json({data: {createCommitOnBranch: {commit: {url: "ok", oid: "done"}}}});
  });
  const result = await getProvider("GitHub", "").commit(repo, branch,
    {...changes, deletions: ["old"]}, new Set(["old"]));
  expect(result.sha).toBe("done");
  expect(writes).toMatchObject([{variables: {input: {
    expectedHeadOid: "abc",
    fileChanges: {additions: [{path: "new", contents: "Yg=="}], deletions: [{path: "old"}]},
  }}}]);
});
