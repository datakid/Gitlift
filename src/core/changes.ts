import type {Item} from './draft';
import {nameOf,parentOf,type Status} from './explorer';

export const statusOf=(item:Item):Status=>item.remove?'Deleted':item.from?'Moved':item.base?'Edited':'New';

const verbs:Record<Status,string>={New:'Add',Edited:'Update',Moved:'Move',Deleted:'Delete'};
export function describe(items:Item[]){
  if(!items.length)return '';
  const kinds=new Set(items.map(statusOf));
  const verb=kinds.size===1?verbs[statusOf(items[0])]:'Update';
  if(items.length===1){
    const [{path,from}]=items;
    if(!from)return `${verb} ${nameOf(path)}`;
    return parentOf(from)===parentOf(path)?`Rename ${nameOf(from)} to ${nameOf(path)}`:`Move ${nameOf(path)} to ${parentOf(path)||'the top level'}`;
  }
  if(items.length===2&&kinds.size===1)return `${verb} ${nameOf(items[0].path)} and ${nameOf(items[1].path)}`;
  let folder=parentOf(items[0].path);
  while(folder&&!items.every(item=>item.path.startsWith(folder+'/')))folder=parentOf(folder);
  return `${verb} ${items.length} files${folder?' in '+folder:''}`;
}

export function put(items:Item[],incoming:Item[]):Item[]{
  const map=new Map(items.map(item=>[item.path,item]));
  const origins=new Map(items.flatMap(item=>item.from?[[item.from,item.path] as const]:[]));
  for(const {path,file,base,mode} of incoming){
    const old=map.get(path);
    const target=origins.get(path);
    const moved=target===undefined?undefined:map.get(target);
    if(moved){
      map.set(moved.path,{path:moved.path,file:moved.file,...(moved.mode&&{mode:moved.mode})});
      origins.delete(path);
    }
    const revision=old?.base||moved?.base||base;
    const kept=mode||old?.mode;
    map.set(path,{path,file,...(old?.from&&{from:old.from}),...(revision&&{base:revision}),...(kept&&{mode:kept})});
  }
  return [...map.values()];
}

export function drop(items:Item[],paths:string[],revision:(path:string)=>string|undefined):Item[]{
  const map=new Map(items.map(item=>[item.path,item]));
  for(const path of paths){
    const old=map.get(path);
    if(old?.remove)continue;
    const target=old?.from||path;
    const base=old?.base||revision(target);
    map.delete(path);
    if(base)map.set(target,{path:target,base,remove:true,file:new Blob()});
  }
  return [...map.values()];
}

export function shift(items:Item[],path:string,to:string,file:Blob,sha?:string):Item[]{
  const old=items.find(item=>item.path===path);
  const from=old?.from||(old?.base||sha?path:undefined);
  const base=old?.base||sha;
  const next:Item={path:to,file,...(from&&from!==to&&{from}),...(base&&{base}),...(old?.mode&&{mode:old.mode})};
  return old?items.map(item=>item===old?next:item):[...items,next];
}
