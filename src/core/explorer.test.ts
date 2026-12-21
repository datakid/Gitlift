import {expect,it,vi} from 'vitest';
import {collect,deletions,occupied,replacement} from './explorer';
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

it('rejects empty, ambiguous and incompatible project imports',async()=>{
  const files=remote('src/file');
  await expect(replacement(files,[upload('.env')])).rejects.toThrow('No eligible');
  await expect(replacement(files,[upload('src/File')])).rejects.toThrow('conflict');
  await expect(replacement(files,[upload('src')])).rejects.toThrow('conflict');
  await expect(replacement(files,[upload('a'),upload('a')])).rejects.toThrow('Duplicate');
});
