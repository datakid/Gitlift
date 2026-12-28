import type {GitProvider,Entry,Difference} from './types';
import {enc,compareWalk,compareTrees} from './shared';
import {http} from './http';
import {splitMessage} from '../core/commit';
const bodyOf=(message='')=>splitMessage(message.replace(/\r\n?/g,'\n').trim()).description.trim()||undefined;
type Commit={sha:string;html_url:string;parents:{sha:string}[];commit:{message:string;author:{name:string;date:string}}};
type Lab={id:string;web_url:string;parent_ids:string[];title:string;message?:string;author_name:string;created_at:string};
export function history(host:'GitHub'|'GitLab'|'Codeberg',token:string,base:(r:string)=>string,api:()=>GitProvider):Pick<GitProvider,'commits'|'compare'>{
  const {request}=http(host,token);
  return {
    async commits(repo,branch,page,path){
      const url=base(repo)+'/commits?page='+page+(host==='Codeberg'?'&limit=30':'&per_page=30')+(path?'&path='+enc(path):'');
      if(host==='GitLab') return (await request<Lab[]>('GET',url+'&ref_name='+enc(branch))).map(c=>({sha:c.id,parents:c.parent_ids,title:c.title,body:bodyOf(c.message),author:c.author_name,date:c.created_at,url:c.web_url}));
      return (await request<Commit[]>('GET',url+'&sha='+enc(branch))).map(c=>({sha:c.sha,parents:c.parents.map(p=>p.sha),title:c.commit.message.split('\n')[0],body:bodyOf(c.commit.message),author:c.commit.author.name,date:c.commit.author.date,url:c.html_url}));
    },
    async compare(repo,from,to){
      const service=api();
      if(host==='GitHub'&&from&&to){
        const [left,right]=await Promise.all([service.all(repo,from),service.all(repo,to)]);
        if(left&&right) return compareTrees(left,right);
      }
      return compareWalk(service,repo,from,to);
    }
  };
}
export type {Entry,Difference};
