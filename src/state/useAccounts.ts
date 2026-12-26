import {callback} from '../providers/oauth';
import { useState,useEffect,useRef } from "react";
import type { Account, Repo } from "../providers/types";
import { getProvider } from "../providers";
import { resetCache } from "../providers/blob";
export function signedOut(before: Record<string, Account>, after: Record<string, Account>) {
  return Object.entries(before).some(([name, account]) => after[name]?.token !== account.token);
}
export function useAccounts() {
  const [remember,retain]=useState(false);
  const [signIn,status]=useState('');
  const started=useRef(false);
  const [accounts, login] = useState<Record<string, Account>>(()=>{
    try {
      const data=JSON.parse(sessionStorage.getItem('gitlift-tab')||'{}') as Record<string,Account>;
      return Object.fromEntries(Object.entries(data).filter(([k,v])=>['GitLab','GitHub','Codeberg'].includes(k)&&k===v.provider&&v.remember===true&&typeof v.token==='string'&&typeof v.user==='string'));
    }catch{return {};}
  }),
    [follow, afterLogin] = useState(false),
    [repos, setRepos] = useState<Repo[]>([]),
    [branches, setBranches] = useState<string[]>([]),
    [provider, choose] = useState("GitHub"),
    [token, secret] = useState("");
  const known=useRef(accounts);
  useEffect(()=>{
    if(signedOut(known.current,accounts))void resetCache();
    known.current=accounts;
  },[accounts]);
  useEffect(()=>{
    try {
      const rows=Object.entries(accounts).filter(([,v])=>v.remember);
      if(rows.length)sessionStorage.setItem('gitlift-tab',JSON.stringify(Object.fromEntries(rows)));
      else sessionStorage.removeItem('gitlift-tab');
    }catch{if(Object.values(accounts).some(a=>a.remember)) status('Tab storage unavailable. Reconnect after reload.');}
  },[accounts]);
  useEffect(()=>{
    if(started.current)return;
    started.current=true;
    if(new URLSearchParams(location.search).has('state'))status('Finishing sign-in…');
    callback().then(account=>{if(account){login(old=>({...old,[account.provider]:account}));status('Connected to '+account.provider+' as '+account.user);}else status('');}).catch(()=>status('Sign-in failed. Check registration or use a token.'));
  },[]);
  const service = (name: string) => getProvider(name, accounts[name].token);
  return {
    accounts,remember,retain,signIn,status,
    login,
    follow,
    afterLogin,
    repos,
    setRepos,
    branches,
    setBranches,
    provider,
    choose,
    token,
    secret,
    service,
  };
}
