import {lazy,Suspense,useState} from 'react';
import {CommitFields} from './CommitFields';
import {DiffView} from './DiffView';
import {More} from './More';
import { reviewPitch, type WorkspaceState } from '../state/useWorkspace';
const Editor=lazy(()=>import('./Editor'));
export function ReviewDialog({state}:{state:WorkspaceState}){
  const {modal,review,d,destinations,busy,push,warning,checked,prepare,gate}=state;
  const [merge,edit]=useState<{snapshot:typeof review;key:string;original:Blob}>();
  const [proposal,set]=useState<{snapshot:typeof review;source:string;title:string;description:string}>();
  const pitch=proposal&&proposal.snapshot===review?proposal:undefined;
  const [limit,extend]=useState(60);
  const [accepted,accept]=useState<typeof review>();
  if(modal!=='Review push') return null;
  if(!review) return warning&&!busy?<button className="outlineBtn" onClick={()=>{checked.current.set(warning.file,warning.path);prepare();}}>I checked {warning.path} for secrets — include it anyway this session</button>:state.error&&!busy?<button className="outlineBtn" onClick={prepare}>Try again</button>:null;
  const conflicts=review.some(r=>r.rows.some(row=>row.conflict));
  const changed=review.some(r=>r.changes.length);
  return <><CommitFields id="reviewTitle" disabled={!!busy} value={d.message} onChange={message=>state.patch({message})}/>
    {d.mirror&&<p>Push order: {destinations.map(t=>t.provider).join(' → ')}. A completed commit stays in history.</p>}
    {destinations.map((t,k)=><div key={t.provider+review[k].sha}>
      <strong>{t.provider} · {t.repo} / {t.branch} · {review[k].sha?.slice(0,8)||'First commit'}</strong>
      <p>{review[k].upserts.length} files to write, {review[k].deletions.length} to delete{review[k].rows.length>review[k].changes.length?`, ${review[k].rows.length-review[k].changes.length} unchanged and skipped`:''}. You can undo this later with a revert.</p>
      {review[k].rows.filter(row=>row.status!=='No change').slice(0,limit).map(({item,status,old,conflict,prior,remoteChanged})=><div key={item.path}>
        {conflict&&<p className="error">Remote file changed since staging. Check the latest version below.</p>}
        {remoteChanged&&<DiffView label={`Remote ${!prior?'addition':!old?'deletion':'edit'} · ${item.from||item.path}`} onError={state.expire} load={async()=>[prior?await state.service(t.provider).readBlob(t.repo,prior):new Blob(),old?await state.service(t.provider).readBlob(t.repo,old):new Blob()]}/>}
        {conflict&&!item.remove&&old&&(merge&&merge.snapshot===review&&merge.key===t.provider+item.path?<Suspense fallback="Loading editor…"><Editor original={merge.original} file={item.file} save={file=>{state.stage(d.items.map(i=>i===item?{...i,file,base:old}:i),'Merged '+item.path);edit(undefined);state.open();state.notify('Merged file staged. Review again before pushing.');}}/></Suspense>:<button disabled={!!busy} className="outlineBtn" onClick={()=>state.run('Reading latest file',async()=>edit({snapshot:review,key:t.provider+item.path,original:await state.service(t.provider).readBlob(t.repo,old)}))}>Resolve in editor</button>)}
        {merge?.snapshot===review&&merge.key===t.provider+item.path&&<button onClick={()=>edit(undefined)}>Cancel editing</button>}
        <DiffView label={`${status} · ${item.from?item.from+' → ':''}${item.path}`} onError={state.expire} load={async()=>[old?await state.service(t.provider).readBlob(t.repo,old):new Blob(),item.remove?new Blob():item.file]}/>
      </div>)}
      {review[k].changes.length>limit&&<More left={review[k].changes.length-limit} next={()=>extend(limit+100)}/>}
    </div>)}
    {!d.mirror&&review[0].sha&&changed&&<>{!(gate==='review'&&!pitch)&&<button disabled={!!busy} className="outlineBtn" onClick={()=>set(pitch?undefined:{snapshot:review,...reviewPitch(d.message)})}>{pitch?'Cancel proposal':`Propose changes to ${d.branch}`}</button>}
      {pitch&&<><label>New branch<input disabled={!!busy} value={pitch.source} onChange={e=>set({...pitch,source:e.target.value})}/></label><label>Proposal title<input disabled={!!busy} value={pitch.title} onChange={e=>set({...pitch,title:e.target.value})}/></label><label>Description<textarea disabled={!!busy} value={pitch.description} onChange={e=>set({...pitch,description:e.target.value})}/></label><p>Create {pitch.source||'a new branch'}, commit there and open a request into {d.branch}. The target stays unchanged until merge.</p></>}
    </>}
    {conflicts&&accepted!==review?<button className="outlineBtn" onClick={()=>accept(review)}>Apply my changes over the latest versions</button>
      :gate==='review'&&!pitch&&changed?<>
        <button className="primary" disabled={!!busy||merge?.snapshot===review} onClick={()=>set({snapshot:review,...reviewPitch(d.message)})}>Send for review</button>
        <small>pull request into {d.branch}</small>
        <button className="outlineBtn" disabled={!!busy||merge?.snapshot===review} onClick={()=>push()}>Push to {d.branch} anyway</button>
      </>:<button className="primary" disabled={!!busy||!changed||merge?.snapshot===review} onClick={()=>push(pitch)}>{pitch?'Create branch, push & propose':changed?'Confirm push':'Nothing to push'}</button>}
  </>;
}
