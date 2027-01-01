import { useEffect, useState } from 'react'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import { getAsset } from '../core/db'
import { allowedLink, type Page } from '../core/model'

export function MathText({text}:{text:string}){
  const segments=text.split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g)
  return <div className="math-content">{segments.map((s,i)=>{
    if(s.startsWith('$')&&s.endsWith('$')){
      const display=s.startsWith('$$'),math=s.slice(display?2:1,display?-2:-1)
      try{return <span key={i} className={display?'math-display':''} dangerouslySetInnerHTML={{__html:katex.renderToString(math,{displayMode:display,throwOnError:false,trust:false})}}/>}catch{return <span key={i}>{s}</span>}
    }
    return <span key={i}>{s}</span>
  })}</div>
}
function LocalMedia({page}:{page:Page}){
  const [url,setUrl]=useState(''),[error,setError]=useState('')
  useEffect(()=>{
    let active=true,objectUrl=''
    setUrl('');setError('')
    if(page.media)getAsset(page.media.id).then(blob=>{
      if(!active)return
      if(!blob){setError('Media file missing. Restore a backup.');return}
      objectUrl=URL.createObjectURL(blob);setUrl(objectUrl)
    }).catch(e=>{if(active)setError(String(e))})
    return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl)}
  },[page.media?.id])
  if(error)return <p className="notice error">{error}</p>
  if(!url)return <p className="muted">Loading local media…</p>
  return page.kind==='video'?<video controls playsInline src={url} className="video" onError={()=>setError('This browser cannot play this video format.')}/>:<audio controls src={url} onError={()=>setError('This browser cannot play this audio format.')}/>
}
export default function Content({page,readOnly,onChange}:{page:Page;readOnly:boolean;onChange:(patch:Partial<Page>)=>void}){
  return <div className="content-page">
    {!readOnly&&<><label htmlFor="body">Notes or instructions</label><textarea id="body" rows={page.kind==='text'?9:3} value={page.body} placeholder="Write notes. Use $x^2$ for inline maths or $$…$$ for an equation." onChange={e=>onChange({body:e.target.value})}/></>}
    {page.body&&<div className="notes-preview"><MathText text={page.body}/></div>}
    {page.kind==='link'&&<>
      {!readOnly&&<><label htmlFor="url">Resource URL</label><input id="url" value={page.url??''} placeholder="https://…" onChange={e=>onChange({url:e.target.value})}/></>}
      {allowedLink(page.url??'')?<a className="resource-url" href={allowedLink(page.url??'')} target="_blank" rel="noreferrer">Open resource in a new tab ↗</a>:<p className="muted">Enter a valid web address. Links need an internet connection.</p>}
    </>}
    {(page.kind==='video'||page.kind==='audio')&&<LocalMedia page={page}/>}
  </div>
}
