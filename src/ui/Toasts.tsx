import {LoaderCircle} from 'lucide-react';
import type {WorkspaceState} from '../state/useWorkspace';
export function Toasts({state:s}:{state:WorkspaceState}){
  const {modal,note,busy,stop,undoable,undo}=s;
  if(modal||!note&&!busy)return null;
  return <div className="toast" role="status">
    {busy?<><LoaderCircle className="animate-spin"/>{busy}…<button onClick={stop}>Stop</button></>:<><span>{note}</span>{undoable&&<button onClick={undo}>Undo</button>}</>}
  </div>;
}
