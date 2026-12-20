import {lazy,Suspense} from 'react';
import { LoaderCircle, X } from "lucide-react";
import { allowed } from "../core/validate";
import { dropped } from "./files";
import { Header } from "./Header";
import { Workspace } from "./Workspace";
import { Accounts } from "./Accounts";
import { CommandPalette } from "./CommandPalette";
import { ReviewDialog } from "./ReviewDialog";
import { HistoryDialog } from "./HistoryDialog";
import { ConfirmDialog } from "./ConfirmDialog";
import { Session } from "./Session";
import { Toasts } from "./Toasts";

import type { WorkspaceState } from "../state/useWorkspace";
const Editor=lazy(()=>import('./Editor'));
export function AppShell({ state }: { state: WorkspaceState }) {
  const {
    modal,
    busy,
    hover,
    run,
    add,
    ready,
    file,
    folder,
    dialog,
    open,
    selected,
    path,
    rename,
    preview,
    d,
    patch,
    error,
  } = state;

  return (
    <>
      <div
        className="app"
        onDragOver={(e) => {
          e.preventDefault();
          if (!modal && !busy) hover(true);
        }}
        onDragLeave={(e) => {
          if (!e.relatedTarget) hover(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          hover(false);
          if (!modal)
            run("Reading files", async () =>
              add(await dropped(e.dataTransfer)),
            );
        }}
      >
        <div inert={!ready || !!busy}>
          <Header state={state} />
          <Workspace state={state} />{" "}
        </div>
        {[file, folder].map((ref, i) => (
          <input
            key={i}
            hidden
            ref={ref}
            type="file"
            multiple
            {...(i ? { webkitdirectory: "" } : {})}
            onChange={(e) => {
              const incoming = Array.from(e.target.files || [], (f) => ({
                path: f.webkitRelativePath || f.name,
                file: f,
              }));
              run("Checking files", () => add(incoming));
              e.target.value = "";
            }}
          />
        ))}
        <dialog
          ref={dialog}
          onCancel={(e) => {
            e.preventDefault();
            if (!busy) open();
          }}
          onClick={(e) => {
            if (e.target === dialog.current && !busy) open();
          }}
        >
          <div className="dialogBody">
            <div className="bar">
              <h2>{modal}</h2>
              <button
                aria-label="Close"
                disabled={!!busy}
                onClick={() => open()}
              >
                <X />
              </button>
            </div>
            <Accounts state={state} />
            <CommandPalette state={state} />
            <ReviewDialog state={state} />
            <HistoryDialog state={state} />
            <ConfirmDialog state={state} />
            <Session state={state} />{" "}
            {modal === "File details" && selected && (
              <>
                <label>
                  Repository path
                  <input
                    value={path}
                    onChange={(e) => rename(e.target.value)}
                  />
                </label>
                <Suspense fallback={<pre>{preview}</pre>}><Editor file={selected.file} save={file=>{
                  if(!allowed(path)||d.items.some(i=>i!==selected&&i.path===path))return state.warn('Choose a unique safe path.');
                  patch({items:d.items.map(i=>i===selected?{...i,path,file}:i)});open();
                }}/></Suspense>
                <button
                  className="primary"
                  disabled={
                    !allowed(path) ||
                    d.items.some((i) => i !== selected && i.path === path)
                  }
                  onClick={() => {
                    patch({
                      items: d.items.map((i) =>
                        i === selected ? { ...i, path } : i,
                      ),
                    });
                    open();
                  }}
                >
                  Save path only
                </button>
              </>
            )}
            {busy && (
              <p>
                <LoaderCircle className="animate-spin" /> {busy}…
              </p>
            )}
            {error && <p className="error">{error}</p>}
          </div>
        </dialog>
        <Toasts state={state} />{" "}
      </div>
    </>
  );
}
