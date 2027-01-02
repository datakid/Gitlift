import { expect, it } from "vitest";
import { contents } from "../core/encode";
import { hash } from "../core/hash";
import { plan } from "../core/plan";
import { bringBack, stageBack } from "../core/rewind";
import { empty, type Draft, type Item } from "../core/draft";
import { getProvider } from "../providers";
import { http, ProviderError } from "../providers/http";

const token = process.env.LIVE_TOKEN || "";
const repo = process.env.LIVE_REPO || "";
const run = process.env.LIVE_RUN || "";
const branch = `gitlift-ci/${run || "missing-run"}`;
const api = getProvider("GitHub", token);

const file = (path: string, content: string): Item => ({
  path,
  file: new Blob([content]),
});

const folder = (i: number) =>
  "ci-lift/f" + String(i % 40).padStart(2, "0");
const base = Array.from({ length: 134 }, (_, i) =>
  file(`${folder(i)}/f${i}.txt`, `version 1 of ${i}\n`),
);
const edits = base.slice(0, 120).map(({ path }, i) =>
  file(path, `version 2 of ${i}\n`),
);
const added = Array.from({ length: 60 }, (_, i) =>
  file(`ci-lift/new/n${i}.txt`, `new file ${i}\n`),
);
const removed: Item[] = base.slice(120).map(({ path }) => ({
  path,
  file: new Blob(),
  remove: true,
}));
const batch = [
  ...Array.from({ length: 401 }, (_, i) =>
    file(`ci-lift/batch/b${i}.txt`, `batch file ${i}\n`),
  ),
  ...Array.from({ length: 30 }, (_, i): Item => ({
    path: `ci-lift/batch/bin${i}.bin`,
    file: new Blob([new Uint8Array([0, 255, 254, i])]),
  })),
];

async function lift(items: Item[], message: string, target = branch) {
  const draft: Draft = {
    ...empty,
    provider: "GitHub",
    repo,
    branch: target,
    message,
    items,
  };
  const ready = await plan(draft, api);
  expect(ready.rows.filter((row) => row.conflict)).toEqual([]);
  expect(ready.changes.length).toBe(items.length);
  const data = await contents(ready.upserts);
  return api.commit(
    repo,
    target,
    {
      expectedHead: ready.sha,
      message,
      upserts: ready.upserts.map(({ path, from, file }, i) => ({
        path,
        base64: data[i],
        file,
        mode: ready.modes?.get(from || path),
      })),
      deletions: ready.deletions,
    },
    ready.existing,
  );
}

async function treeOf(sha: string) {
  const rows = await api.all(repo, sha);
  if (!rows) throw Error("GitHub returned a truncated tree; verify on the branch.");
  return new Map(rows.map((entry) => [entry.path, entry]));
}

async function oneCommitOn(sha: string, parent: string, target = branch) {
  expect(await api.head(repo, target)).toBe(sha);
  const [latest] = await api.commits(repo, target, 1);
  expect(latest.sha).toBe(sha);
  expect(latest.parents).toEqual([parent]);
}

it("lifts 194 changes as one commit, then 431 text and binary files, verified by blob SHA", async () => {
  if (!token || !repo || !run)
    throw Error("LIVE_TOKEN, LIVE_REPO and LIVE_RUN must be set by the live workflow.");
  let failure: unknown;
  try {
    const main = await api.head(repo, "main");
    if (!main) throw Error("main has no head to create the temporary branch from.");
    await api.createBranch(repo, branch, main);

    const first = await lift(base, "ci-lift: add 134 small files");
    await oneCommitOn(first.sha, main);
    let tree = await treeOf(first.sha);
    for (const item of base)
      expect(tree.get(item.path)?.sha).toBe(await hash(item.file));

    expect(edits.length + added.length + removed.length).toBe(194);
    const second = await lift(
      [...edits, ...added, ...removed],
      "ci-lift: 194 changes at once",
    );
    await oneCommitOn(second.sha, first.sha);
    tree = await treeOf(second.sha);
    for (const item of [...edits, ...added])
      expect(tree.get(item.path)?.sha).toBe(await hash(item.file));
    for (const item of removed) expect(tree.has(item.path)).toBe(false);

    const third = await lift(batch, "ci-lift: 431 new files at once");
    await oneCommitOn(third.sha, second.sha);
    tree = await treeOf(third.sha);
    for (const item of batch)
      expect(tree.get(item.path)?.sha).toBe(await hash(item.file));
  } catch (e) {
    failure = e;
  }
  try {
    await http("GitHub", token).request(
      "DELETE",
      `/repos/${repo}/git/refs/heads/${branch}`,
    );
  } catch (e) {
    if (!failure)
      failure = new Error(
        `Temporary branch ${branch} was not deleted: ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
  }
  if (failure) throw failure;
});

it("rejects a direct push to protected-check with code protected and an unchanged head", async () => {
  if (!token || !repo || !run)
    throw Error("LIVE_TOKEN, LIVE_REPO and LIVE_RUN must be set by the live workflow.");
  const guarded = "protected-check";
  const before = await api.head(repo, guarded).catch(() => null);
  if (!before)
    throw Error(
      `The ${guarded} branch is missing from ${repo}. Create it with a rule that requires pull requests, then rerun.`,
    );
  const item = {
    path: `ci-lift/protected-${run}.txt`,
    file: new Blob([`protected check ${run}\n`]),
  };
  const [base64] = await contents([item]);
  const failure = await api
    .commit(
      repo,
      guarded,
      {
        expectedHead: before,
        message: `ci-lift: protected check ${run}`,
        upserts: [{ path: item.path, base64, file: item.file }],
        deletions: [],
      },
      new Set(),
    )
    .catch((e: unknown) => e);
  expect(failure).toBeInstanceOf(ProviderError);
  expect((failure as ProviderError).code).toBe("protected");
  expect(await api.head(repo, guarded)).toBe(before);
});

it("brings back an old version as one new commit with the old blob SHA", async () => {
  if (!token || !repo || !run)
    throw Error("LIVE_TOKEN, LIVE_REPO and LIVE_RUN must be set by the live workflow.");
  const temporary = `${branch}-rewind`;
  const path = "ci-lift/rewind.txt";
  const main = await api.head(repo, "main");
  if (!main) throw Error("main has no head to create the temporary branch from.");
  await api.createBranch(repo, temporary, main);
  try {
    const first = await lift([file(path, `old ${run}\n`)], "ci-lift: old version", temporary);
    const second = await lift([file(path, `new ${run}\n`)], "ci-lift: new version", temporary);
    const now = (await api.all(repo, second.sha))!;
    const then = (await api.all(repo, first.sha))!;
    let staged: Item[] = [];
    await stageBack({
      items: [],
      plan: bringBack(now, then, { kind: "file", path }),
      now,
      read: async (sha) => {
        const blob = await http("GitHub", token).request<{ content: string }>("GET", `/repos/${repo}/git/blobs/${sha}`);
        return new Blob([Buffer.from(blob.content, "base64")]);
      },
      stage: (next) => (staged = next),
    });
    const third = await lift(staged, "ci-lift: bring back the old version", temporary);
    await oneCommitOn(third.sha, second.sha, temporary);
    const after = await treeOf(third.sha);
    expect(after.get(path)?.sha).toBe(then.find((entry) => entry.path === path)?.sha);
  } finally {
    await http("GitHub", token).request("DELETE", `/repos/${repo}/git/refs/heads/${temporary}`);
  }
});
