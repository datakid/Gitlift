import {
  ChevronDown,
  File,
  FilePlus2,
  Files,
  FolderOpen,
  Plus,
  Search,
  X,
  FolderPlus,
} from "lucide-react";
import { bytes } from "../state/useWorkspace";
import { logo } from "./Icon";
import type { WorkspaceState } from "../state/useWorkspace";
export function ChangesPanel({ state }: { state: WorkspaceState }) {
  const {
    d,
    menuButton,
    menu,
    pick,
    drag,
    filter,
    setFilter,
    canStrip,
    root,
    patch,
    visible,
    limit,
    select,
    rename,
    open,
    view,
    more,
    total,
    confirmAction,
  } = state;

  return (
    <>
      <section className="card left">
        <div className="bar">
          <h2>
            <Files />
            Staged files <span className="count">{d.items.length}</span>
          </h2>
          <div className="popup">
            <button className="outlineBtn" onClick={menuButton("add")}>
              <Plus />
              Add files
              <ChevronDown />
            </button>
            {menu === "add" && (
              <aside>
                <button onClick={() => pick()}>
                  <FilePlus2 />
                  Browse files
                </button>
                <button onClick={() => pick(true)}>
                  <FolderOpen />
                  Add folder
                </button>
              </aside>
            )}
          </div>
        </div>
        {d.items.length === 0 || drag ? (
          <div className={"drop " + (drag ? "drag" : "")}>
            <div className="signal" aria-hidden="true">
              <svg viewBox="0 0 400 120" fill="none" stroke="currentColor">
                <g strokeWidth="1.6" strokeLinecap="round">
                  <path d="M0 60H400M40 25H99C120 25 118 60 142 60M87 60C111 60 103 96 130 96H152M400 99H304C279 99 287 60 258 60M247 23H271C295 23 293 60 317 60" />
                  <path
                    stroke="var(--track)"
                    d="M88 60H315M99 25C120 25 118 60 142 60M258 60C287 60 279 99 304 99"
                  />
                </g>
                <g fill="var(--card)" strokeWidth="2">
                  <circle cx="62" cy="25" r="4" />
                  <circle cx="152" cy="96" r="4" />
                  <circle cx="251" cy="23" r="4" />
                  <circle cx="354" cy="60" r="4" />
                </g>
                <g stroke="var(--track)" strokeWidth="2.5" fill="var(--card)">
                  <circle cx="98" cy="60" r="6" />
                  <circle cx="301" cy="60" r="6" />
                </g>
                <g fill="var(--track)" stroke="none">
                  <circle cx="99" cy="25" r="4.5" />
                  <circle cx="304" cy="99" r="4.5" />
                </g>
              </svg>
              <img src={logo} alt="" />
            </div>{" "}
            <h3>{drag ? "Drop to add files" : "Drop files or folders here"}</h3>
            <div className="browse">
              <button className="outlineBtn" onClick={() => pick()}>
                <FilePlus2 />
                Browse files
              </button>
              <button className="outlineBtn" onClick={() => pick(true)}>
                <FolderPlus />
                Add folder
              </button>
            </div>
          </div>
        ) : (
          <>
            {(d.items.length > 6 || filter) && (
              <label className="search mx-5 mt-2">
                <Search />
                <input
                  placeholder="Filter staged files…"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                />
              </label>
            )}
            {canStrip && (
              <button
                className="mx-4 mt-3 text-xs"
                onClick={() => {
                  confirmAction(
                    "Use folder contents",
                    `Remove “${root}” from all staged paths? The files will go directly into the repository. Re-add the original folder to restore its paths.`,
                    () => {
                      patch({
                        items: d.items.map((i) => ({
                          ...i,
                          path: i.path.slice(root.length),
                        })),
                      });
                    },
                  );
                }}
              >
                <FolderOpen />
                Use folder contents only
              </button>
            )}
            <div className="list">
              {visible.slice(0, limit).map((item) => (
                <div className="row" key={item.path}>
                  <button
                    onClick={async () => {
                      if(item.remove) return state.notify('Remove this staged deletion with × to keep the remote file.');
                      select(item);
                      rename(item.path);
                      open("File details");
                      view("");
                      const text = await item.file.slice(0, 50000).text();
                      view(text.includes("\0") ? "Binary file" : text);
                    }}
                  >
                    <File />
                    <span>{state.statuses&&`${state.statuses.get(item)} · `}{item.remove&&!state.statuses?'Delete · ':item.from?`${item.from} → `:''}{item.path}</span>
                  </button>
                  <small>{bytes(item.file.size)}</small>
                  <button
                    aria-label={(item.remove?'Unstage deletion of ':'Remove ') + item.path}
                    onClick={() =>
                      confirmAction(
                        item.remove?'Unstage deletion':'Remove file',
                        item.remove?`Keep ${item.path} in the repository?`:`Remove ${item.path} from this draft only? Add it again to restore it.`,
                        () =>
                          patch({ items: d.items.filter((i) => i !== item) }),
                      )
                    }
                  >
                    <X />
                  </button>
                </div>
              ))}
              {!visible.length && <p className="p-4">No matching files</p>}
              {visible.length > limit && (
                <button onClick={() => more(limit + 150)}>Load more</button>
              )}
            </div>
            <div className="summary">
              {bytes(total)} · {d.items.length} files
              <button disabled={!!state.busy} onClick={state.checkStatus}>{state.statuses?'Recheck':'Check status'}</button>
              <button onClick={() => open("Clear draft")}>Clear draft</button>
            </div>
          </>
        )}
      </section>
    </>
  );
}
