import { DurableObject } from 'cloudflare:workers'
import { PROTOCOL, MAX_MESSAGE_BYTES, MAX_STUDENTS, bytes, isUuid, safeText, validateInk, validatePage, normalizeCode, randomCode, validWindow, joinAllowed, challengeText, unbase64url, publicPart, fingerprint, type Command, type Event, type RoomSummary, type RoomView, type JoinWindow, type Member, type Activity, type Live, type ResponseWork, type SharedWork, type WorkStatus } from '../src/classroom/protocol'
type Env = { CLASSROOM: DurableObjectNamespace<Classroom>; CLIENT_ORIGINS: string; TEACHER_SETUP_KEY?: string }
type StoredMember=Member & {device:string}
type Recovery={code:string;memberId:string;closes:number}
type Room={id:string;title:string;join?:JoinWindow;members:StoredMember[];recovery:Recovery[]}
type SocketData={nonce:string;expires:number;device?:string;roomId?:string}
const uuid=()=>crypto.randomUUID()
const LIVE_TTL=4*60*60*1000
const exposed=(m:StoredMember,online?:boolean):Member=>({id:m.id,label:m.label,status:m.status,joinedAt:m.joinedAt,...(online===undefined?{}:{online})})
const validId=(v:unknown)=>{if(!isUuid(v))throw Error('Invalid identifier.');return v}
const safeCode=(v:unknown)=>normalizeCode(safeText(v,32))
const allowedOrigins=(env:Env)=>env.CLIENT_ORIGINS.split(',').map(x=>x.trim()).filter(Boolean)
export default {
  async fetch(request:Request,env:Env):Promise<Response>{
    const url=new URL(request.url)
    if(url.pathname==='/health')return Response.json({ok:true,protocol:PROTOCOL})
    if(url.pathname!=='/api/live'||request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return new Response('Digital Notebook classroom service. Use /api/live.',{status:404})
    if(!allowedOrigins(env).includes(request.headers.get('Origin')||''))return new Response('Origin not allowed.',{status:403})
    return env.CLASSROOM.get(env.CLASSROOM.idFromName('classroom-v1')).fetch(request)
  }
}
export class Classroom extends DurableObject<Env>{
  private chain:Promise<unknown>=Promise.resolve()
  private queued<T>(fn:()=>Promise<T>):Promise<T>{const p=this.chain.then(fn);this.chain=p.catch(()=>{});return p}
  private data(ws:WebSocket):SocketData {return ws.deserializeAttachment() as SocketData}
  private send(ws:WebSocket,event:Event){try{ws.send(JSON.stringify(event))}catch{/* closed socket */}}
  private async get<T>(key:string){return this.ctx.storage.get<T>(key)}
  private async put<T>(key:string,value:T){await this.ctx.storage.put(key,value)}
  private async rooms(){return [...(await this.ctx.storage.list<Room>({prefix:'room:'})).values()]}
  private async room(id:unknown){const r=await this.get<Room>('room:'+validId(id));if(!r)throw Error('Class not found.');return r}
  private async saveRoom(room:Room){await this.put('room:'+room.id,room)}
  private async teacher(device:string){return (await this.get<string>('teacher'))===device}
  private member(room:Room,device:string){return room.members.find(m=>m.device===device)}
  private async requireTeacher(device:string){if(!await this.teacher(device))throw Error('Teacher authority required.')}
  private requireMember(room:Room,device:string){const m=this.member(room,device);if(!m||m.status!=='approved')throw Error('Teacher approval required.');return m}
  private async live(id:string){return (await this.get<Live>('live:'+id))??null}
  private async activity(id:string){return (await this.get<Activity>('activity:'+id))??null}
  private async shared(id:string){return (await this.get<SharedWork>('shared:'+id))??null}
  private responseKey(roomId:string,memberId:string){return 'response:'+roomId+':'+memberId}
  private async responses(id:string){return [...(await this.ctx.storage.list<ResponseWork>({prefix:'response:'+id+':'})).values()]}
  private async clearResponses(id:string){const keys=[...(await this.ctx.storage.list({prefix:'response:'+id+':'})).keys()];if(keys.length)await this.ctx.storage.delete(keys)}
  private online(id:string,device:string){return this.ctx.getWebSockets().some(w=>w.readyState===1&&this.data(w)?.device===device&&this.data(w)?.roomId===id)}
  private roomView(room:Room,device:string,teacher:boolean):RoomView{
    return teacher?{id:room.id,title:room.title,join:room.join,members:room.members.map(m=>exposed(m,this.online(room.id,m.device)))}:{id:room.id,title:room.title,membership:this.member(room,device)?exposed(this.member(room,device)!):undefined}
  }
  private async directory(ws:WebSocket,allRooms?:Room[],teacherDevice?:string|null){
    const device=this.data(ws)?.device;if(!device)return
    const teacher=teacherDevice===undefined?await this.teacher(device):teacherDevice===device,rooms=allRooms??await this.rooms()
    const summaries:RoomSummary[]=rooms.flatMap(r=>{
      const m=this.member(r,device)
      return teacher?[{id:r.id,title:r.title}]:m?[{id:r.id,title:r.title,membership:exposed(m)}]:[]
    })
    this.send(ws,{type:'directory',teacher,rooms:summaries,deviceId:device})
  }
  private async directoryAll(){const rooms=await this.rooms(),teacher=(await this.get<string>('teacher'))??null;for(const ws of this.ctx.getWebSockets())if(this.data(ws)?.device)await this.directory(ws,rooms,teacher)}
  private async roomState(ws:WebSocket,room:Room){
    const d=this.data(ws);if(!d.device)return
    const teacher=await this.teacher(d.device),m=this.member(room,d.device)
    if(!teacher&&!m){this.send(ws,{type:'live',live:null});this.send(ws,{type:'activity',activity:null});this.send(ws,{type:'shared',shared:null});return}
    this.send(ws,{type:'room',room:this.roomView(room,d.device,teacher)})
    const approved=teacher||m?.status==='approved'
    this.send(ws,{type:'live',live:approved?await this.live(room.id):null})
    this.send(ws,{type:'activity',activity:approved?await this.activity(room.id):null})
    this.send(ws,{type:'shared',shared:approved?await this.shared(room.id):null})
    if(approved){
      if(teacher){for(const r of await this.responses(room.id))this.send(ws,{type:'response',response:r})}
      else if(m){const r=await this.get<ResponseWork>(this.responseKey(room.id,m.id));if(r)this.send(ws,{type:'response',response:r})}
    }
  }
  private async roomChanged(room:Room){
    await this.directoryAll()
    for(const ws of this.ctx.getWebSockets())if(this.data(ws)?.roomId===room.id)await this.roomState(ws,room)
  }
  private async presence(room:Room){
    const teacher=await this.get<string>('teacher')
    for(const ws of this.ctx.getWebSockets()){const d=this.data(ws);if(d?.roomId===room.id&&d.device===teacher)this.send(ws,{type:'room',room:this.roomView(room,d.device!,true)})}
  }
  private async broadcast(room:Room,event:Event,teacherOnly=false){
    const teacher=await this.get<string>('teacher')
    for(const ws of this.ctx.getWebSockets()){
      const d=this.data(ws);if(d?.roomId!==room.id||!d.device)continue
      if(d.device===teacher||(!teacherOnly&&this.member(room,d.device)?.status==='approved'))this.send(ws,event)
    }
  }
  private async rate(key:string,max:number,period=60000){
    const now=Date.now(),old=await this.get<{since:number,count:number}>('rate:'+key)
    const entry=old&&now-old.since<period?old:{since:now,count:0}
    if(entry.count>=max)throw Error('Too many attempts. Try again shortly.')
    await this.put('rate:'+key,{since:entry.since,count:entry.count+1})
  }
  private async unusedCode(){
    const used=new Set((await this.rooms()).flatMap(r=>[r.join?.code,...r.recovery.map(x=>x.code)].filter(Boolean)))
    let code=randomCode();while(used.has(code))code=randomCode();return code
  }
  async fetch(request:Request){
    if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return new Response('Upgrade required',{status:426})
    if(this.ctx.getWebSockets().length>=200)return new Response('Classroom connection limit reached.',{status:503})
    const pair=new WebSocketPair(),client=pair[0],server=pair[1]
    this.ctx.acceptWebSocket(server)
    const data:SocketData={nonce:uuid()+uuid(),expires:Date.now()+30000}
    server.serializeAttachment(data)
    this.send(server,{type:'challenge',nonce:data.nonce,protocol:PROTOCOL})
    await this.scheduleAlarm(Date.now()+35000)
    return new Response(null,{status:101,webSocket:client})
  }
  async alarm(){
    return this.queued(async()=>{
      const now=Date.now()
      let next=Infinity
      for(const ws of this.ctx.getWebSockets()){const d=this.data(ws);if(d&&!d.device){if(d.expires<=now)ws.close(4003,'Authentication timed out');else next=Math.min(next,d.expires)}}
      for(const room of await this.rooms()){
        const live=await this.live(room.id),activity=await this.activity(room.id)
        if(live){if(live.updated+LIVE_TTL<=now){await this.ctx.storage.delete('live:'+room.id);await this.broadcast(room,{type:'live',live:null})}else next=Math.min(next,live.updated+LIVE_TTL)}
        if(activity){
          if(activity.started+LIVE_TTL<=now){await this.clearResponses(room.id);await this.ctx.storage.delete(['activity:'+room.id,'shared:'+room.id]);await this.broadcast(room,{type:'activity',activity:null});await this.broadcast(room,{type:'shared',shared:null})}
          else next=Math.min(next,activity.started+LIVE_TTL)
        }
      }
      if(Number.isFinite(next))await this.ctx.storage.setAlarm(Math.max(Date.now()+1000,next))
    })
  }
  private async scheduleAlarm(when:number){
    const current=await this.ctx.storage.getAlarm()
    if(current===null||when<current)await this.ctx.storage.setAlarm(when)
  }
  async webSocketMessage(ws:WebSocket,message:string|ArrayBuffer){
    return this.queued(async()=>{
      let requestId:string|undefined
      try{
        if(typeof message!=='string'||bytes(message)>MAX_MESSAGE_BYTES)throw Error('Message exceeds the classroom limit.')
        const msg=JSON.parse(message) as Command
        requestId=typeof msg?.requestId==='string'?msg.requestId.slice(0,100):undefined
        const d=this.data(ws);if(!d)throw Error('Connection expired.')
        if(!d.device){
          if(msg?.type!=='authenticate'||Date.now()>d.expires)throw Error('Authenticate first.')
          // Nonce is unique to this socket and is consumed on success.
          const jwk=publicPart(msg.publicKey),signature=unbase64url(safeText(msg.signature,128))
          const key=await crypto.subtle.importKey('jwk',jwk,{name:'ECDSA',namedCurve:'P-256'},false,['verify'])
          if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,signature,challengeText(d.nonce)))throw Error('Invalid device proof.')
          d.device=await fingerprint(jwk);d.nonce='';ws.serializeAttachment(d)
          for(const other of this.ctx.getWebSockets())if(other!==ws&&this.data(other)?.device===d.device)other.close(4001,'This device connected in another window.')
          await this.directory(ws);return
        }
        const result=await this.command(ws,d,msg)
        if(requestId)this.send(ws,{type:'ack',requestId,result})
      }catch(e){this.send(ws,{type:'error',requestId,message:e instanceof Error?e.message:'Classroom request failed.'});if(!this.data(ws)?.device)ws.close(4003,'Authentication failed')}
    })
  }
  private async command(ws:WebSocket,d:SocketData,msg:Command):Promise<unknown>{
    const device=d.device!
    if(msg.type==='teacher.activate'){
      await this.rate('activate',12)
      const key=this.env.TEACHER_SETUP_KEY
      // Compare hashed values, not raw credentials, using a fixed-length comparison.
      if(!key||key.length<24||typeof msg.key!=='string'||msg.key.length>256)throw Error('Teacher setup is unavailable or key is invalid.')
      const a=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key))),b=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(msg.key)))
      let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i]
      if(diff)throw Error('Teacher setup key is incorrect.')
      const previous=await this.get<string>('teacher')
      await this.put('teacher',device)
      if(previous&&previous!==device)for(const other of this.ctx.getWebSockets())if(this.data(other)?.device===previous)other.close(4002,'Teacher access was reissued.')
      await this.directoryAll();return
    }
    if(msg.type==='class.create'){
      await this.requireTeacher(device)
      if((await this.rooms()).length>=30)throw Error('Class limit reached.')
      const r:Room={id:uuid(),title:safeText(msg.title,100).trim(),members:[],recovery:[]}
      await this.saveRoom(r);await this.directoryAll();return r.id
    }
    if(msg.type==='class.join'){
      await this.rate('join',240)
      const code=safeCode(msg.code),now=Date.now()
      const rooms=await this.rooms()
      const r=rooms.find(x=>x.join?.code===code||x.recovery.some(k=>k.code===code&&k.closes>now))
      if(!r)throw Error('Invalid or expired classroom code.')
      const recovery=r.recovery.find(x=>x.code===code&&x.closes>now)
      const existing=this.member(r,device)
      if(recovery){
        if(existing&&existing.id!==recovery.memberId)throw Error('This device already has another identity in this class.')
        const m=r.members.find(x=>x.id===recovery.memberId);if(!m||m.status==='pending')throw Error('Recovery code is no longer available.')
        m.device=device;m.status='approved';r.recovery=r.recovery.filter(x=>x.memberId!==m.id)
      }else if(existing){
        if(existing.status==='revoked')throw Error('Access revoked. Ask your teacher for a recovery code.')
        d.roomId=r.id;ws.serializeAttachment(d);await this.roomState(ws,r);return r.id
      }else{
        if(!joinAllowed(r.join,r.members.filter(m=>m.status!=='revoked').length,now)||r.members.length>=MAX_STUDENTS)throw Error('Registration is closed, not yet open, or full.')
        const id=uuid()
        r.members.push({id,label:'Student '+id.slice(0,8).toUpperCase(),status:'pending',joinedAt:now,device})
      }
      d.roomId=r.id;ws.serializeAttachment(d);await this.saveRoom(r);await this.roomChanged(r);return r.id
    }
    if(msg.type==='class.select'){
      const r=await this.room(msg.classId),teacher=await this.teacher(device)
      if(!teacher&&!this.member(r,device))throw Error('Class access required.')
      const previous=d.roomId;d.roomId=r.id;ws.serializeAttachment(d)
      if(previous&&previous!==r.id){try{await this.presence(await this.room(previous))}catch{}}
      await this.roomState(ws,r);await this.presence(r);return
    }
    if(msg.type==='class.leave'){const previous=d.roomId;delete d.roomId;ws.serializeAttachment(d);if(previous)await this.presence(await this.room(previous));return}
    const r=await this.room(msg.classId)
    if(d.roomId!==r.id)throw Error('Select the class first.')
    if(msg.type==='work.update'){
      const m=this.requireMember(r,device),activity=await this.activity(r.id)
      if(!activity||activity.id!==msg.activityId)throw Error('This activity is no longer open.')
      if(!['working','help','finished'].includes(String(msg.status)))throw Error('Invalid work status.')
      const response:ResponseWork={memberId:m.id,activityId:activity.id,strokes:validateInk(msg.strokes),status:msg.status as WorkStatus,updated:Date.now()}
      await this.put(this.responseKey(r.id,m.id),response)
      this.send(ws,{type:'response',response});await this.broadcast(r,{type:'response',response},true);return
    }
    await this.requireTeacher(device)
    switch(msg.type){
      case 'class.open':{
        const opens=Number(msg.opens),closes=Number(msg.closes),limit=Number(msg.limit)
        if(!validWindow(opens,closes,limit))throw Error('Choose an opening time within 30 days, a duration up to 24 hours and a limit of 1–64.')
        r.join={code:await this.unusedCode(),opens,closes,limit};await this.saveRoom(r);await this.roomChanged(r);return r.join
      }
      case 'class.delete':{
        await this.clearResponses(r.id);await this.ctx.storage.delete(['room:'+r.id,'live:'+r.id,'activity:'+r.id,'shared:'+r.id])
        await this.directoryAll()
        for(const socket of this.ctx.getWebSockets())if(this.data(socket)?.roomId===r.id){
          this.send(socket,{type:'live',live:null});this.send(socket,{type:'activity',activity:null});this.send(socket,{type:'shared',shared:null})
          const data=this.data(socket);delete data.roomId;socket.serializeAttachment(data)
        }
        return
      }
      case 'class.close':delete r.join;await this.saveRoom(r);await this.roomChanged(r);return
      case 'member.approve':
      case 'member.revoke':
      case 'member.reissue':{
        const m=r.members.find(x=>x.id===msg.memberId);if(!m)throw Error('Student not found.')
        if(msg.type==='member.approve'){if(m.status!=='pending')throw Error('Only pending registrations can be approved.');m.status='approved'}
        if(msg.type==='member.revoke'){m.status='revoked';r.recovery=r.recovery.filter(x=>x.memberId!==m.id)}
        if(msg.type==='member.reissue'){
          if(m.status==='pending')throw Error('Approve the identity before issuing recovery.')
          const recovery={code:await this.unusedCode(),memberId:m.id,closes:Date.now()+10*60000}
          r.recovery=[...r.recovery.filter(x=>x.memberId!==m.id&&x.closes>Date.now()),recovery]
          await this.saveRoom(r);return recovery
        }
        await this.saveRoom(r);await this.roomChanged(r);return
      }
      case 'live.start':{
        const live:Live={id:uuid(),page:validatePage(msg.page),updated:Date.now()}
        await this.put('live:'+r.id,live);await this.scheduleAlarm(live.updated+LIVE_TTL);await this.broadcast(r,{type:'live',live});return live.id
      }
      case 'live.page':{
        const live=await this.live(r.id);if(!live||live.id!==msg.sessionId)throw Error('Live session ended.')
        live.page=validatePage(msg.page);live.updated=Date.now();await this.put('live:'+r.id,live);await this.broadcast(r,{type:'live',live});return
      }
      case 'live.ink':{
        const live=await this.live(r.id);if(!live||live.id!==msg.sessionId||live.page.id!==msg.pageId)throw Error('Live page changed.')
        live.page=validatePage({...live.page,strokes:msg.strokes,title:msg.title,body:msg.body,paper:msg.paper})
        live.updated=Date.now();await this.put('live:'+r.id,live)
        const {strokes,title,body,paper}=live.page
        await this.broadcast(r,{type:'live.ink',sessionId:live.id,pageId:live.page.id,strokes,title,body,paper,updated:live.updated});return
      }
      case 'live.stop':await this.ctx.storage.delete(['live:'+r.id,'shared:'+r.id]);await this.broadcast(r,{type:'live',live:null});await this.broadcast(r,{type:'shared',shared:null});return
      case 'activity.start':{
        const activity:Activity={id:uuid(),page:validatePage(msg.page),started:Date.now()}
        await this.clearResponses(r.id);await this.ctx.storage.delete('shared:'+r.id)
        await this.put('activity:'+r.id,activity);await this.scheduleAlarm(activity.started+LIVE_TTL);await this.broadcast(r,{type:'activity',activity});await this.broadcast(r,{type:'shared',shared:null});return activity.id
      }
      case 'activity.end':await this.clearResponses(r.id);await this.ctx.storage.delete(['activity:'+r.id,'shared:'+r.id]);await this.broadcast(r,{type:'activity',activity:null});await this.broadcast(r,{type:'shared',shared:null});return
      case 'share.work':{
        const activity=await this.activity(r.id),m=r.members.find(x=>x.id===msg.memberId)
        if(!activity||!m)throw Error('No activity response to share.')
        const response=await this.get<ResponseWork>(this.responseKey(r.id,m.id))
        if(!response||response.activityId!==activity.id)throw Error('No response to share.')
        const shared:SharedWork={page:{...activity.page,title:'Anonymous solution'},strokes:response.strokes}
        await this.put('shared:'+r.id,shared);await this.broadcast(r,{type:'shared',shared});return
      }
      case 'share.clear':await this.ctx.storage.delete('shared:'+r.id);await this.broadcast(r,{type:'shared',shared:null});return
      default:throw Error('Unknown classroom operation.')
    }
  }
  async webSocketClose(ws:WebSocket,code:number,reason:string){
    try{ws.close(code===1006?1000:code,reason.slice(0,120))}catch{}
    const d=this.data(ws);if(d?.roomId)await this.queued(async()=>{try{await this.presence(await this.room(d.roomId))}catch{}})
  }
  async webSocketError(ws:WebSocket){try{ws.close(1011,'Connection failed')}catch{}}
}
