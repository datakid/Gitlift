import {useEffect,useState} from 'react';
import {inspect} from '../core/validate';
import {allowed} from '../core/path';
import type {Props} from './RepositoryBrowser';
import type {Revision,Difference,Entry} from '../providers/types';
import type {Item} from '../core/draft';
import {historyOf,refreshHistory,rememberHistory} from '../providers/trees';
import {DiffView} from './DiffView';
const dayOf=(date:string)=>new Date(date).toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'long',year:'numeric'});
export function Timeline({state:s}:Props){
  const {d,run,service,confirmAction,notify,patch}=s;
  const {provider,repo,branch}=d,api=service(provider);
  const [commits,set]=useState<Revision[]|undefined>(()=>historyOf(provider,repo,branch));
  const [older,setOlder]=useState(()=>(commits?.length||0)>=30);
  const [error,warn]=useState(''),[attempt,retry]=useState(0);
  const [target,type]=useState(''),[revision,pick]=useState<Revision>(),[changes,show]=useState<Difference[]>();
  useEffect(()=>{
    let active=true;
    warn('');
    refreshHistory(provider,repo,branch,()=>api.commits(repo,branch,1)).then(({rows,full})=>{
      if(!active)return;
      setOlder(full);
      set(rows);
    }).catch(e=>{if(active){s.expire(e);warn(e.message);}});
    return ()=>{active=false;};
  },[attempt]);
  function loadOlder(){
    run('Loading history',async()=>{
      const loaded=commits||[];
      const rows=await api.commits(repo,branch,Math.floor(loaded.length/30)+1);
      const seen=new Set(loaded.map(c=>c.sha));
      const next=[...loaded,...rows.filter(c=>!seen.has(c.sha))];
      rememberHistory(provider,repo,branch,next);
      set(next);
      setOlder(rows.length===30);
    });
  }
  const blob=(entry?:Entry)=>entry?api.readBlob(repo,entry.sha):Promise.resolve(new Blob());
  const regular=(e?:Entry)=>!e||e.mode==='100644'||e.mode==='100755';
  function compare(c?:Revision){
    run('Comparing files',async()=>{
      const left=c?c.parents[0]||'':await api.head(repo,branch);
      const right=c?c.sha:await api.head(repo,target);
      if(!right||left===null) throw Error('Choose initialized branches.');
      show(await api.compare(repo,left,right));pick(c);
    });
  }
  function undo(c:Revision,rows:Difference[]){
    confirmAction('Stage revert',`Undo ${c.title} (${c.sha.slice(0,8)}) on ${repo} / ${branch} by staging ${rows.length} inverse changes. Review and push to add a new commit. History will not be erased.`,()=>run('Checking later commits',async()=>{
      if(d.items.length||d.message) throw Error('Finish or export and clear the current draft first.');
      const items:Item[]=[];
      for(const {path,before,after} of rows){
        if(!allowed(path)||!regular(before)||!regular(after)||before&&before.mode!== (after?.mode||'100644')) throw Error(`Cannot safely restore ${path}. Revert on the provider.`);
        items.push({path,file:await blob(before),remove:before?undefined:true,base:after?.sha});
      }
      const draft={...d,items,message:`Revert “${c.title}”`};
      await inspect(draft);
      const now=await api.review(draft);
      if(rows.some(r=>now.blobs.get(r.path)!==r.after?.sha))throw Error('A later commit touched these files. Restore individual files instead.');
      const revert=api.revertCommit,head=now.sha;
      if(revert&&head){
        const paths=rows.map(r=>(!r.before?'Delete ':!r.after?'Restore ':'Replace ')+r.path).join(' · ');
        confirmAction('Confirm revert',`${repo} / ${branch} at ${head.slice(0,8)}: ${paths}. Add a new reverse commit without erasing history. Revert that commit to undo.`,()=>run('Reverting commit',async()=>{
          const url=await revert(repo,branch,c.sha,head);
          s.log(old=>[{url,title:draft.message,target:`${provider} · ${repo} · ${branch}`,date:new Date().toLocaleString()},...old].slice(0,100));
          s.refresh(n=>n+1);notify('Revert committed.');
        }));
      }else {patch({items,message:draft.message});notify('Revert staged. Review & push to finish.');}
    }));
  }
  if(changes)return <div className="remote">
    <button onClick={()=>show(undefined)}>← Back to history</button>
    <strong>{revision?revision.title:`${branch} → ${target}`} · {changes.length} {changes.length===1?'file':'files'}</strong>
    {revision?.body&&<p className="commitBody">{revision.body}</p>}
    {revision&&revision.parents.length<=1&&changes.length>0&&<button onClick={()=>undo(revision,changes)}>Undo this commit · revert</button>}
    {changes.map(({before,after,path})=><article key={path}>
      <DiffView label={`${!before?'New':!after?'Deleted':'Changed'} · ${path}`} onError={s.expire} load={()=>Promise.all([blob(before),blob(after)])}/>
      {regular(after||before)&&allowed(path)&&<button onClick={()=>run('Restoring file',async()=>{await s.add([{path,file:await blob(after||before)}]);})}>Stage {after?'this version':'previous version'}</button>}
    </article>)}
  </div>;
  const days: {day:string;rows:Revision[]}[]=[];
  for(const c of commits||[]){
    const day=dayOf(c.date),last=days[days.length-1];
    if(last&&last.day===day)last.rows.push(c);else days.push({day,rows:[c]});
  }
  return <div className="remote">
    <label>Compare {branch} to<input placeholder="Other branch" value={target} onChange={e=>type(e.target.value)}/></label>
    <button disabled={!target} onClick={()=>compare()}>Compare branch tips</button>
    {error?<p>{error} <button className="link" onClick={()=>retry(n=>n+1)}>Try again</button></p>:(!commits?'Loading history…':!commits.length?'No more commits.':'')}
    {days.map(({day,rows})=><section key={day}>
      <h3>{day}</h3>
      {rows.map(c=><article key={c.sha}><button onClick={()=>compare(c)}>{c.title}</button>{c.body&&<p className="commitLine">{c.body.split('\n')[0]}</p>}<small>{c.author} · {new Date(c.date).toLocaleString()} · <a href={/^https:\/\/(github\.com|gitlab\.com|codeberg\.org)\//.test(c.url)?c.url:undefined} target="_blank" rel="noreferrer">{c.sha.slice(0,8)} ↗</a></small></article>)}
    </section>)}
    {!!commits?.length&&<div className="tools"><button disabled={!older} onClick={loadOlder}>Older</button></div>}
  </div>;
}
