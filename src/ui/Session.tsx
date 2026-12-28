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
                  state.explorer.current.close();
                  state.forget();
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
                  state.forget();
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
          <strong>Open a repository</strong>
          <p>
            Connect with a token, then pick a repository and branch. Click
            folders to go in and files to read, edit or preview them.
          </p>
          <strong>Change it now, or together later</strong>
          <p>
            Edits, renames and deletions can be committed right away. Or add
            them to Changes with your uploads and send everything as one commit.
            Uploads land in the folder you are looking at. You can also paste a
            screenshot or a copied file. If you leave the commit message empty,
            GitLift writes one you can edit before sending.
          </p>
          <strong>What leaves this browser</strong>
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
