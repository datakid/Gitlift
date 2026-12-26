import {useEffect,useMemo,useState} from 'react';
import {Lock} from 'lucide-react';
import type {BranchInfo,Proposal,Decision,Difference} from '../providers/types';
import type {Props} from './RepositoryBrowser';
import {branchMemory,rememberBranches} from '../providers/trees';
export function Branches({state:s}:Props){
  const {d,run,confirmAction,service,notify,refresh}=s;
  const {provider,repo,branch}=d;
  const api=service(provider);
  const [name,type]=useState('');
  const [rows,set]=useState<Proposal[]>();
  const [detail,view]=useState<Proposal>();
  const [list,setList]=useState<BranchInfo[]|undefined>(()=>branchMemory(provider,repo));
  const [after,setAfter]=useState<string|undefined>();
  const [filter,setFilter]=useState('');
  const [diff,setDiff]=useState<{name:string;rows:Difference[]}>();
  useEffect(()=>{
    let active=true;
    const load=async()=>{
      if(api.branchList){
        const page=await api.branchList(repo);
        if(!active)return;
        rememberBranches(provider,repo,page.branches);
        setList(page.branches);setAfter(page.after);
      }else{
        const names=await api.branches(repo);
        if(!active)return;
        const rows=names.map(n=>({name:n}));
        rememberBranches(provider,repo,rows);
        setList(rows);
      }
    };
    load().catch(e=>{if(active)s.expire(e);});
    api.proposals(repo).then(p=>{if(active)set(p);}).catch(e=>{if(active)s.expire(e);});
    return ()=>{active=false;};
  },[provider,repo]);
  function loadMore(){
    if(!api.branchList||!after)return;
    run('Loading branches',async()=>{
      const page=await api.branchList!(repo,after);
      const next=[...(list||[]),...page.branches.filter(b=>!(list||[]).some(old=>old.name===b.name))];
      rememberBranches(provider,repo,next);setList(next);setAfter(page.after);
    });
  }
  function decide(p:Proposal,action:Decision){
    const closing=action==='close';
    confirmAction(`${action} #${p.id}`,`${repo}: ${p.title} · ${p.source} (${p.sha?.slice(0,8)}) → ${p.target}. ${closing?'Close without merging. Reopen on the provider.':'This updates the target with the proposed files. Review them on the provider first. Undo with a new revert commit.'}`,()=>run('Updating proposal',async()=>{
      await service(provider).decide(repo,p,action);set(undefined);refresh(v=>v+1);notify('Proposal updated.');
    }));
  }
  function compareWith(row:BranchInfo){
    run('Comparing with '+branch,async()=>{
      const from=await api.head(repo,branch),to=row.sha||await api.head(repo,row.name);
      if(!from||!to)throw Error('Choose initialized branches.');
      setDiff({name:row.name,rows:await api.compare(repo,from,to)});
    });
  }
  function branchFrom(row:BranchInfo){
    run('Checking branch',async()=>{
      const sha=row.sha||await api.head(repo,row.name);
      if(!sha)throw Error('Make a first commit before branching.');
      prompt(row.name);
      function prompt(from:string){type(from);}
      const next=window.prompt('New branch from '+row.name,'updates/'+row.name.split('/').pop());
      if(!next)return;
      confirmAction('Create branch',`Create and switch to ${repo} / ${next} at ${row.name} (${sha.slice(0,8)})? No files change.`,()=>run('Creating branch',async()=>{
        await api.createBranch(repo,next,sha);s.patch({branch:next});notify('Switched to '+next);
      }));
    });
  }
  const shown=useMemo(()=>{
    const q=filter.trim().toLowerCase();
    return (list||[]).filter(b=>b.name.toLowerCase().includes(q));
  },[list,filter]);
  return <div className="remote">
    <label>New branch from {branch}<input value={name} placeholder="updates/docs" onChange={e=>type(e.target.value)}/></label>
    <button disabled={!name} onClick={()=>run('Checking branch',async()=>{
      const sha=await api.head(repo,branch);
      if(!sha) throw Error('Make a first commit before branching.');
      confirmAction('Create branch',`Create and switch to ${repo} / ${name} at ${branch} (${sha.slice(0,8)})? No files change. Switch back with the branch picker.`,()=>run('Creating branch',async()=>{
        await api.createBranch(repo,name,sha);s.patch({branch:name});notify('Switched to '+name);
      }));
    })}>Create branch</button>
    <button onClick={()=>run('Reading proposals',async()=>{view(undefined);set(await service(provider).proposals(repo));})}>List open proposals</button>
    {rows?.length===0&&<p>No open proposals.</p>}
    {rows?.map(row=>{
      const expanded=detail?.id===row.id;
      const p=expanded&&detail?detail:row;
      return <article key={p.id}><strong>#{p.id} · {p.title}</strong><p>{p.source} → {p.target} · {p.state}</p>
      <button aria-expanded={expanded} onClick={()=>expanded?view(undefined):run('Reading proposal',async()=>view(await service(provider).proposal(repo,p.id)))}>{expanded?'Hide details':'View proposal'}</button>
      {expanded&&<><p>{p.description||'No description.'}</p><small>Revision {p.sha?.slice(0,8)||'unavailable'} · Review status: {p.checks||'Check on provider'}</small></>}
      <a href={/^https:\/\/(github\.com|gitlab\.com|codeberg\.org)\//.test(p.url)?p.url:undefined} target="_blank" rel="noreferrer">Review files & checks ↗</a>
      <div className="tools">{(['merge','squash','close'] as const).map(action=><button key={action} onClick={()=>decide(p,action)}>{action}</button>)}</div></article>;})}
    <strong>Branches</strong>
    <input type="search" aria-label="Filter branches" placeholder="Filter branches" value={filter} onChange={e=>setFilter(e.target.value)}/>
    {!list?<p>Loading branches…</p>:!shown.length?<p>No branches match.</p>:shown.map(row=>{
      const request=(rows||[]).find(p=>p.source===row.name)||row.request&&{id:row.request.number,title:row.request.title,url:row.request.url,source:row.name,target:branch,state:'Open',sha:''};
      return <article key={row.name}>
        <strong>{row.name}{row.name===branch&&' · current'}{row.canPush===false&&<Lock aria-label="Cannot push here" title="Cannot push to this branch"/>}</strong>
        {row.title&&<p>{row.title}</p>}
        {row.date&&<small>{row.author?row.author+' · ':''}{new Date(row.date).toLocaleString()}</small>}
        {request&&<a href={/^https:\/\/(github\.com|gitlab\.com|codeberg\.org)\//.test(request.url)?request.url:undefined} target="_blank" rel="noreferrer">#{request.id} {request.title} ↗</a>}
        <div className="tools">
          {row.name!==branch&&<button onClick={()=>s.patch({branch:row.name})}>Switch</button>}
          <button onClick={()=>compareWith(row)}>Compare with current</button>
          <button onClick={()=>{type(row.name);confirmAction('New branch',`Create a new branch from ${row.name}?`,()=>{
            const from=window.prompt('New branch name','updates/'+row.name.split('/').pop());
            if(from)run('Creating branch',async()=>{
              const sha=row.sha||await api.head(repo,row.name);
              if(!sha)throw Error('Make a first commit before branching.');
              await api.createBranch(repo,from,sha);s.patch({branch:from});notify('Switched to '+from);
            });
          });}}>New branch from here</button>
        </div>
        {diff?.name===row.name&&<small>{diff.rows.length?diff.rows.slice(0,40).map(d=>(d.before?'':d.after?'New ':'Deleted ')+d.path).join(' · '):'No differences.'}</small>}
      </article>;
    })}
    {after&&<button onClick={loadMore}>Load more branches</button>}
  </div>;
}
