import { allowed } from "../core/path";
import { pool } from "../core/pool";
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
  const modes = new Map<string,string>();
  if (!sha) return { sha, existing, blobs, modes };
  type Node = { dir: string; ref: string; paths: string[] };
  const paths = [...new Set(d.items.flatMap(i => i.from ? [i.from,i.path] : [i.path]))];
  let level: Node[] = [{ dir: "", ref: sha, paths }];
  while (level.length) {
    const next: Node[] = [];
    await pool(level, 8, async ({ dir, ref, paths }) => {
      const rows = await api.tree(d.repo, ref, dir);
      const entries = new Map(rows.map((row) => [row.path, row]));
      if (entries.size !== rows.length || rows.some((row) =>
        !row.path || !row.mode || !row.sha ||
        row.path.split("/").slice(0, -1).join("/") !== dir))
        throw Error("Incomplete directory listing. Check for file conflicts and review again.");
      const children = new Map<string, Node>();
      for (const path of paths) {
        const cut = path.indexOf("/", dir ? dir.length + 1 : 0);
        const full = cut < 0 ? path : path.slice(0, cut);
        const entry = entries.get(full);
        if (!entry) continue;
        if (
          cut < 0
            ? !["100644", "100755"].includes(entry.mode)
            : entry.mode !== "040000"
        )
          throw Error(
            `Unsafe file or folder conflict at ${path}. Choose a different path.`,
          );
        if (cut < 0) {
          existing.add(path);
          blobs.set(path, entry.sha);
          modes.set(path, entry.mode);
          continue;
        }
        const child = children.get(full);
        if (child) child.paths.push(path);
        else children.set(full, { dir: full, ref: childRef(entry, sha), paths: [path] });
      }
      next.push(...children.values());
    });
    level = next;
  }
  return { sha, existing, blobs, modes };
}
