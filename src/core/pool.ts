export async function pool<T>(items:readonly T[],size:number,job:(item:T,index:number)=>Promise<void>){
  let next=0,failed=false;
  async function worker(){
    while(!failed&&next<items.length){
      const index=next++;
      try{await job(items[index],index);}
      catch(e){failed=true;throw e;}
    }
  }
  await Promise.all(Array.from({length:Math.min(size,items.length)},worker));
}
