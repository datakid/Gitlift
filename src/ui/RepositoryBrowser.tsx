import {useDeferredValue,useEffect,useMemo,useRef,useState} from 'react';
import {BookMarked,ChevronDown,ChevronRight,FilePlus2,FolderPlus,FolderSync,FolderUp,History,LayoutGrid,List,PencilLine,Plus,RefreshCw,Search,Trash2,Upload,X} from 'lucide-react';
import {bringBack,rewindLoader,stageBack,timeline,type Scope} from '../core/rewind';
import {historyOf,refreshHistory,rememberHistory,warmHistory} from '../providers/trees';
import {Rewind} from './Rewind';
import {allowed} from '../core/path';
import {drop,put,shift} from '../core/changes';
import {joinMessage} from '../core/commit';
import {text} from '../core/diff';
import {pool} from '../core/pool';
import {arrange,collect,deletions,directory,group,keyOf,listing,nameOf,occupied,parentOf,replacement,search,within,type Row,type Sort} from '../core/explorer';
import type {Item} from '../core/draft';
import type {Entry,Revision} from '../providers/types';
import {idle,type WorkspaceState} from '../state/useWorkspace';
import {FileList,type Landing} from './FileList';
import {Glyph,Mark} from './Icon';
import {Steps} from './Steps';
import {Viewer,type Opened} from './Viewer';
import {saveFile} from './files';
export type Props={state:WorkspaceState};
type Target=Pick<Row,'path'|'folder'|'entry'|'item'>;
const count=(n:number,word='file')=>`${n} ${word}${n===1?'':'s'}`;

export function RepositoryBrowser({state:s}:Props){
  const {provider,repo,branch}=s.d;
  const user=s.accounts[provider];
  if(!user||!repo||!branch)return <Start state={s}/>;
  return <Explorer key={JSON.stringify([provider,repo,branch,user.user])} state={s}/>;
}

function Start({state:s}:Props){
  const {d,hosts,accounts,connect,repository,pick,navigate}=s;
  const user=accounts[d.provider];
  return <section className="start">
    <div className="startText">
      <h1>Your repository, as easy as a folder</h1>
      <p>Open a file and edit it. Rename, delete or upload. Step back through everything you did, then send it as one commit.</p>
      {user?<div className="buttons">
        <button className="primary" onClick={()=>d.repo?s.branch():repository()}><BookMarked/>{d.repo?'Choose a branch':'Choose a repository'}</button>
        <span>Connected to {d.provider} as {user.user}</span>
      </div>:<div className="hosts">{hosts.map(host=><button key={host} className="outlineBtn" onClick={()=>connect(host,true)}><Mark name={host}/>{`Open from ${host}`}</button>)}</div>}
      <p className="aside">{d.items.length>0?<>You have {count(d.items.length,'change')} waiting. <button className="link" onClick={()=>navigate('Changes')}>See them</button></>:<>Nothing to edit yet? <button className="link" onClick={()=>pick()}>Upload files</button> first and pick a repository later.</>}</p>
    </div>
    <div className="sample" aria-hidden="true">
      <div className="sampleFiles">
        {([['src',true],['docs',true],['index.html',false],['README.md',false],['hero.png',false],['styles.css',false]] as [string,boolean][]).map(([name,folder])=><span key={name}><Glyph path={name} folder={folder} big/>{name}</span>)}
      </div>
      <ol className="sampleSteps"><li>Edited README.md</li><li>Uploaded hero.png</li><li>Deleted old.css</li></ol>
    </div>
  </section>;
}

