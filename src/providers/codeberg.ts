import {history} from './history';
import {proposals} from './proposals';
import {read} from './blob';
import {http} from './http';
import {checkChanges,parts,enc,moved,review} from './shared';
import type {GitProvider,Entry} from './types';
const base=(repo:string)=>'/repos/'+parts(repo).map(enc).join('/');
export function codeberg(token:string):GitProvider{
  const {request,list}=http('Codeberg',token);
  const api:GitProvider={
    ...history('Codeberg',token,base,()=>api),
    ...proposals('Codeberg',token,base),
    async login(){return (await request<{login:string}>('GET','/user')).login;},
    async repos(){return (await list<{full_name:string;default_branch:string}>('/user/repos')).map(r=>({name:r.full_name,branch:r.default_branch||'main'}));},
    async branches(repo){return (await list<{name:string}>(base(repo)+'/branches')).map(r=>r.name);},
    async head(repo,branch){
      const sha=(await request<{commit:{id:string}}>('GET',base(repo)+'/branches/'+enc(branch))).commit?.id;
      if(!sha)throw Error('Initialize the repository on Codeberg first.');
      return sha;
    },
    child:entry=>entry.sha,
    async tree(repo,ref,dir=''){
      const result=await request<{tree:Entry[];truncated:boolean;total_count:number}>('GET',base(repo)+'/git/trees/'+enc(ref));
      if(result.truncated||result.total_count!==result.tree.length)throw Error('Incomplete Codeberg directory. Open on the provider.');
      return result.tree.map(e=>({...e,mode:e.mode.padStart(6,'0'),path:dir?dir+'/'+e.path:e.path}));
    },
    async all(repo,ref){
      const result=await request<{tree:Entry[];truncated:boolean;total_count:number}>('GET',base(repo)+'/git/trees/'+enc(ref)+'?recursive=true&per_page=1000');
      if(result.truncated||result.total_count!==result.tree.length)return null;
      return result.tree.map(e=>({...e,mode:e.mode.padStart(6,'0')}));
    },
    readBlob:(repo,sha)=>read('Codeberg',repo,sha,()=>request('GET',base(repo)+'/git/blobs/'+enc(sha))),
    review:d=>review(api,d,api.child),
    async commit(repo,branch,c,existing){
      checkChanges(c,existing);
      const paths=[...c.upserts.map(i=>i.path),...c.deletions];
      const snapshot=await api.review({provider:'Codeberg',repo,branch,message:c.message,items:paths.map(path=>({path,file:new Blob()}))});
      if(!c.expectedHead||snapshot.sha!==c.expectedHead||paths.some(path=>snapshot.existing.has(path)!==existing.has(path)))throw Error(moved);
      const files=[...c.upserts.map(({path,base64})=>({path,content:base64,operation:existing.has(path)?'update':'create',sha:snapshot.blobs.get(path)})),...c.deletions.map(path=>({path,operation:'delete',sha:snapshot.blobs.get(path)}))];
      if(await api.head(repo,branch)!==c.expectedHead)throw Error(moved);
      const {commit}=await request<{commit:{sha:string;html_url:string}}>('POST',base(repo)+'/contents',{branch,message:c.message,files});
      return {url:commit.html_url,sha:commit.sha};
    }
  };
  return api;
}
