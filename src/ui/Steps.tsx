import {ArrowRight,Redo2,Undo2} from 'lucide-react';
import type {WorkspaceState} from '../state/useWorkspace';
const clock=(time:number)=>new Date(time).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
export function Steps({state:s,review}:{state:WorkspaceState;review?:boolean}){
  const {trail:{steps,at},travel,undo,redo,mod,d,navigate}=s;
  const total=d.items.length;
  if(!steps.length&&!total)return null;
  return <section className="card steps" aria-label="History before committing">
    <div className="bar">
      <h2>Before you commit</h2>
      <div className="barEnd">
        <button aria-label="Undo" title={`Undo (${mod} Z)`} disabled={at<1} onClick={undo}><Undo2/></button>
        <button aria-label="Redo" title={`Redo (${mod} ⇧ Z)`} disabled={at>=steps.length-1} onClick={redo}><Redo2/></button>
      </div>
    </div>
    {steps.length?<ol>{steps.map((step,i)=>({step,i})).reverse().map(({step,i})=><li key={i} data-later={i>at}>
      <button aria-current={i===at?'step':undefined} onClick={()=>travel(i)}><span>{step.label}</span><time>{clock(step.time)}</time></button>
    </li>)}</ol>:<p className="hint">These changes are from last time. New steps will show up here.</p>}
    {review&&<button className="primary" disabled={!total} onClick={()=>{if(s.canLeaveEditor())navigate('Changes');}}>{total?`Review ${total} ${total===1?'change':'changes'}`:'No changes to send'}{total>0&&<ArrowRight/>}</button>}
  </section>;
}
