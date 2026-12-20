import {exchange} from './http';
import {getProvider} from './index';
const key='gitlift-oauth';
export const clients:Record<string,string|undefined>={GitLab:import.meta.env.VITE_GITLAB_CLIENT_ID,GitHub:import.meta.env.VITE_GITHUB_APP_CLIENT_ID};
const redirect=()=>location.origin+location.pathname;
const encode=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const random=()=>encode(crypto.getRandomValues(new Uint8Array(32)));
export async function authorize(provider:string,remember:boolean){
  const client_id=clients[provider];
  if(!client_id)throw Error('Sign-in not configured. Use a personal access token.');
  const state=random(),verifier=random();
  const code_challenge=encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
  sessionStorage.setItem(key,JSON.stringify({provider,verifier,state,created:Date.now(),remember}));
  const lab=provider==='GitLab';
  const query=new URLSearchParams({client_id,redirect_uri:redirect(),response_type:'code',state,code_challenge,code_challenge_method:'S256'});
  if(lab)query.set('scope','api');
  location.assign((lab?'https://gitlab.com/oauth/authorize':'https://github.com/login/oauth/authorize')+'?'+query);
}
export async function callback(){
  const params=new URLSearchParams(location.search);
  if(!params.has('state')||(!params.has('code')&&!params.has('error')))return;
  history.replaceState(null,'',location.pathname);
  const raw=sessionStorage.getItem(key);
  sessionStorage.removeItem(key);
  const code=params.get('code');
  if(!raw||!code)throw Error('Sign-in cancelled or expired.');
  const {provider,verifier,state,created,remember}=JSON.parse(raw) as {provider:string;verifier:string;state:string;created:number;remember:boolean};
  const client_id=clients[provider];
  if(!client_id||state!==params.get('state')||Date.now()-created>600000)throw Error('Sign-in expired.');
  const token=await exchange(provider==='GitLab',new URLSearchParams({grant_type:'authorization_code',client_id,code,code_verifier:verifier,redirect_uri:redirect()}));
  const user=await getProvider(provider,token).login();
  return {user,token,provider,remember};
}
