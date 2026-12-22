import {history} from './history';
import {proposals} from './proposals';
import {read} from './blob';
import { githubPayload, type ChangeSet } from "../core/commit";
import { text } from "../core/diff";
import { pool } from "../core/pool";
import { http } from "./http";
import { checkChanges, parts, enc, moved, resolveHead, review } from "./shared";
import type { Entry, GitProvider } from "./types";
function base(repo: string) {
  return "/repos/" + parts(repo).map(enc).join("/");
}
type Node = { path: string; mode: string; type: "blob"; sha?: string | null; content?: string };
type Progress = (text: string) => void;
async function inline(file?: Blob) {
  if (!file || file.size > 1048576) return undefined;
  return text(file).catch(() => undefined);
}
export function github(token: string): GitProvider {
  const { request, list } = http("GitHub", token);
  const branches = async (repo: string) =>
    (await list<{ name: string }>(base(repo) + "/branches")).map((b) => b.name);
  const head = (repo: string, branch: string) =>
    resolveHead(
      async () =>
        (
          await request<{ commit: { sha: string } }>(
            "GET",
            base(repo) + "/branches/" + enc(branch),
          )
        ).commit.sha,
      () => branches(repo),
    );
  async function writeTree(repo: string, branch: string, c: ChangeSet, progress?: Progress) {
    const git = base(repo) + "/git";
    const patient = progress || (() => {});
    const parent = await request<{ tree: { sha: string } }>(
      "GET",
      git + "/commits/" + enc(c.expectedHead!),
    );
    let tree = parent.tree.sha;
    const flush = async (nodes: Node[]) => {
      tree = (
        await request<{ sha: string }>(
          "POST",
          git + "/trees",
          { base_tree: tree, tree: nodes },
          { patient },
        )
      ).sha;
    };
    const removals: Node[] = c.deletions.map((path) => ({
      path,
      mode: "100644",
      type: "blob",
      sha: null,
    }));
    while (removals.length > 500) await flush(removals.splice(0, 500));
    let done = 0;
    while (done < c.upserts.length) {
      let end = done,
        size = 0;
      while (end < c.upserts.length && end - done < 200 && size < 4194304)
        size += c.upserts[end++].base64.size;
      const group = c.upserts.slice(done, end);
      const ready: Node[] = new Array(group.length);
      await pool(group, 4, async ({ path, base64, file, mode }, i) => {
        const node = { path, mode: mode || "100644", type: "blob" as const };
        const content = await inline(file);
        ready[i] =
          content !== undefined
            ? { ...node, content }
            : {
                ...node,
                sha: (
                  await request<{ sha: string }>(
                    "POST",
                    git + "/blobs",
                    { content: base64, encoding: "base64" },
                    { patient },
                  )
                ).sha,
              };
      });
      await flush([...removals.splice(0), ...ready]);
      done = end;
      progress?.(`${done} of ${c.upserts.length} files`);
    }
    if (removals.length) await flush(removals);
    const commit = await request<{ sha: string; html_url: string }>(
      "POST",
      git + "/commits",
      { message: c.message.trim(), tree, parents: [c.expectedHead] },
    );
    await request(
      "PATCH",
      git + "/refs/heads/" + branch.split("/").map(enc).join("/"),
      { sha: commit.sha, force: false },
    );
    return { url: commit.html_url, sha: commit.sha };
  }
  async function write(repo: string, branch: string, c: ChangeSet, progress?: Progress) {
    const size = c.upserts.reduce((sum, { base64 }) => sum + base64.size, 0);
    if (c.upserts.length + c.deletions.length > 400 || size > 20000000)
      return writeTree(repo, branch, c, progress);
    const result = await request<{
      data: {
        createCommitOnBranch: { commit: { url: string; oid: string } };
      };
    }>("POST", "/graphql", githubPayload(repo, branch, c));
    const commit = result.data.createCommitOnBranch.commit;
    return { url: commit.url, sha: commit.oid };
  }
  const api: GitProvider = {
    ...history('GitHub',token,base,()=>api),
    ...proposals('GitHub',token,base),
    child:entry=>entry.sha,
    readBlob:(repo,sha)=>read('GitHub',repo,sha,()=>request('GET',base(repo)+'/git/blobs/'+enc(sha))),
    branches,
    head,
    async login() {
      return (await request<{ login: string }>("GET", "/user")).login;
    },
    async repos() {
      return (
        await list<{ full_name: string; default_branch: string }>(
          "/user/repos?sort=pushed",
        )
      ).map((r) => ({ name: r.full_name, branch: r.default_branch || "main" }));
    },
    async tree(repo, ref, dir = "") {
      const result = await request<{ tree: Entry[]; truncated: boolean }>(
        "GET",
        base(repo) + "/git/trees/" + enc(ref),
      );
      if (result.truncated)
        throw Error(
          "This single directory is too large to check safely. Split it before retrying.",
        );
      return result.tree.map((e) => ({
        ...e,
        path: dir ? dir + "/" + e.path : e.path,
      }));
    },
    async all(repo, ref) {
      const result = await request<{ tree: Entry[]; truncated: boolean }>(
        "GET",
        base(repo) + "/git/trees/" + enc(ref) + "?recursive=1",
      );
      return result.truncated ? null : result.tree;
    },
    review: (d) => review(api, d, (entry) => entry.sha),
    async commit(repo, branch, c, existing, progress) {
      checkChanges(c, existing);
      if ((await head(repo, branch)) !== c.expectedHead) throw Error(moved);
      if (!c.expectedHead) {
        const first =
          c.upserts.find(({ path }) => /^readme(\.\w+)?$/i.test(path)) ||
          c.upserts.reduce((a, b) => (b.base64.size < a.base64.size ? b : a));
        const rest = c.upserts.filter((item) => item !== first);
        const { path, base64 } = first;
        const result = await request<{
          commit: { html_url: string; sha: string };
        }>(
          "PUT",
          base(repo) + "/contents/" + path.split("/").map(enc).join("/"),
          { branch, message: c.message.trim(), content: base64 },
        );
        if (rest.length)
          return write(
            repo,
            branch,
            { ...c, expectedHead: result.commit.sha, upserts: rest },
            progress,
          );
        return { url: result.commit.html_url, sha: result.commit.sha };
      }
      return write(repo, branch, c, progress);
    },
  };
  return api;
}
