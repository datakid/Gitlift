import {
  ChevronDown,
  CircleHelp,
  Download,
  History,
  Keyboard,
  ShieldCheck,
  Trash2,
  Upload,
  PanelTop,
  HardDrive,
} from "lucide-react";
import { RepositoryBrowser } from './RepositoryBrowser';
import './remote.css';
import { Destination } from "./Destination";
import type { WorkspaceState } from "../state/useWorkspace";
export function Workspace({ state }: { state: WorkspaceState }) {
  const { saved, open, menuButton, menu, exportDraft, importDraft } = state;

  return (
    <>
      <main>
        <section className="heading">
          <div className="flex items-center gap-4">
            <h1>Workspace</h1>
            <button className="status" onClick={() => open("Local storage")}>
              <b className={saved === "Saved locally" ? "ok" : ""} />
              {saved}
            </button>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={() => open("Push history")}>
              <History />
              History
            </button>
            <div className="popup">
              <button className="outlineBtn" onClick={menuButton("session")}>
                <PanelTop />
                Session
                <ChevronDown />
              </button>
              {menu === "session" && (
                <aside>
                  <button onClick={exportDraft}>
                    <Download />
                    Export JSON
                  </button>
                  <button onClick={importDraft}>
                    <Upload />
                    Restore JSON
                  </button>
                  <button onClick={() => open("Local storage")}>
                    <HardDrive />
                    Local storage
                  </button>
                  <button onClick={() => open("Clear draft")}>
                    <Trash2 />
                    Clear draft
                  </button>
                </aside>
              )}
            </div>
          </div>
        </section>
        {state.signIn&&<p role="status">{state.signIn} <button onClick={()=>state.status('')}>Dismiss</button></p>}
        <div className="workspace">
          <RepositoryBrowser state={state} />
          <Destination state={state} />{" "}
        </div>
        <footer>
          {typeof document!=='undefined'&&document.getElementById('source-preview')&&<a href="./GitLift.zip" download="GitLift.zip" className="inline-flex items-center gap-1.5 font-semibold text-[var(--link)] hover:underline" title="Download GitLift source"><Download size={16}/>Download ZIP</a>}
          <button onClick={() => open("Help & privacy")}>
            <ShieldCheck />
            Private by design
          </button>
          <div className="flex gap-5">
            <button onClick={() => open("Commands")}>
              <Keyboard />
              Shortcuts
            </button>
            <button onClick={() => open("Help & privacy")}>
              <CircleHelp />
              Help
            </button>
          </div>
        </footer>
      </main>
    </>
  );
}
