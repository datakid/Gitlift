import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { empty } from "../core/draft";
import type { WorkspaceState } from "../state/useWorkspace";
import { getProvider } from "./index";
import { resetCache } from "./blob";
import {
  branchMemory,
  historyOf,
  mergeHistory,
  refreshHistory,
  rememberBranches,
  rememberHistory,
  warmHistory,
} from "./trees";

const repo = "team/demo";
const branch = "main";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const folders = Array.from({ length: 40 }, (_, i) => "d" + i);
const paths = Array.from({ length: 194 }, (_, i) => `${folders[i % 40]}/f${i}`);
const rowsFor = (version: string) => [
  ...folders.map((path) => ({ path, mode: "040000", sha: path + version })),
  ...paths.map((path, i) => ({ path, mode: "100644", sha: i ? path : path + version })),
];
const commit = (sha: string) => ({
  sha,
  html_url: "u",
  parents: [{ sha: "p" }],
  commit: { message: "Title " + sha, author: { name: "A", date: "2026-03-12T14:20:00Z" } },
});
const calls: string[] = [];
let truncated = false;
let branchDetailsFail = false;

beforeEach(() => {
  calls.length = 0;
  truncated = false;
  branchDetailsFail = false;
  vi.stubGlobal("navigator", { platform: "Linux" });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const { pathname, search } = new URL(url);
    calls.push(init.method + " " + pathname + search);
    if (pathname === "/graphql") {
      const body = await (init.body as Blob).text();
      if (body.includes("BranchGate"))
        return json({ data: { repository: { ref: { rules: { nodes: [] } } } } });
      if (branchDetailsFail) return json({ errors: [{ message: "no pull request permission" }] });
      const nodes = Array.from({ length: 100 }, (_, i) => ({ name: "b" + i }));
      return json({ data: { repository: { refs: { pageInfo: { hasNextPage: false }, nodes } } } });
    }
    if (pathname.endsWith("/branches")) return json([{ name: "main" }, { name: "next" }]);
    if (pathname.includes("/branches/")) return json({ commit: { sha: "a" } });
    if (pathname.endsWith("/commits")) return json([commit("a"), commit("b")]);
    const [ref, dir = ""] = decodeURIComponent(pathname.split("/trees/")[1]).split(":");
    const version = ref.slice(0, 1);
    if (search.includes("recursive")) return json({ truncated, tree: truncated ? [] : rowsFor(version) });
    const folder = dir || (ref.startsWith("d") ? ref.slice(0, -1) : "");
    const under = folder ? folder + "/" : "";
    const level = rowsFor(folder ? ref.slice(-1) : version)
      .filter((row) => row.path.startsWith(under) && !row.path.slice(under.length).includes("/"))
      .map((row) => ({ ...row, path: row.path.slice(under.length) }));
    return json({ truncated: false, tree: level });
  });
});
afterEach(async () => {
  await resetCache();
  vi.unstubAllGlobals();
});

const api = () => getProvider("GitHub", "");

it("opens History with no request and refreshes with one", async () => {
  await warmHistory("GitHub", repo, branch, () => api().commits(repo, branch, 1));
  calls.length = 0;
  const { Timeline } = await import("../ui/Timeline");
  const state = { d: { ...empty, repo, branch }, service: api } as unknown as WorkspaceState;
  const html = renderToStaticMarkup(<Timeline state={state} />);
  expect(html).toContain("Title a");
  expect(html).toContain("March");
  expect(calls).toHaveLength(0);
  await refreshHistory("GitHub", repo, branch, () => api().commits(repo, branch, 1));
  expect(calls).toHaveLength(1);
});

it("opens a commit with 2 requests, the next older with 1 and a seen one with 0", async () => {
  const first = await api().compare(repo, "b", "c");
  expect(calls).toHaveLength(2);
  calls.length = 0;
  await api().compare(repo, "a", "b");
  expect(calls).toHaveLength(1);
  calls.length = 0;
  expect(await api().compare(repo, "b", "c")).toEqual(first);
  expect(calls).toHaveLength(0);
});

it("falls back to the walk on a truncated tree and finds the same differences", async () => {
  const full = await api().compare(repo, "a", "b");
  await resetCache();
  truncated = true;
  calls.length = 0;
  const walked = await api().compare(repo, "a", "b");
  expect(calls.some((call) => !call.includes("recursive"))).toBe(true);
  const files = (rows: typeof full) => rows.map((row) => row.path).sort();
  expect(files(walked)).toEqual(files(full));
  expect(files(full)).toEqual(["d0/f0"]);
});

it("reviews 194 files in 40 folders with 2 requests once the tree is loaded", async () => {
  await api().all(repo, "a");
  calls.length = 0;
  const service = api();
  const review = await service.review({
    ...empty,
    repo,
    branch,
    items: paths.map((path) => ({ path, file: new Blob() })),
  });
  await service.gate!(repo, branch);
  expect(review.existing.size).toBe(194);
  expect(calls).toHaveLength(2);
});

it("shows 100 branches with details in 1 request", async () => {
  const page = await api().branchList!(repo);
  expect(page.branches).toHaveLength(100);
  expect(calls).toHaveLength(1);
});

it("still lists branch names when branch details fail", async () => {
  branchDetailsFail = true;
  const page = await api().branchList!(repo);
  expect(page.branches).toEqual([{ name: "main" }, { name: "next" }]);
});

it("empties the tree, history and branch caches on reset", async () => {
  await api().all(repo, "a");
  rememberHistory("GitHub", repo, branch, [
    { sha: "a", parents: [], title: "t", author: "a", date: "", url: "" },
  ]);
  rememberBranches("GitHub", repo, [{ name: "main" }]);
  await resetCache();
  expect(historyOf("GitHub", repo, branch)).toBeUndefined();
  expect(branchMemory("GitHub", repo)).toBeUndefined();
  calls.length = 0;
  await api().all(repo, "a");
  expect(calls).toHaveLength(1);
});

it("does not cache history that arrives after a reset", async () => {
  await refreshHistory("GitHub", repo, branch, async () => {
    await resetCache();
    return [{ sha: "a", parents: [], title: "t", author: "a", date: "", url: "" }];
  });
  expect(historyOf("GitHub", repo, branch)).toBeUndefined();
});

it("keeps older pages when the first page is refreshed", () => {
  const rows = (from: number, count: number) =>
    Array.from({ length: count }, (_, i) => ({
      sha: "c" + (from - i),
      parents: [],
      title: "",
      author: "",
      date: "",
      url: "",
    }));
  const merged = mergeHistory(rows(100, 60), rows(102, 30));
  expect(merged).toHaveLength(62);
  expect(merged[0].sha).toBe("c102");
  expect(merged[61].sha).toBe("c41");
  expect(mergeHistory(rows(100, 60), rows(900, 30))).toHaveLength(30);
});

it("treats a disconnect or a changed token as signed out", async () => {
  const { signedOut } = await import("../state/useAccounts");
  const one = { GitHub: { provider: "GitHub", user: "u", token: "1" } };
  expect(signedOut(one, {})).toBe(true);
  expect(signedOut(one, { GitHub: { ...one.GitHub, token: "2" } })).toBe(true);
  expect(signedOut({}, one)).toBe(false);
  expect(signedOut(one, { ...one })).toBe(false);
});
