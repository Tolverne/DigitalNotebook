import type { Page, Point, Stroke } from './model'
export function distanceToSegment(p: Point,a: Point,b: Point) {
  const dx=b.x-a.x,dy=b.y-a.y
  const t=dx||dy?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy))):0
  return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy)
}
export function hitStroke(stroke: Stroke, point: Point, radius: number) {
  return stroke.points.some((p,i)=>distanceToSegment(point,p,stroke.points[i+1]??p)<=radius+stroke.width/2)
}
export function drawPaper(ctx: CanvasRenderingContext2D,page: Page,image?: CanvasImageSource) {
  const {width:w,height:h}=page
  ctx.globalAlpha=1
  ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h)
  if(image){ctx.drawImage(image,0,0,w,h);return}
  ctx.lineWidth=1;ctx.strokeStyle='#dce6ec';ctx.beginPath()
  if(page.paper==='grid'||page.paper==='axes') for(let x=0;x<w;x+=32){ctx.moveTo(x,0);ctx.lineTo(x,h)}
  if(page.paper!=='blank') for(let y=32;y<h;y+=32){ctx.moveTo(0,y);ctx.lineTo(w,y)}
  ctx.stroke()
  if(page.paper==='lined'){ctx.strokeStyle='#eac8c5';ctx.beginPath();ctx.moveTo(70,0);ctx.lineTo(70,h);ctx.stroke()}
  if(page.paper==='axes'){
    const x=Math.floor(w/64)*32,y=Math.floor(h/64)*32
    ctx.strokeStyle='#586c79';ctx.fillStyle='#586c79';ctx.lineWidth=2;ctx.beginPath()
    ctx.moveTo(12,y);ctx.lineTo(w-12,y);ctx.lineTo(w-26,y-8);ctx.moveTo(w-12,y);ctx.lineTo(w-26,y+8)
    ctx.moveTo(x,h-12);ctx.lineTo(x,12);ctx.lineTo(x-8,26);ctx.moveTo(x,12);ctx.lineTo(x+8,26);ctx.stroke()
    ctx.font='20px sans-serif';ctx.fillText('x',w-27,y-14);ctx.fillText('y',x+14,24);ctx.fillText('0',x+8,y+22)
  }
}
export function drawStroke(ctx: CanvasRenderingContext2D,s: Stroke) {
  if(!s.points.length)return
  ctx.save()
  ctx.strokeStyle=ctx.fillStyle=s.color
  ctx.globalAlpha=s.tool==='highlight'?0.28:1
  ctx.lineCap=ctx.lineJoin='round'
  // Draw highlighter as one path to avoid dark joints.
  if(s.tool==='highlight'){
    ctx.lineWidth=s.width;ctx.beginPath();ctx.moveTo(s.points[0].x,s.points[0].y)
    for(const p of s.points.slice(1))ctx.lineTo(p.x,p.y)
    if(s.points.length===1){ctx.lineTo(s.points[0].x+0.01,s.points[0].y)}
    ctx.stroke()
  }else{
    const width=(p:Point)=>s.width*(0.35+0.9*(p.pressure||0.5))
    const p0=s.points[0];ctx.beginPath();ctx.arc(p0.x,p0.y,width(p0)/2,0,Math.PI*2);ctx.fill()
    for(let i=1;i<s.points.length;i++){const a=s.points[i-1],b=s.points[i];ctx.lineWidth=(width(a)+width(b))/2;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke()}
  }
  ctx.restore()
}
export function renderPage(ctx: CanvasRenderingContext2D,page: Page,image?: CanvasImageSource,strokes=page.strokes) {
  drawPaper(ctx,page,image)
  for(const stroke of strokes)drawStroke(ctx,stroke)
}
export function moveStroke(s: Stroke,dx:number,dy:number): Stroke {
  return {...s,points:s.points.map(p=>({...p,x:p.x+dx,y:p.y+dy}))}
}
