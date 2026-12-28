import {expect,it} from 'vitest';
import {describe,drop,put,shift,statusOf} from './changes';

const sha='a'.repeat(40);
const file=new Blob(['x']);
const known=(path:string)=>['a.ts','b.ts'].includes(path)?sha:undefined;

it('keeps the original revision when a changed file is edited again',()=>{
  const items=put(put([],[{path:'a.ts',file,base:sha}]),[{path:'a.ts',file:new Blob(['y'])}]);
  expect(items).toHaveLength(1);
  expect(items[0].base).toBe(sha);
  expect(statusOf(items[0])).toBe('Edited');
});

it('forgets new files but records deletions of files on the branch',()=>{
  const items=put([],[{path:'new.ts',file},{path:'a.ts',file,base:sha}]);
  expect(drop(items,['new.ts','a.ts','b.ts'],known)).toMatchObject([{path:'a.ts',remove:true,base:sha},{path:'b.ts',remove:true,base:sha}]);
});

it('tracks moves back to the first path',()=>{
  const moved=shift([],'a.ts','c.ts',file,sha);
  expect(moved).toMatchObject([{path:'c.ts',from:'a.ts',base:sha}]);
  expect(shift(moved,'c.ts','d.ts',file)).toMatchObject([{path:'d.ts',from:'a.ts'}]);
  expect(shift(moved,'c.ts','a.ts',file)[0].from).toBeUndefined();
  expect(drop(moved,['c.ts'],known)).toMatchObject([{path:'a.ts',remove:true}]);
});

it('writes a plain commit message from the changes',()=>{
  expect(describe([])).toBe('');
  expect(describe([{path:'docs/a.md',file}])).toBe('Add a.md');
  expect(describe([{path:'b.ts',file,base:sha}])).toBe('Update b.ts');
  expect(describe([{path:'b.ts',from:'a.ts',file,base:sha}])).toBe('Rename a.ts to b.ts');
  expect(describe([{path:'src/a.ts',from:'a.ts',file,base:sha}])).toBe('Move a.ts to src');
  expect(describe([{path:'a.ts',file},{path:'b.ts',file}])).toBe('Add a.ts and b.ts');
  expect(describe([{path:'src/a.ts',file},{path:'src/ui/b.ts',file,base:sha},{path:'src/c.ts',remove:true,file,base:sha}])).toBe('Update 3 files in src');
});

it('splits a move when its old path is used again',()=>{
  const items=put(shift([],'a.ts','c.ts',file,sha),[{path:'a.ts',file}]);
  expect(items.map(item=>[item.path,item.from,item.base])).toEqual([['c.ts',undefined,undefined],['a.ts',undefined,sha]]);
});
