import {useRef,useState,type KeyboardEvent} from 'react';
import {ArrowDown,ArrowUp,Download,Lock,PencilLine,Trash2,Undo2} from 'lucide-react';
import {parentOf,sizeOf,type Row,type Sort} from '../core/explorer';
import {bytes} from '../state/useWorkspace';
import {Glyph} from './Icon';
import {More} from './More';
type Props={
  rows:Row[];
  view:string;
  flat:boolean;
  selection:Set<string>;
  sort:Sort;
  choose:(paths:Set<string>)=>void;
  order:(sort:Sort)=>void;
  open:(row:Row)=>void;
  undo:(row:Row)=>void;
  rename:(row:Row)=>void;
  remove:(rows:Row[])=>void;
  fetch:(row:Row)=>void;
};
export const selectable=(row:Row)=>!row.locked&&row.status!=='Deleted';

export function FileList({rows,view,flat,selection,sort,choose,order,open,undo,rename,remove,fetch}:Props){
  const [limit,extend]=useState(200);
  const anchor=useRef(-1);
  const grid=view==='grid';
  const choices=rows.filter(selectable);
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
  function keys(e:KeyboardEvent<HTMLDivElement>){
    const step=({ArrowDown:1,ArrowRight:grid?1:0,ArrowUp:-1,ArrowLeft:grid?-1:0} as Record<string,number>)[e.key];
    if(step){
      const buttons=[...e.currentTarget.querySelectorAll<HTMLButtonElement>('.open')];
      const at=buttons.findIndex(button=>button.parentElement===(document.activeElement as Element)?.closest('.item'));
      buttons[Math.max(0,Math.min(buttons.length-1,at+step))]?.focus();
      e.preventDefault();
    }else if(e.key==='Delete'){
      const path=(document.activeElement as Element)?.closest<HTMLElement>('.item')?.dataset.path;
      const targets=picked.length?picked:choices.filter(row=>row.path===path);
      if(targets.length){e.preventDefault();remove(targets);}
    }else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'){
      e.preventDefault();
      choose(new Set(choices.map(row=>row.path)));
    }
  }
  const head=(by:Sort['by'],label:string)=><button onClick={()=>order({by,down:sort.by===by&&!sort.down})}>{label}{sort.by===by&&(sort.down?<ArrowDown/>:<ArrowUp/>)}</button>;
  return <div className="files" data-view={view} data-picking={picked.length>0} onKeyDown={keys}>
    <div className="columns">
      <input type="checkbox" aria-label="Select all" disabled={!choices.length} checked={all} ref={box=>{if(box)box.indeterminate=picked.length>0&&!all;}} onChange={()=>choose(all?new Set():new Set(choices.map(row=>row.path)))}/>
      {head('name','Name')}
      {head('size','Size')}
    </div>
    <div className="items" role="list">
      {rows.slice(0,limit).map((row,index)=>{
        const {path,name,folder,status,locked,changes}=row;
        const size=sizeOf(row);
        return <div className="item" role="listitem" key={path} data-path={path} data-status={status} data-on={selection.has(path)}>
          <input type="checkbox" disabled={!selectable(row)} checked={selection.has(path)} aria-label={'Select '+name} onChange={e=>toggle(index,(e.nativeEvent as MouseEvent).shiftKey)}/>
          <button className="open" disabled={locked&&!folder} title={path} onClick={()=>open(row)}>
            <Glyph path={path} folder={folder} big={grid}/>
            <span className="name">{name}{flat&&parentOf(path)&&<small>{parentOf(path)}</small>}</span>
          </button>
          <span className="state">{status?<b data-status={status}>{status}</b>:changes?<b>{changes} changed</b>:locked?<Lock aria-label="Protected"/>:null}</span>
          <span className="size">{!folder&&size!==undefined?bytes(size):''}</span>
          <span className="acts">
            {row.item?<button title="Undo this change" aria-label={'Undo change to '+name} onClick={()=>undo(row)}><Undo2/></button>
              :!folder&&!locked&&<button className="extra" title="Download" aria-label={'Download '+name} onClick={()=>fetch(row)}><Download/></button>}
            {selectable(row)&&<>
              <button title="Rename or move" aria-label={'Rename '+name} onClick={()=>rename(row)}><PencilLine/></button>
              <button title="Delete" aria-label={'Delete '+name} onClick={()=>remove([row])}><Trash2/></button>
            </>}
          </span>
        </div>;
      })}
    </div>
    {rows.length>limit&&<More left={rows.length-limit} next={()=>extend(limit+300)}/>}
  </div>;
}
