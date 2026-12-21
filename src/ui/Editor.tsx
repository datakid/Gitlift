import {useState,useEffect,useRef} from 'react';
import {EditorView,keymap,lineNumbers} from '@codemirror/view';
import {EditorState} from '@codemirror/state';
import {defaultKeymap,history,historyKeymap} from '@codemirror/commands';
import {unifiedMergeView} from '@codemirror/merge';
import {text} from '../core/diff';
export default function Editor({file,original,save,dirty}:{file:Blob;original?:Blob;save:(blob:Blob)=>void;dirty?:(value:boolean)=>void}){
  const parent=useRef<HTMLDivElement>(null),editor=useRef<EditorView|null>(null);
  const latest=useRef(save);
  useEffect(()=>{latest.current=save;},[save]);
  const [error,warn]=useState(''),[ready,set]=useState(false);
  useEffect(()=>{
    let active=true;
    set(false);warn('');
    Promise.all([text(file),original?text(original):undefined]).then(([doc,base])=>{
      if(!active||!parent.current)return;
      const stage=()=>{if(editor.current)latest.current(new Blob([editor.current.state.sliceDoc()]));};
      const view=new EditorView({parent:parent.current,doc,extensions:[
        lineNumbers(),history(),keymap.of([{key:'Mod-s',run:()=>{stage();return true;}},...defaultKeymap,...historyKeymap]),EditorView.lineWrapping,
        EditorView.updateListener.of(update=>{if(update.docChanged)dirty?.(true);}),
        EditorState.lineSeparator.of(doc.includes('\r\n')?'\r\n':'\n'),
        EditorView.theme({'&':{maxHeight:'52vh',fontSize:'14px',border:'1px solid var(--line)'},'.cm-scroller':{overflow:'auto'},'.cm-gutters':{background:'var(--hover)',color:'var(--soft)'},'.cm-content':{caretColor:'var(--ink)'}}),
        base===undefined?[]:unifiedMergeView({original:base,highlightChanges:true,mergeControls:true})
      ]});
      editor.current=view;set(true);
    }).catch(e=>{if(active)warn(e.message);});
    return ()=>{active=false;editor.current?.destroy();editor.current=null;};
  },[file,original]);
  return <><div ref={parent}/>{error?<p>{error}</p>:<button className="outlineBtn" disabled={!ready} onClick={()=>{if(editor.current)save(new Blob([editor.current.state.sliceDoc()]));}}>Stage edited text</button>}</>;
}
