import {describe,it,expect,vi} from 'vitest';
import {diff,text,classify} from './diff';
import {hash} from './hash';
import {plan} from './plan';
import {empty,validateDraft} from './draft';
import {getProvider} from '../providers';
import {inspect} from './validate';
const file=new Blob(['hello\n']);
describe('review',()=>{
  it('uses the canonical git object header',async()=>{
    expect(await hash(file)).toBe('ce013625030ba8dba906f756967f9e9ca394464a');
    expect(await hash(new Blob())).toBe('e69de29bb2d1d6434b8b29ae775ad8c2e48c5391');
  });
  it('skips unchanged content without fetching blobs',async()=>{
    const api=getProvider('GitHub','');
    const existing=new Set(['a','b','c']);
    api.review=async()=>({existing,blobs:new Map([['a',await hash(file)],['b','old'],['c','old']]),sha:'current'});
    api.readBlob=vi.fn();
    const result=await plan({...empty,items:[{path:'a',file},{path:'b',file:new Blob(),remove:true},{path:'d',file,from:'c'}]},api);
    expect(result.rows.map(r=>r.status)).toEqual(['No change','Deleted','Renamed']);
    expect(result.deletions).toEqual(['b','c']);
    expect(result.upserts.map(i=>i.path)).toEqual(['d']);
    expect(api.readBlob).not.toHaveBeenCalled();
  });
  it('compares the latest remote additions, edits and deletions against the reviewed snapshot',async()=>{
    const api=getProvider('GitHub','');
    const blobs=new Map([['added','new'],['edited','changed'],['same','same']]);
    api.review=async()=>({sha:'latest',blobs,existing:new Set(blobs.keys())});
    api.readBlob=vi.fn();
    const items=['added','edited','deleted','same'].map(path=>({path,file}));
    const previous={blobs:new Map([['edited','old'],['deleted','gone'],['same','same']])};
    const result=await plan({...empty,items},api,previous);
    expect(result.rows.map(r=>[r.prior,r.old,r.conflict])).toEqual([[undefined,'new',true],['old','changed',true],['gone',undefined,true],['same','same',false]]);
    expect(api.readBlob).not.toHaveBeenCalled();
  });
  it('refuses a rename collision and invalid backup metadata',()=>{
    expect(()=>classify({path:'a',from:'b',file},new Map([['a','one'],['b','two']]),'')).toThrow();
    expect(()=>validateDraft({...empty,items:[{path:'safe',file,from:'../bad'}]})).toThrow();
  });
  it('keeps untrusted text literal and caps previews',async()=>{
    const result=await diff(file,new Blob(['<b>test</b>\n']));
    expect(result).toMatchObject({added:1,removed:1});
    expect(result.lines).toContain('+<b>test</b>');
    await expect(text(new Blob(['\0']))).rejects.toThrow('Binary');
    await expect(text(new Blob([new Uint8Array(1048577)]))).rejects.toThrow('1 MB');
  });
  it('binds overrides to the exact file and path',async()=>{
    const sample=new Blob(['ghp_'+'a'.repeat(33)]);
    const checked=new WeakMap([[sample,'docs']]);
    await expect(inspect({...empty,items:[{path:'docs',file:sample}]},checked)).resolves.toBeUndefined();
    await expect(inspect({...empty,items:[{path:'other',file:sample}]},checked)).rejects.toThrow('credential');
  });
});
