import {hash} from './hash';
import {diff} from './diff';
self.onmessage=async ({data:[a,b]}:MessageEvent<[Blob,Blob?]>)=>{
  try { self.postMessage({result:b?await diff(a,b):await hash(a)}); }
  catch(e){ self.postMessage({error:e instanceof Error?e.message:'Unable to compare files.'}); }
};
