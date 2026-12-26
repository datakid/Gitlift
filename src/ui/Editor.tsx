import {useState,useEffect,useRef} from 'react';
import {EditorView,keymap,lineNumbers,highlightActiveLine} from '@codemirror/view';
import {EditorState} from '@codemirror/state';
import {defaultKeymap,history,historyKeymap,indentWithTab} from '@codemirror/commands';
import {unifiedMergeView} from '@codemirror/merge';
import {text} from '../core/diff';
type Props={file:Blob;original?:Blob;direct?:boolean;readOnly?:boolean;save:(blob:Blob,now?:boolean)=>void;dirty?:(value:boolean)=>void};
export default function Editor({file,original,direct,readOnly,save,dirty}:Props){
  const parent=useRef<HTMLDivElement>(null),editor=useRef<EditorView|null>(null);
  const latest=useRef(save);
  const [error,warn]=useState(''),[ready,set]=useState(false),[touched,touch]=useState(false);
  const send=(now?:boolean)=>{
    if(!editor.current)return;
    latest.current(new Blob([editor.current.state.sliceDoc()]),now);
    touch(false);
  };
  useEffect(()=>{latest.current=save;},[save]);
  useEffect(()=>{
    let active=true;
    set(false);warn('');touch(false);
    Promise.all([text(file),original?text(original):undefined]).then(([doc,base])=>{
      if(!active||!parent.current)return;
      const view=new EditorView({parent:parent.current,doc,extensions:[
        lineNumbers(),history(),highlightActiveLine(),EditorState.readOnly.of(!!readOnly),EditorView.editable.of(!readOnly),keymap.of([{key:'Mod-s',run:()=>{if(!readOnly)send();return true;}},...defaultKeymap,...historyKeymap,indentWithTab]),EditorView.lineWrapping,
        EditorView.contentAttributes.of({'aria-label':'File contents'}),
        EditorView.updateListener.of(update=>{if(update.docChanged){dirty?.(true);touch(true);}}),
        EditorState.lineSeparator.of(doc.includes('\r\n')?'\r\n':'\n'),
        EditorView.theme({'&':{height:base===undefined?'100%':'52vh',fontSize:'14px'},'&.cm-focused':{outline:'none'},'.cm-scroller':{overflow:'auto',fontFamily:'var(--mono)',lineHeight:'1.65'},'.cm-gutters':{background:'transparent',color:'var(--soft)',border:'0'},'.cm-content':{caretColor:'var(--accent)',padding:'14px 0'},'.cm-activeLine':{background:'color-mix(in srgb, var(--accent) 7%, transparent)'}}),
        base===undefined?[]:unifiedMergeView({original:base,highlightChanges:true,mergeControls:true})
      ]});
      editor.current=view;set(true);
    }).catch(e=>{if(active)warn(e.message);});
    return ()=>{active=false;editor.current?.destroy();editor.current=null;};
  },[file,original,readOnly]);
  return <div className="editor">
    <div className="code" ref={parent}/>
    {error?<p className="hint">{error}</p>:readOnly?<div className="editorBar"><span>Read only</span></div>:<div className="editorBar">
      <span>{touched?'Unsaved edits':ready?'No unsaved edits':'Loading…'}</span>
      {direct&&<button className="outlineBtn" disabled={!touched} onClick={()=>send(true)}>Commit now</button>}
      <button className="primary" disabled={!ready||!original&&!touched} onClick={()=>send()}>{original?'Use merged file':'Save change'}</button>
    </div>}
  </div>;
}
