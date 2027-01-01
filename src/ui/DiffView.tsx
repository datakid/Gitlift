import {useState,type ReactNode} from 'react';
import {compareFiles} from '../core/plan';
export function DiffView({label,load,onError}:{label:ReactNode;load:()=>Promise<[Blob,Blob]>;onError:(e:unknown)=>void}){
  const [result,set]=useState<Awaited<ReturnType<typeof compareFiles>>>();
  const [status,report]=useState('');
  const [failed,fail]=useState(false);
  async function compare(){
    fail(false);
    report('Comparing…');
    try { set(await compareFiles(...await load())); report(''); }
    catch(error){onError(error);fail(true);report(error instanceof Error?error.message:'Could not compare files.');}
  }
  return <details className="delta" onToggle={e=>{if(e.currentTarget.open&&!result&&(!status||failed))void compare();}}><summary>{label} {result&&<strong>+{result.added} −{result.removed}</strong>}</summary>
    {status?<>{status} {failed&&<button className="link" onClick={()=>void compare()}>Try again</button>}</>:<pre>{result?.lines.map((line,i)=><span key={i} data-mark={line[0]}>{line}{'\n'}</span>)}</pre>}
  </details>;
}
