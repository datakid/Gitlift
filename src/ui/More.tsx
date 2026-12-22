import {useEffect,useRef} from 'react';
export function More({left,next}:{left:number;next:()=>void}){
  const button=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(!button.current)return;
    const observer=new IntersectionObserver(([entry])=>{if(entry.isIntersecting)next();},{rootMargin:'400px'});
    observer.observe(button.current);
    return ()=>observer.disconnect();
  });
  return <button ref={button} className="more" onClick={next}>Show {left} more</button>;
}
