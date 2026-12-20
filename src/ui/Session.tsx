import { Download, Trash2 } from "lucide-react";
import { empty, restore } from "../core/draft";
import type { WorkspaceState } from "../state/useWorkspace";
export function Session({ state }: { state: WorkspaceState }) {
  const {
    modal,
    exportDraft,
    update,
    log,
    login,
    open,
    confirmAction,
    setFilter,
    choose,
    notify,
    json,
    run,
    setRepos,
    setBranches,
  } = state;

  return (
    <>
      <input
        hidden
        type="file"
        accept=".json"
        ref={json}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f)
            run("Restoring", async () => {
              const data = await restore(f).catch(() => {
                throw Error(
                  "Invalid backup. Choose an unmodified GitLift session JSON file.",
                );
              });
              confirmAction(
                "Restore session",
                "Replace the current local draft and disconnect accounts? To recover it, export the current draft first.",
                () => {
                  setRepos([]);
                  setBranches([]);
                  setFilter("");
                  update(data);
                  choose(data.provider);
                  login({});
                  notify("Draft restored. Reconnect before pushing.");
                },
              );
            });
        }}
      />
      {modal === "Local storage" && (
        <>
          <p>
            Drafts, local push history and up to 32 small remote text files are saved in this browser using IndexedDB. Reset clears the local cache too.
            Storage can be cleared or evicted. Use Session → Export JSON for an
            unencrypted backup of your files and settings, never your token.
          </p>
          <button className="outlineBtn" onClick={exportDraft}>
            <Download />
            Export draft
          </button>
          <button
            onClick={() => {
              confirmAction(
                "Reset workspace",
                "Erase the local draft and history and disconnect accounts? Only a previously exported draft can be restored. Remote commits stay intact.",
                () => {
                  setRepos([]);
                  setBranches([]);
                  void import('../providers/blob').then(m=>m.resetCache()).catch(()=>notify('Cache could not be cleared. Check browser storage.'));
                  update(empty);
                  log([]);
                  login({});
                },
              );
            }}
          >
            <Trash2 />
            Reset workspace
          </button>
        </>
      )}
      {modal === "Help & privacy" && (
        <>
          <strong>1. Add your files</strong>
          <p>
            Drop files or folders. Folder names are kept. Click a file to edit
            its destination path. Matching paths replace earlier entries.
          </p>
          <strong>2. Choose a destination</strong>
          <p>
            Connect with a token and select a repository and branch. Write a
            short summary, then choose Review &amp; push to review before
            sending. Select Both for GitHub and GitLab, or All 3 to include Codeberg.
          </p>
          <strong>3. Check before pushing</strong>
          <p>
            No app server or analytics. Drafts stay in this browser. Only your
            selected provider receives API requests. Files are sent after
            confirmation. Provider size and rate limits apply.
          </p>
          <p>
            We skip .git, node_modules, .env files and common key files, and
            apply included .gitignore rules to incoming folders. Check for
            secrets yourself.
          </p>
          <button className="outlineBtn" onClick={() => open("Local storage")}>
            Storage & backups
          </button>
        </>
      )}
    </>
  );
}
