import {lazy,Suspense,useEffect,useRef,useState} from 'react';
import {ArrowLeft,Download,History,PencilLine,Replace,Trash2} from 'lucide-react';
import {kindOf} from '../core/kind';
import {nameOf,parentOf} from '../core/explorer';
import {bytes} from '../state/useWorkspace';
import type {Entry} from '../providers/types';
import {saveFile} from './files';
import {Glyph} from './Icon';
const Editor=lazy(()=>import('./Editor'));
export type Opened={path:string;blob:Blob;entry?:Entry;editable:boolean;pointer:boolean};
type Props={
  file:Opened;
  latest:Blob;
  dirty:boolean;
  direct:boolean;
  edit:(dirty:boolean)=>void;
  back:()=>void;
  save:(blob:Blob,now?:boolean)=>void;
  replace:(file:File)=>void;
  rename:()=>void;
  remove:()=>void;
  past?:()=>void;
  bring?:()=>void;
};
function Media({blob,path}:{blob:Blob;path:string}){
  const {type,mime}=kindOf(path);
  const [url,link]=useState('');
  const [broken,fail]=useState(false);
  useEffect(()=>{
    const next=URL.createObjectURL(new Blob([blob],{type:mime}));
    link(next);fail(false);
    return ()=>URL.revokeObjectURL(next);
  },[blob,mime]);
  if(!url)return null;
  if(broken)return <p>This browser cannot preview the file. Download it to take a look.</p>;
  if(type==='image')return <img src={url} alt={nameOf(path)} onError={()=>fail(true)}/>;
  if(type==='audio')return <audio controls src={url} onError={()=>fail(true)}/>;
  return <video controls playsInline src={url} onError={()=>fail(true)}/>;
}
export function Viewer({file,latest,dirty,direct,edit,back,save,replace,rename,remove,past,bring}:Props){
  const {path,blob,editable,pointer}=file;
  const kind=kindOf(path);
  const media=kind.type!=='file';
  const [code,show]=useState(!media);
  const input=useRef<HTMLInputElement>(null);
  const editing=editable&&code;
  const readOnly=!!bring;
  return <section className="viewer">
    <div className="viewerHead">
      <button aria-label="Back" title="Back" onClick={back}><ArrowLeft/></button>
      <Glyph path={path}/>
      <div className="title"><strong>{nameOf(path)}{dirty&&<i title="Unsaved edits"/>}</strong><small>{parentOf(path)&&parentOf(path)+' · '}{kind.label}, {bytes(latest.size)}</small></div>
      <div className="acts">
        {media&&editable&&<button aria-pressed={code} onClick={()=>show(!code)} disabled={dirty}>{code?'Preview':readOnly?'View code':'Edit code'}</button>}
        <button title="Download" aria-label="Download" onClick={()=>saveFile(latest,nameOf(path))}><Download/></button>
        {past&&<button title="Past versions" aria-label="Past versions" disabled={dirty} onClick={past}><History/></button>}
        {bring?<button className="outlineBtn" onClick={bring}>Bring back</button>:<>
          <button title="Replace with another file" aria-label="Replace with another file" onClick={()=>input.current?.click()}><Replace/></button>
          <button title="Rename or move" aria-label="Rename or move" disabled={dirty} onClick={rename}><PencilLine/></button>
          <button title="Delete" aria-label="Delete" onClick={remove}><Trash2/></button>
        </>}
      </div>
      <input ref={input} type="file" hidden onChange={e=>{const next=e.target.files?.[0];e.target.value='';if(next)replace(next);}}/>
    </div>
    {pointer&&<p className="notice">This is a Git LFS pointer. The real file is stored separately, so edit it with Git LFS on your computer.</p>}
    {editing?<Suspense fallback={<p className="blank">Loading editor…</p>}><Editor file={blob} dirty={edit} save={save} direct={direct} readOnly={readOnly}/></Suspense>
      :media?<div className="stage"><Media blob={latest} path={path}/></div>
      :<div className="blank">
        <Glyph path={path} big/>
        <h3>{latest.size>1048576?'Too large to edit here':'This file is not text'}</h3>
        <p>{readOnly?'Download it, or bring this version back.':'Download it, change it in the right app, then replace it here. The new version is sent byte for byte.'}</p>
        <div className="buttons">
          <button className="outlineBtn" onClick={()=>saveFile(latest,nameOf(path))}><Download/>Download</button>
          {!readOnly&&<button className="primary" onClick={()=>input.current?.click()}><Replace/>Replace file</button>}
        </div>
      </div>}
  </section>;
}
