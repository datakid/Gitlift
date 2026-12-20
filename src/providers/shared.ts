import { allowed } from "../core/path";
import type { ChangeSet } from "../core/commit";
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
export function checkChanges(changes: ChangeSet, existing: ReadonlySet<string>) {
  const paths = [...changes.upserts.map((u) => u.path), ...changes.deletions];
  if (!paths.length || !changes.message.trim())
    throw Error("Add files and a commit message before pushing.");
  if (!paths.every(allowed) || new Set(paths).size !== paths.length)
    throw Error("Unsafe or repeated file path. Review your changes again.");
  if ((!changes.expectedHead && existing.size) ||
      changes.deletions.some((path) => !existing.has(path)))
    throw Error("Cannot verify files to remove. Review the destination again.");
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
export async function review(
  api: GitProvider,
  d: Draft,
  childRef: (entry: Entry, commit: string) => string,
) {
  const sha = await api.head(d.repo, d.branch);
  const existing = new Set<string>();
  const blobs = new Map<string,string>();
  if (!sha) return { sha, existing, blobs };
  const dirs = new Map<string, Map<string, Entry>>();
  for (const path of d.items.flatMap(i => i.from ? [i.from,i.path] : [i.path])) {
    let dir = "",
      ref = sha;
    const names = path.split("/");
    for (const [i, name] of names.entries()) {
      if (!dirs.has(dir)) {
        const rows = await api.tree(d.repo, ref, dir);
        const entries = new Map(rows.map((row) => [row.path, row]));
        if (entries.size !== rows.length || rows.some((row) =>
          !row.path || !row.mode || !row.sha ||
          row.path.split("/").slice(0, -1).join("/") !== dir))
          throw Error("Incomplete directory listing. Check for file conflicts and review again.");
        dirs.set(dir, entries);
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
      if (leaf) { existing.add(path); blobs.set(path,entry.sha); }
      dir = full;
      ref = childRef(entry, sha);
    }
  }
  return { sha, existing, blobs };
}
