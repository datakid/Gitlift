import type {Entry} from '../providers/types';
import type {Item} from './draft';
import {allowed} from './path';
import {filterItems} from './ignore';

export const directory=(entry:Entry)=>entry.mode==='040000';
export const editable=(entry:Entry)=>allowed(entry.path)&&['100644','100755'].includes(entry.mode);
export const keyOf=(path:string)=>path.normalize('NFC').toLowerCase();
export const parentOf=(path:string)=>path.slice(0,Math.max(0,path.lastIndexOf('/')));
export const nameOf=(path:string)=>path.slice(path.lastIndexOf('/')+1);
export const within=(path:string,folder:string)=>path===folder||path.startsWith(folder+'/');
export type Status='New'|'Edited'|'Moved'|'Deleted';
export type Row={path:string;name:string;folder:boolean;locked:boolean;changes:number;entry?:Entry;item?:Item;status?:Status;note?:string};

const toRow=(entry:Entry):Row=>{
  const folder=directory(entry);
  return {path:entry.path,name:nameOf(entry.path),folder,entry,locked:folder?!allowed(entry.path):!editable(entry),changes:0};
};
export const sizeOf=({item,entry,status}:Row)=>item&&status!=='Deleted'?item.file.size:entry?.size;
export type Sort={by:'name'|'size';down:boolean};
const collator=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'});
export function arrange(rows:Row[],{by,down}:Sort){
  const names=(a:Row,b:Row)=>collator.compare(a.name,b.name);
  return [...rows].sort((a,b)=>Number(b.folder)-Number(a.folder)||(down?-1:1)*(by==='size'?(sizeOf(a)||0)-(sizeOf(b)||0):names(a,b))||names(a,b));
}

export function search(dirs:Map<string,Entry[]>,items:Item[],query:string):Row[]{
  const words=query.toLowerCase().split(/\s+/).filter(Boolean);
  const hit=(path:string)=>{const text=path.toLowerCase();return words.every(word=>text.includes(word));};
  const rows=new Map<string,Row>();
  for(const entries of dirs.values())for(const entry of entries)if(hit(entry.path))rows.set(entry.path,toRow(entry));
  function mark(path:string,item:Item,status?:Status){
    if(!hit(path))return;
    const row=rows.get(path)||{path,name:nameOf(path),folder:false,locked:false,changes:0};
    row.item=item;row.status=status||(row.entry?'Edited':'New');
    rows.set(path,row);
  }
  for(const item of items){
    if(item.from)mark(item.from,item,'Deleted');
    mark(item.path,item,item.remove?'Deleted':item.from?'Moved':undefined);
  }
  return [...rows.values()];
}

export function listing(dir:string,remote:Entry[],items:Item[]):Row[]{
  const start=dir?dir.length+1:0;
  const rows=new Map<string,Row>();
  for(const entry of remote)rows.set(entry.path,toRow(entry));
  function mark(path:string,item:Item,status?:Status){
    if(dir&&!path.startsWith(dir+'/'))return;
    const cut=path.indexOf('/',start);
    const full=cut<0?path:path.slice(0,cut);
    const row=rows.get(full)||{path:full,name:nameOf(full),folder:cut>=0,locked:false,changes:0};
    if(cut>=0)row.changes++;
    else{row.item=item;row.status=status||(row.entry?'Edited':'New');}
    rows.set(full,row);
  }
  for(const item of items){
    if(item.from)mark(item.from,item,'Deleted');
    mark(item.path,item,item.remove?'Deleted':item.from?'Moved':undefined);
  }
  return [...rows.values()];
}

export function group(entries:Entry[]){
  const dirs=new Map<string,Entry[]>([['',[]]]);
  for(const entry of entries){
    if(!entry.path||!entry.sha||!entry.mode)throw Error('Incomplete repository listing. Refresh and try again.');
    const parent=parentOf(entry.path);
    const rows=dirs.get(parent);
    if(rows)rows.push(entry);else dirs.set(parent,[entry]);
    if(directory(entry)&&!dirs.has(entry.path))dirs.set(entry.path,[]);
  }
  return dirs;
}

export const occupied=(items:Item[])=>new Set(items.flatMap(i=>i.from?[keyOf(i.path),keyOf(i.from)]:[keyOf(i.path)]));

export async function collect(rows:Entry[],read:(folder:Entry)=>Promise<Entry[]>,blocked:Set<string>){
  const files=new Map<string,Entry>();
  const seen=new Set<string>();
  let skipped=0;
  let batch=rows;
  while(batch.length){
    const folders:Entry[]=[];
    for(const entry of batch){
      const {path,sha}=entry;
      if(!sha||!path||seen.has(path))throw Error('Invalid directory listing. Refresh and try again.');
      seen.add(path);
      if(!allowed(path)||blocked.has(keyOf(path)))skipped++;
      else if(directory(entry))folders.push(entry);
      else if(editable(entry))files.set(path,entry);
      else skipped++;
    }
    batch=[];
    for(let i=0;i<folders.length;i+=4){
      const groups=await Promise.all(folders.slice(i,i+4).map(async folder=>{
        const children=await read(folder);
        if(children.some(c=>!c.path.startsWith(folder.path+'/')||c.path.lastIndexOf('/')!==folder.path.length))throw Error('Unexpected folder contents. Refresh before continuing.');
        return children;
      }));
      for(const group of groups)for(const child of group)batch.push(child);
    }
  }
  return {files,skipped};
}

export async function replacement(remote:Map<string,Entry>,incoming:Item[]){
  const valid=await filterItems(incoming);
  if(!valid.length)throw Error('No eligible files in this folder. Nothing changed.');
  const names=new Map<string,string>();
  const folders=new Set<string>();
  for(const path of [...remote.keys(),...valid.map(i=>i.path)]){
    const key=keyOf(path);
    if(names.has(key)&&names.get(key)!==path)throw Error(`Case or spelling conflict at ${path}. Rename it before replacing the project.`);
    names.set(key,path);
    for(let n=key.indexOf('/');n>=0;n=key.indexOf('/',n+1))folders.add(key.slice(0,n));
  }
  if(occupied(valid).size!==valid.length)throw Error('Duplicate uploads. Check the selected folder.');
  for(const path of names.keys())if(folders.has(path))throw Error(`File and folder conflict at ${path}. Use separate commits.`);
  const keep=new Set(incoming.map(i=>keyOf(i.path)));
  const trash=new Map([...remote].filter(([path])=>!keep.has(keyOf(path))));
  const changes=valid.map(i=>({...i,base:remote.get(i.path)?.sha}));
  const combined=await filterItems([...changes,...deletions(trash)]);
  const removable=new Set(combined.flatMap(i=>i.remove?[i.path]:[]));
  for(const path of trash.keys())if(!removable.has(path))trash.delete(path);
  return {changes,trash,skipped:incoming.length-valid.length};
}

export function deletions(entries:Map<string,Entry>):Item[]{
  return Array.from(entries.values(),({path,sha})=>({path,base:sha,remove:true,file:new Blob()}));
}
