export type ChangeSet = {
  expectedHead: string | null;
  message: string;
  upserts: { path: string; base64: Blob; file?: Blob; mode?: string }[];
  deletions: string[];
};
export function splitMessage(message: string) {
  const at = message.indexOf("\n");
  return at < 0
    ? { title: message, description: "" }
    : {
        title: message.slice(0, at),
        description: message.slice(at + 1).replace(/^\n/, ""),
      };
}
export function joinMessage(title: string, description: string) {
  return description ? title + "\n\n" + description : title;
}
export function githubPayload(
  repo: string,
  branch: string,
  changes: ChangeSet,
) {
  if (!changes.expectedHead)
    throw Error("An existing branch is needed for this commit.");
  const { title, description } = splitMessage(changes.message.trim());
  return {
    query:
      "mutation Push($input:CreateCommitOnBranchInput!){createCommitOnBranch(input:$input){commit{url oid}}}",
    variables: {
      input: {
        branch: {
          repositoryNameWithOwner: repo,
          branchName: branch,
        },
        expectedHeadOid: changes.expectedHead,
        message: { headline: title.trim(), body: description },
        fileChanges: {
          additions: changes.upserts.map(({ path, base64 }) => ({
            path,
            contents: base64,
          })),
          deletions: changes.deletions.map((path) => ({ path })),
        },
      },
    },
  };
}
export function gitlabPayload(
  branch: string,
  changes: ChangeSet,
  revisions: ReadonlyMap<string, string>,
) {
  return {
    branch,
    commit_message: changes.message.trim(),
    actions: [
      ...changes.upserts.map(({ path, base64 }) => ({
        action: revisions.has(path) ? "update" : "create",
        file_path: path,
        last_commit_id: revisions.get(path),
        encoding: "base64",
        content: base64,
      })),
      ...changes.deletions.map((path) => {
        const id = revisions.get(path);
        if (!id)
          throw Error(`Cannot verify ${path}. Review your changes again.`);
        return { action: "delete", file_path: path, last_commit_id: id };
      }),
    ],
  };
}
