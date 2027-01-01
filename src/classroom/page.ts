import type { Page,Stroke } from '../core/model'
import { uid } from '../core/model'
import { imageFor } from '../core/media'
import { saveAsset } from '../core/db'
import { MAX_BACKGROUND_BYTES,validatePage,type LivePage } from './protocol'
export async function snapshot(page:Page):Promise<LivePage>{
  if(page.kind!=='canvas')throw Error('Open an ink, image or PDF page to share it live.')
  let backgroundData:string|undefined
  if(page.background){
    const image=await imageFor(page.background)
    if(!image)throw Error('Background unavailable.')
    const canvas=document.createElement('canvas')
    const scale=Math.min(1,1300/Math.max(page.width,page.height))
    canvas.width=Math.max(1,Math.round(page.width*scale));canvas.height=Math.max(1,Math.round(page.height*scale))
    const context=canvas.getContext('2d')!;context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,0,0,canvas.width,canvas.height)
    for(const quality of [0.8,0.65,0.5,0.35]){backgroundData=canvas.toDataURL('image/jpeg',quality);if(backgroundData.length<=MAX_BACKGROUND_BYTES)break}
  }
  return validatePage({id:page.id,title:page.title,body:page.body,paper:page.paper,width:page.width,height:page.height,strokes:page.strokes,backgroundData})
}
export function canvasPage(p:LivePage,ink=p.strokes):Page{
  return {id:p.id,title:p.title,body:p.body,paper:p.paper,width:p.width,height:p.height,strokes:ink,kind:'canvas'}
}
export async function localCopy(page:LivePage,ink:Stroke[]=[],title?:string):Promise<Page>{
  const p={...canvasPage(page,[...page.strokes,...ink]),id:uid(),title:title||page.title}
  if(page.backgroundData){
    const blob=await (await fetch(page.backgroundData)).blob()
    p.background=await saveAsset(blob,'Classroom background.jpg')
  }
  return p
}
