import type { Page, AssetRef } from './model'
import { makePage } from './model'
import { getAsset, saveAsset } from './db'
export const rasterTypes = ['image/png','image/jpeg','image/webp','image/gif']
export const supportedMedia = (mime: string) => /^(audio|video)\/[\w.+-]+$/.test(mime)
export async function loadImage(blob: Blob): Promise<HTMLImageElement> {
  const url=URL.createObjectURL(blob)
  try{
    const image=new Image()
    image.src=url
    await image.decode()
    return image
  }finally{URL.revokeObjectURL(url)}
}
export async function imageFor(ref?: AssetRef) {
  if(!ref) return undefined
  const blob=await getAsset(ref.id)
  if(!blob)throw new Error(`Missing image: ${ref.name}`)
  return loadImage(blob)
}
const toBlob=(canvas: HTMLCanvasElement)=>new Promise<Blob>((res,rej)=>canvas.toBlob(b=>b?res(b):rej(new Error('Image conversion failed')),'image/png'))
export async function imagePage(file: File): Promise<Page> {
  if(!rasterTypes.includes(file.type))throw new Error('Choose a PNG, JPEG, WebP or GIF image.')
  const img=await loadImage(file)
  const scale=Math.min(1,2000/Math.max(img.naturalWidth,img.naturalHeight))
  const c=document.createElement('canvas');c.width=Math.max(1,Math.round(img.naturalWidth*scale));c.height=Math.max(1,Math.round(img.naturalHeight*scale))
  const ctx=c.getContext('2d')!;ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height)
  const p=makePage('canvas',file.name)
  return {...p,width:c.width,height:c.height,paper:'blank',background:await saveAsset(await toBlob(c),file.name)}
}
export async function pdfPages(file: File, range?: {from:number;to:number}): Promise<Page[]> {
  if(file.size>80*1024*1024)throw new Error('Choose a PDF smaller than 80 MB.')
  const pdfjs=await import('pdfjs-dist')
  const worker=await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc=worker.default
  const root=new URL('./pdf-assets/',document.baseURI).href
  const pdf=await pdfjs.getDocument({data:await file.arrayBuffer(),cMapUrl:root+'cmaps/',cMapPacked:true,standardFontDataUrl:root+'standard_fonts/',wasmUrl:root+'wasm/',isEvalSupported:false}).promise
  try{
    const from=range?.from??1,to=range?.to??pdf.numPages
    if(!Number.isInteger(from)||!Number.isInteger(to)||from<1||to<from||to>pdf.numPages||to-from+1>40)throw new Error(`This PDF has ${pdf.numPages} pages. Import a range of up to 40 pages (e.g. 1–10).`)
    const pages:Page[]=[]
    for(let i=from;i<=to;i++){
      const pp=await pdf.getPage(i), v=pp.getViewport({scale:1})
      const viewport=pp.getViewport({scale:1600/Math.max(v.width,v.height)})
      const canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height)
      await pp.render({canvas,canvasContext:canvas.getContext('2d')!,viewport}).promise
      const p=makePage('canvas',`${file.name} · ${i}`)
      pages.push({...p,paper:'blank',width:canvas.width,height:canvas.height,background:await saveAsset(await toBlob(canvas),`${file.name} page ${i}`)})
      pp.cleanup()
    }
    return pages
  }finally{await pdf.destroy()}
}
export async function mediaPage(file: File):Promise<Page>{
  if(!supportedMedia(file.type))throw new Error('Choose an audio or video file.')
  if(file.size>150*1024*1024)throw new Error('Choose a media file smaller than 150 MB or add a resource link.')
  const p=makePage(file.type.startsWith('video/')?'video':'audio',file.name)
  return {...p,media:await saveAsset(file,file.name)}
}
export function download(blob:Blob,name:string){
  const url=URL.createObjectURL(blob)
  const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
