import { expect, it } from "vitest";
import { allowed, inspect } from "./validate";
import { filterItems } from "./ignore";
import { contents, payload } from "./encode";
import { empty, restore, validateDraft } from "./draft";
import { githubPayload, gitlabPayload, joinMessage, splitMessage } from "./commit";
const file = (path: string, text = "hello") => ({
  path,
  file: new Blob([text]),
});
it.each([
  "",
  "./x",
  "a/../x",
  "x//y",
  "x/.Git/HEAD",
  ".env.local",
  "f/.env",
  "node_modules/a",
  "a/secret.pem",
  "id_ed25519",
  "x\\y",
  "a\u202eb",
  "a\n",
  "x/thing.",
  "/absolute",
])("blocks private or ambiguous path %j", (path) =>
  expect(allowed(path)).toBe(false),
);
it("allows safe Unicode paths", () => expect(allowed("docs/例.md")).toBe(true));
it("applies root and nested ignore rules without overriding safety", async () => {
  const rows = [
    file(".gitignore", "*.log\n!.env"),
    file("src/.gitignore", "*.js\n!ok.js"),
    file("a.js"),
    file("src/ok.js"),
    file("src/test.js"),
    file("src/a.log"),
    file(".env"),
  ];
  expect(await filterItems(rows)).toEqual(rows.slice(0, 4));
});
it("encodes 3 MiB + 1 byte without padding inside the stream", async () => {
  const raw = Buffer.alloc(3 * 1024 * 1024 + 1, 255);
  raw[raw.length - 1] = 5;
  const steps: number[] = [];
  const [encoded, zero] = await contents(
    [{ path: "a", file: new Blob([raw]) }, file("b", "")],
    (n) => steps.push(n),
  );
  expect(await encoded.text()).toBe(raw.toString("base64"));
  expect(zero.size).toBe(0);
  expect(steps).toEqual([raw.length - 1, raw.length]);
});
it("serializes blobs as base64 fields and escapes filenames", async () => {
  const blob = payload({
    list: [{ path: '"\n', data: new Blob(["YQ=="]), unused: undefined }],
    flag: false,
  });
  expect(blob.type).toBe("application/json");
  expect(JSON.parse(await blob.text())).toEqual({
    list: [{ path: '"\n', data: "YQ==" }],
    flag: false,
  });
});
it("rejects credentials across scan boundaries and in messages", async () => {
  const sample = "ghp_" + "z".repeat(36);
  await expect(
    inspect({ ...empty, items: [file("doc", "x".repeat(1048570) + sample)] }),
  ).rejects.toThrow("credential");
  await expect(inspect({ ...empty, message: sample })).rejects.toThrow(
    "credential",
  );
  await expect(
    inspect({ ...empty, items: [file("src/.env")] }),
  ).rejects.toThrow("private");
  await inspect({ ...empty, items: [file("safe")] });
});
it.each([
  ["a", "a"],
  ["A", "a"],
  ["café", "cafe\u0301"],
  ["src/file", "SRC"],
])("detects %s and %s conflicts", async (a, b) => {
  await expect(
    inspect({ ...empty, items: [file(a), file(b)] }),
  ).rejects.toThrow(/conflict/);
});
const changes = {
  expectedHead: "head",
  message: "Title\nMore",
  upserts: [
    { path: "new", base64: new Blob(["Yg=="]) },
    { path: "edit", base64: new Blob(["YQ=="]) },
  ],
  deletions: ["old"],
};
it("builds a single guarded GraphQL mutation for additions and deletions", async () => {
  const input = JSON.parse(
    await payload(githubPayload("owner/project", "main", changes)).text(),
  ).variables.input;
  expect(input).toEqual({
    branch: {
      repositoryNameWithOwner: "owner/project",
      branchName: "main",
    },
    expectedHeadOid: "head",
    message: { headline: "Title", body: "More" },
    fileChanges: {
      additions: [
        { path: "new", contents: "Yg==" },
        { path: "edit", contents: "YQ==" },
      ],
      deletions: [{ path: "old" }],
    },
  });
});
it.each([
  ["Title", ""],
  ["Title", "First\n\nSecond"],
  ["Title", "\nStarts with a blank line"],
  ["", "Only a description"],
])("keeps title %j and description %j apart while typing", (title, description) =>
  expect(splitMessage(joinMessage(title, description))).toEqual({ title, description }),
);
it("sends the description as the commit body without the blank separator", () => {
  const message = joinMessage("Title", "One\n\nTwo");
  expect(
    githubPayload("owner/project", "main", { ...changes, message }).variables.input.message,
  ).toEqual({ headline: "Title", body: "One\n\nTwo" });
  expect(gitlabPayload("main", { ...changes, message, deletions: [] }, new Map()).commit_message).toBe(
    "Title\n\nOne\n\nTwo",
  );
});
it("sends only GitHub's branch name input, never a ref", () => {
  const input = githubPayload("owner/project", "main", changes).variables.input;
  expect(input.branch).toEqual({
    repositoryNameWithOwner: "owner/project",
    branchName: "main",
  });
  expect(Object.keys(input.branch).sort()).toEqual([
    "branchName",
    "repositoryNameWithOwner",
  ]);
});
it("builds one GitLab action list with individual guards", () => {
  const revisions = new Map([
    ["edit", "a"],
    ["old", "b"],
  ]);
  expect(gitlabPayload("main", changes, revisions).actions).toMatchObject([
    { action: "create", file_path: "new" },
    { action: "update", last_commit_id: "a" },
    { action: "delete", last_commit_id: "b" },
  ]);
  expect(() => gitlabPayload("main", changes, new Map())).toThrow("verify");
});
it("keeps legacy IndexedDB blob and mirror drafts and strips unrecognized fields", () => {
  const d = {
    ...empty,
    mirror: { repo: "group/repo", branch: "main" },
    items: [file("note")],
  };
  expect(validateDraft({ ...d, token: "ignored" })).toEqual(d);
  expect(() =>
    validateDraft({ ...d, items: [{ path: "note", file: "oops" }] }),
  ).toThrow();
});
it("validates imported JSON and decodes safe backups", async () => {
  const load = (data: unknown) =>
    restore(
      new Blob([
        JSON.stringify({
          ...empty,
          items: [{ path: "readme", data: "YQ==" }],
          ...Object(data),
        }),
      ]),
    );
  expect(await (await load({})).items[0].file.text()).toBe("a");
  for (const value of [
    { provider: "other" },
    { message: null },
    { items: [{ path: "../x", data: "" }] },
    { items: [{ path: "x", data: "!" }] },
    { provider: "GitLab", mirror: { repo: "x", branch: "main" } },
  ])
    await expect(load(value)).rejects.toThrow();
});
