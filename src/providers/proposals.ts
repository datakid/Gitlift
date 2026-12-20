import {http} from './http';
import {enc} from './shared';
import type {GitProvider,Proposal} from './types';
type Pull={body?:string;state:string;merged?:boolean;mergeable_state?:string;number:number;title:string;head:{ref:string;sha:string};base:{ref:string};mergeable:boolean|null;html_url:string};
type Merge={description?:string;state:string;head_pipeline?:{status:string};iid:number;title:string;source_branch:string;target_branch:string;sha:string;detailed_merge_status:string;web_url:string};
export function proposals(host:'GitHub'|'GitLab'|'Codeberg',token:string,base:(r:string)=>string):Pick<GitProvider,'createBranch'|'openProposal'|'proposals'|'proposal'|'decide'>{
  const {request,list}=http(host,token);
  const lab=host==='GitLab', forge=host==='Codeberg';
  const url=(repo:string)=>lab?base(repo).replace(/\/repository$/,'')+'/merge_requests':base(repo)+'/pulls';
  const merge=(m:Merge):Proposal=>({id:m.iid,title:m.title,source:m.source_branch,target:m.target_branch,sha:m.sha,state:m.detailed_merge_status?.replace(/_/g,' ')||'Check on provider',url:m.web_url,description:m.description,checks:m.head_pipeline?.status});
  const pull=(m:Pull):Proposal=>({id:m.number,title:m.title,source:m.head.ref,target:m.base.ref,sha:m.head.sha,state:m.mergeable==null?'Check on provider':m.mergeable?'Mergeable':'Blocked',url:m.html_url,description:m.body,checks:m.mergeable_state});
  return {
    async createBranch(repo,name,fromSha){
      if(!name||name.startsWith('-')||name.endsWith('.')||name.includes('..')||name.includes('@{')||/[\s~^:?*\[\\]/.test(name)||name.split('/').some(p=>!p||p.startsWith('.')||p.endsWith('.lock'))) throw Error('Choose a valid branch name, for example updates/docs.');
      if(lab) await request('POST',base(repo)+'/branches',{branch:name,ref:fromSha});
      else if(forge) await request('POST',base(repo)+'/branches',{new_branch_name:name,old_ref_name:fromSha});
      else await request('POST',base(repo)+'/git/refs',{ref:'refs/heads/'+name,sha:fromSha});
    },
    async openProposal(repo,target,{source,title,description}){
      if(lab) return (await request<Merge>('POST',url(repo),{source_branch:source,target_branch:target,title,description})).web_url;
      return (await request<Pull>('POST',url(repo),{head:source,base:target,title,body:description})).html_url;
    },
    async proposals(repo){
      if(lab) return (await list<Merge>(url(repo)+'?state=opened')).map(merge);
      return (await list<Pull>(url(repo)+'?state=open')).map(pull);
    },
    async proposal(repo,id){
      const path=url(repo)+'/'+enc(id);
      if(lab){
        const m=await request<Merge>('GET',path);
        if(m.state==='opened') return merge(m);
      }else{
        const p=await request<Pull>('GET',path);
        if(p.state==='open'&&!p.merged) return pull(p);
      }
      throw Error('This proposal is no longer open. Refresh the list.');
    },
    async decide(repo,p,decision){
      const path=url(repo)+'/'+enc(p.id);
      if(decision==='close') await request(lab?'PUT':'PATCH',path,lab?{state_event:'close'}:{state:'closed'});
      else {
        if(!p.sha) throw Error('Source revision missing. Refresh proposals.');
        if(forge) await request('POST',path+'/merge',{Do:decision,head_commit_id:p.sha});
        else {
          const result=await request<{merged?:boolean;state?:string}>('PUT',path+'/merge',lab?{sha:p.sha,squash:decision==='squash'}:{sha:p.sha,merge_method:decision});
          if(lab?result.state!=='merged':!result.merged) throw Error('Merge not confirmed. Check conflicts and required checks on the provider.');
        }
      }
    }
  };
}
