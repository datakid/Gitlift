import {history} from './history';
import {proposals} from './proposals';
import {read} from './blob';
import { githubPayload } from "../core/commit";
import { http } from "./http";
import { checkChanges, parts, enc, moved, resolveHead, review } from "./shared";
import type { Entry, GitProvider } from "./types";
function base(repo: string) {
  return "/repos/" + parts(repo).map(enc).join("/");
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
    async review(d) {
      const result = await review(api, d, (entry) => entry.sha);
      if (!result.sha && d.items.length !== 1)
        throw Error(
          "GitHub needs one file for the first commit. Initialize the repository on GitHub, then review again to keep this upload together.",
        );
      return result;
    },
    async commit(repo, branch, c, existing) {
      checkChanges(c, existing);
      if ((await head(repo, branch)) !== c.expectedHead) throw Error(moved);
      if (!c.expectedHead) {
        if (c.deletions.length || c.upserts.length !== 1)
          throw Error(
            "Initialize this repository on GitHub before pushing multiple files.",
          );
        const { path, base64 } = c.upserts[0];
        const result = await request<{
          commit: { html_url: string; sha: string };
        }>(
          "PUT",
          base(repo) + "/contents/" + path.split("/").map(enc).join("/"),
          { branch, message: c.message.trim(), content: base64 },
        );
        return { url: result.commit.html_url, sha: result.commit.sha };
      }
      const result = await request<{
        data: {
          createCommitOnBranch: { commit: { url: string; oid: string } };
        };
      }>("POST", "/graphql", githubPayload(repo, branch, c));
      const commit = result.data.createCommitOnBranch.commit;
      return { url: commit.url, sha: commit.oid };
    },
  };
  return api;
}
