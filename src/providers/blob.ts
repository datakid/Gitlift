import {hash} from '../core/hash';
import {get,update} from 'idb-keyval';
import {text} from '../core/diff';
const memory=new Map<string,Blob>();
const store='gitlift-text-cache';
type Cache=[string,Blob][];
export async function read(provider:string,repo:string,sha:string,load:()=>Promise<{content:string;size:number;encoding:string}>){
  const key=JSON.stringify([provider,repo,sha]);
  const hit=memory.get(key);
  if(hit) return hit;
  const cached=await get<Cache>(store).catch(()=>undefined);
  const previous=cached?.find(([id])=>id===key)?.[1];
  if(previous && await hash(previous)===sha) return previous;
  const row=await load();
  if(row.encoding!=='base64'||row.size>8388608||row.content.length>12000000) throw Error('File unavailable or over 8 MB. Open it on the provider.');
  const file=new Blob([Uint8Array.from(atob(row.content),c=>c.charCodeAt(0))]);
  if(file.size!==row.size || await hash(file)!==sha) throw Error('File verification failed. Refresh the repository.');
  if(file.size<=524288) {
    memory.set(key,file);
    if(memory.size>32) memory.delete([...memory.keys()][0]);
  }
  if(file.size<=65536) try {
    await text(file);
    await update<Cache>(store,old=>[[key,file] as [string,Blob],...(old||[]).filter(([id])=>id!==key)].slice(0,32));
  } catch {}
  return file;
}
export function resetCache(){memory.clear();return update<Cache>(store,()=>[]);}
