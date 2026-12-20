import type { WorkspaceState } from "../state/useWorkspace";
export function ConfirmDialog({ state }: { state: WorkspaceState }) {
  const { pending, modal, patch, open } = state;

  return (
    <>
      {modal === "Clear draft" && (
        <>
          <p>
            Remove all staged files and the commit message? Your computer and
            remote repository won’t be changed. Restore from an exported session
            or re-add the files.
          </p>
          <button
            className="primary"
            onClick={() => {
              patch({ items: [], message: "" });
              open();
            }}
          >
            Clear draft
          </button>
        </>
      )}
      {pending && (
        <>
          <p>{pending.text}</p>
          <div className="flex gap-3">
            <button onClick={() => open()}>Cancel</button>
            <button
              className="primary"
              onClick={() => {
                open();
                pending.action();
              }}
            >
              {modal}
            </button>
          </div>
        </>
      )}
    </>
  );
}
