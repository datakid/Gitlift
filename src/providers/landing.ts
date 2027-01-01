import { empty } from "../core/draft";
import { splitMessage } from "../core/commit";
import { hash } from "../core/hash";
import { Interrupted, pause, stopSignal } from "../core/net";
import { ProviderError } from "./http";
import { moved, reviewAt } from "./shared";
import type { GitProvider, Pitch } from "./types";

export type Sent = {
  expectedHead: string | null;
  message: string;
  upserts: { path: string; file?: Blob }[];
  deletions: string[];
};
export type Arrived = { url: string; sha: string };

/** The write may have reached the provider even though no clear answer came back. */
export function uncertain(e: unknown) {
  return e instanceof Interrupted ? e.sent : e instanceof ProviderError && e.status >= 500;
}
export function alreadyExists(e: unknown) {
  return e instanceof ProviderError && /already exists/i.test(e.detail || "");
}
const wasStopped = (e: unknown) => e instanceof Interrupted && e.stopped;

async function holds(api: GitProvider, repo: string, branch: string, sha: string, c: Sent) {
  const paths = [...c.upserts.map((u) => u.path), ...c.deletions];
  const draft = { ...empty, repo, branch, items: paths.map((path) => ({ path, file: new Blob() })) };
  try {
    const at = await reviewAt(api, draft, (entry, commit) => api.child(entry, commit), sha);
    if (c.deletions.some((path) => at.existing.has(path))) return false;
    for (const { path, file } of c.upserts) {
      if (!at.existing.has(path)) return false;
      if (file && (await hash(file)) !== at.blobs.get(path)) return false;
    }
    return true;
  } catch (e) {
    if (e instanceof Interrupted || e instanceof ProviderError) throw e;
    return false;
  }
}

/** Finds our commit on the branch: same parent, same title and the same file contents. */
export async function landed(
  api: GitProvider,
  repo: string,
  branch: string,
  c: Sent,
): Promise<Arrived | "changed" | undefined> {
  if ((await api.head(repo, branch)) === c.expectedHead) return undefined;
  // GitLab shortens long titles, so compare the start.
  const title = splitMessage(c.message.trim()).title.trim().slice(0, 60);
  for (const row of await api.commits(repo, branch, 1)) {
    if (c.expectedHead && !row.parents.includes(c.expectedHead)) continue;
    if (!row.title.trim().startsWith(title)) continue;
    if (await holds(api, repo, branch, row.sha, c)) return { url: row.url, sha: row.sha };
  }
  return "changed";
}

async function settle(
  api: GitProvider,
  repo: string,
  branch: string,
  c: Sent,
  progress?: (text: string) => void,
): Promise<Arrived> {
  progress?.("checking whether it arrived");
  try {
    // A host can finish the commit a moment after the connection drops, so look more than once.
    for (const ms of [0, 1500, 4000]) {
      await pause(ms, stopSignal());
      const found = await landed(api, repo, branch, c);
      if (found === "changed") throw Error(moved);
      if (found) return found;
    }
  } catch (e) {
    if (e instanceof Interrupted || e instanceof ProviderError)
      throw new Interrupted(true, wasStopped(e));
    throw e;
  }
  throw new Interrupted(false, false, "The commit did not arrive. Your changes are still here, so you can push again.");
}

/** Never repeats a commit whose reply was lost. It looks for it on the branch instead. */
export function confirmed(api: GitProvider): GitProvider {
  const commit = api.commit;
  api.commit = async (repo, branch, c, existing, progress) => {
    try {
      return await commit(repo, branch, c, existing, progress);
    } catch (e) {
      if (!uncertain(e) || wasStopped(e)) throw e;
      return settle(api, repo, branch, c, progress);
    }
  };
  return api;
}

/** Opens a pull request, or returns the one an interrupted attempt already opened. */
export async function openRequest(
  api: GitProvider,
  repo: string,
  target: string,
  pitch: Pitch,
  lookFirst = false,
) {
  const find = async () =>
    (await api.proposals(repo)).find((p) => p.source === pitch.source && p.target === target)?.url;
  if (lookFirst) {
    const url = await find();
    if (url) return url;
  }
  try {
    return await api.openProposal(repo, target, pitch);
  } catch (e) {
    if (wasStopped(e) || (!uncertain(e) && !alreadyExists(e))) throw e;
    const url = await find();
    if (url) return url;
    throw e;
  }
}

/** Creates the review branch. With `resume`, continues on one an earlier attempt created. */
export async function openBranch(
  api: GitProvider,
  repo: string,
  source: string,
  from: string,
  c: Sent,
  resume: boolean,
): Promise<Arrived | undefined> {
  try {
    await api.createBranch(repo, source, from);
    return undefined;
  } catch (e) {
    const taken = alreadyExists(e);
    if (taken && !resume) throw Error(`${source} already exists. Choose another branch name.`);
    if (wasStopped(e) || (!taken && !uncertain(e))) throw e;
    const at = await api.head(repo, source).catch((missing: unknown) => {
      throw missing instanceof ProviderError && missing.status === 404 ? e : missing;
    });
    if (at === from) return undefined;
    const found = await landed(api, repo, source, c);
    if (!found || found === "changed")
      throw Error(`${source} has other commits on it. Choose another branch name.`);
    return found;
  }
}
