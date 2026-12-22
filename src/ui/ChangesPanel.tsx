import {useState} from 'react';
import {FolderOpen,FolderUp,Search,Undo2,Upload} from 'lucide-react';
import {statusOf} from '../core/changes';
import {nameOf,parentOf} from '../core/explorer';
import type {Item} from '../core/draft';
import {bytes,type WorkspaceState} from '../state/useWorkspace';
import {DiffView} from './DiffView';
import {Glyph} from './Icon';
import {More} from './More';
export function ChangesPanel({state:s}:{state:WorkspaceState}){
  const {d,pick,filter,setFilter,canStrip,root,total,stage,statuses,accounts}=s;
  const [limit,extend]=useState(80);
  const shown=d.items.filter(i=>(i.path+' '+(i.from||'')).toLowerCase().includes(filter.trim().toLowerCase()));
  const load=async(item:Item):Promise<[Blob,Blob]>=>{
    if(item.base&&!accounts[d.provider])throw Error('Connect your account to compare with the branch.');
    const before=item.base?await s.service(d.provider).readBlob(d.repo,item.base):new Blob();
    return [before,item.remove?new Blob():item.file];
  };
  if(!d.items.length)return <section className="card changes"><div className="bar"><h2>Changes</h2></div>
    <div className="blank"><Glyph path="" folder big/><h3>Nothing to send yet</h3><p>Edits, uploads and deletions collect here until you commit them.</p>
      <div className="buttons"><button className="outlineBtn" onClick={()=>pick()}><Upload/>Upload files</button><button className="outlineBtn" onClick={()=>pick(true)}><FolderUp/>Upload folder</button></div>
    </div></section>;
  return <section className="card changes">
    <div className="bar"><h2>Changes <span className="count">{d.items.length}</span></h2><div className="barEnd">
      <button disabled={!!s.busy} onClick={s.checkStatus}>{statuses?'Check again':'Check against branch'}</button>
      <button className="danger" onClick={()=>{s.explorer.current.close();stage([],'Cleared all changes');}}>Undo all</button>
    </div></div>
    {(d.items.length>6||filter)&&<label className="search"><Search/><input type="search" aria-label="Filter changes" placeholder="Filter changes" value={filter} onChange={e=>setFilter(e.target.value)}/></label>}
    {canStrip&&<button className="strip" onClick={()=>stage(d.items.map(i=>({...i,path:i.path.slice(root.length)})),`Took files out of ${root}`)}><FolderOpen/>Put these at the top level, without “{root}”</button>}
    <div className="changeList">
      {shown.slice(0,limit).map(item=>{
        const status=statusOf(item);
        return <article key={item.path}>
          <DiffView onError={s.expire} load={()=>load(item)} label={<>
            <Glyph path={item.path}/>
            <span className="name">{nameOf(item.path)}<small>{item.from?`from ${item.from}`:parentOf(item.path)||'Top level'}{!item.remove&&`, ${bytes(item.file.size)}`}</small></span>
            <b data-status={status}>{statuses?.get(item)||status}</b>
          </>}/>
          <button title="Undo this change" aria-label={'Undo change to '+item.path} onClick={()=>{s.explorer.current.close();stage(d.items.filter(i=>i!==item),`Undid changes to ${nameOf(item.path)}`);}}><Undo2/></button>
        </article>;
      })}
      {!shown.length&&<p className="hint">No changes match.</p>}
      {shown.length>limit&&<More left={shown.length-limit} next={()=>extend(limit+150)}/>}
    </div>
    <p className="hint">{bytes(total)} to send. Open a row to compare it.</p>
  </section>;
}
