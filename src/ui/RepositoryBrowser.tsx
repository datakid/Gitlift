import {lazy,Suspense,useEffect,useMemo,useRef,useState} from 'react';
import {Folder,FileText,RefreshCw,Trash2,RotateCcw,FolderOpen,Download} from 'lucide-react';
import {allowed} from '../core/path';
import {collect,deletions,directory,editable,keyOf,occupied,replacement} from '../core/explorer';
import {filterItems} from '../core/ignore';
import type {Entry} from '../providers/types';
import type {WorkspaceState} from '../state/useWorkspace';
import {Timeline} from './Timeline';
import {Branches} from './Branches';
import {ChangesPanel} from './ChangesPanel';
const Editor=lazy(()=>import('./Editor'));
export type Props={state:WorkspaceState};
type Directory={path:string;rows:Entry[]};
type Page='Changes'|'Repository'|'Trash'|'Branches & proposals'|'Commit history';
const nameOf=(path:string)=>path.split('/').pop()||path;

export function RepositoryBrowser({state:s}:Props){
  const {provider,repo,branch}=s.d;
  const [page,navigate]=useState<Page>('Changes');
  const scope=JSON.stringify([provider,repo,branch,s.accounts[provider]?.user,s.revision]);
  return <Explorer key={scope} state={s} page={page} navigate={navigate}/>;
}

