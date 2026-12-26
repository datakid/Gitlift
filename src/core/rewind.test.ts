import { expect, it, vi } from "vitest";
import { bringBack, rewindLoader, stageBack, timeline } from "./rewind";
import { getProvider } from "../providers";
import { hash } from "./hash";
vi.mock("idb-keyval", () => ({ get: async () => undefined, update: async () => undefined }));
const f = (path: string, sha: string, mode = "100644") => ({ path, sha, mode });

it("restores an edited file and nothing else", () => {
  const plan = bringBack([f("a.txt", "new")], [f("a.txt", "old")], { kind: "file", path: "a.txt" });
  expect(plan.restore.map((e) => [e.path, e.sha])).toEqual([["a.txt", "old"]]);
  expect(plan.remove).toEqual([]);
  expect(plan.skipped).toBe(0);
});
it("restores a file deleted since", () => {
  const plan = bringBack([], [f("a.txt", "old")], { kind: "all" });
  expect(plan.restore.map((e) => e.path)).toEqual(["a.txt"]);
  expect(plan.remove).toEqual([]);
});
it("removes a file added since for a folder or everything, never for one file", () => {
  expect(bringBack([f("a.txt", "x"), f("b.txt", "y")], [f("a.txt", "x")], { kind: "all" })).toEqual({
    restore: [],
    remove: ["b.txt"],
    skipped: 0,
  });
  expect(bringBack([f("a.txt", "x")], [], { kind: "file", path: "a.txt" })).toEqual({
    restore: [],
    remove: [],
    skipped: 0,
  });
});
it("leaves unchanged files alone", () => {
  const same = [f("a.txt", "x"), f("dir/b.txt", "y", "100755")];
  expect(bringBack(same, same.map((e) => ({ ...e })), { kind: "all" })).toEqual({
    restore: [],
    remove: [],
    skipped: 0,
  });
});
it("matches a nested folder exactly and ignores its neighbours", () => {
  const now = [f("src/a.txt", "a2"), f("src/deep/b.txt", "b2"), f("src/deep/new.txt", "n"), f("srcx/c.txt", "c"), f("other.txt", "o")];
  const then = [f("src/a.txt", "a1"), f("src/deep/b.txt", "b2"), f("src/deep/old.txt", "old"), f("srcx/c.txt", "c0"), f("other.txt", "o0")];
  const plan = bringBack(now, then, { kind: "folder", path: "src" });
  expect(plan.restore.map((e) => e.path)).toEqual(["src/a.txt", "src/deep/old.txt"]);
  expect(plan.remove).toEqual(["src/deep/new.txt"]);
});
it("skips protected paths and says how many", () => {
  const plan = bringBack([], [f(".env", "e"), f("docs/a.txt", "old"), f("keys/id_rsa", "k")], { kind: "all" });
  expect(plan.restore.map((e) => e.path)).toEqual(["docs/a.txt"]);
  expect(plan.skipped).toBe(2);
});
it("does not bring back symlinks or folders, and does not delete them", () => {
  const then = [f("dir", "t", "040000"), f("dir/a.txt", "old"), f("link", "l", "120000")];
  const now = [f("dir", "t2", "040000"), f("dir/a.txt", "old"), f("link", "l2", "120000")];
  const plan = bringBack(now, then, { kind: "all" });
  expect(plan.restore).toEqual([]);
  expect(plan.remove).toEqual([]);
  expect(plan.skipped).toBe(1);
});
it("refuses more than 200 changes at once", () => {
  const many = Array.from({ length: 201 }, (_, i) => f(`f${i}.txt`, "old"));
  expect(() => bringBack([], many, { kind: "all" })).toThrow("more than 200");
  expect(bringBack([], many.slice(0, 200), { kind: "all" }).restore).toHaveLength(200);
});
it("stops when the draft already touches an affected path", () => {
  expect(() =>
    bringBack([f("a.txt", "new")], [f("a.txt", "old")], { kind: "all" }, new Set(["a.txt"])),
  ).toThrow("already touches a.txt");
});
it("loads only the final tree when moving quickly over ten commits", async () => {
  vi.useFakeTimers();
  try {
    const load = vi.fn(async (sha: string) => [f(sha, sha)]);
    const seen: string[] = [];
    const loader = rewindLoader(load);
    for (let i = 1; i <= 10; i++) loader.move("c" + i, (tree) => seen.push(tree ? tree[0].sha : "none"));
    await vi.advanceTimersByTimeAsync(150);
    expect(load).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledWith("c10");
    expect(seen).toEqual(["c10"]);
  } finally {
    vi.useRealTimers();
  }
});
it("revisiting a commit makes no request", async () => {
  vi.useFakeTimers();
  try {
    const load = vi.fn(async (sha: string) => [f(sha, sha)]);
    const loader = rewindLoader(load);
    loader.move("a", () => {});
    await vi.advanceTimersByTimeAsync(150);
    loader.move("b", () => {});
    await vi.advanceTimersByTimeAsync(150);
    let seen = "";
    loader.move("a", (tree) => (seen = tree ? tree[0].sha : "none"));
    expect(seen).toBe("a");
    await vi.advanceTimersByTimeAsync(150);
    expect(load).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});
it("refuses when a file and a folder have swapped places", () => {
  expect(() => bringBack([f("a", "x")], [f("a/b", "y")], { kind: "all" })).toThrow("a is a file now");
  expect(() =>
    bringBack([f("a", "t", "040000"), f("a/b", "y")], [f("a", "x")], { kind: "all" }),
  ).toThrow("a is a folder now");
});
it("ignores a change of mode only", () => {
  expect(bringBack([f("a", "x", "100755")], [f("a", "x")], { kind: "all" }).restore).toEqual([]);
});
it("does not keep a failed load", async () => {
  vi.useFakeTimers();
  try {
    const load = vi.fn().mockRejectedValueOnce(Error("offline")).mockResolvedValue([f("a", "a")]);
    const loader = rewindLoader(load);
    const seen: string[] = [];
    loader.move("c", () => seen.push("tree"), () => seen.push("failed"));
    await vi.advanceTimersByTimeAsync(150);
    loader.move("c", () => seen.push("tree"));
    await vi.advanceTimersByTimeAsync(150);
    expect(seen).toEqual(["failed", "tree"]);
  } finally {
    vi.useRealTimers();
  }
});
it("starts the timeline at the loaded head", () => {
  const rows = ["c", "b", "a"].map((sha) => ({ sha, parents: [], title: sha, author: "", date: "", url: "" }));
  expect(timeline(rows, "b").map((row) => row.sha)).toEqual(["b", "a"]);
  expect(timeline(rows, "z").map((row) => row.sha)).toEqual(["z", "c", "b", "a"]);
});
it("brings back a folder as one Undo step and sends no write", async () => {
  const contents = ["one\n", "#!/bin/sh\n"];
  const [one, two] = await Promise.all(contents.map((text) => hash(new Blob([text]))));
  const methods: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    methods.push(init.method!);
    const text = url.endsWith(one) ? contents[0] : contents[1];
    return new Response(JSON.stringify({ content: btoa(text), size: text.length, encoding: "base64" }));
  });
  try {
    const now = [f("src/a", "later"), f("src/new", "n")];
    const then = [f("src/a", one), f("src/run.sh", two, "100755")];
    const api = getProvider("GitHub", "");
    const stage = vi.fn();
    await stageBack({
      items: [],
      plan: bringBack(now, then, { kind: "folder", path: "src" }),
      now,
      read: (sha) => api.readBlob("team/demo", sha),
      stage,
    });
    expect(stage).toHaveBeenCalledTimes(1);
    expect(stage.mock.calls[0][0]).toMatchObject([
      { path: "src/a", base: "later" },
      { path: "src/run.sh", mode: "100755" },
      { path: "src/new", base: "n", remove: true },
    ]);
    expect(methods).toEqual(["GET", "GET"]);
  } finally {
    vi.unstubAllGlobals();
  }
});
