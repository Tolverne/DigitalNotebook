import { useEffect,useRef,useState } from 'react'
import { Eraser,Pencil,Highlighter,Undo2,Redo2,Save } from 'lucide-react'
import type { Stroke,Tool } from '../core/model'
import { getSetting,putSetting } from '../core/db'
import { renderPage } from '../core/ink'
import Canvas from '../components/Canvas'
import { MathText } from '../components/Content'
import { canvasPage } from './page'
import type { Activity,LivePage,Member,ResponseWork,WorkStatus } from './protocol'
import type { ClassroomConnection } from './useClassroom'
export function Preview({page,ink=[],label='Shared classroom canvas',onError}:{page:LivePage;ink?:Stroke[];label?:string;onError:(message:string)=>void}){
  return <div className="live-preview">
    {page.body&&<div className="canvas-prompt"><MathText text={page.body}/></div>}
    <Canvas key={page.id} page={canvasPage(page,[...page.strokes,...ink])} tool="pen" color="#173e45" width={4} penOnly={true} readOnly onCommit={()=>{}} onError={onError} zoom={100} remoteBackground={page.backgroundData} label={label}/>
  </div>
}
export function Thumbnail({page,ink}:{page:LivePage;ink:Stroke[]}){
  const ref=useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    let active=true
    const draw=(img?:HTMLImageElement)=>{
      if(!active||!ref.current)return
      const c=ref.current,ctx=c.getContext('2d')!
      ctx.setTransform(c.width/page.width,0,0,c.height/page.height,0,0)
      renderPage(ctx,canvasPage(page,[...page.strokes,...ink]),img)
    }
    if(page.backgroundData){const img=new Image();img.onload=()=>draw(img);img.onerror=()=>draw();img.src=page.backgroundData}else draw()
    return()=>{active=false}
  },[page,ink])
  return <canvas ref={ref} width={280} height={Math.max(80,Math.min(360,Math.round(280*page.height/page.width)))} className="work-thumbnail" aria-hidden="true"/>
}
type Draft={strokes:Stroke[];status:WorkStatus;dirty:boolean;version:string}
const blank=():Draft=>({strokes:[],status:'working',dirty:false,version:crypto.randomUUID()})
export function StudentActivity({activity,member,connection,onSave,onError}:{activity:Activity;member:Member;connection:ClassroomConnection;onSave:(page:LivePage,ink:Stroke[])=>void;onError:(message:string)=>void}){
  const {state,status,connectedEndpoint,send}=connection
  const roomId=state.room!.id
  const key='classroom-draft:'+connectedEndpoint+':'+roomId+':'+activity.id+':'+member.id
  const [draft,setDraft]=useState<Draft>(blank),ref=useRef<Draft>(draft)
  const [loaded,setLoaded]=useState(false),[saveStatus,setSaveStatus]=useState('Opening work…'),[tool,setTool]=useState<Tool>('pen'),[color,setColor]=useState('#173e45'),[penOnly,setPenOnly]=useState(true)
  const [past,setPast]=useState<Stroke[][]>([]),[future,setFuture]=useState<Stroke[][]>([])
  const [sending,setSending]=useState(false),lastAttempt=useRef(''),inFlight=useRef(false),queue=useRef<Promise<unknown>>(Promise.resolve()),mounted=useRef(true)
  const response=state.responses[member.id]
  function set(next:Draft){ref.current=next;setDraft(next)}
  function store(next:Draft){const p=queue.current.then(()=>putSetting(key,next));queue.current=p.catch(()=>{});return p}
  useEffect(()=>{
    mounted.current=true;setLoaded(false)
    let current=true
    void getSetting<Draft>(key).then(local=>{
      if(!current)return
      const remote=response&&response.activityId===activity.id?{strokes:response.strokes,status:response.status,dirty:false,version:crypto.randomUUID()}:undefined
      set(local?.dirty?local:remote??local??blank());setLoaded(true);setSaveStatus(local?.dirty?'Saved locally · waiting to send':'Ready')
    }).catch(e=>{onError(String(e));if(current)setLoaded(true)})
    return()=>{current=false;mounted.current=false}
  },[key])
  // A server response may arrive just after the activity event on reconnect.
  useEffect(()=>{
    if(loaded&&response&&response.activityId===activity.id&&!ref.current.dirty&&!inFlight.current){
      if(JSON.stringify(ref.current.strokes)!==JSON.stringify(response.strokes)||ref.current.status!==response.status){
        const next:Draft={strokes:response.strokes,status:response.status,dirty:false,version:crypto.randomUUID()}
        set(next);void store(next).catch(e=>onError(String(e)))
      }
    }
  },[response,loaded])
  async function sync(){
    if(!mounted.current||!loaded||inFlight.current||status!=='connected'||!ref.current.dirty)return
    const current=ref.current
    lastAttempt.current=current.version;inFlight.current=true;setSending(true);setSaveStatus('Sending working…')
    try{
      await queue.current
      await send({type:'work.update',classId:roomId,activityId:activity.id,strokes:current.strokes,status:current.status})
      if(ref.current.version===current.version){
        const next={...current,dirty:false};set(next);await store(next)
        if(mounted.current)setSaveStatus('Teacher received working')
      }
    }catch(e){if(mounted.current){setSaveStatus('Saved locally · not sent');onError(e instanceof Error?e.message:String(e))}}
    finally{inFlight.current=false;if(mounted.current)setSending(false)}
  }
  useEffect(()=>{
    if(status!=='connected'){lastAttempt.current='';return}
    if(!loaded||!draft.dirty||sending||draft.version===lastAttempt.current)return
    const timer=setTimeout(()=>void sync(),220)
    return()=>clearTimeout(timer)
  },[draft.version,draft.dirty,loaded,status,sending])
  function change(strokes:Stroke[],workStatus:WorkStatus){
    const next:Draft={strokes,status:workStatus,dirty:true,version:crypto.randomUUID()}
    set(next);setSaveStatus('Saving locally…')
    void store(next).then(()=>{if(mounted.current&&ref.current.version===next.version)setSaveStatus('Saved locally · waiting to send')}).catch(e=>onError('Could not save your working locally: '+String(e)))
  }
  function commit(strokes:Stroke[]){setPast(p=>[...p.slice(-29),ref.current.strokes]);setFuture([]);change(strokes,ref.current.status==='finished'?'working':ref.current.status)}
  function undo(redo=false){
    const source=redo?future:past;if(!source.length)return
    const next=source.at(-1)!
    if(redo){setPast(p=>[...p,ref.current.strokes]);setFuture(f=>f.slice(0,-1))}
    else {setFuture(f=>[...f,ref.current.strokes]);setPast(p=>p.slice(0,-1))}
    change(next,'working')
  }
  return <section className="student-work">
    <div className="row between wrap"><h3>{activity.page.title||'Student working'}</h3><span className="work-status" role="status">{saveStatus}</span></div>
    <div className="live-tools row wrap">
      {([{id:'pen',label:'Pen',Icon:Pencil},{id:'highlight',label:'Highlighter',Icon:Highlighter},{id:'eraser',label:'Eraser',Icon:Eraser}] as const).map(({id,label,Icon})=><button key={id} className={tool===id?'selected-tool':''} aria-pressed={tool===id} onClick={()=>setTool(id)}><Icon size={17}/>{label}</button>)}
      <label className="row">Ink <input type="color" aria-label="Student ink colour" value={color} onChange={e=>setColor(e.target.value)}/></label>
      <button title="Undo student ink" aria-label="Undo student ink" disabled={!past.length} onClick={()=>undo()}><Undo2 size={16}/></button><button title="Redo student ink" aria-label="Redo student ink" disabled={!future.length} onClick={()=>undo(true)}><Redo2 size={16}/></button>
      <label className="row"><input type="checkbox" checked={penOnly} onChange={e=>setPenOnly(e.target.checked)}/> Pen only</label>
    </div>
    {activity.page.body&&<div className="canvas-prompt"><MathText text={activity.page.body}/></div>}
    <Canvas key={activity.id} page={canvasPage(activity.page,draft.strokes)} tool={tool} color={color} width={4} penOnly={penOnly} readOnly={!loaded} onCommit={commit} onError={onError} zoom={100} underlay={activity.page.strokes} remoteBackground={activity.page.backgroundData} label="Student response canvas"/>
    <div className="row wrap work-actions">
      <button className={draft.status==='working'?'selected-tool':''} onClick={()=>change(ref.current.strokes,'working')}>Working</button>
      <button className={draft.status==='help'?'help-button':''} onClick={()=>change(ref.current.strokes,'help')}>I need help</button>
      <button className={draft.status==='finished'?'selected-tool':'primary'} onClick={()=>change(ref.current.strokes,'finished')}>Finished</button>
      {draft.dirty&&<button disabled={status!=='connected'} onClick={()=>{lastAttempt.current='';void sync()}}>Retry send</button>}
      <button onClick={()=>onSave(activity.page,draft.strokes)}><Save size={16}/> Save to notebook</button>
    </div>
    <p className="muted small">Your ink is private to you and the teacher, unless the teacher explicitly shares an anonymous solution. The question itself cannot be erased.</p>
  </section>
}
