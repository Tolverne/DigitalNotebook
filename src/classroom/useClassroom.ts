import { useEffect,useRef,useState } from 'react'
import { getSetting,putSetting } from '../core/db'
import { endpoint,PROTOCOL,MAX_MESSAGE_BYTES,bytes,type Event,type Command,type RoomSummary,type RoomView,type Live,type Activity,type ResponseWork,type SharedWork } from './protocol'
import { proof } from './device'
export type Connection='disconnected'|'connecting'|'connected'|'reconnecting'
export type ClassState={teacher:boolean;rooms:RoomSummary[];deviceId:string;room:RoomView|null;live:Live|null;activity:Activity|null;responses:Record<string,ResponseWork>;shared:SharedWork|null}
const empty:ClassState={teacher:false,rooms:[],deviceId:'',room:null,live:null,activity:null,responses:{},shared:null}
const inviteParams=()=>new URLSearchParams(location.search)
export function initialInvite(){const p=inviteParams();return {requested:p.has('classroom'),server:p.get('server')||'',code:p.get('join')||''}}
export function useClassroom(){
  const [state,setState]=useState<ClassState>(empty),stateRef=useRef(empty)
  const [status,setStatus]=useState<Connection>('disconnected'),[server,setServer]=useState(initialInvite().server||import.meta.env.VITE_CLASSROOM_SERVER||''),[error,setError]=useState('')
  const [connectedEndpoint,setConnectedEndpoint]=useState('')
  const socket=useRef<WebSocket|null>(null),wanted=useRef(''),subscribed=useRef(''),configured=useRef(''),ready=useRef(false),retry=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),attempt=useRef(0),alive=useRef(true)
  const requests=useRef(new Map<string,{resolve:(v:unknown)=>void;reject:(e:Error)=>void;timer:ReturnType<typeof setTimeout>}>())
  function change(fn:(s:ClassState)=>ClassState){const next=fn(stateRef.current);stateRef.current=next;setState(next)}
  function rejectRequests(message:string){for(const request of requests.current.values()){clearTimeout(request.timer);request.reject(new Error(message))}requests.current.clear()}
  function resetRoom(){subscribed.current='';change(s=>({...s,room:null,live:null,activity:null,responses:{},shared:null}))}
  function send(message:Command):Promise<unknown>{
    const ws=socket.current
    if(!ready.current||ws?.readyState!==WebSocket.OPEN)return Promise.reject(new Error('Classroom connection is unavailable.'))
    const requestId=crypto.randomUUID(),json=JSON.stringify({...message,requestId})
    if(bytes(json)>MAX_MESSAGE_BYTES)return Promise.reject(new Error('The live page is too large. Start a fresh page or reduce the background.'))
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{requests.current.delete(requestId);reject(new Error('Classroom request timed out. Check the connection.'))},15000)
      requests.current.set(requestId,{resolve,reject,timer})
      try{ws.send(json)}catch(e){clearTimeout(timer);requests.current.delete(requestId);reject(e)}
    })
  }
  async function select(id:string){
    if(wanted.current===id&&subscribed.current===id)return
    wanted.current=id;resetRoom()
    // Selection is a local convenience; it never grants membership.
    if(configured.current)void putSetting('classroom-last:'+configured.current,id).catch(()=>{})
    await send({type:'class.select',classId:id})
  }
  function route(event:Event,ws:WebSocket){
    if(socket.current!==ws)return
    switch(event.type){
      case 'challenge':
        if(event.protocol!==PROTOCOL){setError('Classroom service version does not match this application.');ws.close(4003,'Protocol mismatch');return}
        void proof(event.nonce,configured.current).then(p=>{if(ws.readyState===WebSocket.OPEN&&socket.current===ws)ws.send(JSON.stringify(p))}).catch(e=>{setError(String(e));ws.close(4003,'Device key unavailable')});return
      case 'directory':{
        ready.current=true;attempt.current=0;setStatus('connected');setConnectedEndpoint(configured.current);setError('')
        change(s=>({...s,teacher:event.teacher,rooms:event.rooms,deviceId:event.deviceId}))
        const available=event.rooms.filter(r=>r.membership?.status!=='revoked')
        if(wanted.current&&!available.some(r=>r.id===wanted.current)){wanted.current='';resetRoom()}
        if(!wanted.current&&available.length)wanted.current=available[0].id
        if(wanted.current&&subscribed.current!==wanted.current)void select(wanted.current).catch(e=>setError(String(e)))
        return
      }
      case 'ack':case 'error':{
        const request=event.requestId?requests.current.get(event.requestId):undefined
        if(request&&event.requestId){clearTimeout(request.timer);requests.current.delete(event.requestId);if(event.type==='ack')request.resolve(event.result);else request.reject(new Error(event.message))}
        else if(event.type==='error')setError(event.message)
        return
      }
      case 'room':
        if(event.room.id!==wanted.current)return
        subscribed.current=event.room.id
        change(s=>({...s,room:event.room}));return
    }
    if(!subscribed.current||subscribed.current!==wanted.current)return
    switch(event.type){
      case 'live':change(s=>({...s,live:event.live}));break
      case 'live.ink':change(s=>s.live?.id===event.sessionId&&s.live.page.id===event.pageId?{...s,live:{...s.live,updated:event.updated,page:{...s.live.page,strokes:event.strokes,title:event.title,body:event.body,paper:event.paper}}}:s);break
      case 'activity':change(s=>({...s,activity:event.activity,responses:s.activity?.id===event.activity?.id?s.responses:{}}));break
      case 'response':change(s=>s.activity?.id===event.response.activityId?{...s,responses:{...s.responses,[event.response.memberId]:event.response}}:s);break
      case 'shared':change(s=>({...s,shared:event.shared}));break
    }
  }
  async function open(origin:string,automatic=false){
    if(!alive.current)return
    if(!navigator.onLine){configured.current=origin;setStatus('reconnecting');setError('Offline. Waiting for internet connectivity.');return}
    clearTimeout(retry.current);ready.current=false;subscribed.current='';rejectRequests('Connection changed.')
    const prior=socket.current;socket.current=null;prior?.close()
    if(configured.current!==origin){wanted.current=await getSetting<string>('classroom-last:'+origin)??'';change(()=>empty)}
    configured.current=origin
    if(!alive.current)return
    setServer(origin);setStatus(automatic?'reconnecting':'connecting');setError('')
    const url=new URL('/api/live',origin);url.protocol=url.protocol==='https:'?'wss:':'ws:'
    const ws=new WebSocket(url.href);socket.current=ws
    const timeout=setTimeout(()=>{if(socket.current===ws&&!ready.current){setError('Could not connect to the classroom server.');ws.close(4000,'Connection timeout')}},12000)
    ws.onmessage=e=>{if(socket.current!==ws)return;try{const event=JSON.parse(e.data) as Event;route(event,ws);if(event.type==='directory')clearTimeout(timeout)}catch{setError('Received invalid classroom data.')}}
    ws.onerror=()=>{if(socket.current===ws)setError('Classroom connection failed. Check the server URL and school network.')}
    ws.onclose=e=>{
      clearTimeout(timeout)
      if(socket.current!==ws)return
      ready.current=false;subscribed.current='';rejectRequests('Connection lost. Local notebook work is safe.')
      socket.current=null
      if(!alive.current||!configured.current)return
      if([4001,4002,4003].includes(e.code)){setStatus('disconnected');setError(e.reason||'Device access ended. Connect again to continue.');return}
      setStatus('reconnecting')
      setError('Connection lost. Reconnecting…')
      retry.current=setTimeout(()=>void open(origin,true).catch(e=>setError(String(e))),Math.min(15000,1000*2**attempt.current++))
    }
  }
  async function connect(raw=server){
    const origin=endpoint(raw)
    await putSetting('classroom-server-v1',origin)
    await open(origin)
  }
  function disconnect(){
    clearTimeout(retry.current);configured.current='';ready.current=false;subscribed.current='';wanted.current=''
    const ws=socket.current;socket.current=null;ws?.close();rejectRequests('Disconnected.')
    change(()=>empty);setStatus('disconnected');setConnectedEndpoint('');setError('')
    void putSetting('classroom-server-v1','').catch(()=>{})
  }
  useEffect(()=>{
    alive.current=true
    void getSetting<string>('classroom-server-v1').then(saved=>{
      if(!alive.current)return
      const invite=initialInvite()
      // An invite to a different service requires an explicit Connect press.
      if(saved&&(!invite.server||endpoint(invite.server)===saved))return open(saved)
    }).catch(e=>setError(e instanceof Error?e.message:String(e)))
    const offline=()=>{if(configured.current){ready.current=false;setStatus('reconnecting');setError('Offline. Your local work remains available.');socket.current?.close(4000,'Offline')}}
    const online=()=>{if(configured.current&&!ready.current)void open(configured.current,true).catch(e=>setError(String(e)))}
    window.addEventListener('online',online);window.addEventListener('offline',offline)
    return()=>{alive.current=false;clearTimeout(retry.current);const ws=socket.current;socket.current=null;ws?.close();rejectRequests('Classroom closed.');window.removeEventListener('online',online);window.removeEventListener('offline',offline)}
  },[])
  return {state,status,server,setServer,connectedEndpoint,error,setError,connect,disconnect,send,select}
}
export type ClassroomConnection=ReturnType<typeof useClassroom>
