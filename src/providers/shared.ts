import type { Draft } from "../core/draft";
import type { GitProvider, Entry } from "./types";
import { ProviderError } from "./http";
export const enc = encodeURIComponent;
export function parts(repo: string) {
  const chunks = repo.split("/");
  if (chunks.length < 2 || chunks.some((p) => !p || p === "." || p === ".."))
    throw Error("Select a valid repository.");
  return chunks;
}
export const moved = "Branch changed. Review your changes again.";
export async function resolveHead(
  lookup: () => Promise<string>,
  branches: () => Promise<string[]>,
) {
  try {
    const sha = await lookup();
    if (!sha) throw Error("Unable to check this branch. Select it again.");
    return sha;
  } catch (e) {
    if (
      e instanceof ProviderError &&
      [404, 409].includes(e.status) &&
      !(await branches()).length
    )
      return null;
    throw e;
  }
}
// Fetch only directories traversed by staged paths, once per immutable snapshot.
export async function review(
  api: GitProvider,
  d: Draft,
  childRef: (entry: Entry, commit: string) => string,
) {
  const sha = await api.head(d.repo, d.branch);
  const existing = new Set<string>();
  if (!sha) return { sha, existing };
  const dirs = new Map<string, Map<string, Entry>>();
  for (const { path } of d.items) {
    let dir = "",
      ref = sha;
    const names = path.split("/");
    for (const [i, name] of names.entries()) {
      if (!dirs.has(dir)) {
        const rows = await api.tree(d.repo, ref, dir);
        dirs.set(dir, new Map(rows.map((row) => [row.path, row])));
      }
      const full = dir ? dir + "/" + name : name;
      const entry = dirs.get(dir)?.get(full);
      if (!entry) break;
      const leaf = i === names.length - 1;
      if (
        leaf
          ? !["100644", "100755"].includes(entry.mode)
          : entry.mode !== "040000"
      )
        throw Error(
          `Unsafe file or folder conflict at ${path}. Choose a different path.`,
        );
      if (leaf) existing.add(path);
      dir = full;
      ref = childRef(entry, sha);
    }
  }
  return { sha, existing };
}
