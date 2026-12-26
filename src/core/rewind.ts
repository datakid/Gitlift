import { allowed } from "./validate";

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

// Pure: files from `then` to restore and paths added since that must go, for one scope.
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
    if (has && has.sha === entry.sha && has.mode === entry.mode) continue;
    if (!guard(entry.path)) continue;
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

// Debounces slider movement: the folder loads once movement stops, and
// late answers for commits the user already left are ignored.
export function rewindLoader(
  load: (sha: string) => Promise<TreeEntry[] | null>,
  wait = 150,
) {
  const cache = new Map<string, TreeEntry[] | null>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;
  return {
    move(sha: string, apply: (tree: TreeEntry[] | null) => void) {
      const mine = ++generation;
      clearTimeout(timer);
      if (cache.has(sha)) {
        apply(cache.get(sha)!);
        return;
      }
      timer = setTimeout(async () => {
        const tree = await Promise.resolve(load(sha)).catch(() => null);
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
