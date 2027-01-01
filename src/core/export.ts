import { type Notebook, fileName, refsFor, allowedLink, uid, type Page, type AssetRef, type Recording } from './model'
import { getAsset, readChunks, importAtomic } from './db'
import { download, imageFor, rasterTypes, supportedMedia } from './media'
import { renderPage } from './ink'
const blobData=(blob:Blob)=>new Promise<string>((resolve,reject)=>{
  const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob)
})
function decode(data:string,mime:string) {
  if(typeof data!=='string')throw new Error('Invalid binary data')
  const raw=atob(data),bytes=new Uint8Array(raw.length)
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i)
  return new Blob([bytes],{type:mime})
}
export async function exportBackup(book:Notebook){
  const assets=await Promise.all(refsFor(book).map(async ref=>{
    const blob=await getAsset(ref.id)
    if(!blob)throw new Error('A resource is missing; cannot create a complete backup.')
    return {...ref,data:await blobData(blob)}
  }))
  const recordings=await Promise.all(book.recordings.map(async r=>({id:r.id,mime:r.mime,data:await blobData(await readChunks(r.id,r.mime))})))
  download(new Blob([JSON.stringify({format:'digital-notebook',version:1,book,assets,recordings})],{type:'application/json'}),fileName(book.title)+'.dnb.json')
}
function assert(ok:unknown,message:string):asserts ok {if(!ok)throw new Error(message)}
const text=(v:unknown)=>typeof v==='string'
const finite=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)
const id=(v:unknown)=>typeof v==='string'&&v.length>0&&v.length<200
function validatePage(p:Page){
  assert(p&&id(p.id)&&text(p.title)&&text(p.body)&&['canvas','text','video','audio','link'].includes(p.kind),'Invalid page.')
  assert(finite(p.width)&&finite(p.height)&&p.width>=1&&p.height>=1&&p.width<=4000&&p.height<=4000&&['blank','lined','grid','axes'].includes(p.paper),'Invalid page size or paper.')
  assert(Array.isArray(p.strokes)&&p.strokes.every(s=>s&&id(s.id)&&/^#[\da-f]{6}$/i.test(s.color)&&finite(s.width)&&s.width>0&&s.width<=100&&['pen','highlight'].includes(s.tool)&&Array.isArray(s.points)&&s.points.every(v=>v&&finite(v.x)&&finite(v.y)&&finite(v.pressure)&&finite(v.t))),'Invalid ink data.')
  if(p.url!==undefined)assert(text(p.url),'Invalid resource link.')
}
export async function importBackup(file:File):Promise<Notebook>{
  if(file.size>350*1024*1024)throw new Error('Backup exceeds the 350 MB import limit.')
  const v=JSON.parse(await file.text())
  assert(v?.format==='digital-notebook'&&v.version===1,'Choose a Digital Notebook backup (.dnb.json).')
  const b=v.book as Notebook
  assert(b?.version===1&&id(b.id)&&text(b.title)&&['lesson','notebook'].includes(b.type)&&Array.isArray(b.pages)&&b.pages.length>0&&Array.isArray(b.recordings)&&Array.isArray(v.assets)&&Array.isArray(v.recordings),'Invalid notebook.')
  const pageMap=new Map<string,string>();const assetMap=new Map<string,AssetRef>()
  const assets: (AssetRef & {blob:Blob})[]=[]
  for(const a of v.assets){
    assert(id(a?.id)&&text(a.name)&&text(a.mime)&&(rasterTypes.includes(a.mime)||supportedMedia(a.mime))&&!assetMap.has(a.id),'Invalid attachment.')
    const blob=decode(a.data,a.mime)
    const ref={id:uid(),name:a.name,mime:a.mime,size:blob.size};assetMap.set(a.id,ref);assets.push({...ref,blob})
  }
  const pages=b.pages.map(p=>{
    validatePage(p);assert(!pageMap.has(p.id),'Duplicate page.')
    const newId=uid();pageMap.set(p.id,newId)
    const background=p.background?assetMap.get(p.background.id):undefined,media=p.media?assetMap.get(p.media.id):undefined
    assert(!p.background||(background&&rasterTypes.includes(background.mime)),'Missing page background.')
    assert(!p.media||(media&&supportedMedia(media.mime)),'Missing media.')
    return {...p,id:newId,background,media}
  })
  const chunks:{recordingId:string;index:number;blob:Blob}[]=[]
  const recordings:Recording[]=b.recordings.map(r=>{
    assert(id(r?.id)&&text(r.name)&&text(r.mime)&&r.mime.startsWith('audio/')&&finite(r.started)&&finite(r.duration)&&r.duration>=0&&Array.isArray(r.events),'Invalid recording.')
    assert(r.events.every(e=>e&&finite(e.at)&&e.at>=0&&['bookmark','page'].includes(e.kind)&&text(e.label)&&id(e.pageId)),'Invalid recording bookmark.')
    const data=v.recordings.find((x:{id:string})=>x.id===r.id)
    assert(data,'Missing recording.')
    const newId=uid();chunks.push({recordingId:newId,index:0,blob:decode(data.data,r.mime)})
    return {...r,id:newId,status:r.status==='complete'?'complete':'interrupted',events:r.events.map(e=>({...e,pageId:pageMap.get(e.pageId)??''}))}
  })
  const book:Notebook={...b,id:uid(),title:b.title+' (imported)',updated:Date.now(),pages,recordings}
  await importAtomic(book,assets,chunks)
  return book
}
export async function exportPDF(book:Notebook){
  const {jsPDF}=await import('jspdf')
  const pdf=new jsPDF({unit:'mm',format:'a4'})
  let first=true
  for(const p of book.pages){
    const landscape=p.kind==='canvas'&&p.width>p.height
    const orientation=landscape?'landscape':'portrait'
    if(first){pdf.deletePage(1);first=false}
    pdf.addPage('a4',orientation)
    const w=pdf.internal.pageSize.getWidth(),h=pdf.internal.pageSize.getHeight()
    pdf.setFontSize(10);pdf.setTextColor(45,70,75)
    pdf.text(book.title.slice(0,100),12,10)
    pdf.setFontSize(16);pdf.text(p.title.slice(0,95),12,20)
    if(p.kind==='canvas'){
      const canvas=document.createElement('canvas');canvas.width=p.width;canvas.height=p.height
      renderPage(canvas.getContext('2d')!,p,await imageFor(p.background))
      const body=p.body.trim()?pdf.splitTextToSize(p.body,w-24):[]
      pdf.setFontSize(10)
      const shown=body.slice(0,5);if(shown.length)pdf.text(shown,12,28)
      const y=shown.length?30+shown.length*4:26
      const scale=Math.min((w-24)/p.width,(h-y-12)/p.height)
      pdf.addImage(canvas.toDataURL('image/jpeg',0.9),'JPEG',(w-p.width*scale)/2,y,p.width*scale,p.height*scale)
      // Carry longer prompts onto continuation pages rather than silently truncate them.
      if(body.length>5){pdf.addPage('a4','portrait');pdf.setFontSize(11);let yy=18;for(const line of body.slice(5)){if(yy>280){pdf.addPage('a4','portrait');yy=18}pdf.text(line,12,yy);yy+=5}}
    }else{
      pdf.setFontSize(12)
      const content=[p.body,p.url,p.media?.name].filter(Boolean).join('\n\n')
      const lines=pdf.splitTextToSize(content||'(Empty page)',w-24)
      let y=30
      for(const line of lines){if(y>h-12){pdf.addPage('a4',orientation);y=15}pdf.text(line,12,y);y+=6}
    }
  }
  pdf.save(fileName(book.title)+'.pdf')
}
