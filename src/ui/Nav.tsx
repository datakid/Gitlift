import {CircleHelp,Download,FolderClosed,GitBranch,HardDrive,History,ListChecks,PanelTop,ReceiptText,Trash2,Upload} from 'lucide-react';
import type {Page,WorkspaceState} from '../state/useWorkspace';
export function Nav({state:s}:{state:WorkspaceState}){
  const {d,page,navigate,accounts,menu,menuButton,open}=s;
  const single=!!(accounts[d.provider]&&d.repo&&d.branch&&!d.mirror);
  const pages:[Page,typeof History][]=[['Files',FolderClosed],['Changes',ListChecks],['History',History],['Branches',GitBranch]];
  return <nav className="side" aria-label="Workspace">
    {pages.map(([name,Icon])=><button key={name} title={name} aria-current={page===name?'page':undefined} disabled={!single&&(name==='History'||name==='Branches')} onClick={()=>{
      if(!s.canLeaveEditor())return;
      if(name===page)s.explorer.current.home();
      navigate(name);
    }}><Icon/><span>{name}</span>{name==='Changes'&&d.items.length>0&&<b className="count">{d.items.length}</b>}</button>)}
    <div className="sideEnd">
      {typeof document!=='undefined'&&document.getElementById('source-preview')&&<a href="./GitLift.zip" download="GitLift.zip" title="Download GitLift source"><Download/><span>Download ZIP</span></a>}
      <button title="Help" onClick={()=>open('Help & privacy')}><CircleHelp/><span>Help</span></button>
      <div className="popup">
        <button title={'Session: '+s.saved} onClick={menuButton('session')}><PanelTop/><span>{s.saved}</span></button>
        {menu==='session'&&<aside>
          <button onClick={()=>open('Push history')}><ReceiptText/>Push log</button>
          <button onClick={s.exportDraft}><Download/>Export session</button>
          <button onClick={s.importDraft}><Upload/>Restore session</button>
          <button onClick={()=>open('Local storage')}><HardDrive/>Local storage</button>
          <button onClick={()=>open('Clear draft')}><Trash2/>Clear changes</button>
        </aside>}
      </div>
    </div>
  </nav>;
}
