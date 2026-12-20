import {useState} from 'react';
import type {Proposal,Decision} from '../providers/types';
import type {Props} from './RepositoryBrowser';
export function Branches({state:s}:Props){
  const {d,run,confirmAction,service,notify,refresh}=s;
  const {provider,repo,branch}=d;
  const [name,type]=useState('');
  const [rows,set]=useState<Proposal[]>();
  const [detail,view]=useState<Proposal>();
  function decide(p:Proposal,action:Decision){
    const closing=action==='close';
    confirmAction(`${action} #${p.id}`,`${repo}: ${p.title} · ${p.source} (${p.sha?.slice(0,8)}) → ${p.target}. ${closing?'Close without merging. Reopen on the provider.':'This updates the target with the proposed files. Review them on the provider first. Undo with a new revert commit.'}`,()=>run('Updating proposal',async()=>{
      await service(provider).decide(repo,p,action);set(undefined);refresh(v=>v+1);notify('Proposal updated.');
    }));
  }
  return <div className="remote">
    <label>New branch from {branch}<input value={name} placeholder="updates/docs" onChange={e=>type(e.target.value)}/></label>
    <button disabled={!name} onClick={()=>run('Checking branch',async()=>{
      const api=service(provider),sha=await api.head(repo,branch);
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
  </div>;
}
