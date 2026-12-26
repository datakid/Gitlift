import { allowed } from "../core/path";
import { pool } from "../core/pool";
import type { ChangeSet } from "../core/commit";
import type { Draft } from "../core/draft";
import type { GitProvider, Entry, Difference } from "./types";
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
export function reviewPaths(d: Draft) {
  return [...new Set(d.items.flatMap((i) => (i.from ? [i.from, i.path] : [i.path])))];
}
export function touchedFolders(d: Draft) {
  const folders = new Set<string>();
  for (const path of reviewPaths(d)) {
    const cut = path.lastIndexOf("/");
    if (cut > 0) folders.add(path.slice(0, cut));
  }
  return folders.size;
}
function checked(rows: Entry[]) {
  const entries = new Map<string, Entry>();
  for (const row of rows) {
    if (!row.path || !row.mode || !row.sha || entries.has(row.path))
      throw Error("Incomplete directory listing. Check for file conflicts and review again.");
    entries.set(row.path, row);
  }
  return entries;
}
// Reviews a draft against a full recursive tree. Same safety checks as the walk.
export function reviewFromTree(d: Draft, rows: Entry[], sha: string) {
  const entries = checked(rows);
  const existing = new Set<string>();
  const blobs = new Map<string, string>();
  const modes = new Map<string, string>();
  for (const path of reviewPaths(d)) {
    const chunks = path.split("/");
    for (let i = 1; i < chunks.length; i++) {
      const parent = entries.get(chunks.slice(0, i).join("/"));
      if (parent && parent.mode !== "040000")
        throw Error(`Unsafe file or folder conflict at ${path}. Choose a different path.`);
    }
    const entry = entries.get(path);
    if (!entry) continue;
    if (!["100644", "100755"].includes(entry.mode))
      throw Error(`Unsafe file or folder conflict at ${path}. Choose a different path.`);
    existing.add(path);
    blobs.set(path, entry.sha);
    modes.set(path, entry.mode);
  }
  return { sha, existing, blobs, modes };
}
// Compares two full recursive trees. Same result and limits as the walk.
export function compareTrees(before: Entry[], after: Entry[], from: string, to: string) {
  const a = checked(before);
  const b = checked(after);
  const isTree = (entry?: Entry) => entry?.mode === "040000";
  const changes: Difference[] = [];
  for (const path of new Set([...a.keys(), ...b.keys()])) {
    const left = a.get(path),
      right = b.get(path);
    if (left?.sha === right?.sha && left?.mode === right?.mode) continue;
    if (isTree(left) || isTree(right)) {
      if (left && right && isTree(left) !== isTree(right))
        throw Error("File and folder changed places. Compare on the provider.");
      continue;
    }
    changes.push({ before: left, after: right, path });
    if (changes.length > 1500) throw Error("Over 1,500 changes. Compare on the provider.");
  }
  return changes;
}
export async function review(
  api: GitProvider,
  d: Draft,
  childRef: (entry: Entry, commit: string) => string,
) {
  const sha = await api.head(d.repo, d.branch);
  if (!sha) return { sha, existing: new Set<string>(), blobs: new Map<string,string>(), modes: new Map<string,string>() };
  return reviewAt(api, d, childRef, sha);
}
export async function reviewAt(
  api: GitProvider,
  d: Draft,
  childRef: (entry: Entry, commit: string) => string,
  sha: string,
) {
  const existing = new Set<string>();
  const blobs = new Map<string,string>();
  const modes = new Map<string,string>();
  type Node = { dir: string; ref: string; paths: string[] };
  const paths = reviewPaths(d);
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
// Walks changed folders level by level, eight at a time.
export async function compareWalk(
  api: GitProvider,
  repo: string,
  from: string,
  to: string,
) {
  const changes: Difference[] = [];
  let remaining = 120;
  async function list(ref: string, dir: string) {
    const entries = ref ? await api.tree(repo, ref, dir) : [];
    const map = new Map(entries.map((e) => [e.path, e]));
    if (map.size !== entries.length || entries.some((e) => !e.sha || !e.mode || !e.path || e.path.split("/").slice(0, -1).join("/") !== dir))
      throw Error("Incomplete tree. Compare on the provider.");
    return map;
  }
  type Node = { left: string; right: string; dir: string };
  let level: Node[] = from !== to ? [{ left: from, right: to, dir: "" }] : [];
  while (level.length) {
    const next: Node[] = [];
    await pool(level, 8, async ({ left, right, dir }) => {
      const [a, b] = await Promise.all([list(left, dir), list(right, dir)]);
      const child = (entry: Entry | undefined, root: string) => entry?.mode === "040000" ? api.child(entry, root) : "";
      for (const path of new Set([...a.keys(), ...b.keys()])) {
        const before = a.get(path), after = b.get(path);
        if (before?.sha === after?.sha && before?.mode === after?.mode) continue;
        const l = child(before, left), r = child(after, right);
        if (l || r) {
          if ((before && !l) || (after && !r))
            throw Error("File and folder changed places. Compare on the provider.");
          if (--remaining < 0) throw Error("Too many changed folders. Compare on the provider.");
          next.push({ left: l, right: r, dir: path });
        } else changes.push({ before, after, path });
        if (changes.length > 1500) throw Error("Over 1,500 changes. Compare on the provider.");
      }
    });
    level = next;
  }
  return changes;
}
