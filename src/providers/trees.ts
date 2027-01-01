import { stoppable } from "../core/net";
import type { BranchInfo, Entry, Repo, Revision } from "./types";

const trees = new Map<string, Entry[] | null>();
const treeJobs = new Map<string, Promise<Entry[] | null>>();
const histories = new Map<string, Revision[]>();
const branchLists = new Map<string, BranchInfo[]>();
const repoLists = new Map<string, Repo[]>();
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
  if (active) return stoppable(active);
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

export function mergeHistory(cached: Revision[] | undefined, fresh: Revision[]) {
  const last = fresh[fresh.length - 1]?.sha;
  const at = cached?.findIndex((row) => row.sha === last) ?? -1;
  if (fresh.length < 30 || at < 0) return fresh;
  const seen = new Set(fresh.map((row) => row.sha));
  return [...fresh, ...cached!.slice(at + 1).filter((row) => !seen.has(row.sha))];
}

export async function refreshHistory(
  provider: string,
  repo: string,
  branch: string,
  load: () => Promise<Revision[]>,
) {
  const gen = generation;
  const fresh = await load();
  const rows = mergeHistory(historyOf(provider, repo, branch), fresh);
  if (gen === generation) rememberHistory(provider, repo, branch, rows);
  return { rows, full: fresh.length === 30 };
}

export async function warmHistory(
  provider: string,
  repo: string,
  branch: string,
  load: () => Promise<Revision[]>,
) {
  if (historyOf(provider, repo, branch)) return;
  await refreshHistory(provider, repo, branch, load).catch(() => undefined);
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

export const repoMemory = (provider: string) => repoLists.get(provider);

export async function loadRepos(provider: string, load: () => Promise<Repo[]>) {
  const gen = generation;
  const rows = await load();
  if (gen === generation) repoLists.set(provider, rows);
  return rows;
}

export function resetTreeCache() {
  generation++;
  trees.clear();
  treeJobs.clear();
  histories.clear();
  branchLists.clear();
  repoLists.clear();
}
