import {BookMarked,Check,ChevronDown,GitBranch,Monitor,Moon,Search,Sun,UserRoundPlus,WifiOff} from 'lucide-react';
import {logo,Mark} from './Icon';
import {useLink} from '../state/useLink';
import type {WorkspaceState} from '../state/useWorkspace';
function Connection(){
  const link=useLink();
  return <div className="link-state" role="status">{link!=='online'&&<span title={link==='offline'?'You can keep editing. Loading resumes when you are back online.':'Trying again'}><WifiOff/><b>{link==='offline'?'Offline':'Reconnecting'}</b></span>}</div>;
}
export function Header({state:s}:{state:WorkspaceState}){
  const {open,theme,menuButton,menu,themes,style,toggle,accounts,connect,mod,d}=s;
  const Theme=theme==='Dark'?Moon:theme==='Light'?Sun:Monitor;
  const users=Object.values(accounts);
  return <header>
    <div className="brand"><img src={logo} alt=""/><span>GitLift</span></div>
    {accounts[d.provider]&&<div className="where">
      <button title={d.repo||'Choose a repository'} onClick={()=>s.repository()}><BookMarked/><span>{d.repo||'Choose a repository'}</span><ChevronDown/></button>
      {d.repo&&<button title={d.branch||'Choose a branch'} onClick={()=>s.branch()}><GitBranch/><span>{d.branch||'Choose a branch'}</span><ChevronDown/></button>}
    </div>}
    <div className="headEnd">
      <Connection/>
      <button className="commands" title="Find anything" aria-label="Find anything" onClick={()=>open('Find anything')}><Search/><span>Find anything</span><kbd>{mod} K</kbd></button>
      <div className="popup">
        <button aria-label="Theme" title={'Theme: '+theme} onClick={menuButton('theme')}><Theme/></button>
        {menu==='theme'&&<aside>{themes.map((name,i)=>{
          const Icon=[Monitor,Sun,Moon][i];
          return <button key={name} onClick={()=>{style(name);toggle('');}}><Icon/>{name}{theme===name&&<Check className="ml-auto"/>}</button>;
        })}</aside>}
      </div>
      <button className="outlineBtn account" title="Account" onClick={()=>users.length?open('Account'):connect()}>{users.length?<><Mark name={users[0].provider}/><span>{users.length>1?'Accounts':users[0].user}</span></>:<><UserRoundPlus/><span>Connect</span></>}</button>
    </div>
  </header>;
}
