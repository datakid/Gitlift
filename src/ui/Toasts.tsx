import { LoaderCircle } from "lucide-react";

import type { WorkspaceState } from "../state/useWorkspace";
export function Toasts({ state }: { state: WorkspaceState }) {
  const { modal, note, busy } = state;

  return (
    <>
      {!modal && (note || busy) && (
        <div className="toast" role="status">
          {busy ? (
            <>
              <LoaderCircle className="animate-spin" />
              {busy}…
            </>
          ) : (
            note
          )}
        </div>
      )}
    </>
  );
}
