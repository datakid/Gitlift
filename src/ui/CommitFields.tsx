import {useRef,type ReactNode,type Ref} from 'react';
import {joinMessage,splitMessage} from '../core/commit';
type Props={
  id:string;
  value:string;
  onChange:(message:string)=>void;
  placeholder?:string;
  disabled?:boolean;
  titleRef?:Ref<HTMLInputElement>;
  action?:ReactNode;
};
export function CommitFields({id,value,onChange,placeholder,disabled,titleRef,action}:Props){
  const {title,description}=splitMessage(value);
  const more=useRef<HTMLTextAreaElement>(null);
  return <div className="commitFields">
    <div>
      <div className="labelRow">
        <label htmlFor={id}>Commit title</label>
        {title.length>60&&<small data-long={title.length>72}>{title.length}/72{title.length>72&&', may be cut off'}</small>}
        {action}
      </div>
      <input id={id} ref={titleRef} autoComplete="off" disabled={disabled} value={title} placeholder={placeholder}
        onChange={e=>onChange(joinMessage(e.target.value,description))}
        onKeyDown={e=>{
          if(e.key!=='Enter'||e.ctrlKey||e.metaKey||e.nativeEvent.isComposing)return;
          e.preventDefault();
          more.current?.focus();
        }}
        onPaste={e=>{
          const text=e.clipboardData.getData('text').replace(/\r\n?/g,'\n').trim();
          if(value.trim()||!text.includes('\n'))return;
          e.preventDefault();
          onChange(text);
        }}/>
    </div>
    <label>Description <small>optional</small>
      <textarea ref={more} disabled={disabled} value={description} placeholder="What changed, and why?" onChange={e=>onChange(joinMessage(title,e.target.value))}/>
    </label>
  </div>;
}
