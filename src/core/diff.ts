import {diffLines} from 'diff';
import type {Item} from './draft';
export async function text(file:Blob) {
  if(file.size>1048576) throw Error('Over 1 MB. Download to inspect locally.');
  try {
    const value=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await file.arrayBuffer());
    if(!value.includes('\0')) return value;
  } catch {}
  throw Error(`Binary file · ${file.size} bytes`);
}
export async function diff(before:Blob,after:Blob) {
  const parts=diffLines(await text(before),await text(after),{timeout:1200,maxEditLength:5000});
  if(!parts) throw Error('Too many differences to display. Compare locally.');
  let added=0, removed=0;
  const lines=parts.flatMap(part=>{
    const prefix=part.added?'+':part.removed?'-':' ';
    if(part.added) added+=part.count;
    if(part.removed) removed+=part.count;
    const rows=part.value.match(/[^\n]*\n|[^\n]+$/g)?.map(line=>prefix+line.replace(/\n$/,'').replace(/\r$/,'␍')+(line.endsWith('\n')?'':' ↵ missing newline'))||[];
    return prefix===' ' && rows.length>9 ? [...rows.slice(0,3),`… ${rows.length-6} lines …`,...rows.slice(-3)] : rows;
  });
  return {added,removed,lines};
}
export function classify(i:Item,blobs:Map<string,string>,sha:string){
  if(i.from){
    if(!blobs.has(i.from)||blobs.has(i.path)) throw Error(`Cannot rename ${i.from}. Check both paths in the repository.`);
    return 'Renamed';
  }
  if(i.remove) return blobs.has(i.path)?'Deleted':'No change';
  return !blobs.has(i.path)?'New':blobs.get(i.path)===sha?'No change':'Changed';
}
