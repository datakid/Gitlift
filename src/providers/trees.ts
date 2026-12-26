import type { BranchInfo, Entry, Revision } from "./types";

// Memory only. Nothing here is written to storage, and resetCache() clears it.
const trees = new Map<string, Entry[] | null>();
const treeJobs = new Map<string, Promise<Entry[] | null>>();
const histories = new Map<string, Revision[]>();
const branchLists = new Map<string, BranchInfo[]>();
const TREE_LIMIT = 12;
const LIST_LIMIT = 12;
let generation = 0;

const key = (...parts: (string | number)[]) => JSON.stringify(parts);

function keep<V>(map: Map<string, V>, id: string, value: V, limit: number) {
  map.delete(id);
  map.set(id, value);
  while (map.size > limit) map.delete(map.keys().next().value as string);
}

export async function fullTree(
  provider: string,
  repo: string,
  sha: string,
  load: (repo: string, sha: string) => Promise<Entry[] | null>,
): Promise<Entry[] | null> {
  const id = key(provider, repo, sha);
  if (trees.has(id)) return trees.get(id)!;
  const active = treeJobs.get(id);
  if (active) return active;
  const gen = generation;
  const job = load(repo, sha)
    .then((rows) => {
      if (gen === generation) keep(trees, id, rows, TREE_LIMIT);
      return rows;
    })
    .finally(() => {
      if (treeJobs.get(id) === job) treeJobs.delete(id);
    });
  treeJobs.set(id, job);
  return job;
}

export function historyOf(provider: string, repo: string, branch: string) {
  const rows = histories.get(key(provider, repo, branch));
  return rows ? rows.map((row) => ({ ...row })) : undefined;
}

export function rememberHistory(
  provider: string,
  repo: string,
  branch: string,
  rows: Revision[],
) {
  keep(
    histories,
    key(provider, repo, branch),
    rows.map((row) => ({ ...row })),
    LIST_LIMIT,
  );
}

// Quietly loads the first page right after Files opens, never twice.
export async function warmHistory(
  provider: string,
  repo: string,
  branch: string,
  load: () => Promise<Revision[]>,
) {
  if (historyOf(provider, repo, branch)) return;
  try {
    rememberHistory(provider, repo, branch, await load());
  } catch {
    /* the History page reports its own error */
  }
}

export function branchMemory(provider: string, repo: string) {
  const rows = branchLists.get(key(provider, repo));
  return rows ? rows.map((row) => ({ ...row })) : undefined;
}

export function rememberBranches(provider: string, repo: string, rows: BranchInfo[]) {
  keep(
    branchLists,
    key(provider, repo),
    rows.map((row) => ({ ...row })),
    LIST_LIMIT,
  );
}

export function resetTreeCache() {
  generation++;
  trees.clear();
  treeJobs.clear();
  histories.clear();
  branchLists.clear();
}
