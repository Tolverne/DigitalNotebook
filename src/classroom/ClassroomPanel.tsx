import { useEffect,useRef,useState } from 'react'
import { Users,Radio,Square,Copy,Check,Wifi,WifiOff,ArrowLeft,UserPlus,BookOpen,Download,Upload,Eye,Save,Clock,Presentation } from 'lucide-react'
import type { Page,Stroke } from '../core/model'
import { getSetting,putSetting } from '../core/db'
import { download } from '../core/media'
import { initialInvite,type ClassroomConnection } from './useClassroom'
import { formatCode,normalizeCode,MAX_STUDENTS,type Member,type LivePage } from './protocol'
import { snapshot } from './page'
import { Preview,StudentActivity,Thumbnail } from './LiveCanvas'
const message=(e:unknown)=>e instanceof Error?e.message:String(e)
function useBroadcast(connection:ClassroomConnection,page:Page,bookId:string,onError:(s:string)=>void){
  const {state,status,send}=connection
  const [source,setSource]=useState<{roomId:string;bookId:string;sessionId:string}|null>(null)
  const sent=useRef<Page|null>(null)
  async function start(){
    if(!state.room)return
    const roomId=state.room.id,livePage=await snapshot(page)
    const id=await send({type:'live.start',classId:roomId,page:livePage})
    if(typeof id!=='string')throw Error('Live session could not start.')
    sent.current=page;setSource({roomId,bookId,sessionId:id})
  }
  async function stop(){
    if(!state.room)return
    await send({type:'live.stop',classId:state.room.id});setSource(null);sent.current=null
  }
  useEffect(()=>{
    if(!source||source.bookId!==bookId||source.roomId!==state.room?.id||source.sessionId!==state.live?.id||status!=='connected'||page.kind!=='canvas'||sent.current===page)return
    let cancelled=false
    const timer=setTimeout(async()=>{
      try{
        const last=sent.current,sessionId=source.sessionId
        if(last?.id===page.id&&last.background?.id===page.background?.id){
          if(cancelled)return
          await send({type:'live.ink',classId:source.roomId,sessionId,pageId:page.id,strokes:page.strokes,title:page.title,body:page.body,paper:page.paper})
        }else{
          const livePage=await snapshot(page);if(cancelled)return
          await send({type:'live.page',classId:source.roomId,sessionId,page:livePage})
        }
        if(!cancelled)sent.current=page
      }catch(e){if(!cancelled)onError('Live update failed: '+message(e))}
    },120)
    return()=>{cancelled=true;clearTimeout(timer)}
  },[page,bookId,status,state.room?.id,state.live?.id,source])
  const broadcasting=!!source&&source.roomId===state.room?.id&&source.sessionId===state.live?.id&&source.bookId===bookId&&page.kind==='canvas'
  return {start,stop,broadcasting,source}
}
type Props={connection:ClassroomConnection;page:Page;bookId:string;visible:boolean;onClose:()=>void;onError:(s:string)=>void;onSave:(p:LivePage,ink:Stroke[])=>Promise<void>}
function useRoster(server:string,classId:string|undefined){
  const key='classroom-roster-v1:'+server+':'+(classId??'')
  const [names,setNames]=useState<Record<string,string>>({}),latest=useRef<Record<string,string>>({}),queue=useRef<Promise<unknown>>(Promise.resolve())
  useEffect(()=>{
    let live=true;latest.current={};setNames({})
    void queue.current.then(()=>getSetting<Record<string,string>>(key)).then(v=>{if(live){latest.current=v??{};setNames(latest.current)}}).catch(()=>{})
    return()=>{live=false}
  },[key])
  async function setName(id:string,name:string){
    const next={...latest.current,[id]:name.slice(0,120)}
    latest.current=next;setNames(next)
    const op=queue.current.then(()=>putSetting(key,next));queue.current=op.catch(()=>{});await op
  }
  async function restore(file:File){
    const data=JSON.parse(await file.text())
    if(data?.format!=='digital-notebook-roster'||data.classId!==classId||typeof data.names!=='object'||!data.names||Array.isArray(data.names))throw Error('This backup belongs to another class or is invalid.')
    const next={...latest.current}
    for(const [id,name] of Object.entries(data.names))if(/^[0-9a-f-]{36}$/i.test(id)&&typeof name==='string')next[id]=name.slice(0,120)
    latest.current=next;setNames(next);const op=queue.current.then(()=>putSetting(key,next));queue.current=op.catch(()=>{});await op
  }
  return {names,setName,restore}
}
export default function ClassroomPanel({connection,page,bookId,visible,onClose,onError,onSave}:Props){
  const {state,status,server,setServer,connectedEndpoint,error,connect,disconnect,send,select}=connection
  const {teacher,rooms,room,live,activity,responses,shared}=state
  const [notice,setNotice]=useState(''),[pending,setPending]=useState(false),[joinCode,setJoinCode]=useState(initialInvite().code),[setupKey,setSetupKey]=useState(''),[setup,setSetup]=useState(false),[newTitle,setNewTitle]=useState('')
  const [schedule,setSchedule]=useState(''),[minutes,setMinutes]=useState(15),[limit,setLimit]=useState(30),[recovery,setRecovery]=useState<{code:string;closes:number;memberId:string}|null>(null)
  const [selected,setSelected]=useState(''),[view,setView]=useState<'follow'|'work'|'solution'>('follow'),[follow,setFollow]=useState(true),[frozen,setFrozen]=useState<LivePage|null>(null)
  const [joinDisplay,setJoinDisplay]=useState(false),[qr,setQr]=useState('')
  const [now,setNow]=useState(()=>Date.now()),[openConnection,setOpenConnection]=useState(false)
  const rosterInput=useRef<HTMLInputElement>(null)
  const roster=useRoster(connectedEndpoint,room?.id)
  const broadcast=useBroadcast(connection,page,bookId,onError)
  const connected=status==='connected',members=room?.members??[],membership=room?.membership
  useEffect(()=>{if(!visible)return;const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer)},[visible])
  useEffect(()=>{setRecovery(null);setSelected('');setJoinDisplay(false);setQr('');setFollow(true);setFrozen(null);setView('follow')},[room?.id])
  useEffect(()=>{if(activity&&!teacher)setView('work');if(!activity)setSelected('')},[activity?.id,teacher])
  useEffect(()=>{if(shared&&!teacher)setView('solution');if(!shared&&view==='solution')setView(activity?'work':'follow')},[shared,teacher])
  const action=async(fn:()=>Promise<unknown>,success?:string)=>{
    setPending(true);setNotice('')
    try{await fn();if(success)setNotice(success)}catch(e){setNotice(message(e))}finally{setPending(false)}
  }
  const cmd=(type:string,extra:Record<string,unknown>={})=>send({type,classId:room?.id,...extra})
  const displayName=(m:Member)=>roster.names[m.id]||m.label
  const copy=(text:string)=>void action(async()=>{await navigator.clipboard.writeText(text)},'Copied.')
  const invite=(code:string)=>{
    const url=new URL(location.href);url.search='';url.hash=''
    url.searchParams.set('classroom','1');url.searchParams.set('server',connectedEndpoint);url.searchParams.set('join',code)
    return url.href
  }
  async function displayJoin(){
    if(!room?.join)return
    const link=invite(room.join.code)
    setJoinDisplay(true);setQr('')
    try{const QR=await import('qrcode');setQr(await QR.toDataURL(link,{margin:2,width:420,errorCorrectionLevel:'M',color:{dark:'#173e45',light:'#ffffff'}}))}
    catch{setNotice('QR code unavailable. Students can enter the displayed code.')}
  }
  async function switchRoom(id:string){
    if(room?.id!==id&&live&&teacher){
      if(!confirm('Stop the current live canvas before switching classes?'))return
      await broadcast.stop()
    }
    await select(id)
  }
  async function save(p:LivePage,ink:Stroke[]){await action(()=>onSave(p,ink),'Saved a copy to your current notebook.')}
  const selectedMember=members.find(m=>m.id===selected),working=selectedMember&&responses[selectedMember.id]
  if(!visible)return <>{broadcast.source&&live?.id===broadcast.source.sessionId&&<div className="live-ribbon"><Radio size={17}/><span>{broadcast.broadcasting&&connected?'LIVE • '+(room?.title??'Classroom'):'Sharing paused • last page remains visible'}</span><button onClick={()=>void broadcast.stop().catch(e=>onError(message(e)))} disabled={!connected}><Square size={14}/> Stop live</button></div>}</>
  return <div className="classroom-screen" role="dialog" aria-modal="true" aria-label="Classroom">
    <header className="classroom-header" inert={joinDisplay&&!!room?.join}><div className="row"><div className="brand-icon"><Users size={21}/></div><div><h1>Classroom</h1><small>{teacher?'Teacher workspace':'Student access'} · No student accounts</small></div></div>
      <div className="row wrap"><span className={`connection-badge ${connected?'connected':''}`}>{connected?<Wifi size={16}/>:<WifiOff size={16}/>} {connected?'Connected':status}</span><button onClick={onClose}><ArrowLeft size={17}/> Notebook</button></div>
    </header>
    <div className="classroom-body" inert={joinDisplay&&!!room?.join}>
      {(notice||error)&&<div className="class-notice" role="status">{notice||error}<button className="quiet" onClick={()=>{setNotice('');connection.setError('')}}>Dismiss</button></div>}
      <section className="class-card connection-card">
        <div className="row between wrap"><div><h2>{connected?'Classroom service connected':'Connect to a classroom'}</h2><p className="muted small">{connected?'Your device is recognised automatically.':status==='reconnecting'?'The app is reconnecting. Local notebook work is still available.':'Enter the service address from your teacher or the classroom invite link.'}</p></div><button onClick={()=>setOpenConnection(v=>!v)}>{openConnection?'Hide connection':'Connection settings'}</button></div>
        {(!connected||openConnection)&&<form className="row wrap connect-form" onSubmit={e=>{e.preventDefault();void action(()=>connect(server))}}>
          <label>Classroom server <input aria-label="Classroom server" placeholder="https://digital-notebook-classroom.…workers.dev" value={server} onChange={e=>setServer(e.target.value)}/></label>
          <button className="primary" disabled={pending||!server.trim()||status==='connecting'}>{status==='connecting'?'Connecting…':'Connect'}</button>
          {status!=='disconnected'&&<button type="button" onClick={disconnect}>Disconnect</button>}
        </form>}
        {!connected&&<p className="small muted">The notebook itself still works offline. A deployed classroom service is needed for live access.</p>}
      </section>
      {connected&&!teacher&&<section className="class-grid">
        <div className="class-card">
          <h2>Join a class</h2><p className="muted small">Enter the timed code supplied by your teacher. Approval is required for new registrations.</p>
          <form className="row wrap" onSubmit={e=>{e.preventDefault();void action(async()=>{const id=await send({type:'class.join',code:normalizeCode(joinCode)});if(typeof id==='string')await select(id);setJoinCode('')})}}>
            <input aria-label="Class code" className="code-input" value={joinCode} onChange={e=>setJoinCode(e.target.value.toUpperCase())} placeholder="ABCD-2345" maxLength={16}/>
            <button className="primary" disabled={pending||normalizeCode(joinCode).length!==8}><UserPlus size={16}/> Join class</button>
          </form>
        </div>
        <div className="class-card"><h2>Your classes</h2>{rooms.length?rooms.map(r=><button key={r.id} className={`class-option ${room?.id===r.id?'selected-tool':''}`} disabled={r.membership?.status==='revoked'} onClick={()=>void action(()=>select(r.id))}><BookOpen size={17}/><span>{r.title}</span><small>{r.membership?.status}</small></button>):<p className="muted">No classroom memberships yet.</p>}</div>
      </section>}
      {!teacher&&membership&&room&&<section className="class-card">
        <div className="row between wrap"><div><h2>{room.title}</h2><span className="student-identity">{membership.label}</span></div><span className={`membership ${membership.status}`}>{membership.status==='approved'?'Approved':membership.status==='pending'?'Awaiting teacher approval':'Access revoked'}</span></div>
        {membership.status==='pending'&&<p>Show this student ID to your teacher. This browser will remember your classroom access after approval.</p>}
        {membership.status==='approved'&&<div className="student-live">
          <div className="live-tabs row wrap"><button className={view==='follow'?'primary':''} onClick={()=>setView('follow')}><Radio size={16}/> Follow teacher</button><button disabled={!activity} className={view==='work'?'primary':''} onClick={()=>setView('work')}>My working {activity?'•':''}</button><button disabled={!shared} className={view==='solution'?'primary':''} onClick={()=>setView('solution')}>Shared solution</button></div>
          {view==='follow'&&<>{live?<><div className="row between wrap"><h3>{(follow?live.page:frozen??live.page).title}</h3><div className="row"><span className="connection-badge connected">LIVE</span><button onClick={()=>{if(follow)setFrozen(live.page);setFollow(!follow)}}>{follow?'Pause following':'Return to teacher'}</button></div></div><Preview page={follow?live.page:frozen??live.page} onError={onError}/><button onClick={()=>void save(follow?live.page:frozen??live.page,[])}><Save size={16}/> Save page to notebook</button></>:<div className="empty-state"><Presentation size={32}/><h3>Waiting for your teacher</h3><p>Live pages will appear here when your teacher starts sharing.</p></div>}</>}
          {view==='work'&&activity&&<StudentActivity key={activity.id+membership.id} activity={activity} member={membership} connection={connection} onSave={(p,ink)=>void save(p,ink)} onError={onError}/>}
          {view==='solution'&&shared&&<><h3>Anonymous classroom solution</h3><Preview page={shared.page} ink={shared.strokes} onError={onError}/><button onClick={()=>void save(shared.page,shared.strokes)}><Save size={16}/> Save solution to notebook</button></>}
        </div>}
      </section>}
      {connected&&!teacher&&<section className="class-card teacher-setup"><button className="quiet" onClick={()=>setSetup(!setup)}>Teacher setup {setup?'▴':'▾'}</button>
        {setup&&<form onSubmit={e=>{e.preventDefault();void action(async()=>{await send({type:'teacher.activate',key:setupKey});setSetupKey('');setSetup(false)},'Teacher device authorised.')}}>
          <p className="muted small">Use the deployment setup key once on your own teacher device. It is never saved in the browser. Pairing another device reissues teacher authority.</p>
          <div className="row wrap"><input type="password" aria-label="Teacher setup key" value={setupKey} onChange={e=>setSetupKey(e.target.value)} autoComplete="off"/><button className="primary" disabled={pending||setupKey.length<24}>Authorise teacher device</button></div>
        </form>}
      </section>}
      {connected&&teacher&&<>
        <section className="class-grid">
          <div className="class-card"><h2>Classes</h2>
            <form className="row wrap" onSubmit={e=>{e.preventDefault();void action(async()=>{if(live){if(!confirm('Stop the current live canvas before creating a class?'))return;await broadcast.stop()}const id=await send({type:'class.create',title:newTitle});if(typeof id==='string')await select(id);setNewTitle('')})}}>
              <input aria-label="New class name" placeholder="Year 11 Mathematics AA" value={newTitle} maxLength={100} onChange={e=>setNewTitle(e.target.value)}/><button className="primary" disabled={pending||!newTitle.trim()}>Create class</button>
            </form>{rooms.map(r=><button key={r.id} className={`class-option ${room?.id===r.id?'selected-tool':''}`} onClick={()=>void action(()=>switchRoom(r.id))}><Users size={17}/>{r.title}</button>)}
          </div>
          <div className="class-card"><h2>Registration window</h2>
            {!room?<p className="muted">Create or select a class to open registration.</p>:<>
              <form className="registration-form" onSubmit={e=>{e.preventDefault();void action(()=>{const opens=schedule?new Date(schedule).getTime():Date.now();return cmd('class.open',{opens,closes:opens+minutes*60000,limit})})}}>
                <label>Open at (optional)<input type="datetime-local" aria-label="Registration opening time" value={schedule} onChange={e=>setSchedule(e.target.value)}/></label>
                <label>Minutes<input type="number" aria-label="Registration duration" min={1} max={1440} value={minutes} onChange={e=>setMinutes(+e.target.value)}/></label>
                <label>Student limit<input type="number" aria-label="Student limit" min={1} max={MAX_STUDENTS} value={limit} onChange={e=>setLimit(+e.target.value)}/></label>
                <button className="primary" disabled={pending}>Open registration</button>
              </form>
              {room.join&&<div className="join-code-box"><span className="eyebrow">{now<room.join.opens?'SCHEDULED':now>=room.join.closes?'EXPIRED':'REGISTRATION OPEN'}</span><strong>{formatCode(room.join.code)}</strong><small>{new Date(room.join.opens).toLocaleString()} – {new Date(room.join.closes).toLocaleString()}</small>
                <div className="row wrap"><button onClick={()=>void displayJoin()}><Presentation size={16}/> Display join code</button><button onClick={()=>copy(invite(room.join!.code))}><Copy size={16}/> Copy invite link</button><button onClick={()=>copy(formatCode(room.join!.code))}>Copy code</button><button className="danger" onClick={()=>void action(()=>cmd('class.close'))}>Close registration</button></div></div>}
            </>}
          </div>
        </section>
        {room&&<>
          <section className="class-card">
            <div className="row between wrap"><div><h2>{room.title} · roster</h2><p className="small muted">Student names remain on this device. The server knows only random student IDs.</p></div>
              <div className="row wrap"><button onClick={()=>download(new Blob([JSON.stringify({format:'digital-notebook-roster',classId:room.id,names:roster.names})],{type:'application/json'}),'class-roster.json')}><Download size={16}/> Back up roster</button><button onClick={()=>rosterInput.current?.click()}><Upload size={16}/> Restore roster</button><button className="danger" disabled={pending} onClick={()=>{if(confirm('Delete this class, its registrations and any live working from the server? Local student notebooks remain. Back up the roster first if needed.'))void action(()=>cmd('class.delete'),'Class deleted.')}}>Delete class</button>
              <input ref={rosterInput} hidden type="file" accept=".json" onChange={e=>{const f=e.target.files?.[0];if(f)void action(()=>roster.restore(f),'Roster restored.');e.target.value=''}}/></div></div>
            <div className="roster-table"><table><thead><tr><th>Student ID</th><th>Local name</th><th>Access</th><th>Actions</th></tr></thead><tbody>{members.map(m=><tr key={m.id}>
              <td><strong>{m.label}</strong><small>{m.online?'In class':'Not connected'}</small></td>
              <td><input aria-label={'Local name '+m.label} placeholder="Name (local only)" value={roster.names[m.id]??''} onChange={e=>void roster.setName(m.id,e.target.value).catch(onError)}/></td>
              <td><span className={`membership ${m.status}`}>{m.status}</span></td><td><div className="row wrap">{m.status==='pending'&&<button className="primary" disabled={pending} onClick={()=>void action(()=>cmd('member.approve',{memberId:m.id}))}><Check size={15}/> Approve</button>}
                {m.status!=='revoked'&&<button disabled={pending} className="danger" onClick={()=>{if(confirm('Revoke this device’s classroom access?'))void action(()=>cmd('member.revoke',{memberId:m.id}))}}>Revoke</button>}
                {m.status!=='pending'&&<button disabled={pending} onClick={()=>void action(async()=>{const result=await cmd('member.reissue',{memberId:m.id});setRecovery(result as typeof recovery)})}>Reissue access</button>}</div></td></tr>)}</tbody></table>
              {!members.length&&<p className="muted empty-state">New registrations will appear here automatically.</p>}</div>
            {recovery&&<div className="join-code-box"><span>Single-use recovery code · {new Date(recovery.closes).toLocaleTimeString()} expiry</span><strong>{formatCode(recovery.code)}</strong><p className="small">The new device receives the same student identity when this code is redeemed. Previous access is then removed.</p><button onClick={()=>copy(invite(recovery.code))}>Copy recovery link</button></div>}
          </section>
          <section className="class-card">
            <div className="row between wrap"><div><h2>Live lesson</h2><p className="small muted">Current notebook page · {page.title}</p></div>{live&&<span className="connection-badge connected"><Radio size={16}/> Live</span>}</div>
            <div className="row wrap"><button className="primary" disabled={pending||page.kind!=='canvas'} onClick={()=>void action(async()=>{await broadcast.start();onClose()})}><Radio size={17}/>{live?'Share current page / resume':'Start live canvas'}</button>
              {live&&<button className="danger" disabled={pending} onClick={()=>void action(broadcast.stop)}><Square size={16}/> Stop live</button>}
              <button disabled={pending||page.kind!=='canvas'} onClick={()=>{if(activity&&!confirm('Replace the current activity and discard its server-side working? Save any work you need first.'))return;void action(async()=>cmd('activity.start',{page:await snapshot(page)}))}}><Presentation size={17}/> Give students a copy</button>
              {activity&&<button className="danger" disabled={pending} onClick={()=>{if(confirm('End this activity and clear server-side student responses?'))void action(()=>cmd('activity.end'))}}>End activity</button>}</div>
            <p className="muted small">Start sharing and return to the notebook. Completed pen strokes and selected canvas pages from this notebook are sent automatically. Switching notebooks pauses sharing.</p>
            {live&&<p className="small">Shared page: <strong>{live.page.title}</strong></p>}
          </section>
          {activity&&<section className="class-card">
            <div className="row between wrap"><div><h2>Student working</h2><p className="muted small">{activity.page.title}</p></div><span className="work-count">{members.filter(m=>m.status==='approved').length} approved · {members.filter(m=>m.status==='approved'&&responses[m.id]?.status==='finished').length} finished · {members.filter(m=>m.status==='approved'&&responses[m.id]?.status==='help').length} need help</span></div>
            <div className="monitor-grid">{members.filter(m=>m.status==='approved').map(m=>{const work=responses[m.id];return <button key={m.id} className={`monitor-tile ${selected===m.id?'selected-tile':''}`} onClick={()=>setSelected(m.id)}><div className="row between"><strong>{displayName(m)}</strong><span className={`work-badge ${work?.status??'waiting'}`}>{work?.status==='help'?'Needs help':work?.status??'Not started'}</span></div><Thumbnail page={activity.page} ink={work?.strokes??[]}/><small>{m.online?'Connected':'Offline'} · {work?.strokes.length??0} strokes</small></button>})}</div>
            {selectedMember&&<div className="selected-work"><h3>{displayName(selectedMember)}</h3><Preview page={activity.page} ink={working?.strokes??[]} label="Selected student working" onError={onError}/>
              <div className="row wrap"><button disabled={!working||pending} onClick={()=>{if(confirm('Share this solution without its student ID or local name? Check that handwriting does not contain identifying details.'))void action(()=>cmd('share.work',{memberId:selectedMember.id}))}}><Eye size={16}/> Share anonymously</button><button disabled={!working||pending} onClick={()=>void save(activity.page,working?.strokes??[])}><Save size={16}/> Save working to notebook</button>{shared&&<button onClick={()=>void action(()=>cmd('share.clear'))}>Stop shared solution</button>}</div></div>}
          </section>}
        </>}
      </>}
    </div>
    {joinDisplay&&room?.join&&<section className="join-presentation" role="dialog" aria-modal="true" aria-label="Projected join code">
      <button className="join-exit" onClick={()=>setJoinDisplay(false)}><ArrowLeft size={18}/> Teacher dashboard</button>
      <div className="brand-icon"><Users size={25}/></div><h1>{room.title}</h1>
      <p>Open Digital Notebook and join the classroom.</p>
      <div className="projected-code">{formatCode(room.join.code)}</div>
      {qr&&<img src={qr} alt="Scan to open the classroom join link" width={340} height={340}/>}
      <p>{now<room.join.opens?'Opens '+new Date(room.join.opens).toLocaleTimeString():now>=room.join.closes?'Registration expired':'Closes '+new Date(room.join.closes).toLocaleTimeString()}</p>
      <small>Teacher approval is required. No student account needed.</small>
    </section>}
  </div>
}
