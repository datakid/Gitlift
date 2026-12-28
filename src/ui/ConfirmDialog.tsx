import {useState} from 'react';
import type {Pending,Step,WorkspaceState} from '../state/useWorkspace';
function Ask({pending,open}:{pending:Pending;open:()=>void}){
  const {text,field,note,main,other}=pending;
  const [value,type]=useState(field?.value||'');
  const [extra,write]=useState('');
  const missing=!!field&&!field.optional&&!value.trim();
  const act=(action:Step['action'])=>{open();action(value,extra);};
  return <form onSubmit={e=>{e.preventDefault();if(!missing)act(main.action);}}>
    <p>{text}</p>
    {field&&<label>{field.label}<input data-field={field.label} autoComplete="off" spellCheck={false} value={value} onChange={e=>type(e.target.value)}/></label>}
    {note&&<label>{note} <small>optional</small><textarea value={extra} onChange={e=>write(e.target.value)} onKeyDown={e=>{
      if(e.key!=='Enter'||!e.ctrlKey&&!e.metaKey)return;
      e.preventDefault();e.stopPropagation();
      e.currentTarget.form?.requestSubmit();
    }}/></label>}
    <div className="buttons end">
      <button type="button" onClick={open}>Cancel</button>
      {other&&<button type="button" className="outlineBtn" disabled={missing} onClick={()=>act(other.action)}>{other.label}</button>}
      <button className="primary" disabled={missing}>{main.label}</button>
    </div>
  </form>;
}
export function ConfirmDialog({state:s}:{state:WorkspaceState}){
  const {pending,modal,open,stage,patch}=s;
  return <>
    {modal==='Clear draft'&&<>
      <p>Remove every pending change and the commit message? Your computer and the repository stay as they are, and you can undo this.</p>
      <div className="buttons end"><button onClick={()=>open()}>Cancel</button><button className="primary" onClick={()=>{s.explorer.current.close();patch({message:''});if(s.d.items.length)stage([],'Cleared all changes');open();}}>Clear changes</button></div>
    </>}
    {pending&&<Ask key={modal+pending.text} pending={pending} open={()=>open()}/>}
  </>;
}
