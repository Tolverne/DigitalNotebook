import { test,expect } from '@playwright/test'
import WebSocket from 'ws'
const url='ws://127.0.0.1:8787/api/live'
const ORIGIN='http://127.0.0.1:4173'
type Message={type:string;requestId?:string;[key:string]:any}
class Client{
  ws:WebSocket
  events:Message[]=[]
  private nextId=0
  private constructor(ws:WebSocket){this.ws=ws;ws.on('message',raw=>this.events.push(JSON.parse(raw.toString())))}
  static async connect(){
    const ws=new WebSocket(url,{headers:{Origin:ORIGIN}}),client=new Client(ws)
    const challenge=await client.wait(m=>m.type==='challenge')
    const key=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify'])
    const signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key.privateKey,new TextEncoder().encode('DigitalNotebook:socket:v1:'+challenge.nonce))
    ws.send(JSON.stringify({type:'authenticate',publicKey:await crypto.subtle.exportKey('jwk',key.publicKey),signature:Buffer.from(signature).toString('base64url')}))
    await client.wait(m=>m.type==='directory')
    return client
  }
  async wait(predicate:(m:Message)=>boolean){
    let result:Message|undefined
    await expect.poll(()=>{result=this.events.find(predicate);return !!result},{timeout:5000}).toBe(true)
    return result!
  }
  async send(type:string,payload:Record<string,unknown>={}){
    const requestId=String(++this.nextId)
    this.ws.send(JSON.stringify({type,requestId,...payload}))
    return this.wait(m=>m.requestId===requestId&&(m.type==='ack'||m.type==='error'))
  }
  close(){this.ws.close()}
}
test('worker rejects closed/full registration, unauthorised commands and other-class access',async()=>{
  const clients:Client[]=[]
  try{
    const t=await Client.connect();clients.push(t)
    const a=await Client.connect();clients.push(a)
    const b=await Client.connect();clients.push(b)
    expect((await a.send('class.create',{title:'Unauthorised'})).type).toBe('error')
    expect((await t.send('teacher.activate',{key:'local-automated-test-key-only-123456'})).type).toBe('ack')
    const classId=(await t.send('class.create',{title:'Security test'})).result
    const otherId=(await t.send('class.create',{title:'Other private class'})).result
    expect((await a.send('class.select',{classId:otherId})).type).toBe('error')
    await t.send('class.select',{classId})
    const future=Date.now()+60000
    const futureCode=(await t.send('class.open',{classId,opens:future,closes:future+60000,limit:1})).result.code
    expect((await a.send('class.join',{code:futureCode})).type).toBe('error')
    const now=Date.now(),code=(await t.send('class.open',{classId,opens:now,closes:now+60000,limit:1})).result.code
    expect((await a.send('class.join',{code})).type).toBe('ack')
    expect((await b.send('class.join',{code})).type).toBe('error')
    const pending=(await a.wait(m=>m.type==='room'&&m.room.membership?.status==='pending')).room.membership
    const livePage={id:crypto.randomUUID(),title:'Teacher page',body:'Private class',paper:'grid',width:1200,height:850,strokes:[]}
    expect((await a.send('live.start',{classId,page:livePage})).type).toBe('error')
    expect((await t.send('live.start',{classId,page:livePage})).type).toBe('ack')
    const activityId=(await t.send('activity.start',{classId,page:livePage})).result
    expect((await a.send('work.update',{classId,activityId,strokes:[],status:'finished'})).type).toBe('error')
    expect(a.events.some(m=>m.type==='live'&&m.live)).toBe(false)
    expect(b.events.some(m=>m.type==='live'&&m.live)).toBe(false)
    expect((await t.send('member.approve',{classId,memberId:pending.id})).type).toBe('ack')
    await a.wait(m=>m.type==='live'&&m.live?.page.title==='Teacher page')
    expect((await a.send('work.update',{classId,activityId:crypto.randomUUID(),strokes:[],status:'finished'})).type).toBe('error')
    expect((await a.send('work.update',{classId,activityId,strokes:[],status:'finished',memberId:'forged'})).type).toBe('ack')
    const response=await t.wait(m=>m.type==='response'&&m.response?.activityId===activityId)
    expect(response.response.memberId).toBe(pending.id)
    expect((await t.send('class.close',{classId})).type).toBe('ack')
    expect((await b.send('class.join',{code})).type).toBe('error')
    expect((await t.send('member.revoke',{classId,memberId:pending.id})).type).toBe('ack')
    expect((await a.send('work.update',{classId,activityId,strokes:[],status:'working'})).type).toBe('error')
    // Revocation leaves local notes alone but removes live and activity data.
    await a.wait(m=>m.type==='room'&&m.room.membership?.status==='revoked')
    expect(b.events.some(m=>m.type==='response')).toBe(false)
    expect((await t.send('class.delete',{classId})).type).toBe('ack')
    expect((await t.send('class.select',{classId:otherId})).type).toBe('ack')
    expect((await t.send('class.delete',{classId:otherId})).type).toBe('ack')
  }finally{for(const c of clients)c.close()}
})
test('worker rejects a WebSocket from an unapproved origin',async()=>{
  const ws=new WebSocket(url,{headers:{Origin:'https://unapproved.example'}})
  const status=await new Promise<number>((resolve,reject)=>{ws.on('unexpected-response',(_,response)=>{response.resume();resolve(response.statusCode??0)});ws.on('error',reject);ws.on('open',()=>{ws.close();reject(new Error('Unapproved origin connected'))})})
  expect(status).toBe(403)
})
test('25 student sockets receive a live page, then send separately identified working',async()=>{
  test.setTimeout(90000)
  const clients:Client[]=[]
  try{
    const t=await Client.connect();clients.push(t)
    await t.send('teacher.activate',{key:'local-automated-test-key-only-123456'})
    const classId=(await t.send('class.create',{title:'Class-size test'})).result
    await t.send('class.select',{classId})
    const now=Date.now(),code=(await t.send('class.open',{classId,opens:now,closes:now+60000,limit:25})).result.code
    const students=await Promise.all(Array.from({length:25},async()=>{const c=await Client.connect();clients.push(c);return c}))
    const joined=await Promise.all(students.map(s=>s.send('class.join',{code})))
    expect(joined.every(m=>m.type==='ack')).toBe(true)
    const members=await Promise.all(students.map(async s=>(await s.wait(m=>m.type==='room'&&m.room.membership?.status==='pending')).room.membership))
    expect(new Set(members.map(m=>m.id)).size).toBe(25)
    for(const m of members)expect((await t.send('member.approve',{classId,memberId:m.id})).type).toBe('ack')
    const page={id:crypto.randomUUID(),title:'Class-size page',body:'Class activity',paper:'grid',width:1200,height:850,strokes:[]}
    const start=await t.send('live.start',{classId,page});expect(start.type).toBe('ack')
    await Promise.all(students.map(s=>s.wait(m=>m.type==='live'&&m.live?.id===start.result)))
    const activity=await t.send('activity.start',{classId,page});expect(activity.type).toBe('ack')
    const responses=await Promise.all(students.map(s=>s.send('work.update',{classId,activityId:activity.result,strokes:[],status:'finished'})))
    expect(responses.every(m=>m.type==='ack')).toBe(true)
    await expect.poll(()=>new Set(t.events.filter(m=>m.type==='response'&&m.response.activityId===activity.result).map(m=>m.response.memberId)).size,{timeout:10000}).toBe(25)
    for(let i=0;i<students.length;i++)expect(students[i].events.filter(m=>m.type==='response').every(m=>m.response.memberId===members[i].id)).toBe(true)
    expect((await t.send('class.delete',{classId})).type).toBe('ack')
  }finally{for(const c of clients)c.close()}
})
