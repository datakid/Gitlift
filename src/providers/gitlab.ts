import { gitlabPayload } from "../core/commit";
import { http } from "./http";
import { checkChanges, parts, enc, moved, resolveHead, review } from "./shared";
import type { GitProvider } from "./types";
function base(repo: string) {
  return "/projects/" + enc(parts(repo).join("/")) + "/repository";
}
export function gitlab(token: string): GitProvider {
  const { request, list } = http("GitLab", token);
  const branches = async (repo: string) =>
    (await list<{ name: string }>(base(repo) + "/branches")).map((b) => b.name);
  const head = (repo: string, branch: string) =>
    resolveHead(
      async () =>
        (
          await request<{ commit: { id: string } }>(
            "GET",
            base(repo) + "/branches/" + enc(branch),
          )
        ).commit.id,
      () => branches(repo),
    );
  const api: GitProvider = {
    branches,
    head,
    async login() {
      return (await request<{ username: string }>("GET", "/user")).username;
    },
    async repos() {
      return (
        await list<{ path_with_namespace: string; default_branch: string }>(
          "/projects?membership=true&order_by=last_activity_at",
        )
      ).map((r) => ({
        name: r.path_with_namespace,
        branch: r.default_branch || "main",
      }));
    },
    async tree(repo, ref, dir = "") {
      const rows = await list<{ path: string; mode: string; id: string }>(
        base(repo) + "/tree?ref=" + enc(ref) + "&path=" + enc(dir),
      );
      return rows.map((e) => ({ path: e.path, mode: e.mode, sha: e.id }));
    },
    review(d) {
      // GitLab walks by path at the commit, not by child tree id.
      return review(api, d, (_, commit) => commit);
    },
    async commit(repo, branch, c, existing) {
      checkChanges(c, existing);
      const url = base(repo) + "/commits";
      const revisions = new Map<string, string>();
      const queue = [...c.upserts.map((u) => u.path), ...c.deletions].filter(
        (path) => existing.has(path),
      );
      const jobs = queue.values();
      async function worker() {
        for (const path of jobs) {
          const rows = await request<{ id: string }[]>(
            "GET",
            url +
              "?per_page=1&ref_name=" +
              enc(c.expectedHead || "") +
              "&path=" +
              enc(path),
          );
          if (!rows[0]?.id)
            throw Error(`Cannot verify last commit for ${path}. Review again.`);
          revisions.set(path, rows[0].id);
        }
      }
      await Promise.all(
        Array.from({ length: Math.min(queue.length, 6) }, worker),
      );
      if ((await head(repo, branch)) !== c.expectedHead) throw Error(moved);
      const result = await request<{ web_url: string; id: string }>(
        "POST",
        url,
        gitlabPayload(branch, c, revisions),
      );
      return { url: result.web_url, sha: result.id };
    },
  };
  return api;
}
