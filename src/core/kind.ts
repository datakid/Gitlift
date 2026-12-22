export type Kind={type:'image'|'audio'|'video'|'file';label:string;color:string;mime:string;ext:string};
const groups:[string,string,string][]=[
  ['Code','#3b7dd8','ts tsx js jsx mjs cjs py rb go rs java kt swift c h cpp hpp cs php lua sh bash ps1 sql vue svelte dart r'],
  ['Web page','#e0662f','html htm xml'],
  ['Stylesheet','#b0479a','css scss sass less'],
  ['Data','#c48a12','json jsonc yml yaml toml csv tsv ini lock conf'],
  ['Document','#64748b','md mdx txt rst pdf doc docx odt rtf log'],
  ['Archive','#8a6a4f','zip gz tar tgz rar 7z br xz'],
  ['Font','#5b6b2f','woff woff2 ttf otf eot'],
  ['Spreadsheet','#2c8a57','xls xlsx ods'],
];
const media:Record<string,string>={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',avif:'image/avif',bmp:'image/bmp',ico:'image/x-icon',svg:'image/svg+xml',mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',m4a:'audio/mp4',flac:'audio/flac',mp4:'video/mp4',webm:'video/webm',mov:'video/quicktime'};
const colors={image:'#7a5bd0',audio:'#d0486f',video:'#c23b3b'};
const labels={image:'Image',audio:'Audio',video:'Video'};
export function kindOf(path:string):Kind{
  const name=path.slice(path.lastIndexOf('/')+1).toLowerCase();
  const dot=name.lastIndexOf('.');
  const ext=dot>=0?name.slice(dot+1):'';
  const mime=media[ext]||'';
  if(mime){
    const type=mime.split('/')[0] as 'image'|'audio'|'video';
    return {type,label:labels[type],color:colors[type],mime,ext};
  }
  const group=groups.find(([,,list])=>list.split(' ').includes(ext));
  return {type:'file',label:group?.[0]||'File',color:group?.[1]||'#7b8893',mime:'',ext};
}
