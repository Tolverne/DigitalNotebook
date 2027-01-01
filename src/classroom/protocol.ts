import type { Paper, Stroke } from '../core/model.ts'
export const PROTOCOL = 1
export const MAX_INK_BYTES = 380_000
export const MAX_BACKGROUND_BYTES = 400_000
export const MAX_MESSAGE_BYTES = 900_000
export const MAX_STUDENTS = 64
export type Status = 'pending' | 'approved' | 'revoked'
export type WorkStatus = 'working' | 'help' | 'finished'
export type Member = { id: string; label: string; status: Status; joinedAt: number; online?: boolean }
export type JoinWindow = { code: string; opens: number; closes: number; limit: number }
export type RoomSummary = { id: string; title: string; membership?: Member }
export type RoomView = { id: string; title: string; join?: JoinWindow; members?: Member[]; membership?: Member }
export type LivePage = { id: string; title: string; body: string; paper: Paper; width: number; height: number; strokes: Stroke[]; backgroundData?: string }
export type Live = { id: string; page: LivePage; updated: number }
export type Activity = { id: string; page: LivePage; started: number }
export type ResponseWork = { memberId: string; activityId: string; strokes: Stroke[]; status: WorkStatus; updated: number }
export type SharedWork = { page: LivePage; strokes: Stroke[] }
export type Command = { type: string; requestId?: string; [key: string]: unknown }
export type Event =
 | {type:'challenge'; nonce:string; protocol:number}
 | {type:'directory';teacher:boolean;rooms:RoomSummary[];deviceId:string}
 | {type:'room';room:RoomView}
 | {type:'live';live:Live|null}
 | {type:'live.ink';sessionId:string;pageId:string;strokes:Stroke[];title:string;body:string;paper:Paper;updated:number}
 | {type:'activity';activity:Activity|null}
 | {type:'response';response:ResponseWork}
 | {type:'shared';shared:SharedWork|null}
 | {type:'ack';requestId:string;result?:unknown}
 | {type:'error';requestId?:string;message:string}
export const bytes = (s:string)=>new TextEncoder().encode(s).byteLength
export const isUuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
export const safeText=(v:unknown,max:number,allowEmpty=false):string=>{
  if(typeof v!=='string'||v.length>max||(!allowEmpty&&!v.trim()))throw Error('Invalid text field.')
  return v
}
const number=(v:unknown,min:number,max:number)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)throw Error('Invalid numeric field.');return v}
export function validateInk(v:unknown):Stroke[]{
  if(!Array.isArray(v)||v.length>1800||bytes(JSON.stringify(v))>MAX_INK_BYTES)throw Error('This page has too much ink for live sharing. Use a fresh page.')
  let pointCount=0
  return v.map(s=>{
    if(!s||!isUuid(s.id)||typeof s.color!=='string'||!/^#[0-9a-f]{6}$/i.test(s.color)||!['pen','highlight'].includes(s.tool)||!Array.isArray(s.points)||!s.points.length)throw Error('Invalid ink.')
    pointCount+=s.points.length;if(pointCount>24000)throw Error('Too many ink points.')
    return {id:s.id,color:s.color,tool:s.tool,width:number(s.width,0.2,100),points:s.points.map((p:Record<string,unknown>)=>({x:number(p.x,-10000,10000),y:number(p.y,-10000,10000),pressure:number(p.pressure,0,1),t:number(p.t,0,9e15)}))}
  })
}
export function validatePage(v:unknown):LivePage{
  const p=v as Record<string,unknown>
  if(!p||!isUuid(p.id)||!['blank','lined','grid','axes'].includes(String(p.paper)))throw Error('Invalid live page.')
  const backgroundData=p.backgroundData
  if(backgroundData!==undefined&&(typeof backgroundData!=='string'||backgroundData.length>MAX_BACKGROUND_BYTES||!/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(backgroundData)))throw Error('The background is too large or unsupported.')
  return {id:p.id,title:safeText(p.title,250,true),body:safeText(p.body,12000,true),paper:p.paper as Paper,width:number(p.width,1,4000),height:number(p.height,1,4000),strokes:validateInk(p.strokes),...(backgroundData?{backgroundData:backgroundData as string}:{})}
}
export const normalizeCode=(s:string)=>s.toUpperCase().replace(/[^A-Z0-9]/g,'')
export function randomCode():string{
  const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from(crypto.getRandomValues(new Uint8Array(8)),v=>alphabet[v%32]).join('')
}
export function formatCode(code:string){return code.slice(0,4)+'-'+code.slice(4)}
export function validWindow(opens:number,closes:number,limit:number,now=Date.now()){
  return Number.isFinite(opens)&&Number.isFinite(closes)&&opens>=now-60_000&&opens<=now+30*86400000&&closes>now&&closes>opens&&closes-opens<=86400000&&Number.isInteger(limit)&&limit>=1&&limit<=MAX_STUDENTS
}
export function joinAllowed(window:JoinWindow|undefined,count:number,now=Date.now()){
  return !!window&&window.opens<=now&&now<window.closes&&count<window.limit
}
export function endpoint(value:string):string{
  const url=new URL(value.trim())
  const local=['localhost','127.0.0.1','[::1]'].includes(url.hostname)
  if(url.username||url.password||url.search||url.hash||url.pathname!=='/'||!(url.protocol==='https:'||(local&&url.protocol==='http:')))throw Error('Enter the classroom server origin (HTTPS, or localhost for development).')
  return url.origin
}
export const challengeText=(nonce:string)=>new TextEncoder().encode('DigitalNotebook:socket:v1:'+nonce)
export function base64url(data:ArrayBuffer|Uint8Array){const a=data instanceof Uint8Array?data:new Uint8Array(data);return btoa(String.fromCharCode(...a)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')}
export function unbase64url(s:string){if(!/^[A-Za-z0-9_-]+$/.test(s))throw Error('Invalid signature.');return Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0))}
export type PublicKey={kty:'EC';crv:'P-256';x:string;y:string}
export function publicPart(v:unknown): PublicKey{
  const j=v as Record<string,unknown>
  if(!j||j.kty!=='EC'||j.crv!=='P-256'||typeof j.x!=='string'||typeof j.y!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(j.x)||!/^[A-Za-z0-9_-]{43}$/.test(j.y))throw Error('Invalid public key.')
  return {kty:'EC',crv:'P-256',x:j.x,y:j.y}
}
export async function fingerprint(j:PublicKey){return base64url(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(j.x+'.'+j.y)))}
