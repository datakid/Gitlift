import {diff,classify} from './diff';
import {hash} from './hash';
import {pool} from './pool';
import type {Draft} from './draft';
import type {Review,GitProvider} from '../providers/types';
function work<T>(files:Blob[],fallback:()=>Promise<T>){
  if(typeof Worker==='undefined'||files.every(file=>file.size<262144)) return fallback();
  const worker=new Worker(new URL('./work.worker.ts',import.meta.url),{type:'module'});
  return new Promise<T>((resolve,reject)=>{
    worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data.result);
    // The worker script is a separate download, so it can be missing while offline.
    worker.onerror=()=>void fallback().then(resolve,reject);
    worker.postMessage(files);
  }).finally(()=>worker.terminate());
}
export const compareFiles=(a:Blob,b:Blob)=>work([a,b],()=>diff(a,b));
type PlanSnapshot=Pick<Review,'blobs'>;
const hashes=new WeakMap<Blob,string>();
export async function plan(d:Draft,api:GitProvider,previous?:PlanSnapshot){
  const review:Review=await api.review(d);
  const pending=d.items.filter(item=>!hashes.has(item.file)&&!item.remove&&!item.from&&review.existing.has(item.path));
  await pool(pending,4,async({file})=>{hashes.set(file,await work([file],()=>hash(file)));});
  const rows=[];
  for(const item of d.items){
    const sha=hashes.get(item.file);
    const old=review.blobs.get(item.from||item.path);
    const status=classify(item,review.blobs,sha||'');
    const prior=previous?previous.blobs.get(item.from||item.path):item.base;
    const remoteChanged=(!!previous||!!item.base)&&prior!==old;
    rows.push({item,status,old,prior,remoteChanged,conflict:status!=='No change'&&(remoteChanged||!!item.base&&item.base!==old)});
  }
  const changes=rows.filter(row=>row.status!=='No change').map(row=>row.item);
  const deletions=changes.flatMap(i=>i.from?[i.from]:i.remove?[i.path]:[]);
  const upserts=changes.filter(i=>!i.remove);
  return {...review,rows,changes,deletions,upserts};
}
export type Plan=Awaited<ReturnType<typeof plan>>;
