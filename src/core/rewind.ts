import { allowed } from "./validate";
import { drop, put } from "./changes";
import { pool } from "./pool";
import type { Item } from "./draft";
import type { Revision } from "../providers/types";

export type TreeEntry = { path: string; sha: string; mode: string };
export type Scope =
  | { kind: "file"; path: string }
  | { kind: "folder"; path: string }
  | { kind: "all" };
export type BringBackPlan = { restore: TreeEntry[]; remove: string[]; skipped: number };

export const BRING_BACK_LIMIT = 200;
const regular = (mode: string) => mode === "100644" || mode === "100755";
const folder = (mode: string) => mode === "040000";
function inScope(path: string, scope: Scope) {
  if (scope.kind === "all") return true;
  if (scope.kind === "file") return path === scope.path;
  return path === scope.path || path.startsWith(scope.path + "/");
}

export function bringBack(
  now: TreeEntry[],
  then: TreeEntry[],
  scope: Scope,
  touched: ReadonlySet<string> = new Set(),
): BringBackPlan {
  const current = new Map(now.map((e) => [e.path, e]));
  const before = new Map(then.map((e) => [e.path, e]));
  const restore: TreeEntry[] = [];
  const remove: string[] = [];
  let skipped = 0;
  const guard = (path: string) => {
    if (touched.has(path))
      throw Error(`The draft already touches ${path}. Push or undo that first.`);
    if (!allowed(path)) {
      skipped++;
      return false;
    }
    return true;
  };
  for (const entry of before.values()) {
    if (!inScope(entry.path, scope) || folder(entry.mode)) continue;
    if (!regular(entry.mode)) {
      skipped++;
      continue;
    }
    const has = current.get(entry.path);
    if (has && has.sha === entry.sha) continue;
    if (!guard(entry.path)) continue;
    const chunks = entry.path.split("/");
    for (let i = 1; i < chunks.length; i++) {
      const parent = chunks.slice(0, i).join("/");
      const above = current.get(parent);
      if (above && !folder(above.mode))
        throw Error(`${parent} is a file now but was a folder then. Delete it and push first.`);
    }
    if (has && folder(has.mode))
      throw Error(`${entry.path} is a folder now but was a file then. Delete it and push first.`);
    restore.push(entry);
  }
  if (scope.kind !== "file") {
    for (const entry of current.values()) {
      if (!inScope(entry.path, scope) || folder(entry.mode)) continue;
      if (before.has(entry.path)) continue;
      if (!regular(entry.mode)) {
        skipped++;
        continue;
      }
      if (!guard(entry.path)) continue;
      remove.push(entry.path);
    }
  }
  if (restore.length + remove.length > BRING_BACK_LIMIT)
    throw Error(
      `Bringing back more than ${BRING_BACK_LIMIT} changes at once. Choose a smaller file or folder.`,
    );
  restore.sort((a, b) => a.path.localeCompare(b.path));
  remove.sort((a, b) => a.localeCompare(b));
  return { restore, remove, skipped };
}

export function rewindLoader(
  load: (sha: string) => Promise<TreeEntry[] | null>,
  wait = 150,
) {
  const cache = new Map<string, TreeEntry[] | null>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;
  return {
    move(
      sha: string,
      apply: (tree: TreeEntry[] | null) => void,
      fail: (error: unknown) => void = () => {},
    ) {
      const mine = ++generation;
      clearTimeout(timer);
      if (cache.has(sha)) {
        apply(cache.get(sha)!);
        return;
      }
      timer = setTimeout(async () => {
        let tree: TreeEntry[] | null;
        try {
          tree = await load(sha);
        } catch (error) {
          if (mine === generation) fail(error);
          return;
        }
        cache.set(sha, tree);
        if (mine === generation) apply(tree);
      }, wait);
    },
    cancel() {
      clearTimeout(timer);
      generation++;
    },
  };
}

export function timeline(rows: Revision[], head: string): Revision[] {
  const at = rows.findIndex((row) => row.sha === head);
  if (at >= 0) return rows.slice(at);
  return [{ sha: head, parents: [], title: "Latest version", author: "", date: "", url: "" }, ...rows];
}

export async function stageBack({
  items,
  plan,
  now,
  read,
  stage,
}: {
  items: Item[];
  plan: BringBackPlan;
  now: TreeEntry[];
  read: (sha: string) => Promise<Blob>;
  stage: (next: Item[]) => void;
}) {
  const files = new Map<string, Blob>();
  await pool(plan.restore, 4, async (entry) => {
    files.set(entry.path, await read(entry.sha));
  });
  const current = new Map(now.map((entry) => [entry.path, entry]));
  const restored = plan.restore.map((entry): Item => {
    const latest = current.get(entry.path);
    const changed = entry.mode !== (latest?.mode ?? "100644");
    return {
      path: entry.path,
      file: files.get(entry.path)!,
      base: latest?.sha,
      ...(changed && { mode: entry.mode as Item["mode"] }),
    };
  });
  stage(drop(put(items, restored), plan.remove, (path) => current.get(path)?.sha));
}
