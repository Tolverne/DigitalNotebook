import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { uid, type Page, type Point, type Stroke, type Tool } from '../core/model'
import { drawStroke, hitStroke, moveStroke, renderPage } from '../core/ink'
import { imageFor } from '../core/media'

type Gesture={pointer:number; before:Stroke[]; working:Stroke[]; stroke?:Stroke; selected?:Stroke; origin:Point; last:Point; mode:Tool}
type Props = {page:Page; tool:Tool; color:string; width:number; penOnly:boolean; readOnly:boolean; onCommit:(strokes:Stroke[])=>void; onError:(message:string)=>void; zoom:number; remoteBackground?:string; underlay?:Stroke[]; label?:string}
export default function InkCanvas({page,tool,color,width,penOnly,readOnly,onCommit,onError,zoom,remoteBackground,underlay,label}:Props){
  const base=useRef<HTMLCanvasElement>(null),overlay=useRef<HTMLCanvasElement>(null)
  const image=useRef<HTMLImageElement|undefined>(undefined)
  const [imageReady,setImageReady]=useState(0)
  const [failed,setFailed]=useState(false)
  const gesture=useRef<Gesture|null>(null)
  const raf=useRef(0)
  useEffect(()=>{
    let live=true;image.current=undefined;setFailed(false);setImageReady(i=>i+1)
    if(remoteBackground){
      const img=new Image()
      img.onload=()=>{if(live){image.current=img;setImageReady(i=>i+1)}}
      img.onerror=()=>{if(live){setFailed(true);onError('Shared background unavailable.')}}
      img.src=remoteBackground
    }else if(page.background)imageFor(page.background).then(img=>{if(live){image.current=img;setImageReady(i=>i+1)}}).catch(e=>{if(live){setFailed(true);onError(String(e))}})
    return()=>{live=false}
  },[page.background?.id,remoteBackground])
  function paintBase(strokes=page.strokes){
    const c=base.current;if(!c)return
    renderPage(c.getContext('2d')!,page,image.current,underlay?[...underlay,...strokes]:strokes)
  }
  function paintOverlay(){
    const c=overlay.current;if(!c)return
    const ctx=c.getContext('2d')!;ctx.clearRect(0,0,page.width,page.height)
    if(gesture.current?.stroke)drawStroke(ctx,gesture.current.stroke)
    if(gesture.current?.mode==='eraser'||gesture.current?.mode==='select')paintBase(gesture.current.working)
  }
  useLayoutEffect(()=>{paintBase();paintOverlay()},[page.id,page.strokes,page.paper,page.width,page.height,imageReady,underlay])
  useEffect(()=>()=>cancelAnimationFrame(raf.current),[])
  function schedule(){cancelAnimationFrame(raf.current);raf.current=requestAnimationFrame(paintOverlay)}
  function point(e:PointerEvent):Point {
    const bounds=overlay.current!.getBoundingClientRect()
    return {x:Math.max(0,Math.min(page.width,(e.clientX-bounds.left)*page.width/bounds.width)),y:Math.max(0,Math.min(page.height,(e.clientY-bounds.top)*page.height/bounds.height)),pressure:e.pointerType==='pen'?e.pressure||0.5:0.5,t:Date.now()}
  }
  function down(e:ReactPointerEvent<HTMLCanvasElement>){
    if(readOnly||failed||gesture.current||e.button!==0||(penOnly&&e.pointerType==='touch'))return
    e.preventDefault()
    const p=point(e.nativeEvent),before=page.strokes
    const g={pointer:e.pointerId,before,working:before,origin:p,last:p,mode:tool} as Gesture
    if(tool==='pen'||tool==='highlight')g.stroke={id:uid(),color,width:tool==='highlight'?width*4:width,tool,points:[p]}
    if(tool==='eraser')g.working=before.filter(s=>!hitStroke(s,p,18))
    if(tool==='select')g.selected=[...before].reverse().find(s=>hitStroke(s,p,12))
    gesture.current=g;e.currentTarget.setPointerCapture(e.pointerId);schedule()
  }
  function move(e:ReactPointerEvent<HTMLCanvasElement>){
    const g=gesture.current;if(!g||g.pointer!==e.pointerId)return
    e.preventDefault()
    const native=e.nativeEvent,events=native.getCoalescedEvents?.()||[]
    for(const event of events.length?events:[native]){
      const p=point(event);g.last=p
      if(g.stroke)g.stroke.points.push(p)
      if(g.mode==='eraser')g.working=g.working.filter(s=>!hitStroke(s,p,18))
      if(g.mode==='select'&&g.selected)g.working=g.before.map(s=>s.id===g.selected?.id?moveStroke(s,p.x-g.origin.x,p.y-g.origin.y):s)
    }
    schedule()
  }
  function finish(e:ReactPointerEvent<HTMLCanvasElement>,cancel=false){
    const g=gesture.current;if(!g||g.pointer!==e.pointerId)return
    if(!cancel) move(e)
    cancelAnimationFrame(raf.current)
    gesture.current=null
    if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId)
    const next=cancel?g.before:g.stroke?[...g.before,g.stroke]:g.working
    paintBase(next);paintOverlay()
    if(next.length!==g.before.length||next.some((s,i)=>s!==g.before[i]))onCommit(next)
  }
  return <div className="canvas-scroll">
    <div className={zoom===100?"paper fit-paper":"paper"} style={{width:`${zoom}%`,aspectRatio:`${page.width}/${page.height}`}}>
      <canvas ref={base} width={page.width} height={page.height} aria-hidden="true"/>
      <canvas key={page.id} ref={overlay} width={page.width} height={page.height} aria-label={label??"Handwriting canvas"} className={`ink-overlay ${tool}`} style={{touchAction:readOnly?'pan-y':'none'}} onPointerDown={down} onPointerMove={move} onPointerUp={finish} onPointerCancel={e=>finish(e,true)} onLostPointerCapture={e=>finish(e,true)}/>
      {failed&&<div className="canvas-alert">Background unavailable. Drawing is disabled to protect your annotations.</div>}
    </div>
  </div>
}
