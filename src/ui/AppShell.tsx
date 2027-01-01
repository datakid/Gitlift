import { useEffect, useEffectEvent } from "react";
import { LoaderCircle, X } from "lucide-react";
import type { Item } from "../core/draft";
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
    error,
  } = state;
  const place = (items: Item[]) => {
    const { folder: dir, base } = state.explorer.current;
    return items.map((i) => {
      const path = dir ? dir + "/" + i.path : i.path;
      return { ...i, path, base: base(path) };
    });
  };
  const paste = useEffectEvent((e: ClipboardEvent) => {
    const files = Array.from(e.clipboardData?.files || []);
    if (!files.length || modal || busy || !ready) return;
    if ((e.target as Element).closest?.("input,textarea,[contenteditable=true]")) return;
    e.preventDefault();
    if (!state.canLeaveEditor()) return;
    const stamp = new Date().toISOString().slice(0, 19).replace("T", "-").replace(/:/g, "");
    const items = files.map((file, i) => ({
      path: file.name === "image.png" ? `screenshot-${stamp}${i ? "-" + (i + 1) : ""}.png` : file.name,
      file,
    }));
    run("Checking files", () => add(place(items)));
  });
  useEffect(() => {
    const handle = (e: ClipboardEvent) => paste(e);
    window.addEventListener("paste", handle);
    return () => window.removeEventListener("paste", handle);
  }, []);

  return (
    <>
      <div
        className="app"
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          if (!modal && !busy) hover(true);
        }}
        onDragLeave={(e) => {
          if (!e.relatedTarget) hover(false);
        }}
        onDrop={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          hover(false);
          if (!modal && state.canLeaveEditor())
            run("Reading files", async () =>
              add(place(await dropped(e.dataTransfer))),
            );
        }}
      >
        <div className="frame" inert={!ready || !!busy}>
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
              run("Checking files", () => add(place(incoming)));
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
            {busy && (
              <div className="working" role="status">
                <LoaderCircle className="animate-spin" /> <span>{busy}…</span>
                <button type="button" className="outlineBtn" onClick={state.stop}>Stop</button>
              </div>
            )}
            {error && <p className="error">{error}</p>}
          </div>
        </dialog>
        <Toasts state={state} />{" "}
      </div>
    </>
  );
}
