import { useEffect,useRef,useState } from 'react'
import { Bookmark, Download, Mic, Pause, Play, Square, Trash2 } from 'lucide-react'
import { LessonRecorder } from '../core/recording'
import { readChunks } from '../core/db'
import type { Notebook, Page, Recording } from '../core/model'
import { formatDuration, fileName } from '../core/model'
import { download } from '../core/media'
type Props={book:Notebook;page:Page;active:LessonRecorder|null;setActive:(r:LessonRecorder|null)=>void;onUpdate:(r:Recording)=>void;onDelete:(id:string)=>void;onNavigate:(id:string)=>void;onError:(s:string)=>void}
function Clip({recording,onDelete,onNavigate,onError}:{recording:Recording;onDelete:()=>void;onNavigate:(id:string)=>void;onError:(s:string)=>void}){
  const [url,setUrl]=useState(''),[blob,setBlob]=useState<Blob|null>(null)
  const audio=useRef<HTMLAudioElement>(null)
  useEffect(()=>{
    let live=true,objectUrl=''
    readChunks(recording.id,recording.mime).then(b=>{if(live){setBlob(b);objectUrl=URL.createObjectURL(b);setUrl(objectUrl)}}).catch(e=>onError(String(e)))
    return()=>{live=false;if(objectUrl)URL.revokeObjectURL(objectUrl)}
  },[recording.id,recording.status])
  return <article className="clip">
    <div className="row between"><strong>{recording.name}</strong><span className="muted">{formatDuration(recording.duration)}</span></div>
    <small>{new Date(recording.started).toLocaleString()}{recording.status!=='complete'?' · interrupted / recovered':''}</small>
    {url&&blob?.size?<audio controls ref={audio} src={url}/>:<p className="muted">No saved audio available.</p>}
    <div className="row wrap"><button className="quiet" disabled={!blob?.size} onClick={()=>blob&&download(blob,fileName(recording.name)+(recording.mime.includes('mp4')?'.m4a':'.webm'))}><Download size={15}/> Audio</button><button className="quiet danger" onClick={onDelete}><Trash2 size={15}/> Delete</button></div>
    <div className="timeline">{recording.events.map((event,i)=><button key={i} className="timeline-event" onClick={()=>{if(audio.current)try{audio.current.currentTime=event.at/1000}catch{};onNavigate(event.pageId)}}><span>{formatDuration(event.at)}</span><span>{event.kind==='bookmark'?'★ ':''}{event.label}</span></button>)}</div>
  </article>
}
export default function Recordings({book,page,active,setActive,onUpdate,onDelete,onNavigate,onError}:Props){
  const [starting,setStarting]=useState(false),[clock,setClock]=useState(0),[bookmark,setBookmark]=useState(''),[paused,setPaused]=useState(active?.paused??false)
  useEffect(()=>{if(!active)return;const id=setInterval(()=>setClock(active.duration),250);return()=>clearInterval(id)},[active])
  async function start(){
    setStarting(true)
    try{const r=await LessonRecorder.create(onUpdate,onError);r.data.name=`${book.title} · ${new Date().toLocaleDateString()}`;r.start(page.id,page.title);setActive(r);setClock(0);setPaused(false)}
    catch(e){onError(e instanceof Error?e.message:String(e))}
    finally{setStarting(false)}
  }
  async function stop(){if(active){try{await active.stop()}catch(e){onError(String(e))}finally{setActive(null)}}}
  return <section className="recording-panel">
    <h2>Lesson audio</h2>
    <p className="muted small">Record your own explanation. Audio stays on this device. Check school permission before recording a class.</p>
    {active?<div className="active-recording">
      <div className="recording-status"><span className="record-dot"/>{paused?'Paused':'Recording'} <strong>{formatDuration(clock)}</strong></div>
      <div className="row wrap"><button onClick={()=>{active.paused?active.resume():active.pause();setPaused(active.paused);setClock(active.duration)}}>{paused?<Play size={16}/>:<Pause size={16}/>} {paused?'Resume':'Pause'}</button><button className="danger" onClick={stop}><Square size={16}/> Stop</button></div>
      <div className="row"><input aria-label="Bookmark label" value={bookmark} placeholder="Bookmark label" onChange={e=>setBookmark(e.target.value)}/><button title="Add bookmark" aria-label="Add bookmark" onClick={()=>{active.event('bookmark',page.id,bookmark.trim()||page.title);setBookmark('')}}><Bookmark size={16}/></button></div>
    </div>:<button className="primary full" disabled={starting} onClick={start}><Mic size={17}/>{starting?'Requesting microphone…':'Record lesson'}</button>}
    <div className="clips">{book.recordings.filter(r=>r.id!==active?.data.id).map(r=><Clip key={r.id} recording={r} onDelete={()=>onDelete(r.id)} onNavigate={onNavigate} onError={onError}/>)}</div>
  </section>
}
