import {history} from './history';
import {proposals} from './proposals';
import {read} from './blob';
import { githubPayload, type ChangeSet } from "../core/commit";
import { text } from "../core/diff";
import { pool } from "../core/pool";
import { Interrupted } from "../core/net";
import { hash } from "../core/hash";
import { http, ProviderError } from "./http";
import { checkChanges, parts, enc, moved, resolveHead, reviewAt, reviewFromTree, touchedFolders } from "./shared";
import { fullTree } from "./trees";
import type { BranchInfo, Entry, Gate, GitProvider } from "./types";
function base(repo: string) {
  return "/repos/" + parts(repo).map(enc).join("/");
}
type Node = { path: string; mode: string; type: "blob"; sha?: string | null; content?: string };
type Progress = (text: string) => void;
const uploaded = new Set<string>();
const DIRECT_LIMIT = 100;
const INLINE_BUDGET = 1048576;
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
    let publishing = false;
    try {
      return await upload(repo, branch, c, () => (publishing = true), progress);
    } catch (e) {
      if (publishing || !(e instanceof Interrupted) || e.stopped) throw e;
      throw new Interrupted(false, false, "Connection lost during upload. The commit was not made. Push again to resume.");
    }
  }
  async function upload(repo: string, branch: string, c: ChangeSet, publish: () => void, progress?: Progress) {
    const git = base(repo) + "/git";
    const patient = progress || (() => {});
    const parent = await request<{ tree: { sha: string } }>(
      "GET",
      git + "/commits/" + enc(c.expectedHead!),
      undefined,
      { patient },
    );
    let tree = parent.tree.sha;
    const flush = async (nodes: Node[]): Promise<void> => {
      try {
        tree = (
          await request<{ sha: string }>(
            "POST",
            git + "/trees",
            { base_tree: tree, tree: nodes },
            { patient },
          )
        ).sha;
      } catch (e) {
        const heavy = e instanceof ProviderError && (e.status === 413 || e.status >= 500);
        if (!heavy || nodes.length < 2) throw e;
        const half = Math.ceil(nodes.length / 2);
        await flush(nodes.slice(0, half));
        await flush(nodes.slice(half));
      }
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
      while (end < c.upserts.length && end - done < 200 && size < INLINE_BUDGET)
        size += c.upserts[end++].base64.size;
      const group = c.upserts.slice(done, end);
      const ready: Node[] = new Array(group.length);
      await pool(group, 4, async ({ path, base64, file, mode }, i) => {
        const node = { path, mode: mode || "100644", type: "blob" as const };
        const content = await inline(file);
        if (content !== undefined) {
          ready[i] = { ...node, content };
          return;
        }
        const key = file && repo + "\n" + (await hash(file));
        if (key && uploaded.has(key)) {
          ready[i] = { ...node, sha: key.slice(repo.length + 1) };
          return;
        }
        const { sha } = await request<{ sha: string }>(
          "POST",
          git + "/blobs",
          { content: base64, encoding: "base64" },
          { patient },
        );
        if (key) uploaded.add(repo + "\n" + sha);
        ready[i] = { ...node, sha };
      });
      await flush([...removals.splice(0), ...ready]);
      done = end;
      progress?.(`${done} of ${c.upserts.length} files`);
    }
    if (removals.length) await flush(removals);
    // Both steps are safe to repeat: an unused commit stays invisible, and the branch moves to one fixed commit.
    const commit = await request<{ sha: string; html_url: string }>(
      "POST",
      git + "/commits",
      { message: c.message.trim(), tree, parents: [c.expectedHead] },
      { again: true },
    );
    publish();
    await request(
      "PATCH",
      git + "/refs/heads/" + branch.split("/").map(enc).join("/"),
      { sha: commit.sha, force: false },
      { again: true },
    );
    return { url: commit.html_url, sha: commit.sha };
  }
  const blocking = ["PULL_REQUEST", "REQUIRED_STATUS_CHECKS", "UPDATE"];
  async function gate(repo: string, branch: string): Promise<Gate> {
    try {
      const [owner, name] = parts(repo);
      const result = await request<{
        data?: {
          repository?: {
            ref?: {
              refUpdateRule?: { viewerCanPush?: boolean } | null;
              rules?: { nodes?: ({ type?: string | null } | null)[] | null } | null;
            } | null;
          } | null;
        } | null;
      }>("POST", "/graphql", {
        query:
          "query BranchGate($owner:String!,$name:String!,$ref:String!){repository(owner:$owner,name:$name){ref(qualifiedName:$ref){refUpdateRule{viewerCanPush} rules(first: 50){nodes{type}}}}}",
        variables: { owner, name, ref: "refs/heads/" + branch },
      }, { read: true });
      const ref = result.data?.repository?.ref;
      if (!ref) return "unknown";
      const rules = (ref.rules?.nodes ?? []).map((node) => node?.type ?? "");
      if (ref.refUpdateRule?.viewerCanPush === false)
        return "review";
      if (rules.some((type) => blocking.includes(type))) return "review";
      return "open";
    } catch {
      return "unknown";
    }
  }
  type BranchNode = {
    name: string;
    target?: {
      oid?: string;
      messageHeadline?: string;
      committedDate?: string;
      author?: { name?: string | null; user?: { login?: string | null } | null } | null;
    } | null;
    refUpdateRule?: { viewerCanPush?: boolean } | null;
    associatedPullRequests?: {
      nodes?: ({ number?: number; title?: string; url?: string; state?: string } | null)[] | null;
    } | null;
  };
  const branchQuery =
    "query Branches($owner:String!,$name:String!,$after:String){repository(owner:$owner,name:$name){refs(refPrefix:\"refs/heads/\",first:100,after:$after){pageInfo{hasNextPage endCursor} nodes{name target{... on Commit{oid messageHeadline committedDate author{name user{login}}}} refUpdateRule{viewerCanPush} associatedPullRequests(first:10,states:OPEN){nodes{number title url state}}}}}}";
  async function branchList(repo: string, after?: string) {
    try {
      const [owner, name] = parts(repo);
      const result = await request<{
        data?: {
          repository?: {
            refs?: {
              pageInfo?: { hasNextPage?: boolean; endCursor?: string | null } | null;
              nodes?: (BranchNode | null)[] | null;
            } | null;
          } | null;
        } | null;
      }>("POST", "/graphql", {
        query: branchQuery,
        variables: { owner, name, after: after || null },
      }, { read: true });
      const refs = result.data?.repository?.refs;
      if (!refs) throw Error("unavailable");
      const branches: BranchInfo[] = (refs.nodes ?? []).flatMap((node) => {
        if (!node?.name) return [];
        const rule = node.refUpdateRule;
        const pr = (node.associatedPullRequests?.nodes ?? []).find((p) => p?.number);
        return [
          {
            name: node.name,
            sha: node.target?.oid,
            title: node.target?.messageHeadline || undefined,
            author:
              node.target?.author?.user?.login ||
              node.target?.author?.name ||
              undefined,
            date: node.target?.committedDate || undefined,
            canPush: rule ? rule.viewerCanPush !== false : undefined,
            request:
              pr && typeof pr.number === "number"
                ? {
                    number: pr.number,
                    title: pr.title || "",
                    url: pr.url || "",
                  }
                : undefined,
          },
        ];
      });
      return {
        branches,
        after: refs.pageInfo?.hasNextPage ? refs.pageInfo.endCursor || undefined : undefined,
      };
    } catch (e) {
      if (e instanceof Interrupted) throw e;
      const names = await branches(repo);
      return { branches: names.map((name) => ({ name })) };
    }
  }
  async function fullTreeOf(repo: string, sha: string) {
    return fullTree("GitHub", repo, sha, async (r, ref) => {
      const result = await request<{ tree: Entry[]; truncated: boolean }>(
        "GET",
        base(r) + "/git/trees/" + enc(ref) + "?recursive=1",
      );
      return result.truncated ? null : result.tree;
    });
  }
  async function treeReview(d: import("../core/draft").Draft) {
    const sha = await head(d.repo, d.branch);
    if (!sha) return { sha, existing: new Set<string>(), blobs: new Map<string,string>(), modes: new Map<string,string>() };
    if (touchedFolders(d) > 8) {
      const rows = await fullTreeOf(d.repo, sha);
      if (rows) return reviewFromTree(d, rows, sha);
    }
    return reviewAt(api, d, (entry) => entry.sha, sha);
  }
  async function write(repo: string, branch: string, c: ChangeSet, progress?: Progress) {
    const size = c.upserts.reduce((sum, { base64 }) => sum + base64.size, 0);
    const total = c.upserts.length + c.deletions.length;
    if (total > 400 || size > 20000000 || c.upserts.some(({ mode }) => mode === "100755"))
      return writeTree(repo, branch, c, progress);
    const signed = () => request<{
      data: {
        createCommitOnBranch: { commit: { url: string; oid: string } };
      };
    }>("POST", "/graphql", githubPayload(repo, branch, c));
    let result;
    try {
      result = await signed();
    } catch (e) {
      const heavy =
        (e instanceof Interrupted && !e.stopped) ||
        (e instanceof ProviderError &&
          (e.status === 413 || e.status >= 500 || /something went wrong|timed? ?out|too large|payload cannot be larger/i.test(e.message)));
      if (!heavy || (total <= DIRECT_LIMIT && size <= 5000000) || (await head(repo, branch)) !== c.expectedHead) throw e;
      progress?.("Too large for one signed commit. Uploading in batches, so it will not show as Verified.");
      return writeTree(repo, branch, c, progress);
    }
    const commit = result.data.createCommitOnBranch.commit;
    return { url: commit.url, sha: commit.oid };
  }
  const api: GitProvider = {
    ...history('GitHub',token,base,()=>api),
    ...proposals('GitHub',token,base),
    child:entry=>entry.sha,
    readBlob:(repo,sha)=>read('GitHub',repo,sha,()=>request('GET',base(repo)+'/git/blobs/'+enc(sha))),
    branches,
    branchList,
    head,
    gate,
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
    all: fullTreeOf,
    review: treeReview,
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
          ).catch((e) => {
            throw e instanceof Interrupted ? new Interrupted(true, e.stopped) : e;
          });
        return { url: result.commit.html_url, sha: result.commit.sha };
      }
      return write(repo, branch, c, progress);
    },
  };
  return api;
}
