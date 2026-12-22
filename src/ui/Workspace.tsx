import {Upload} from 'lucide-react';
import './remote.css';
import type {WorkspaceState} from '../state/useWorkspace';
import {Branches} from './Branches';
import {ChangesPanel} from './ChangesPanel';
import {Destination} from './Destination';
import {Nav} from './Nav';
import {RepositoryBrowser} from './RepositoryBrowser';
import {Steps} from './Steps';
import {Timeline} from './Timeline';
export function Workspace({state:s}:{state:WorkspaceState}){
  const {d,page,accounts,revision,drag,explorer}=s;
  const single=!!(accounts[d.provider]&&d.repo&&d.branch&&!d.mirror);
  const scope=JSON.stringify([d.provider,d.repo,d.branch,revision]);
  const remote=page==='History'||page==='Branches';
  return <>
    <Nav state={s}/>
    <main>
      {s.signIn&&<p className="signIn" role="status">{s.signIn}<button onClick={()=>s.status('')}>Dismiss</button></p>}
      <div className="page" hidden={page!=='Files'}><RepositoryBrowser state={s}/></div>
      {page==='Changes'&&<div className="split"><ChangesPanel state={s}/><div className="rail"><Destination state={s}/><Steps state={s}/></div></div>}
      {remote&&<section className="card remotePage">
        <div className="bar"><h2>{page==='History'?'Commit history':'Branches and proposals'}</h2></div>
        {!single?<div className="blank"><h3>Open one repository first</h3><p>This page works with a single connected repository and branch.</p></div>
          :page==='History'?<Timeline key={scope} state={s}/>:<Branches key={scope} state={s}/>}
      </section>}
      {drag&&<div className="dropzone"><Upload/><strong>Drop to upload</strong><span>into {explorer.current.folder||'the top level'}</span></div>}
    </main>
  </>;
}