function Explorer({state:s,page,navigate}:Props&{page:Page;navigate:(page:Page)=>void}){
  const {d,refresh,accounts,service,run,confirmAction,add,notify}=s;
  const {provider,repo,branch}=d;
  const user=accounts[provider];
  const connected=!!(user&&repo&&branch);
  const [stack,setStack]=useState<Directory[]>([]);
  const [root,head]=useState('');
  const [error,warn]=useState('');
  const [file,view]=useState<{entry:Entry;blob:Blob}>();
  const [path,rename]=useState('');
  const [dirty,edit]=useState(false);
  const [trash,bin]=useState(new Map<string,Entry>());
  const [selection,select]=useState(new Set<string>());
  const [query,search]=useState('');
  const [limit,more]=useState(150);
  const picker=useRef<HTMLInputElement>(null);
  const cache=useRef(new Map<string,Entry[]>());
  const blocked=useMemo(()=>occupied(d.items),[d.items]);
  const removed=useMemo(()=>new Set(d.items.filter(i=>i.remove||i.from).map(i=>i.from||i.path)),[d.items]);
  const current=stack[stack.length-1];
  const inTrash=page==='Trash';
  const rows=useMemo(()=>{
    if(inTrash)return [...trash.values()];
    function visible(e:Entry):boolean{
      if(trash.has(e.path)||removed.has(e.path))return false;
      const children=directory(e)&&cache.current.get(e.path);
      return !children||!children.length||children.some(visible);
    }
    return (current?.rows||[]).filter(visible);
  },[inTrash,current,trash,removed]);
  const shown=rows.filter(e=>(inTrash?e.path:nameOf(e.path)).toLowerCase().includes(query.trim().toLowerCase()));
  const eligible=(e:Entry)=>inTrash||(!blocked.has(keyOf(e.path))&&(editable(e)||directory(e)&&allowed(e.path)));
  const choices=shown.filter(eligible);
  const selected=choices.filter(e=>selection.has(e.path));
  const targets=selected.length?selected:shown;
  useEffect(()=>{
    s.explorer.current={dirty,trash:trash.size};
    return ()=>{s.explorer.current={dirty:false,trash:0};};
  },[dirty,trash,s.explorer]);
  const reset=()=>{select(new Set());search('');more(150);};
  const closeFile=()=>{view(undefined);edit(false);};
  const guard=(action:()=>void)=>dirty?confirmAction('Discard edits','Leave this file without staging your edits?',action):action();
  const go=(next:Page)=>guard(()=>{reset();closeFile();navigate(next);});
  useEffect(()=>{
    let active=true;
    if(connected){
      const api=service(provider);
      api.head(repo,branch).then(async sha=>{
        const rows=sha?await api.tree(repo,sha):[];
        if(active){head(sha||'');setStack([{path:'',rows}]);}
      }).catch(e=>{if(active){s.expire(e);warn(e.message);}});
    }
    return ()=>{active=false;};
  },[user,repo,branch,provider]);
  useEffect(()=>{
    if(!dirty)return;
    const leave=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true;};
    window.addEventListener('beforeunload',leave);
    return ()=>window.removeEventListener('beforeunload',leave);
  },[dirty]);
  useEffect(()=>{
    if(!connected&&page!=='Changes'||d.mirror&&page!=='Changes'&&page!=='Repository'&&page!=='Trash'||inTrash&&!trash.size)navigate('Repository');
  },[connected,d.mirror,page,trash,navigate,inTrash]);
  async function read(entry:Entry){
    const found=cache.current.get(entry.path);
    if(found)return found;
    const api=service(provider);
    const children=await api.tree(repo,api.child(entry,root),entry.path);
    cache.current.set(entry.path,children);
    return children;
  }
  function open(entry:Entry){
    void run('Opening '+entry.path,async()=>{
      if(directory(entry)){
        const rows=await read(entry);
        setStack([...stack,{path:entry.path,rows}]);reset();
      }else{
        const staged=d.items.find(i=>i.path===entry.path);
        const blob=staged?.file||await service(provider).readBlob(repo,entry.sha);
        rename(entry.path);view({entry,blob});
      }
    });
  }
  function move(entries:Entry[]){
    void run('Moving to Trash',async()=>{
      const {files,skipped}=await collect(entries,read,blocked);
      const next=new Map(trash);
      for(const [path,entry] of files)next.set(path,entry);
      bin(next);closeFile();select(new Set());
      notify(`${next.size-trash.size} moved to Trash. Nothing staged.${skipped?` ${skipped} staged or protected entries skipped.`:''}`);
    });
  }
  function restore(entries:Entry[]){
    const next=new Map(trash);
    for(const entry of entries)next.delete(entry.path);
    bin(next);select(new Set());
    if(!next.size){reset();navigate('Repository');}else if(entries.length===shown.length)reset();
    notify(`${entries.length} restored. No remote changes.`);
  }
  function stageTrash(){
    const entries=targets;
    const conflict=entries.find(i=>blocked.has(keyOf(i.path)));
    if(conflict)return notify(`Restore ${conflict.path} from Trash first. A change is already staged there.`);
    const scope=d.mirror?'all selected destinations':`${repo} · ${branch}`;
    confirmAction('Stage deletions',`Stage ${entries.length} deletions for ${scope}? You can still unstage them in Changes before pushing.`,()=>{
      void run('Staging deletions',async()=>{
        const items=deletions(new Map(entries.map(e=>[e.path,e])));
        const all=[...d.items,...items];
        if((await filterItems(all)).length!==all.length)throw Error('Ignored paths found. Restore those files before staging.');
        const next=new Map(trash);
        for(const e of entries)next.delete(e.path);
        s.patch({items:all});bin(next);s.setFilter('');go('Changes');notify(`${items.length} deletions staged.`);
      });
    });
  }
  function replace(files:File[]){
    if(!files.length)return;
    void run('Comparing project folders',async()=>{
      const incoming=files.map(file=>({path:file.webkitRelativePath.split('/').slice(1).join('/'),file}));
      const remote=await collect(stack[0].rows,read,blocked);
      const result=await replacement(remote.files,incoming);
      const kept=remote.files.size-result.trash.size-result.changes.filter(i=>i.base).length+remote.skipped;
      confirmAction('Stage folder',`Stage ${result.changes.length} files at the root of ${repo} · ${branch} without the outer folder. ${result.skipped} uploads skipped. ${result.trash.size} unmatched files will go to Trash, not staging. ${kept} other entries stay untouched. Nothing is pushed.`,()=>{
        s.patch({items:result.changes});s.setFilter('');bin(result.trash);reset();navigate(result.trash.size?'Trash':'Changes');
      });
    });
  }
  const tabs:Page[]=['Changes','Repository'];
  if(trash.size)tabs.push('Trash');
  if(connected&&!d.mirror)tabs.push('Branches & proposals','Commit history');
  const target=file?.entry.path||'';
  const occupiedFile=blocked.has(keyOf(target));
  const back=()=>guard(()=>{if(file)closeFile();else if(inTrash)go('Repository');else{setStack(stack.slice(0,-1));reset();}});
  return <div className="explorer">
    <div className="tools">
      {tabs.map(tab=><button key={tab} aria-pressed={page===tab} onClick={()=>tab!==page&&go(tab)}>{tab}{tab==='Trash'&&` (${trash.size})`}</button>)}
      {connected&&<button aria-label="Refresh" onClick={()=>guard(()=>trash.size?confirmAction('Refresh repository','Clear local Trash and reload the branch? Staged changes stay intact.',()=>refresh(n=>n+1)):refresh(n=>n+1))}><RefreshCw/></button>}
    </div>
    {page==='Changes'||s.drag&&!file?<ChangesPanel state={s}/>:<section className="card tree">
      <div className="bar"><h2>{inTrash?'Trash':repo||'Repository'} {branch&&`· ${branch}`}</h2>{(inTrash||page==='Repository'&&(stack.length>1||file))&&<button onClick={back}>← Back</button>}</div>
      {!connected?<button className="outlineBtn m-5" onClick={()=>s.repository()}>Select repository</button>:page==='Commit history'?<Timeline state={s}/>:page==='Branches & proposals'?<Branches state={s}/>:error?<p className="p-5">{error}</p>:!current?<p className="p-5">Reading branch…</p>:file?<div className="p-5 grid gap-3 min-w-0">
        <strong>{target} · {file.blob.size} bytes{dirty?' · Unsaved':''}</strong>
        <Suspense fallback="Loading editor…"><Editor file={file.blob} dirty={edit} save={blob=>{
          const staged=d.items.find(i=>i.path===target);
          if(staged&&staged.file!==file.blob)return notify('Staged version changed. Reopen this file.');
          void run('Staging edits',()=>add([{...staged,path:target,file:blob,base:staged?.base||file.entry.sha}],()=>{closeFile();navigate('Changes');}));
        }}/></Suspense>
        <div className="tools">
          <button onClick={()=>{const a=document.createElement('a');a.href=URL.createObjectURL(file.blob);a.download=nameOf(target);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);}}><Download/>Download{dirty?' original':''}</button>
          <button disabled={occupiedFile} onClick={()=>guard(()=>move([file.entry]))}><Trash2/>Move to Trash</button>
        </div>
        <details><summary>Rename or move</summary><label>New path<input value={path} onChange={e=>rename(e.target.value)}/></label>
          <button className="outlineBtn" disabled={dirty||occupiedFile||!allowed(path)||keyOf(path)===keyOf(target)||blocked.has(keyOf(path))||trash.has(path)} onClick={()=>confirmAction('Stage rename',`Write ${path} and remove ${target} after review.`,()=>void run('Staging rename',()=>add([{path,from:target,file:file.blob,base:file.entry.sha}],()=>go('Changes'))))}>Stage rename</button>
        </details>
      </div>:<>
        <div className="browse">
          {inTrash?<p>Local only. Restore files or stage deletions before switching branches or reloading.</p>:<div className="tools">{stack.map((dir,i)=><button key={dir.path} onClick={()=>{setStack(stack.slice(0,i+1));reset();}}>{i?'/ '+nameOf(dir.path):'Root'}</button>)}</div>}
          <input type="search" value={query} aria-label="Filter files" placeholder={inTrash?'Filter Trash':'Filter this folder'} onChange={e=>{search(e.target.value);select(new Set());more(150);}}/>
          <div className="tools">
            <button disabled={!choices.length} onClick={()=>select(new Set(selected.length===choices.length?[]:choices.map(e=>e.path)))}>{selected.length&&selected.length===choices.length?'Deselect all':'Select all'} ({choices.length})</button>
            {inTrash?<><button disabled={!targets.length} onClick={()=>restore(targets)}><RotateCcw/>{selected.length||query?`Restore ${targets.length}`:'Restore all'}</button><button disabled={!targets.length} className="outlineBtn" onClick={stageTrash}>Stage {targets.length} {targets.length===1?'deletion':'deletions'}</button></>:selected.length?<button onClick={()=>move(selected)}><Trash2/>Move {selected.length} to Trash</button>:stack.length===1&&!d.mirror&&<>
              <input type="file" multiple hidden {...{webkitdirectory:''}} ref={picker} onChange={e=>{replace(Array.from(e.target.files||[]));e.target.value='';}}/>
              <button onClick={()=>d.items.length||trash.size?notify('Start with empty Changes and Trash to replace a project.'):picker.current?.click()}><FolderOpen/>Replace project</button>
            </>}
          </div>
        </div>
        <div className="directory" key={page+current.path+query} onKeyDown={e=>{if(e.key==='Delete'&&!inTrash&&selected.length){e.preventDefault();move(selected);}}}>
          {!shown.length&&<p>{query?'No matching files.':'No files here.'}</p>}
          {shown.slice(0,limit).map(entry=>{
            const {path}=entry;
            const toggle=()=>{const next=new Set(selection);if(next.has(path))next.delete(path);else next.add(path);select(next);};
            return <div className="entry" key={path}>
              <input type="checkbox" disabled={!eligible(entry)} checked={selection.has(path)} aria-label={'Select '+path} onChange={toggle}/>
              <button disabled={!inTrash&&!(directory(entry)||editable(entry))} onClick={()=>inTrash?toggle():open(entry)}>{directory(entry)?<Folder/>:<FileText/>}{inTrash?path:nameOf(path)}{blocked.has(keyOf(path))&&<small>Staged</small>}</button>
              <button disabled={!eligible(entry)} title={inTrash?'Restore':'Move to Trash'} aria-label={(inTrash?'Restore ':'Move to Trash ')+path} onClick={()=>inTrash?restore([entry]):move([entry])}>{inTrash?<RotateCcw/>:<Trash2/>}</button>
            </div>;
          })}
          {shown.length>limit&&<button onClick={()=>more(limit+150)}>Show more ({shown.length-limit})</button>}
        </div>
      </>}
    </section>}
  </div>;
}
