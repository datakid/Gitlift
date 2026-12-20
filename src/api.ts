import { payload, type Draft } from "./files";
export type Account = { provider: string; token: string; user: string };
export type Repo = { name: string; branch: string };
export function client(provider: string, token: string) {
  const hub = provider === "GitHub",
    enc = encodeURIComponent;
  async function request(path: string, body?: unknown) {
    const response = await fetch(
      (hub ? "https://api.github.com" : "https://gitlab.com/api/v4") + path,
      {
        method: body ? "POST" : "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? payload(body) : undefined,
        credentials: "omit",
        cache: "no-store",
        signal: AbortSignal.timeout(180000),
        referrerPolicy: "no-referrer",
        redirect: "error",
      },
    );
    if (response.status === 401)
      throw Error("Access token rejected. Check its expiry and provider.");
    if (response.status === 413)
      throw Error(
        "Provider size limit reached. Try smaller commits or use Git LFS.",
      );
    if (response.status === 429)
      throw Error("Provider rate limit reached. Wait before trying again.");
    const result = await response.json().catch(() => null);
    if (!response.ok || !result || result.errors)
      throw Error(
        String(
          result?.errors?.[0]?.message ||
            result?.message ||
            `Provider returned ${response.status}. Check permissions and request size.`,
        ),
      );
    return result;
  }
  async function list(url: string) {
    const all = [];
    for (let page = 1; ; page++) {
      const rows = await request(
        `${url}${url.includes("?") ? "&" : "?"}per_page=100&page=${page}`,
      );
      all.push(...rows);
      if (rows.length < 100) return all;
    }
  }
  function base(name: string) {
    if (
      !name.includes("/") ||
      name.split("/").some((p) => !p || p === "." || p === "..")
    )
      throw Error("Select a valid repository.");
    return hub
      ? "/repos/" + name.split("/").map(enc).join("/")
      : "/projects/" + enc(name) + "/repository";
  }
  async function branches(name: string): Promise<string[]> {
    return (await list(base(name) + "/branches")).map((b) => b.name);
  }
  async function head(d: Draft) {
    const b = await request(base(d.repo) + "/branches/" + enc(d.branch));
    return hub ? b.commit.sha : b.commit.id;
  }
  async function review(d: Draft) {
    const sha = await head(d);
    const path = base(d.repo);
    let files;
    if (hub) {
      const tree = await request(path + "/git/trees/" + sha + "?recursive=1");
      if (tree.truncated)
        throw Error("The repository is too large for a safe file comparison.");
      files = tree.tree;
    } else files = await list(path + "/tree?recursive=true&ref=" + enc(sha));
    const modes = new Map<string, string>(
      files.map((f: { path: string; mode: string }) => [f.path, f.mode]),
    );
    for (const { path } of d.items) {
      const parts = path.split("/");
      for (let i = 1; i <= parts.length; i++) {
        const mode = modes.get(parts.slice(0, i).join("/"));
        if (
          mode &&
          (i === parts.length
            ? !["100644", "100755"].includes(mode)
            : mode !== "040000")
        )
          throw Error(
            `Unsafe file or folder conflict at ${path}. Choose a different path.`,
          );
      }
    }
    const existing = new Set<string>(
      files.map((f: { path: string }) => f.path),
    );
    return { sha, existing };
  }
  async function push(
    d: Draft,
    sha: string,
    existing: Set<string>,
    data: Blob[],
  ) {
    if (hub) {
      const [headline, ...rest] = d.message.trim().split("\n");
      const result = await request("/graphql", {
        query:
          "mutation Push($input:CreateCommitOnBranchInput!){createCommitOnBranch(input:$input){commit{url}}}",
        variables: {
          input: {
            branch: {
              repositoryNameWithOwner: d.repo,
              refName: "refs/heads/" + d.branch,
            },
            expectedHeadOid: sha,
            message: { headline, body: rest.join("\n") },
            fileChanges: {
              additions: d.items.map(({ path }, i) => ({
                path,
                contents: data[i],
              })),
            },
          },
        },
      });
      return result.data.createCommitOnBranch.commit.url;
    }
    const revisions = new Map<string, string>();
    for (const { path } of d.items) {
      if (!existing.has(path)) continue;
      const commits = await request(
        base(d.repo) +
          "/commits?per_page=1&ref_name=" +
          enc(sha) +
          "&path=" +
          enc(path),
      );
      if (!commits[0]?.id) throw Error(`Cannot verify last commit for ${path}`);
      revisions.set(path, commits[0].id);
    }
    if ((await head(d)) !== sha)
      throw Error("Branch changed. Review your changes again.");
    const result = await request(base(d.repo) + "/commits", {
      branch: d.branch,
      commit_message: d.message.trim(),
      actions: d.items.map(({ path }, i) => ({
        action: existing.has(path) ? "update" : "create",
        file_path: path,
        last_commit_id: revisions.get(path),
        encoding: "base64",
        content: data[i],
      })),
    });
    return result.web_url;
  }
  return {
    async login() {
      const u = await request("/user");
      return hub ? u.login : u.username;
    },
    async repos(): Promise<Repo[]> {
      return (
        await list(
          hub
            ? "/user/repos?sort=pushed"
            : "/projects?membership=true&order_by=last_activity_at",
        )
      ).map((r) => ({
        name: hub ? r.full_name : r.path_with_namespace,
        branch: r.default_branch || "",
      }));
    },
    branches,
    review,
    push,
  };
}
