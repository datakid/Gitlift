import type {GitProvider,Entry,Difference} from './types';
import {enc} from './shared';
import {http} from './http';
type Commit={sha:string;html_url:string;parents:{sha:string}[];commit:{message:string;author:{name:string;date:string}}};
type Lab={id:string;web_url:string;parent_ids:string[];title:string;author_name:string;created_at:string};
export function history(host:'GitHub'|'GitLab'|'Codeberg',token:string,base:(r:string)=>string,api:()=>GitProvider):Pick<GitProvider,'commits'|'compare'>{
  const {request}=http(host,token);
  return {
    async commits(repo,branch,page,path){
      const url=base(repo)+'/commits?page='+page+(host==='Codeberg'?'&limit=30':'&per_page=30')+(path?'&path='+enc(path):'');
      if(host==='GitLab') return (await request<Lab[]>('GET',url+'&ref_name='+enc(branch))).map(c=>({sha:c.id,parents:c.parent_ids,title:c.title,author:c.author_name,date:c.created_at,url:c.web_url}));
      return (await request<Commit[]>('GET',url+'&sha='+enc(branch))).map(c=>({sha:c.sha,parents:c.parents.map(p=>p.sha),title:c.commit.message.split('\n')[0],author:c.commit.author.name,date:c.commit.author.date,url:c.html_url}));
    },
    async compare(repo,from,to){
      const service=api(),changes:Difference[]=[];
      let remaining=120;
      async function list(ref:string,dir:string){
        const entries=ref?await service.tree(repo,ref,dir):[];
        const map=new Map(entries.map(e=>[e.path,e]));
        if(map.size!==entries.length||entries.some(e=>!e.sha||!e.mode||!e.path||e.path.split('/').slice(0,-1).join('/')!==dir)) throw Error('Incomplete tree. Compare on the provider.');
        return map;
      }
      async function walk(left:string,right:string,dir:string):Promise<void>{
        if(--remaining<0) throw Error('Too many changed folders. Compare on the provider.');
        const [a,b]=await Promise.all([list(left,dir),list(right,dir)]);
        const child=(entry:Entry|undefined,root:string)=>entry?.mode==='040000'?service.child(entry,root):'';
        for(const path of new Set([...a.keys(),...b.keys()])){
          const before=a.get(path),after=b.get(path);
          if(before?.sha===after?.sha&&before?.mode===after?.mode)continue;
          const l=child(before,from),r=child(after,to);
          if(l||r){
            if((before&&!l)||(after&&!r)) throw Error('File and folder changed places. Compare on the provider.');
            await walk(l,r,path);
          }else changes.push({before,after,path});
          if(changes.length>1500) throw Error('Over 1,500 changes. Compare on the provider.');
        }
      }
      if(from!==to)await walk(from,to,'');
      return changes;
    }
  };
}
