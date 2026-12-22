import {expect,it,vi} from 'vitest';
import {arrange,collect,deletions,group,listing,occupied,replacement,search} from './explorer';
import type {Entry} from '../providers/types';

const entry=(path:string,mode='100644'):Entry=>({path,mode,sha:'a'.repeat(40)});
const upload=(path:string,text='')=>({path,file:new Blob([text])});
const remote=(...paths:string[])=>new Map(paths.map(path=>[path,entry(path)]));

it('collects regular files without fetching their contents or touching staged rename paths',async()=>{
  const read=vi.fn(async()=>[entry('src/app'),entry('src/old'),entry('src/new'),entry('src/link','120000'),entry('src/.env')]);
  const blocked=occupied([{...upload('src/new'),from:'src/old'}]);
  const {files,skipped}=await collect([entry('src','040000'),entry('run','100755')],read,blocked);
  expect(read).toHaveBeenCalledTimes(1);
  expect([...files.keys()]).toEqual(['run','src/app']);
  expect(skipped).toBe(4);
  files.delete('run');
  expect(deletions(files)).toMatchObject([{path:'src/app',remove:true,base:'a'.repeat(40)}]);
});

it('rejects incomplete or out-of-folder results instead of returning partial deletions',async()=>{
  const rows=[entry('a'),entry('src','040000')];
  await expect(collect(rows,async()=>{throw Error('offline');},new Set())).rejects.toThrow('offline');
  await expect(collect(rows,async()=>[entry('other/name')],new Set())).rejects.toThrow('Unexpected');
});

it('keeps ignored paths out of Trash and separates uploads from deletions',async()=>{
  const result=await replacement(remote('app','old','a.log','b.log'),[upload('app'),upload('new'),upload('.gitignore','*.log'),upload('a.log'),upload('.env')]);
  expect(result.skipped).toBe(2);
  expect(result.changes.map(i=>i.path)).toEqual(['app','new','.gitignore']);
  expect(result.changes[0].base).toBe('a'.repeat(40));
  expect([...result.trash.keys()]).toEqual(['old']);
});

it('merges pending changes into the folder view',()=>{
  const items=[upload('src/new.ts'),{...upload('src/lib/b.ts'),from:'src/old.ts'},{...upload('src/a.ts'),remove:true as const}];
  const rows=arrange(listing('src',[entry('src/a.ts'),entry('src/old.ts'),entry('src/z.ts')],items),{by:'name',down:false});
  expect(rows.map(r=>[r.name,r.status,r.changes])).toEqual([['lib',undefined,1],['a.ts','Deleted',0],['new.ts','New',0],['old.ts','Deleted',0],['z.ts',undefined,0]]);
});

it('searches every folder including pending uploads',()=>{
  const dirs=group([entry('docs','040000'),entry('docs/guide.md'),entry('app.ts')]);
  expect([...dirs.keys()]).toEqual(['','docs']);
  expect(search(dirs,[upload('docs/guide-2.md')],'docs guide').map(r=>[r.path,r.status])).toEqual([['docs/guide.md',undefined],['docs/guide-2.md','New']]);
});

it('rejects empty, ambiguous and incompatible project imports',async()=>{
  const files=remote('src/file');
  await expect(replacement(files,[upload('.env')])).rejects.toThrow('No eligible');
  await expect(replacement(files,[upload('src/File')])).rejects.toThrow('conflict');
  await expect(replacement(files,[upload('src')])).rejects.toThrow('conflict');
  await expect(replacement(files,[upload('a'),upload('a')])).rejects.toThrow('Duplicate');
});
