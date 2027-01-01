import * as React from 'react';
import * as client from './dom.js';
import * as icons from './icons.js';
import * as idb from './idb.js';
import * as diff from './diff.js';
import ignore from './ignore.js';

const files=['main.tsx','App.tsx',...['changes','commit','diff','draft','encode','explorer','hash','ignore','kind','net','path','plan','pool','rewind','validate'].map(n=>`core/${n}.ts`),...['blob','codeberg','github','gitlab','history','http','index','landing','oauth','proposals','shared','trees','types'].map(n=>`providers/${n}.ts`),...['useAccounts','useDraft','useLink','useWorkspace'].map(n=>`state/${n}.ts`),'ui/files.ts',...['Accounts','AppShell','Branches','ChangesPanel','CommandPalette','CommitFields','ConfirmDialog','Destination','DiffView','Editor','FileList','Header','HistoryDialog','Icon','More','Nav','RepositoryBrowser','ReviewDialog','Rewind','Session','Steps','Timeline','Toasts','Viewer','Workspace'].map(n=>`ui/${n}.tsx`)];
const source=files.map(f=>'src/'+f);
const libraries={'react':React,'react-dom/client':client,'lucide-react':icons,'idb-keyval':idb,diff,ignore};
const factories=Object.create(null),instance=Object.create(null);
const read=async path=>{const response=await fetch(path);if(!response.ok)throw Error('Could not load '+path);return response;};
function requireModule(path,parent='src/main'){
  if(Object.hasOwn(libraries,path))return libraries[path];
  if(path.endsWith('.css'))return {};
  let id=new URL(path,'https://local/'+parent).pathname.slice(1);
  if(id==='src/providers')id+='/index';
  if(instance[id])return instance[id].exports;
  if(!factories[id])throw Error('Missing module '+id);
  const module=instance[id]={exports:{}};
  factories[id](module,module.exports,p=>requireModule(p,id),React);
  return module.exports;
}
async function start(){
  const styles=['preview/base.css','preview/utilities.css','src/index.css','src/ui/remote.css'];
  const pending=Promise.all(styles.map(async file=>(await read(file)).text()));
  const built=await idb.get('gitlift-build').catch(()=>undefined)||{};
  const fresh={};
  let compiler,changed=false;
  const codes=await Promise.all(source.map(async file=>{
    const input=(await (await read(file)).text()).replaceAll('import.meta.env','({})').replaceAll('import.meta.url','location.href').replace("typeof Worker==='undefined'",'true');
    if(built[file]?.[0]===input){fresh[file]=built[file];return built[file][1];}
    changed=true;
    const {transform}=await (compiler??=import('./compiler.js'));
    const {code}=transform(input,{transforms:['typescript',...(file.endsWith('tsx')?['jsx']:[]),'imports'],production:true,filePath:file});
    const output=`window.gitliftModules[${JSON.stringify(file.replace(/\.tsx?$/,''))}]=function(module,exports,require,React){${code}\n};`;
    fresh[file]=[input,output];
    return output;
  }));
  if(changed)void idb.set('gitlift-build',fresh).catch(()=>undefined);
  const style=document.createElement('style');
  style.textContent=(await pending).join('\n').replace('@import "tailwindcss";','').replaceAll('./fonts/','./src/fonts/');
  document.head.append(style);
  window.gitliftModules=factories;
  const script=document.createElement('script');
  script.textContent=codes.join('\n');
  document.body.append(script);
  script.remove();delete window.gitliftModules;
  const editor=factories['src/ui/Editor'];
  factories['src/ui/Editor']=(module)=>{
    const Loaded=React.lazy(async()=>{
      const [state,view,commands,merge]=await Promise.all([import('./state.js'),import('./view.js'),import('./commands.js'),import('./merge.js')]);
      Object.assign(libraries,{'@codemirror/state':state,'@codemirror/view':view,'@codemirror/commands':commands,'@codemirror/merge':merge});
      const m={exports:{}};
      editor(m,m.exports,path=>requireModule(path,'src/ui/Editor'),React);
      return m.exports;
    });
    module.exports={__esModule:true,default:props=>React.createElement(Loaded,props)};
  };
  requireModule('./main');
  const warm=()=>['./state.js','./view.js','./commands.js','./merge.js'].forEach(path=>void import(path).catch(()=>undefined));
  if(window.requestIdleCallback)requestIdleCallback(warm,{timeout:3000});else setTimeout(warm,1200);
}
start().catch(e=>{console.error(e);document.getElementById('root').textContent='Could not start GitLift: '+e.message;});

document.addEventListener('click',async event=>{
  if(!event.target.closest('a[download="GitLift.zip"]'))return;
  event.preventDefault();
  const {zipSync,strToU8}=await import('./zip.js');
  const paths=[...source,'src/index.css','src/ui/remote.css','src/vite-env.d.ts','src/core/work.worker.ts','src/core/core.test.ts','src/core/changes.test.ts','src/core/plan.test.ts','src/core/explorer.test.ts','src/providers/providers.test.ts','src/providers/connection.test.ts','src/ui/workspace.test.tsx','src/utils/cn.ts','src/fonts/instrument-sans.woff2','src/fonts/commit-mono.woff2','public/lift.svg','public/lift-solid.svg','public/site.webmanifest','public/sw.js','public/apple-touch-icon.png','screenshot.png','exchange/github.mjs','package.json','package-lock.json','tsconfig.json','vite.config.ts','README.md'];
  const entries=await Promise.all(paths.map(async path=>[path,new Uint8Array(await (await read(path)).arrayBuffer())]));
  const html=await (await read('index.html')).text();
  entries.push(['index.html',strToU8(html.slice(0,html.indexOf('<body>'))+'<body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>')]);
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([zipSync(Object.fromEntries(entries))],{type:'application/zip'}));
  a.download='GitLift.zip';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
});
