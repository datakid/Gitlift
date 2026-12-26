import {memo,useEffect,useRef,useState,type DragEvent,type KeyboardEvent,type RefObject} from 'react';
import {ArrowDown,ArrowUp,Download,History,Lock,PencilLine,Trash2,Undo2} from 'lucide-react';
import {parentOf,sizeOf,type Row,type Sort} from '../core/explorer';
import {bytes} from '../state/useWorkspace';
import {Glyph} from './Icon';
import {More} from './More';
export type Landing={onDragOver:(e:DragEvent<HTMLElement>)=>void;onDragLeave:(e:DragEvent<HTMLElement>)=>void;onDrop:(e:DragEvent<HTMLElement>)=>void};
type Actions={
  open:(row:Row)=>void;
  undo:(row:Row)=>void;
  rename:(row:Row)=>void;
  remove:(rows:Row[])=>void;
  fetch:(row:Row)=>void;
  bring:(row:Row)=>void;
  peek:(row:Row)=>void;
  hold:(rows:Row[])=>void;
  into:(path:string)=>Landing;
};
type Props=Actions&{
  rows:Row[];
  view:string;
  flat:boolean;
  focus:boolean;
  readOnly?:boolean;
  selection:Set<string>;
  sort:Sort;
  choose:(paths:Set<string>)=>void;
  order:(sort:Sort)=>void;
  up:()=>void;
};
type Live=Actions&{toggle:(index:number,range:boolean)=>void;grab:(row:Row)=>void};
export const selectable=(row:Row)=>!row.locked&&row.status!=='Deleted';

const Line=memo(function Line({row,index,on,grid,flat,readOnly,live}:{row:Row;index:number;on:boolean;grid:boolean;flat:boolean;readOnly?:boolean;live:RefObject<Live>}){
  const {path,name,folder,status,locked,changes,note}=row;
  const size=sizeOf(row);
  const timer=useRef(0);
  const free=!readOnly&&selectable(row);
  const act=()=>live.current;
  useEffect(()=>()=>clearTimeout(timer.current),[]);
  return <div className="item" role="listitem" data-path={path} data-status={status} data-on={on} draggable={free}
    onPointerEnter={()=>{timer.current=window.setTimeout(()=>act().peek(row),70);}}
    onPointerLeave={()=>clearTimeout(timer.current)}
    onDragStart={e=>{e.dataTransfer.setData('text/plain',path);e.dataTransfer.effectAllowed='move';act().grab(row);}}
    onDragEnd={()=>act().hold([])}
    {...(folder&&!locked&&!readOnly?live.current.into(path):{})}>
    <input type="checkbox" disabled={!free} checked={on} aria-label={'Select '+name} onChange={e=>act().toggle(index,(e.nativeEvent as MouseEvent).shiftKey)}/>
    <button className="open" disabled={locked&&!folder} title={path} onClick={e=>{
      if(free&&(e.shiftKey||e.ctrlKey||e.metaKey))act().toggle(index,e.shiftKey);
      else act().open(row);
    }}>
      <Glyph path={path} folder={folder} big={grid}/>
      <span className="name">{name}{flat&&parentOf(path)&&<small>{parentOf(path)}</small>}</span>
    </button>
    <span className="state">{status?<b data-status={status}>{status}</b>:note?<b>{note}</b>:changes?<b>{changes} changed</b>:locked?<Lock aria-label="Protected"/>:null}</span>
    <span className="size">{!folder&&size!==undefined?bytes(size):''}</span>
    <span className="acts">
      {row.item?<button title="Undo this change" aria-label={'Undo change to '+name} onClick={()=>act().undo(row)}><Undo2/></button>
        :!folder&&!locked&&<button className="extra" title="Download" aria-label={'Download '+name} onClick={()=>act().fetch(row)}><Download/></button>}
      {readOnly&&!locked&&<button title="Bring back" aria-label={'Bring back '+name} onClick={()=>act().bring(row)}><History/></button>}
      {free&&<>
        <button title="Rename or move" aria-label={'Rename '+name} onClick={()=>act().rename(row)}><PencilLine/></button>
        <button title="Delete" aria-label={'Delete '+name} onClick={()=>act().remove([row])}><Trash2/></button>
      </>}
    </span>
  </div>;
});