function Explorer({state:s}:Props){
  const {d,service,run,notify,stage,prompt,confirmAction,explorer,page,revision,refresh,menu,menuButton,toggle}=s;
  const {provider,repo,branch,items}=d;
  const api=service(provider);
  const tree=useRef(new Map<string,Entry[]>());
  const now=useRef<Entry[]>([]);
  const then=useRef<Entry[]|undefined>(undefined);
  const loader=useRef<ReturnType<typeof rewindLoader>|undefined>(undefined);
  const [back,setBack]=useState<{commits:Revision[];index:number;page:number;more:boolean;path?:string}>();
  const [shown,setShown]=useState('');
  const [versions,setVersions]=useState<{path:string;commits:Revision[]}>();
  const frozen=!!back&&back.index>0;
  const loading=frozen&&shown!==back.commits[back.index].sha;
  const [dirs,setDirs]=useState<Map<string,Entry[]>>();
  const [root,setRoot]=useState('');
  const [whole,setWhole]=useState(true);
  const [error,warn]=useState('');
  const [dir,enter]=useState('');
  const [file,show]=useState<Opened>();
  const [dirty,edit]=useState(false);
  const [selection,choose]=useState(new Set<string>());
  const [query,type]=useState('');
  const [sort,order]=useState<Sort>({by:'name',down:false});
  const [view,display]=useState(()=>{try{return localStorage.getItem('lift-view')==='grid'?'grid':'list';}catch{return 'list';}});
  const project=useRef<HTMLInputElement>(null);
  const held=useRef<Row[]>([]);
  const walked=useRef(false);
  const seek=useDeferredValue(query);
  const rows=useMemo(()=>{
    if(!dirs)return [];
    const base=seek.trim()?search(dirs,frozen?[]:items,seek):listing(dir,dirs.get(dir)||[],frozen?[]:items);
    if(!frozen)return arrange(base,sort);
    const current=new Map(now.current.map(entry=>[entry.path,entry]));
    return arrange(base.map(row=>{
      if(row.folder||!row.entry)return row;
      const latest=current.get(row.path);
      if(!latest)return {...row,note:'Gone now'};
      if(latest.sha!==row.entry.sha||latest.mode!==row.entry.mode)return {...row,note:'Different now'};
      return row;
    }),sort);
  },[dirs,dir,items,seek,sort,frozen,back]);
  const picked=rows.filter(row=>selection.has(row.path)&&row.status!=='Deleted');
  const lookup=(path:string)=>tree.current.get(parentOf(path))?.find(entry=>entry.path===path);
  const close=()=>{show(undefined);edit(false);setVersions(undefined);};
  const reset=()=>{choose(new Set());type('');};
  const guard=(action:()=>void)=>dirty?confirmAction('Discard edits','You have edits that are not saved. Leave this file without them?',action):action();

  useEffect(()=>{
    explorer.current={dirty,frozen:frozen&&page==='Files',folder:page==='Files'?dir:'',home:()=>{close();reset();enter('');},close,base:path=>lookup(path)?.sha,find};
  });
  useEffect(()=>()=>{explorer.current=idle();loader.current?.cancel();},[explorer]);
  useEffect(()=>{
    let active=true;
    warn('');close();choose(new Set());
    // A failed refresh keeps these files on screen, so they must not be the rewound ones.
    if(then.current)showTree(now.current);
    leaveRewind();
    (async()=>{
      const sha=await api.head(repo,branch);
      const all=sha?await api.all(repo,sha):[];
      const found=all?group(all):new Map([['',await api.tree(repo,sha!)]]);
      if(!active)return;
      tree.current=found;
      now.current=all||[];
      setDirs(found);setRoot(sha||'');setWhole(!!all);
      enter(old=>all&&found.has(old)?old:'');
      void warmHistory(provider,repo,branch,()=>api.commits(repo,branch,1));
    })().catch(e=>{if(active){s.expire(e);warn(e instanceof Error?e.message:'Could not open the repository.');}});
    return ()=>{active=false;};
  },[provider,repo,branch,revision]);
  useEffect(()=>{
    if(page!=='Files')return;
    const jump=(e:KeyboardEvent)=>{
      if(e.key!=='/'||e.ctrlKey||e.metaKey||e.altKey||document.querySelector('dialog[open]')||(e.target as Element).closest?.('input,textarea,[contenteditable=true]'))return;
      const input=document.querySelector<HTMLInputElement>('.explorer .search input');
      if(input){e.preventDefault();input.focus();input.select();}
    };
    window.addEventListener('keydown',jump);
    return ()=>window.removeEventListener('keydown',jump);
  },[page]);
  useEffect(()=>{
    if(!dirty)return;
    const leave=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true;};
    window.addEventListener('beforeunload',leave);
    return ()=>window.removeEventListener('beforeunload',leave);
  },[dirty]);

  function find(text:string){
    const wanted=text.trim().toLowerCase();
    const rank=(row:Row)=>{const at=row.name.toLowerCase().indexOf(wanted);return at<0?2:at?1:0;};
    return search(tree.current,frozen?[]:items,text)
      .filter(row=>!row.locked&&row.status!=='Deleted')
      .sort((a,b)=>rank(a)-rank(b)||a.path.length-b.path.length)
      .slice(0,8)
      .map(row=>({path:row.path,folder:row.folder,go:()=>{
        close();
        if(!row.folder){enter(parentOf(row.path));reset();}
        open(row);
      }}));
  }
  async function read(entry:Entry){
    const hit=tree.current.get(entry.path);
    if(hit)return hit;
    if(whole)return [];
    const found=await api.tree(repo,api.child(entry,root),entry.path);
    tree.current=new Map(tree.current).set(entry.path,found);
    setDirs(tree.current);
    return found;
  }
  function visit(path:string){
    const entry=lookup(path);
    walked.current=true;
    const go=()=>{enter(path);reset();};
    if(whole||!entry||tree.current.has(path))go();
    else void run('Opening '+nameOf(path),async()=>{await read(entry);go();});
  }
  async function present(path:string,blob:Blob,entry?:Entry){
    const content=await text(blob).catch(()=>undefined);
    edit(false);
    show({path,blob,entry,editable:content!==undefined,pointer:!!content?.startsWith('version https://git-lfs.github.com/spec/')});
  }
  function showTree(entries:Entry[]){
    const found=group(entries);
    tree.current=found;setDirs(found);
    return found;
  }
  function leaveRewind(){
    loader.current?.cancel();
    loader.current=undefined;then.current=undefined;
    setBack(undefined);setShown('');setVersions(undefined);
  }
  function backToNow(){
    close();
    const found=showTree(now.current);
    enter(old=>{while(old&&!found.has(old))old=parentOf(old);return old;});
    leaveRewind();
  }
  function travel(commits:Revision[],index:number,opening?:string){
    close();
    const {sha}=commits[index];
    if(!index){loader.current?.cancel();then.current=undefined;setShown('');showTree(now.current);return;}
    loader.current??=rewindLoader(sha=>api.all(repo,sha));
    loader.current.move(sha,entries=>{
      if(!entries){notify('This repository is too large to rewind here.');backToNow();return;}
      then.current=entries;setShown(sha);
      const found=showTree(entries);
      if(!opening)return;
      enter(parentOf(opening));
      const entry=found.get(parentOf(opening))?.find(e=>e.path===opening);
      if(!entry){notify(`${nameOf(opening)} did not exist at this commit.`);return;}
      void run('Opening '+nameOf(opening),async()=>present(opening,await api.readBlob(repo,entry.sha),entry));
    },e=>{s.expire(e);notify(e instanceof Error?e.message:'Could not load that commit.');backToNow();});
  }
  function openRewind(){
    void run('Loading history',async()=>{
      let rows=historyOf(provider,repo,branch);
      if(rows?.[0]?.sha!==root)rows=(await refreshHistory(provider,repo,branch,()=>api.commits(repo,branch,1))).rows;
      if(!rows.length)throw Error('No commits to rewind through.');
      leaveRewind();
      setBack({commits:timeline(rows,root),index:0,page:Math.floor(rows.length/30)+1,more:rows.length>=30});
    });
  }
  function pastVersions(path:string){
    void run('Loading past versions',async()=>{
      const commits=await api.commits(repo,branch,1,path);
      if(!commits.length)throw Error('This file has no past versions yet.');
      setVersions({path,commits});
    });
  }
  function openVersion(chosen:Revision){
    if(!versions)return;
    const {path,commits:rows}=versions;
    const commits=timeline(rows,root);
    const index=commits.findIndex(c=>c.sha===chosen.sha);
    if(index<1){
      if(!back){setVersions(undefined);return;}
      backToNow();
      enter(parentOf(path));
      const entry=group(now.current).get(parentOf(path))?.find(e=>e.path===path);
      if(entry)void run('Opening '+nameOf(path),async()=>present(path,await api.readBlob(repo,entry.sha),entry));
      return;
    }
    leaveRewind();
    setBack({commits,index,page:2,more:rows.length===30,path});
    travel(commits,index,path);
  }
  function slide(index:number){
    if(!back)return;
    setBack({...back,index});
    travel(back.commits,index);
  }
  function older(){
    if(!back)return;
    void run('Loading history',async()=>{
      const rows=await api.commits(repo,branch,back.page,back.path);
      const seen=new Set(back.commits.map(c=>c.sha));
      const added=rows.filter(c=>!seen.has(c.sha));
      const commits=[...back.commits,...added];
      const index=added.length?back.index+1:back.index;
      if(!back.path)rememberHistory(provider,repo,branch,commits);
      setBack({...back,commits,index,page:back.page+1,more:rows.length===30});
      if(added.length)travel(commits,index);
    });
  }
  function bring(scope:Scope){
    if(!frozen||loading||!then.current)return;
    const past=then.current,date=back.commits[back.index].date;
    void run('Checking what to bring back',async()=>{
      const touched=new Set(items.flatMap(i=>i.from?[i.path,i.from]:[i.path]));
      const plan=bringBack(now.current,past,scope,touched);
      const restored=plan.restore.length,gone=plan.remove.length;
      const skipped=plan.skipped?` ${count(plan.skipped,'protected path')} skipped.`:'';
      if(!restored&&!gone)throw Error('Nothing here differs from now, so there is nothing to bring back.'+skipped);
      const newer=gone===1?'newer one':'newer ones';
      const question=restored&&gone?`Bring back ${count(restored)} and delete ${gone} ${newer}?`:restored?`Bring back ${count(restored)}?`:`Delete ${gone} ${newer}?`;
      confirmAction('Bring back',question+skipped,()=>run('Bringing back',async()=>{
        await stageBack({items,plan,now:now.current,read:sha=>api.readBlob(repo,sha),stage:next=>stage(next,`Brought back ${count(restored+gone)} from ${new Date(date).toLocaleDateString()}`)});
        choose(new Set());
        backToNow();
      }));
    });
  }
  const load=async(path:string)=>{
    const item=!frozen&&items.find(i=>i.path===path&&!i.remove);
    if(item)return item.file;
    const entry=lookup(path);
    if(!entry)throw Error('This file is no longer here. Refresh and try again.');
    return api.readBlob(repo,entry.sha);
  };
  function open(row:Row){
    if(row.folder)return visit(row.path);
    if(row.status==='Deleted')return notify(row.item?.from?`This file moved to ${row.item.path}.`:'This file is set to be deleted. Undo that to open it.');
    void run('Opening '+row.name,async()=>present(row.path,await load(row.path),row.entry));
  }
  function verify(path:string){
    if(!allowed(path))throw Error('That name is private or not allowed. Try another one.');
    const key=keyOf(path);
    if(items.some(i=>keyOf(i.path)===key||i.from&&keyOf(i.from)===key)||tree.current.get(parentOf(path))?.some(e=>keyOf(e.path)===key))throw Error(`${nameOf(path)} is already used here.`);
    for(let parent=parentOf(path);parent;parent=parentOf(parent)){
      const entry=lookup(parent);
      if(entry&&!directory(entry)||items.some(i=>i.path===parent))throw Error(`${parent} is a file, not a folder.`);
    }
  }
  async function inside(targets:Target[]){
    const entries=targets.flatMap(t=>t.entry&&!t.item?[t.entry]:[]);
    const {files,skipped}=await collect(entries,read,occupied(items));
    const own=items.filter(i=>!i.remove&&targets.some(t=>within(i.path,t.path)));
    const seen=items.flatMap(i=>i.from?[i.path,i.from]:[i.path]).filter(path=>lookup(path)&&targets.some(t=>path.startsWith(t.path+'/')));
    return {paths:[...new Set([...own.map(i=>i.path),...files.keys()])],left:Math.max(0,skipped-seen.length)};
  }
  function remove(targets:Target[]){
    if(frozen)return;
    void run('Deleting',async()=>{
      const {paths,left}=await inside(targets);
      if(!paths.length)throw Error('Nothing here can be deleted.');
      const [first]=targets;
      const label=targets.length>1?`Deleted ${count(paths.length)}`:`Deleted ${nameOf(first.path)}${first.folder?` and ${count(paths.length)} inside`:''}`;
      stage(drop(items,paths,path=>lookup(path)?.sha),label,left?` ${count(left,'protected file')} kept.`:'');
      choose(new Set());close();
    });
  }
  function rename(target:Target){
    if(frozen)return;
    const {path,folder}=target;
    prompt('Rename or move',{text:'Change the name, or change the folders in front of it to move it.',field:{label:'Path',value:path},main:{label:'Save',action:value=>{
      const to=value.trim().replace(/^\/+|\/+$/g,'');
      if(to===path)return;
      void run('Moving '+nameOf(path),async()=>{
        if(folder&&within(to,path))throw Error('A folder cannot go inside itself.');
        const {paths,left}=folder?await inside([target]):{paths:[path],left:0};
        if(!paths.length||left)throw Error('This folder has protected files, so it cannot be moved here.');
        if(paths.length>200)throw Error('Move folders of up to 200 files at a time.');
        const place=(from:string)=>to+from.slice(path.length);
        const original=folder?undefined:items.find(i=>i.path===path)?.from;
        for(const from of paths)if(place(from)!==original)verify(place(from));
        const blobs:Blob[]=[];
        await pool(paths,4,async(from,i)=>{blobs[i]=await load(from);});
        const next=paths.reduce((list,from,i)=>shift(list,from,place(from),blobs[i],lookup(from)?.sha),items);
        stage(next,parentOf(to)===parentOf(path)?`Renamed ${nameOf(path)} to ${nameOf(to)}`:`Moved ${nameOf(path)} to ${parentOf(to)||'the top level'}`);
        choose(new Set());
        if(file)await present(to,blobs[0]);
      });
    }}});
  }
  function moveInto(targets:Row[],to:string){
    const moving=targets.filter(t=>parentOf(t.path)!==to&&!within(to,t.path)&&!targets.some(other=>other!==t&&other.folder&&within(t.path,other.path)));
    if(!moving.length)return;
    void run('Moving '+(moving.length>1?count(moving.length,'item'):moving[0].name),async()=>{
      const pairs:[string,string][]=[];
      for(const target of moving){
        const {paths,left}=target.folder?await inside([target]):{paths:[target.path],left:0};
        if(!paths.length||left)throw Error(`${target.name} has protected files, so it cannot be moved here.`);
        const base=parentOf(target.path);
        for(const from of paths)pairs.push([from,(to?to+'/':'')+from.slice(base?base.length+1:0)]);
      }
      if(pairs.length>200)throw Error('Move up to 200 files at a time.');
      if(new Set(pairs.map(([,path])=>keyOf(path))).size<pairs.length)throw Error('Two of these files share a name. Move them one at a time.');
      for(const [from,path] of pairs)if(items.find(i=>i.path===from)?.from!==path)verify(path);
      const blobs:Blob[]=[];
      await pool(pairs,4,async([from],i)=>{blobs[i]=await load(from);});
      const next=pairs.reduce((list,[from,path],i)=>shift(list,from,path,blobs[i],lookup(from)?.sha),items);
      stage(next,`Moved ${moving.length>1?count(moving.length,'item'):moving[0].name} to ${to||'the top level'}`);
      choose(new Set());
    });
  }
  const into=(path:string):Landing=>({
    onDragOver:e=>{
      if(!held.current.some(row=>parentOf(row.path)!==path&&!within(path,row.path)))return;
      e.preventDefault();
      e.dataTransfer.dropEffect='move';
      e.currentTarget.setAttribute('data-over','');
    },
    onDragLeave:e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))e.currentTarget.removeAttribute('data-over');},
    onDrop:e=>{
      e.currentTarget.removeAttribute('data-over');
      if(!held.current.length)return;
      e.preventDefault();
      const targets=held.current;
      held.current=[];
      moveInto(targets,path);
    },
  });
  function peek({folder,item,entry,locked}:Row){
    if(!folder&&!item&&!locked&&entry?.size!==undefined&&entry.size<=262144)void api.readBlob(repo,entry.sha).catch(()=>undefined);
  }
  function create(folder:boolean){
    if(frozen)return;
    toggle('');
    prompt(folder?'New folder':'New file',{text:folder?'Git keeps a folder once it has a file in it, so add one after this.':`It will be created in ${dir||'the top level'}.`,field:{label:'Name',value:''},main:{label:'Create',action:value=>{
      const name=value.trim().replace(/^\/+|\/+$/g,'');
      const path=dir?dir+'/'+name:name;
      void run('Creating '+name,async()=>{
        verify(path);
        if(folder)return visit(path);
        const blob=new Blob(['']);
        stage(put(items,[{path,file:blob}]),'Created '+nameOf(path));
        reset();
        await present(path,blob);
      });
    }}});
  }
  function save(blob:Blob,now?:boolean){
    if(!file||frozen)return;
    const {path,entry}=file;
    const next=put(items,[{path,file:blob,base:entry?.sha}]);
    stage(next,'Edited '+nameOf(path));
    edit(false);
    if(now)commit(next,path);
  }
  function commit(next:Item[],path:string){
    prompt('Commit now',{text:`Sends only ${nameOf(path)} to ${branch}. Your other changes stay here.`,field:{label:'Commit title',value:'Update '+nameOf(path)},note:'Description',main:{label:'Commit to '+branch,action:(value,note)=>void run('Committing',()=>s.commitNow(next.filter(i=>i.path===path),joinMessage(value.trim(),note.trim()),next.filter(i=>i.path!==path)))}});
  }
  function swap(files:File[]){
    if(!files.length||frozen)return;
    void run('Comparing folders',async()=>{
      const incoming=files.map(f=>({path:f.webkitRelativePath.split('/').slice(1).join('/'),file:f}));
      const remote=await collect(tree.current.get('')||[],read,new Set());
      const result=await replacement(remote.files,incoming);
      confirmAction('Replace project',`${count(result.changes.length)} from your folder will take over ${repo}, and ${count(result.trash.size)} not in it will be deleted. This replaces your current changes. You can undo it, and nothing is sent yet.`,()=>stage([...result.changes,...deletions(result.trash)],'Replaced the project'));
    });
  }
  const arrangeAs=(next:string)=>{display(next);try{localStorage.setItem('lift-view',next);}catch{return;}};
  const trailOf=dir?dir.split('/').map((name,i,all)=>({name,path:all.slice(0,i+1).join('/')})):[];
  const latest=file&&(!frozen&&items.find(i=>i.path===file.path&&!i.remove)?.file||file.blob);
  const strip=back&&<Rewind commits={back.commits} value={back.index} loading={loading} more={back.more} onChange={slide} onOlder={older} onClose={backToNow}/>;

  return <div className="explorer" data-rail={items.length>0||s.trail.steps.length>0}>
    {versions?<section className="card"><div className="remote">
      <button onClick={()=>setVersions(undefined)}>Back</button>
      <strong>Past versions of {nameOf(versions.path)}</strong>
      {versions.commits.map(c=><article key={c.sha}><button onClick={()=>openVersion(c)}>{c.title}</button><small>{c.author} · {new Date(c.date).toLocaleString()}</small></article>)}
    </div></section>
    :file&&latest?<div className="card">{strip}<Viewer key={file.path} file={file} latest={latest} dirty={dirty} direct={!d.mirror} edit={edit} back={()=>guard(close)} save={save}
      replace={next=>guard(()=>void run('Replacing',async()=>{
        stage(put(items,[{path:file.path,file:next,base:file.entry?.sha}]),'Replaced '+nameOf(file.path));
        await present(file.path,next,file.entry);
      }))}
      past={whole&&root?()=>pastVersions(file.path):undefined}
      bring={frozen?()=>bring({kind:'file',path:file.path}):undefined}
      rename={()=>rename({path:file.path,folder:false,entry:file.entry})}
      remove={()=>guard(()=>remove([{path:file.path,folder:false,entry:file.entry,item:items.find(i=>i.path===file.path)}]))}/></div>
    :<section className="card">
      {picked.length>0?<div className="bar picking">
        <button aria-label="Clear selection" title="Clear selection" onClick={()=>choose(new Set())}><X/></button>
        <strong>{picked.length} selected</strong>
        <div className="barEnd">
          {picked.length===1&&<button onClick={()=>rename(picked[0])}><PencilLine/>Rename</button>}
          <button className="danger" onClick={()=>remove(picked)}><Trash2/>Delete</button>
        </div>
      </div>:<div className="bar">
        <div className="crumbs">
          <button title="Top level" {...into('')} onClick={()=>visit('')} aria-current={dir?undefined:'page'}>{nameOf(repo)}</button>
          {trailOf.map(({name,path})=><span key={path}><ChevronRight/><button {...into(path)} aria-current={path===dir?'page':undefined} onClick={()=>visit(path)}>{name}</button></span>)}
        </div>
        <div className="barEnd">
          <button aria-label="Rewind" title={whole?'Rewind':'This repository is too large to rewind here.'} disabled={!whole||!root} onClick={openRewind}><History/></button>
          <button aria-label="Refresh" title="Refresh" onClick={()=>refresh(n=>n+1)}><RefreshCw/></button>
          <button aria-label={view==='grid'?'Show as list':'Show as grid'} title={view==='grid'?'Show as list':'Show as grid'} onClick={()=>arrangeAs(view==='grid'?'list':'grid')}>{view==='grid'?<List/>:<LayoutGrid/>}</button>
          {!frozen&&<><div className="popup">
            <button className="outlineBtn" onClick={menuButton('new')}><Plus/>New</button>
            {menu==='new'&&<aside><button onClick={()=>create(false)}><FilePlus2/>File</button><button onClick={()=>create(true)}><FolderPlus/>Folder</button></aside>}
          </div>
          <div className="popup">
            <button className="primary" onClick={menuButton('upload')}><Upload/>Upload<ChevronDown/></button>
            {menu==='upload'&&<aside>
              <button onClick={()=>s.pick()}><Upload/>Upload files</button>
              <button onClick={()=>s.pick(true)}><FolderUp/>Upload folder</button>
              {!dir&&!d.mirror&&<button onClick={()=>{toggle('');project.current?.click();}}><FolderSync/>Replace project</button>}
            </aside>}
          </div></>}
        </div>
      </div>}
      <label className="search"><Search/><input type="search" value={query} aria-label="Find files" placeholder={whole?'Find a file in any folder':'Find in opened folders'} onChange={e=>{type(e.target.value);if(selection.size)choose(new Set());}}/><kbd>/</kbd></label>
      {!whole&&<p className="rewindNote tooBig">This repository is too large to rewind here.</p>}
      {strip}
      {frozen&&<div className="bringAll"><button className="outlineBtn" disabled={!!s.busy||loading} onClick={()=>bring(dir?{kind:'folder',path:dir}:{kind:'all'})}>Bring back {dir?nameOf(dir):'everything'}</button></div>}
      <input ref={project} type="file" multiple hidden {...{webkitdirectory:''}} onChange={e=>{const files=Array.from(e.target.files||[]);e.target.value='';swap(files);}}/>
      {error&&dirs&&<p className="notice stale" role="alert"><span>Could not refresh, so these files may be out of date. {error}</span><button className="outlineBtn" onClick={()=>refresh(n=>n+1)}><RefreshCw/>Try again</button></p>}
      {error&&!dirs?<div className="blank"><h3>Could not open this repository</h3><p>{error}</p><button className="outlineBtn" onClick={()=>refresh(n=>n+1)}><RefreshCw/>Try again</button></div>
      :!dirs?<div className="loading" role="status" aria-label="Opening repository">{[62,40,74,51,33].map(width=><i key={width} style={{width:width+'%'}}/>)}</div>
      :!rows.length?<div className="blank"><Glyph path="" folder big/><h3>{seek.trim()?'No files match':dir?'This folder is empty':'This repository is empty'}</h3><p>{seek.trim()?'Try part of a file or folder name.':'Drop or paste files here, or use New and Upload above.'}</p></div>
      :<FileList key={dir+view} readOnly={frozen} bring={row=>bring({kind:row.folder?'folder':'file',path:row.path})} rows={rows} view={view} flat={!!seek.trim()} focus={walked.current} up={()=>{if(dir)visit(parentOf(dir));}} peek={peek} hold={list=>{held.current=list;}} into={into} selection={selection} sort={sort} choose={choose} order={order} open={open} rename={rename} remove={remove}
        undo={row=>stage(items.filter(i=>i!==row.item),`Undid changes to ${row.name}`)}
        fetch={row=>void run('Downloading '+row.name,async()=>saveFile(await load(row.path),row.name))}/>}
    </section>}
    <Steps state={s} review/>
  </div>;
}
