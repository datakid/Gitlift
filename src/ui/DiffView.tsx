import {useState,type ReactNode} from 'react';
import {compareFiles} from '../core/plan';
export function DiffView({label,load,onError}:{label:ReactNode;load:()=>Promise<[Blob,Blob]>;onError:(e:unknown)=>void}){
  const [result,set]=useState<Awaited<ReturnType<typeof compareFiles>>>();
  const [status,report]=useState('');
  return <details className="delta" onToggle={async e=>{
    if(!e.currentTarget.open||result||status) return;
    report('Comparing…');
    try { set(await compareFiles(...await load())); report(''); }
    catch(error){onError(error);report(error instanceof Error?error.message:'Could not compare files.');}
  }}><summary>{label} {result&&<strong>+{result.added} −{result.removed}</strong>}</summary>
    {status||<pre>{result?.lines.map((line,i)=><span key={i} data-mark={line[0]}>{line}{'\n'}</span>)}</pre>}
  </details>;
}
