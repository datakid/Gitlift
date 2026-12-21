import type {Entry} from '../providers/types';
import type {Item} from './draft';
import {allowed} from './path';
import {filterItems} from './ignore';

export const directory=(entry:Entry)=>entry.mode==='040000';
export const editable=(entry:Entry)=>allowed(entry.path)&&['100644','100755'].includes(entry.mode);
export const keyOf=(path:string)=>path.normalize('NFC').toLowerCase();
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
  const removable=new Set(combined.filter(i=>i.remove).map(i=>i.path));
  for(const path of trash.keys())if(!removable.has(path))trash.delete(path);
  return {changes,trash,skipped:incoming.length-valid.length};
}

export function deletions(entries:Map<string,Entry>):Item[]{
  return Array.from(entries.values(),({path,sha})=>({path,base:sha,remove:true,file:new Blob()}));
}
