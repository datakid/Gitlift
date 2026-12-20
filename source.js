const groups={
  '':'README.md gitlift.txt index.html package.json tsconfig.json vite.config.ts source.js source.css',
  public:'apple-touch-icon.png lift-solid.svg lift.svg site.webmanifest',
  exchange:'github.mjs',
  src:'App.tsx main.tsx index.css',
  'src/core':'commit.ts core.test.ts diff.ts draft.ts encode.ts hash.ts ignore.ts path.ts plan.ts plan.test.ts validate.ts work.worker.ts',
  'src/providers':'blob.ts codeberg.ts github.ts gitlab.ts history.ts http.ts index.ts oauth.ts proposals.ts providers.test.ts shared.ts types.ts',
  'src/state':'useAccounts.ts useDraft.ts useWorkspace.ts',
  'src/ui':'Accounts.tsx AppShell.tsx Branches.tsx ChangesPanel.tsx CommandPalette.tsx ConfirmDialog.tsx Destination.tsx DiffView.tsx Editor.tsx Header.tsx HistoryDialog.tsx Icon.tsx RepositoryBrowser.tsx ReviewDialog.tsx Session.tsx Timeline.tsx Toasts.tsx Workspace.tsx files.ts remote.css workspace.test.tsx'
};
const paths=Object.entries(groups).flatMap(([dir,names])=>names.split(' ').map(name=>dir?dir+'/'+name:name));
const css=document.createElement('link');css.rel='stylesheet';css.href='./source.css';document.head.append(css);
const root=document.getElementById('root');
root.innerHTML=`<header><div><img width="36" src="./public/lift-solid.svg" alt="">GitLift <span> / </span> <small>Source workspace</small></div><a href="https://github.com/datakid/Gitlift" rel="noreferrer" target="_blank">Upstream ↗</a></header>
<main><section><div><small>REACT &nbsp; / &nbsp; TYPESCRIPT &nbsp; / &nbsp; VITE</small><h1>GitLift</h1><p>Browse the source or download the project to run the repository workspace locally. This preview serves source files, not a compiled app.</p></div><button id="zip"><svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg> Download ZIP</button></section>
<div role="status"></div><article><strong>Run locally</strong><code>npm install &amp;&amp; npm run dev</code><span>Node 22.12+</span></article>
<div class="browser"><aside><input type="search" aria-label="Filter files" placeholder="Find a file…"><nav></nav></aside><div class="viewer"><div class="bar"><b></b><button id="copy">Copy file</button></div><pre></pre></div></div></main>`;
const $=s=>root.querySelector(s);
async function read(path){
  const response=await fetch('./'+path,{cache:'no-store',credentials:'omit'});
  if(!response.ok||(path!=='index.html'&&response.headers.get('content-type')?.includes('text/html')))throw Error('Cannot load '+path+'. Use the project export instead.');
  return new Uint8Array(await response.arrayBuffer());
}
let selected='README.md';
async function open(path){
  selected=path;filter();$('.bar b').textContent=path;const pre=$('pre');pre.textContent='Loading…';$('#copy').disabled=true;
  try{
    const data=await read(path);if(selected!==path)return;
    if(path.endsWith('.png')){const icon=new Image();icon.src='./'+path;pre.replaceChildren(icon);return;}
    pre.textContent=new TextDecoder().decode(data);$('#copy').disabled=false;$('#copy').textContent='Copy file';
  }catch(e){pre.textContent=e.message;}
}
function filter(){
  const nav=$('nav');nav.replaceChildren();let last='';
  for(const path of paths.filter(p=>p.toLowerCase().includes($('input').value.toLowerCase()))){
    const parts=path.split('/'),name=parts.pop(),folder=parts.join('/');
    if(folder!==last){const label=document.createElement('strong');label.textContent=folder;nav.append(label);last=folder;}
    const button=document.createElement('button');button.textContent=name;button.setAttribute('aria-pressed',String(path===selected));button.onclick=()=>open(path);nav.append(button);
  }
}
$('input').oninput=filter;
$('#copy').onclick=async()=>{try{await navigator.clipboard.writeText($('pre').textContent);$('#copy').textContent='Copied';}catch{$('#copy').textContent='Select text to copy';}};
open(selected);
const word=n=>[n&255,(n>>>8)&255];
const long=n=>[...word(n),...word(n>>>16)];
function zip(files){
  const body=[],index=[];let offset=0,length=0;
  for(const [path,data] of files){
    const name=new TextEncoder().encode('GitLift/'+path);
    let crc=-1;for(const byte of data){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
    const common=[20,0,0,8,0,0,0,0,33,0,...long(~crc),...long(data.length),...long(data.length),...word(name.length),0,0];
    const header=new Uint8Array([80,75,3,4,...common,...name]);
    const central=new Uint8Array([80,75,1,2,20,0,...common,...Array(10).fill(0),...long(offset),...name]);
    body.push(header,data);index.push(central);offset+=header.length+data.length;length+=central.length;
  }
  const end=new Uint8Array([80,75,5,6,0,0,0,0,...word(files.length),...word(files.length),...long(length),...long(offset),0,0]);
  return new Blob([...body,...index,end],{type:'application/zip'});
}
$('#zip').onclick=async()=>{
  const status=$('[role=status]');$('#zip').disabled=true;
  try{
    const files=[];
    for(let i=0;i<paths.length;i+=6){status.textContent=`Packing ${i} / ${paths.length} files…`;files.push(...await Promise.all(paths.slice(i,i+6).map(async path=>[path,await read(path)])));}
    files.push(['.gitignore',new TextEncoder().encode('node_modules/\ndist/\n*.tsbuildinfo\n.env\n.env.*\n.dev.vars\n')]);
    const a=document.createElement('a');a.href=URL.createObjectURL(zip(files));a.download='GitLift-source.zip';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),15000);status.textContent='Archive prepared. Extract it before running npm install.';
  }catch(e){status.textContent=e.message;}finally{$('#zip').disabled=false;}
};