export function FileList({rows,view,flat,focus,readOnly,selection,sort,choose,order,up,...actions}:Props){
  const [limit,extend]=useState(200);
  const anchor=useRef(-1);
  const box=useRef<HTMLDivElement>(null);
  const grid=view==='grid';
  const choices=readOnly?[]:rows.filter(selectable);
  const picked=choices.filter(row=>selection.has(row.path));
  const all=picked.length>0&&picked.length===choices.length;
  function toggle(index:number,range:boolean){
    const next=new Set(selection);
    const on=!next.has(rows[index].path);
    const from=range&&anchor.current>=0?anchor.current:index;
    for(const row of rows.slice(Math.min(from,index),Math.max(from,index)+1))
      if(selectable(row)){if(on)next.add(row.path);else next.delete(row.path);}
    anchor.current=index;
    choose(next);
  }
  const grab=(row:Row)=>actions.hold(selection.has(row.path)?picked:[row]);
  const live=useRef<Live>({...actions,toggle,grab});
  live.current={...actions,toggle,grab};
  useEffect(()=>{
    if(focus&&document.activeElement===document.body)box.current?.querySelector<HTMLElement>('.open')?.focus({preventScroll:true});
  },[]);
  function keys(e:KeyboardEvent<HTMLDivElement>){
    const current=(document.activeElement as Element)?.closest<HTMLElement>('.item');
    const lines=()=>[...e.currentTarget.querySelectorAll<HTMLElement>('.item')];
    if(e.key.startsWith('Arrow')){
      const list=lines();
      const across=grid?Math.max(1,list.filter(line=>line.offsetTop===list[0].offsetTop).length):1;
      const step=({ArrowDown:across,ArrowRight:grid?1:0,ArrowUp:-across,ArrowLeft:grid?-1:0} as Record<string,number>)[e.key];
      if(!step)return;
      const at=current?list.indexOf(current):-1;
      list[at<0?0:Math.max(0,Math.min(list.length-1,at+step))]?.querySelector<HTMLElement>('.open')?.focus();
      e.preventDefault();
    }else if(e.key==='Delete'){
      const targets=picked.length?picked:choices.filter(row=>row.path===current?.dataset.path);
      if(targets.length){e.preventDefault();actions.remove(targets);}
    }else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'){
      e.preventDefault();
      choose(new Set(choices.map(row=>row.path)));
    }else if(e.ctrlKey||e.metaKey||e.altKey)return;
    else if(e.key==='Backspace'){e.preventDefault();up();}
    else if(e.key==='Escape'&&picked.length)choose(new Set());
    else if(e.key.toLowerCase()==='x'&&current&&!readOnly){
      const index=rows.findIndex(row=>row.path===current.dataset.path);
      if(index>=0&&selectable(rows[index]))toggle(index,e.shiftKey);
    }
  }
  const head=(by:Sort['by'],label:string)=><button onClick={()=>order({by,down:sort.by===by&&!sort.down})}>{label}{sort.by===by&&(sort.down?<ArrowDown/>:<ArrowUp/>)}</button>;
  return <div className="files" ref={box} data-view={view} data-picking={picked.length>0} data-readonly={readOnly||undefined} onKeyDown={keys}>
    <div className="columns">
      <input type="checkbox" aria-label="Select all" disabled={!choices.length} checked={all} ref={input=>{if(input)input.indeterminate=picked.length>0&&!all;}} onChange={()=>choose(all?new Set():new Set(choices.map(row=>row.path)))}/>
      {head('name','Name')}
      {head('size','Size')}
    </div>
    <div className="items" role="list">
      {rows.slice(0,limit).map((row,index)=><Line key={row.path} row={row} index={index} on={selection.has(row.path)} grid={grid} flat={flat} readOnly={readOnly} live={live}/>)}
    </div>
    {rows.length>limit&&<More left={rows.length-limit} next={()=>extend(limit+300)}/>}
  </div>;
}
