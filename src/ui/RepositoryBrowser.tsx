import {lazy,Suspense,useEffect,useState} from 'react';
import {Folder,FileText,RefreshCw} from 'lucide-react';
import {text} from '../core/diff';
import {allowed} from '../core/path';
import type {Entry} from '../providers/types';
import type {WorkspaceState} from '../state/useWorkspace';
import {Timeline} from './Timeline';
import {Branches} from './Branches';
import {ChangesPanel} from './ChangesPanel';
const Editor=lazy(()=>import('./Editor'));
export type Props={state:WorkspaceState};
type Directory={path:string;rows:Entry[]};
export function RepositoryBrowser({state:s}:Props){
  const {d,revision,refresh,accounts,service,run,confirmAction,add}=s;
  const {provider,repo,branch}=d;
  const [tool,select]=useState('');
  const [tab,show]=useState(false);
  const [stack,set]=useState<Directory[]>([]);
  const [root,head]=useState('');
  const [error,warn]=useState('');
  const [file,view]=useState<{entry:Entry;blob:Blob;preview:string}>();
  const [path,rename]=useState('');
  const user=accounts[provider];
  const current=stack[stack.length-1];
  useEffect(()=>{
    let active=true;
    set([]);view(undefined);warn('');head('');
    if(!user||d.mirror)select('');
    if(user&&repo&&branch){
      const api=service(provider);
      api.head(repo,branch).then(async sha=>{
        const rows=sha?await api.tree(repo,sha):[];
        if(active){head(sha||'');set([{path:'',rows}]);}
      }).catch(e=>{if(active){s.expire(e);warn(e.message);}});
    }
    return ()=>{active=false;};
  },[provider,repo,branch,user,revision]);
  const back=()=>file?view(undefined):set(stack.slice(0,-1));
  return <div className="explorer">
    <div className="tools">
      <button aria-pressed={!tab} onClick={()=>{select('');show(false);}}>Changes</button>
      <button aria-pressed={tab&&!tool} onClick={()=>{select('');show(true);}}>Repository</button>
      {user&&repo&&branch&&!d.mirror&&<button aria-pressed={tab&&tool==='branches'} onClick={()=>{select('branches');show(true);}}>Branches & proposals</button>}
      {user&&repo&&branch&&!d.mirror&&<button aria-pressed={tab&&tool==='history'} onClick={()=>{select('history');show(true);}}>Commit history</button>}
      {user&&repo&&<button aria-label="Refresh" onClick={()=>refresh(n=>n+1)}><RefreshCw/></button>}
    </div>
    {!tab||s.drag?<ChangesPanel state={s}/>:<section className="card tree">
      <div className="bar"><h2>{repo||'Repository'} {branch&&`· ${branch}`}</h2>{!tool&&(stack.length>1||file)&&<button onClick={back}>← Back</button>}</div>
      {!user||!repo||!branch?<button className="outlineBtn m-5" onClick={()=>s.repository()}>Select repository</button>:tool==='history'&&!d.mirror?<Timeline state={s} key={JSON.stringify([repo,branch,provider,revision])}/>:tool==='branches'&&!d.mirror?<Branches state={s} key={JSON.stringify([repo,branch,provider,revision])}/>:error?<p className="p-5">{error}</p>:!current?<p className="p-5">Reading branch…</p>:file?<div className="p-5 grid gap-3 min-w-0">
        <strong>{file.entry.path} · {file.blob.size} bytes</strong><pre>{file.preview}</pre>
        <details><summary>Edit text</summary><Suspense fallback="Loading editor…"><Editor file={file.blob} save={blob=>{void run('Staging edits',()=>add([{path:file.entry.path,file:blob,base:file.entry.sha}]));show(false);}}/></Suspense></details>
        <button onClick={()=>{const a=document.createElement('a');a.href=URL.createObjectURL(file.blob);a.download=file.entry.path.split('/').pop()||'file';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);}}>Download</button>
        <label>New path<input value={path} onChange={e=>rename(e.target.value)}/></label>
        <button className="outlineBtn" disabled={!allowed(path)||path===file.entry.path||d.items.some(i=>i.path===path||i.path===file.entry.path)} onClick={()=>confirmAction('Stage rename',`Write ${path} and remove ${file.entry.path} after review. Unstage to cancel.`,()=>{void add([{path,from:file.entry.path,file:file.blob,base:file.entry.sha}]);show(false);})}>Stage rename</button>
        <button disabled={d.items.some(i=>i.path===file.entry.path)} onClick={()=>confirmAction('Stage deletion',`Remove ${file.entry.path} on the next push? Unstage to cancel, or revert after pushing.`,()=>{void add([{path:file.entry.path,remove:true,file:new Blob(),base:file.entry.sha}]);show(false);})}>Stage deletion</button>
      </div>:<div className="directory">
        <p>{current.path||'/'} · {current.rows.length} entries</p>
        {current.rows.map(entry=>{
          const folder=entry.mode==='040000';
          return <button key={entry.path} disabled={!folder&&(!allowed(entry.path)||!['100644','100755'].includes(entry.mode))} onClick={()=>run('Opening '+entry.path,async()=>{
            const api=service(provider);
            if(folder) set([...stack,{path:entry.path,rows:await api.tree(repo,api.child(entry,root),entry.path)}]);
            else {const blob=await api.readBlob(repo,entry.sha);rename(entry.path);view({entry,blob,preview:await text(blob).catch(e=>e.message)});}
          })}>{folder?<Folder/>:<FileText/>}{entry.path.split('/').pop()}</button>;
        })}
      </div>}
    </section>}
  </div>;
}
