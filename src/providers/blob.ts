import {hash} from '../core/hash';
import {stoppable} from '../core/net';
import {get,update} from 'idb-keyval';
import {resetTreeCache} from './trees';
import {text} from '../core/diff';
const memory=new Map<string,Blob>();
const store='gitlift-text-cache';
type Cache=[string,Blob][];
type Load=()=>Promise<{content:string;size:number;encoding:string}>;
const pending=new Map<string,Promise<Blob>>();
function remember(key:string,file:Blob){
  memory.set(key,file);
  let total=0;
  for(const item of memory.values()) total+=item.size;
  for(const [old,item] of memory){
    if(total<=67108864 && memory.size<=2000) break;
    memory.delete(old);
    total-=item.size;
  }
}
export async function read(provider:string,repo:string,sha:string,load:Load){
  const key=JSON.stringify([provider,repo,sha]);
  const hit=memory.get(key);
  if(hit) return hit;
  const active=pending.get(key);
  if(active) return stoppable(active);
  const job=retrieve(key,sha,load).finally(()=>pending.delete(key));
  pending.set(key,job);
  return job;
}
async function retrieve(key:string,sha:string,load:Load){
  const cached=await Promise.resolve().then(()=>get<Cache>(store)).catch(()=>undefined);
  const previous=cached?.find(([id])=>id===key)?.[1];
  if(previous && await hash(previous)===sha) {remember(key,previous);return previous;}
  const row=await load();
  if(row.encoding!=='base64'||row.size>26214400||row.content.length>37000000) throw Error('File unavailable or over 25 MB. Open it on the provider.');
  const raw=atob(row.content);
  const data=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)data[i]=raw.charCodeAt(i);
  const file=new Blob([data]);
  if(file.size!==row.size || await hash(file)!==sha) throw Error('File verification failed. Refresh the repository.');
  if(file.size<=2097152) remember(key,file);
  if(file.size<=65536) try {
    await text(file);
    await update<Cache>(store,old=>[[key,file] as [string,Blob],...(old||[]).filter(([id])=>id!==key)].slice(0,32));
  } catch {}
  return file;
}
export function resetCache(){memory.clear();resetTreeCache();try{return update<Cache>(store,()=>[]).catch(()=>undefined);}catch{return Promise.resolve();}}
