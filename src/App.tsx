import { useEffect, useRef, useState } from 'react'
import { BookOpen, BookPlus, ChevronDown, ChevronLeft, ChevronRight, CloudOff, Download, Ellipsis, Eraser, FileImage, FilePlus, FileText, Grid2X2, Highlighter, Link, Maximize, Mic, Minimize, MousePointer2, NotebookPen, Pencil, Plus, Redo2, Save, Settings2, Trash2, Undo2, Upload, Users, Video, Volume2, X, ArrowUp, ArrowDown, MonitorDown, Copy, Presentation } from 'lucide-react'
import { type Notebook, type Page, type Stroke, type Tool, type Paper, type Recording, makeNotebook, makePage, reorder, uid } from './core/model'
import { getBooks, putBook, removeBook, localDeviceId, deleteChunks, collectUnusedAssets } from './core/db'
import { imagePage, pdfPages, mediaPage } from './core/media'
import { exportBackup, exportPDF, importBackup } from './core/export'
import { LessonRecorder } from './core/recording'
import Canvas from './components/Canvas'
import Content, { MathText } from './components/Content'
import Recordings from './components/Recordings'
import ClassroomPanel from './classroom/ClassroomPanel'
import { initialInvite,useClassroom } from './classroom/useClassroom'
import { localCopy } from './classroom/page'

type InstallEvent=Event & {prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>}
type History={past:Stroke[][];future:Stroke[][]}
const titles:Record<Page['kind'],string>={canvas:'Ink page',text:'Text notes',link:'Web link',video:'Video',audio:'Audio'}
const colors=['#173e45','#17212e','#2563eb','#a23b36','#13805a','#c46c44','#e9c53c']
const tools=[{id:'pen',name:'Pen',Icon:Pencil},{id:'highlight',name:'Highlighter',Icon:Highlighter},{id:'eraser',name:'Eraser',Icon:Eraser},{id:'select',name:'Move stroke',Icon:MousePointer2}] as const
const pageIcon=(page:Page)=>page.kind==='canvas'?(page.background?FileImage:NotebookPen):page.kind==='text'?FileText:page.kind==='link'?Link:page.kind==='video'?Video:Volume2
function err(e:unknown){return e instanceof Error?e.message:String(e)}
function App(){
  const [books,setBooks]=useState<Notebook[]>([]),booksRef=useRef<Notebook[]>([])
  const [bookId,setBookId]=useState(''),[pageId,setPageId]=useState('')
  const [loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState(''),[saveState,setSaveState]=useState('Opening local storage…')
  const [device,setDevice]=useState(''),[online,setOnline]=useState(navigator.onLine),[offlineReady,setOfflineReady]=useState(false)
  const [install,setInstall]=useState<InstallEvent|null>(null),[settings,setSettings]=useState(false)
  const [tool,setTool]=useState<Tool>('pen'),[color,setColor]=useState(colors[0]),[width,setWidth]=useState(4),[penOnly,setPenOnly]=useState(true),[zoom,setZoom]=useState(100)
  const [projector,setProjector]=useState(false),[promptOpen,setPromptOpen]=useState(false),[sidebarOpen,setSidebarOpen]=useState(false)
  const [audioOpen,setAudioOpen]=useState(false),[active,setActive]=useState<LessonRecorder|null>(null)
  const [history,setHistory]=useState<Record<string,History>>({})
  const [addMenu,setAddMenu]=useState(false),[exportMenu,setExportMenu]=useState(false),[newMenu,setNewMenu]=useState(false)
  const [pdfRange,setPdfRange]=useState(false),[from,setFrom]=useState('1'),[to,setTo]=useState('10')
  const fileInput=useRef<HTMLInputElement>(null),backupInput=useRef<HTMLInputElement>(null),kindRef=useRef<'image'|'pdf'|'audio'|'video'>('image')
  const queue=useRef<Promise<unknown>>(Promise.resolve()),pending=useRef(0),failed=useRef(new Set<string>()),activeRef=useRef<LessonRecorder|null>(null)
  const initialized=useRef(false)
  const classroom=useClassroom()
  const [classroomOpen,setClassroomOpen]=useState(initialInvite().requested),[rangeOpen,setRangeOpen]=useState(false)
  const studentOpened=useRef(false)
  useEffect(()=>{if(!studentOpened.current&&classroom.status==='connected'&&!classroom.state.teacher&&classroom.state.rooms.some(r=>r.membership?.status!=='revoked')){studentOpened.current=true;setClassroomOpen(true)}},[classroom.status,classroom.state.teacher,classroom.state.rooms])
  const showError=(message:string)=>setError(message)
  function publish(next:Notebook[]){booksRef.current=next;setBooks(next)}
  function persist(book:Notebook){
    pending.current++;setSaveState('Saving…')
    const op=queue.current.then(()=>putBook(book))
    queue.current=op.then(()=>{
      failed.current.delete(book.id)
      pending.current--;if(!pending.current)setSaveState(failed.current.size?'Save failed — retry':'Saved locally')
    },e=>{
      pending.current--;failed.current.add(book.id);setSaveState('Save failed — retry');showError('Local save failed. Export a backup before closing: '+err(e))
    })
    return op
  }
  const update=(id:string,change:(b:Notebook)=>Notebook)=>{
    const old=booksRef.current.find(b=>b.id===id);if(!old)return
    const next={...change(old),updated:Date.now()}
    publish(booksRef.current.map(b=>b.id===id?next:b));void persist(next).catch(()=>{})
  }
  useEffect(()=>{
    if(initialized.current)return;initialized.current=true
    void (async()=>{
      try{
        let items=await getBooks()
        for(const item of items){
          if(item.recordings.some(r=>r.status==='recording')){
            item.recordings=item.recordings.map(r=>r.status==='recording'?{...r,status:'interrupted'}:r)
            await putBook(item)
          }
        }
        if(!items.length){
          const b=makeNotebook('My first notebook')
          b.pages[0].title='A fresh page'
          await putBook(b);items=[b]
        }
        items.sort((a,b)=>b.updated-a.updated)
        publish(items);setBookId(items[0].id);setPageId(items[0].pages[0].id)
        setDevice(await localDeviceId());setSaveState('Saved locally')
      }catch(e){showError('Unable to open local storage: '+err(e));setSaveState('Storage unavailable')}
      finally{setLoading(false)}
    })()
    const network=()=>setOnline(navigator.onLine)
    const ready=()=>setOfflineReady(true)
    window.addEventListener('online',network);window.addEventListener('offline',network);window.addEventListener('notebook-offline-ready',ready)
    if(navigator.serviceWorker?.controller)ready()
    const installHandler=(e:Event)=>{e.preventDefault();setInstall(e as InstallEvent)}
    window.addEventListener('beforeinstallprompt',installHandler)
    const installed=()=>setInstall(null)
    window.addEventListener('appinstalled',installed)
    const before=(e:BeforeUnloadEvent)=>{if(pending.current||failed.current.size||activeRef.current){e.preventDefault();e.returnValue=''}}
    window.addEventListener('beforeunload',before)
    return()=>{window.removeEventListener('online',network);window.removeEventListener('offline',network);window.removeEventListener('notebook-offline-ready',ready);window.removeEventListener('beforeinstallprompt',installHandler);window.removeEventListener('appinstalled',installed);window.removeEventListener('beforeunload',before)}
  },[])
  const book=books.find(b=>b.id===bookId),page=book?.pages.find(p=>p.id===pageId)??book?.pages[0]
  const index=book&&page?book.pages.findIndex(p=>p.id===page.id):0
  const h=page?history[page.id]:undefined
  useEffect(()=>{if(activeRef.current&&page)activeRef.current.event('page',page.id,page.title)},[page?.id])
  function selectBook(id:string){
    if(activeRef.current){showError('Stop recording before switching notebooks.');return}
    if(busy)return
    const b=booksRef.current.find(b=>b.id===id);if(!b)return
    setBookId(id);setPageId(b.pages[0].id);setSidebarOpen(false);setPromptOpen(false)
  }
  function selectPage(id:string){
    if(!book?.pages.some(p=>p.id===id))return
    setPageId(id);setPromptOpen(false);setSidebarOpen(false);setZoom(100)
  }
  function create(type:Notebook['type']){
    setNewMenu(false)
    if(activeRef.current){showError('Stop the recording before creating another notebook.');return}
    const b=makeNotebook(type==='lesson'?'Untitled lesson':'Untitled notebook',type)
    publish([b,...booksRef.current]);void persist(b).catch(()=>{});setBookId(b.id);setPageId(b.pages[0].id);setPromptOpen(false)
  }
  function addPages(pages:Page[],target=bookId){
    update(target,b=>({...b,pages:[...b.pages,...pages]}))
    if(target===bookId&&pages[0]){setPageId(pages[0].id);setZoom(100);setPromptOpen(false)}
    setAddMenu(false)
  }
  function patchPage(patch:Partial<Page>){if(page)update(bookId,b=>({...b,pages:b.pages.map(p=>p.id===page.id?{...p,...patch}:p)}))}
  function commit(strokes:Stroke[]){
    if(!page)return
    setHistory(prev=>({...prev,[page.id]:{past:[...(prev[page.id]?.past??[]).slice(-29),page.strokes],future:[]}}))
    patchPage({strokes})
  }
  function undo(redo=false){
    if(!page||!h)return
    const source=redo?h.future:h.past
    if(!source.length)return
    const next=source[source.length-1]
    setHistory(prev=>({...prev,[page.id]:redo?{past:[...h.past,page.strokes],future:h.future.slice(0,-1)}:{past:h.past.slice(0,-1),future:[...h.future,page.strokes]}}))
    patchPage({strokes:next})
  }
  useEffect(()=>{
    const onKey=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){setProjector(false);setAddMenu(false);setExportMenu(false);setNewMenu(false);setSettings(false);return}
      if((e.target instanceof HTMLElement)&&['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))return
      if(projector){if(e.key==='ArrowRight'&&book?.pages[index+1])selectPage(book.pages[index+1].id);if(e.key==='ArrowLeft'&&book?.pages[index-1])selectPage(book.pages[index-1].id);return}
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();undo(e.shiftKey)}
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();undo(true)}
    }
    window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey)
  })
  function chooseFile(kind:typeof kindRef.current){kindRef.current=kind;if(fileInput.current){fileInput.current.accept=kind==='pdf'?'.pdf':kind==='image'?'image/png,image/jpeg,image/webp,image/gif':kind+'/*';fileInput.current.click()}setAddMenu(false)}
  async function handleFile(file?:File){
    if(!file||!book)return
    const target=book.id,kind=kindRef.current
    setBusy(kind==='pdf'?'Rendering PDF pages…':'Importing resource…')
    try{
      const pages=kind==='pdf'?await pdfPages(file,pdfRange?{from:Number(from),to:Number(to)}:undefined):kind==='image'?[await imagePage(file)]:[await mediaPage(file)]
      addPages(pages,target)
    }catch(e){showError(err(e))}finally{setBusy('')}
  }
  async function doExport(kind:'backup'|'pdf'){
    if(!book)return
    setExportMenu(false);setBusy(kind==='pdf'?'Preparing PDF…':'Preparing backup…')
    try{
      if(activeRef.current&&kind==='backup')throw new Error('Stop the recording before exporting its backup.')
      await queue.current
      if(kind==='pdf')await exportPDF(book);else await exportBackup(book)
    }catch(e){showError(err(e))}finally{setBusy('')}
  }
  async function doImport(file?:File){
    if(!file)return
    if(activeRef.current){showError('Stop the recording before importing a notebook.');return}
    setBusy('Restoring backup…')
    try{const b=await importBackup(file);publish([b,...booksRef.current]);setBookId(b.id);setPageId(b.pages[0].id);setSaveState('Saved locally')}
    catch(e){showError(err(e))}finally{setBusy('')}
  }
  function deletePage(){
    if(!book||!page||book.pages.length<2)return
    if(!confirm(`Delete “${page.title}”? This removes its handwriting and notes.`))return
    const remaining=book.pages.filter(p=>p.id!==page.id)
    update(bookId,b=>({...b,pages:remaining}));setPageId(remaining[Math.max(0,index-1)].id)
    void queue.current.then(()=>{if(!failed.current.size)return collectUnusedAssets()}).catch(e=>showError(err(e)))
  }
  async function deleteNotebook(){
    if(!book)return
    if(activeRef.current){showError('Stop the recording first.');return}
    if(!confirm(`Delete “${book.title}” from this device? Export a backup first if you need a copy.`))return
    setBusy('Deleting notebook…')
    try{
      await queue.current;await removeBook(book.id);failed.current.delete(book.id)
      const remaining=booksRef.current.filter(b=>b.id!==book.id)
      if(!remaining.length){const replacement=makeNotebook('My notebook');await putBook(replacement);remaining.push(replacement)}
      publish(remaining);setBookId(remaining[0].id);setPageId(remaining[0].pages[0].id)
      for(const r of book.recordings)await deleteChunks(r.id)
      await collectUnusedAssets()
    }catch(e){showError(err(e))}finally{setBusy('')}
  }
  function updateRecording(r:Recording){update(bookId,b=>({...b,recordings:b.recordings.some(x=>x.id===r.id)?b.recordings.map(x=>x.id===r.id?r:x):[...b.recordings,r]}))}
  async function removeRecording(id:string){
    if(!confirm('Delete this saved audio recording and its bookmarks?'))return
    update(bookId,b=>({...b,recordings:b.recordings.filter(r=>r.id!==id)}))
    try{await queue.current;if(failed.current.has(bookId))throw new Error('Save failed. Audio has been retained.');await deleteChunks(id)}catch(e){showError(err(e))}
  }
  async function requestInstall(){try{if(install){await install.prompt();await install.userChoice;setInstall(null)}else setSettings(true)}catch(e){showError(err(e))}}
  if(loading)return <div className="loading"><BookOpen size={36}/><h1>Digital Notebook</h1><p>Opening your local workspace…</p></div>
  if(!book||!page)return <div className="loading"><h1>Digital Notebook</h1><p>{error||'Storage could not be opened.'}</p><button onClick={()=>location.reload()}>Try again</button></div>
  const disabled=!!busy
  return <div className={`app ${projector?'projector':''}`}>
    <header className="appbar" inert={classroomOpen}>
      <div className="brand"><div className="brand-icon"><BookOpen size={23}/></div><div><strong>Digital Notebook</strong><small>Classroom workspace</small></div></div>
      <div className="top-actions">
        <span className={`save-indicator ${saveState.includes('failed')?'save-error':''}`}>{online?<Save size={15}/>:<CloudOff size={16}/>} {saveState}{!online?' · offline':''}</span>
        {failed.current.size>0&&<button onClick={()=>booksRef.current.filter(b=>failed.current.has(b.id)).forEach(b=>void persist(b).catch(()=>{}))}>Retry save</button>}
        {active&&<button className="recording-chip" onClick={()=>{setAudioOpen(true);setProjector(false)}}><span className="record-dot"/> Recording</button>}
        <button className={classroom.status==='connected'?'classroom-launch active-button':'classroom-launch'} aria-label="Open classroom" onClick={()=>setClassroomOpen(true)}><Users size={18}/> <span>Classroom</span>{classroom.status==='connected'&&<span className="local-dot"/>}</button>
        <button className="icon-btn" title="Install application" aria-label="Install application" onClick={()=>void requestInstall()}><MonitorDown size={19}/></button>
        <button className="icon-btn" aria-label="Settings" title="Settings" onClick={()=>setSettings(true)}><Settings2 size={19}/></button>
      </div>
    </header>
    <div className="layout" inert={classroomOpen}>
      {!projector&&<aside className={`sidebar ${sidebarOpen?'sidebar-mobile':''}`}>
        <div className="side-header"><div><span className="eyebrow">YOUR WORKSPACE</span><h2>Notebooks</h2></div><div className="menu-wrap"><button className="icon-btn primary" aria-label="New notebook or lesson" title="New notebook or lesson" disabled={disabled} onClick={()=>setNewMenu(!newMenu)}><Plus size={20}/></button>
          {newMenu&&<div className="menu"><button onClick={()=>create('notebook')}><BookPlus size={17}/> New notebook</button><button onClick={()=>create('lesson')}><Presentation size={17}/> New lesson</button><button onClick={()=>{setNewMenu(false);backupInput.current?.click()}}><Upload size={17}/> Restore backup</button></div>}
        </div></div>
        <div className="book-list">{books.map(b=><button key={b.id} className={`book-item ${b.id===bookId?'chosen':''}`} disabled={disabled} onClick={()=>selectBook(b.id)}>{b.type==='lesson'?<Presentation size={19}/>:<BookOpen size={19}/>}<span><strong>{b.title}</strong><small>{b.pages.length} {b.pages.length===1?'page':'pages'} · {b.type}</small></span></button>)}</div>
        <div className="outline-header"><span className="eyebrow">{book.type==='lesson'?'LESSON OUTLINE':'PAGES'}</span><span>{book.pages.length}</span></div>
        <div className="page-list">{book.pages.map((p,i)=>{const Icon=pageIcon(p);return <button key={p.id} onClick={()=>selectPage(p.id)} className={`page-item ${p.id===page.id?'selected':''}`}><span className="page-number">{String(i+1).padStart(2,'0')}</span><Icon size={16}/><span className="page-name">{p.title}</span></button>})}</div>
        <div className="menu-wrap add-wrap">
          <button className="full add-page" disabled={disabled} onClick={()=>setAddMenu(!addMenu)}><Plus size={17}/> Add page <ChevronDown size={15}/></button>
          {addMenu&&<div className="menu add-menu">
            <button onClick={()=>addPages([makePage('canvas',`Page ${book.pages.length+1}`)])}><NotebookPen size={16}/> Ink page</button>
            <button onClick={()=>addPages([makePage('text')])}><FileText size={16}/> Text notes</button>
            <button onClick={()=>chooseFile('image')}><FileImage size={16}/> Image to annotate</button>
            <button onClick={()=>chooseFile('pdf')}><FilePlus size={16}/> Import PDF pages</button>
            <label className="range-check"><input type="checkbox" checked={pdfRange} onChange={e=>setPdfRange(e.target.checked)}/> Select PDF range</label>
            {pdfRange&&<div className="row pdf-range"><input aria-label="PDF first page" type="number" min="1" value={from} onChange={e=>setFrom(e.target.value)}/><span>to</span><input aria-label="PDF last page" type="number" min="1" value={to} onChange={e=>setTo(e.target.value)}/></div>}
            <button onClick={()=>chooseFile('video')}><Video size={16}/> Local video</button>
            <button onClick={()=>chooseFile('audio')}><Volume2 size={16}/> Local audio</button>
            <button onClick={()=>addPages([makePage('link')])}><Link size={16}/> Web link</button>
          </div>}
        </div>
        <div className="sidebar-footer"><span className="local-dot"/> Local workspace <small>No account required</small></div>
      </aside>}
      <main className="main">
        <div className="doc-header"><div className="doc-title">
          {!projector&&<button className="mobile-toggle" aria-label="Open notebooks" onClick={()=>setSidebarOpen(!sidebarOpen)}><BookOpen size={20}/></button>}
          <div className="doc-names"><div className="eyebrow">{book.type==='lesson'?'LESSON':'NOTEBOOK'}</div>
          {projector?<h1>{book.title}</h1>:<input className="book-title" aria-label="Notebook title" value={book.title} onChange={e=>update(bookId,b=>({...b,title:e.target.value}))} onBlur={()=>{if(!book.title.trim())update(bookId,b=>({...b,title:'Untitled notebook'}))}}/>}
          </div></div>
          <div className="doc-actions">{projector&&active&&<button className="recording-chip" onClick={()=>{setProjector(false);setAudioOpen(true)}}><span className="record-dot"/> Recording controls</button>}{!projector&&<>
            <div className="menu-wrap"><button disabled={disabled} onClick={()=>setExportMenu(!exportMenu)}><Download size={17}/> <span className="optional">Export</span><ChevronDown size={14}/></button>
              {exportMenu&&<div className="menu right"><button onClick={()=>void doExport('pdf')}><FileText size={16}/> Export PDF</button><button onClick={()=>void doExport('backup')}><Save size={16}/> Export editable backup</button><button onClick={()=>{setExportMenu(false);backupInput.current?.click()}}><Upload size={16}/> Import backup</button><button className="danger" onClick={()=>{setExportMenu(false);void deleteNotebook()}}><Trash2 size={16}/> Delete notebook</button></div>}
            </div>
            <button aria-label="Lesson audio" className={audioOpen?'active-button':''} onClick={()=>setAudioOpen(!audioOpen)}>{active?<span className="record-dot"/>:<Mic size={17}/>} <span className="optional">Audio</span></button>
          </>}
          <button className={projector?'':'primary'} title={projector?'Exit projector mode':'Projector mode'} onClick={()=>setProjector(!projector)}>{projector?<Minimize size={17}/>:<Maximize size={17}/>} {projector?'Exit':'Present'}</button></div>
        </div>
        {!projector&&<div className="import-strip" aria-label="Add content to notebook">
          <span className="eyebrow">ADD CONTENT</span>
          <button disabled={disabled} className="import-action" onClick={()=>addPages([makePage('canvas',`Page ${book.pages.length+1}`)])}><Plus size={17}/> Ink page</button>
          <button disabled={disabled} className="import-action" onClick={()=>{setPdfRange(false);chooseFile('pdf')}}><FileText size={18}/> Import PDF</button>
          <button disabled={disabled} className="import-action" onClick={()=>chooseFile('image')}><FileImage size={18}/> Import image</button>
          <button disabled={disabled} className="quiet" aria-expanded={rangeOpen} onClick={()=>setRangeOpen(!rangeOpen)}><ChevronDown size={15}/> PDF page range</button>
          <button disabled={disabled} className="quiet" onClick={()=>{setSidebarOpen(true);setAddMenu(!addMenu)}}><Ellipsis size={18}/> More content</button>
        </div>}
        {rangeOpen&&!projector&&<form className="import-range row wrap" onSubmit={e=>{e.preventDefault();setPdfRange(true);setRangeOpen(false);if(fileInput.current){kindRef.current='pdf';fileInput.current.accept='.pdf';fileInput.current.click()}}}>
          <span className="small">Import up to 40 PDF pages at a time</span>
          <label>From <input aria-label="First PDF page" type="number" min="1" value={from} onChange={e=>setFrom(e.target.value)}/></label>
          <label>To <input aria-label="Last PDF page" type="number" min="1" value={to} onChange={e=>setTo(e.target.value)}/></label>
          <button className="primary" disabled={Number(from)<1||Number(to)<Number(from)||Number(to)-Number(from)>=40}>Choose PDF</button>
          <button type="button" className="quiet" onClick={()=>setRangeOpen(false)}>Cancel</button>
        </form>}
        <div className="page-header"><div className="page-heading">
          <span className="page-type">{titles[page.kind]}</span>
          {projector?<h2>{page.title}</h2>:<input aria-label="Page title" value={page.title} onChange={e=>patchPage({title:e.target.value})}/>}
        </div><div className="row page-actions">
          {!projector&&<>
            <button title="Move page earlier" aria-label="Move page earlier" className="icon-btn" disabled={index===0} onClick={()=>update(bookId,b=>({...b,pages:reorder(b.pages,index,index-1)}))}><ArrowUp size={16}/></button>
            <button title="Move page later" aria-label="Move page later" className="icon-btn" disabled={index===book.pages.length-1} onClick={()=>update(bookId,b=>({...b,pages:reorder(b.pages,index,index+1)}))}><ArrowDown size={16}/></button>
            <button title="Duplicate page" aria-label="Duplicate page" className="icon-btn" onClick={()=>{const copy={...page,id:uid(),title:page.title+' (copy)'};update(bookId,b=>({...b,pages:[...b.pages.slice(0,index+1),copy,...b.pages.slice(index+1)]}));setPageId(copy.id)}}><Copy size={16}/></button>
            <button title="Delete page" aria-label="Delete page" disabled={book.pages.length===1} className="icon-btn danger" onClick={deletePage}><Trash2 size={16}/></button>
          </>}
          <span className="page-count">{index+1} / {book.pages.length}</span>
          <button aria-label="Previous page" className="icon-btn" disabled={index===0} onClick={()=>selectPage(book.pages[index-1].id)}><ChevronLeft size={20}/></button>
          <button aria-label="Next page" className="icon-btn" disabled={index===book.pages.length-1} onClick={()=>selectPage(book.pages[index+1].id)}><ChevronRight size={20}/></button>
        </div></div>
        <div className="editor-layout">
          <div className="editor">
            {page.kind==='canvas'?<>
              {<div className="toolbar" aria-label="Drawing tools">
                <div className="tool-group">{tools.map(({id,name,Icon})=><button key={id} className={`tool-btn ${tool===id?'selected-tool':''}`} title={name} aria-label={name} aria-pressed={tool===id} onClick={()=>setTool(id)}><Icon size={20}/><span>{name}</span></button>)}</div>
                <div className="tool-group colors">{colors.map(c=><button key={c} className={`swatch ${color===c?'chosen-color':''}`} title={c} aria-label={`Ink color ${c}`} aria-pressed={color===c} style={{backgroundColor:c}} onClick={()=>setColor(c)}/>)}</div>
                <label className="width-control" title="Pen width"><span>Size</span><input aria-label="Pen width" type="range" min="1" max="12" value={width} onChange={e=>setWidth(+e.target.value)}/></label>
                <div className="tool-group"><button title="Undo" aria-label="Undo" className="icon-btn" disabled={!h?.past.length} onClick={()=>undo()}><Undo2 size={19}/></button><button title="Redo" aria-label="Redo" className="icon-btn" disabled={!h?.future.length} onClick={()=>undo(true)}><Redo2 size={19}/></button>
                <button title="Clear all ink" aria-label="Clear all ink" className="icon-btn" disabled={!page.strokes.length} onClick={()=>{if(confirm('Clear this page’s ink? You can undo this.'))commit([])}}><Eraser size={17}/><span className="small">Clear</span></button></div>
              </div>}
              <div className="paper-options">
                {!projector&&<>
                  <label className="row"><Grid2X2 size={16}/><select aria-label="Paper type" value={page.paper} disabled={!!page.background} onChange={e=>patchPage({paper:e.target.value as Paper})}><option value="blank">Blank paper</option><option value="lined">Lined paper</option><option value="grid">Grid paper</option><option value="axes">Coordinate axes</option></select></label>
                  <label className="row pen-toggle"><input type="checkbox" checked={penOnly} onChange={e=>setPenOnly(e.target.checked)}/> Pen only on touchscreens</label>
                  <button className="quiet" onClick={()=>setPromptOpen(!promptOpen)}>{promptOpen?'Hide notes':'Add / edit notes'}</button>
                </>}
                <label className="zoom"><span>Zoom</span><select aria-label="Zoom" value={zoom} onChange={e=>setZoom(+e.target.value)}>{[50,75,100,125,150,200].map(v=><option key={v} value={v}>{v===100?'Fit width':v+'%'}</option>)}</select></label>
              </div>
              {promptOpen&&!projector&&<textarea className="prompt-input" aria-label="Canvas notes" rows={3} placeholder="Instructions or equations. Use $…$ for maths." value={page.body} onChange={e=>patchPage({body:e.target.value})}/>}
              {page.body&&<div className="canvas-prompt"><MathText text={page.body}/></div>}
              <Canvas key={page.id} page={page} tool={tool} color={color} width={width} penOnly={penOnly} readOnly={false} onCommit={commit} onError={showError} zoom={zoom}/>
              {!projector&&<div className="canvas-footer"><span>{classroom.state.teacher&&classroom.state.live?"Local copy saved · classroom session open":"Handwriting saved on this device"}</span><span>{page.strokes.length} {page.strokes.length===1?'stroke':'strokes'} · {page.background?'Imported background':page.paper+' paper'}</span></div>}
            </>:<Content key={page.id} page={page} readOnly={projector} onChange={patchPage}/>}
          </div>
          {audioOpen&&!projector&&<aside className="audio-side"><div className="row between"><span className="eyebrow">RECORDINGS</span><button aria-label="Close audio panel" className="icon-btn" onClick={()=>{if(active){showError('Stop the recording before closing its controls.');return}setAudioOpen(false)}}><X size={19}/></button></div>
            <Recordings book={book} page={page} active={active} setActive={r=>{activeRef.current=r;setActive(r)}} onUpdate={updateRecording} onDelete={id=>void removeRecording(id)} onNavigate={selectPage} onError={showError}/>
          </aside>}
        </div>
      </main>
    </div>
    <input hidden type="file" ref={fileInput} accept={kindRef.current==='pdf'?'.pdf':kindRef.current==='image'?'image/png,image/jpeg,image/webp,image/gif':kindRef.current+'/*'} onChange={e=>{void handleFile(e.target.files?.[0]);e.target.value=''}}/>
    <input hidden type="file" ref={backupInput} accept=".json,.dnb" onChange={e=>{void doImport(e.target.files?.[0]);e.target.value=''}}/>
    <ClassroomPanel connection={classroom} page={page} bookId={bookId} visible={classroomOpen} onClose={()=>setClassroomOpen(false)} onError={showError} onSave={async(p,ink)=>{
      const copy=await localCopy(p,ink);update(bookId,b=>({...b,pages:[...b.pages,copy]}));await queue.current
      if(failed.current.has(bookId))throw Error('Could not save the copy locally.')
    }}/>
    {error&&<div className="toast error" role="alert"><span>{error}</span><button className="icon-btn" aria-label="Dismiss message" onClick={()=>setError('')}><X size={18}/></button></div>}
    {busy&&<div className="busy-overlay" role="status"><div><span className="spinner"/>{busy}</div></div>}
    {settings&&<div className="modal-backdrop" onClick={()=>setSettings(false)}><section className="modal" role="dialog" aria-modal="true" aria-label="Notebook settings" onClick={e=>e.stopPropagation()}>
      <div className="row between"><h2>Workspace settings</h2><button aria-label="Close settings" className="icon-btn" onClick={()=>setSettings(false)}><X size={20}/></button></div>
      <h3>Local device ID</h3><p className="device-id">{device}</p><p className="muted">This identifier is stored in your browser. Classroom access uses a separate local cryptographic device key.</p>
      <h3>Installation and offline use</h3><p>{offlineReady?'The application shell is cached for offline use.':'Offline caching becomes available after the production build has loaded once.'}</p>
      <p className="muted">Use Chrome or Edge’s Install app option, or Safari’s Add to Dock / Add to Home Screen when available. Keep using the same browser profile.</p>
      <button onClick={async()=>{try{const yes=await navigator.storage?.persist?.();alert(yes?'Persistent storage granted. Still keep backups.':'Persistent storage was not granted. Keep regular backups.')}catch(e){showError(err(e))}}}>Request persistent storage</button>
      <h3>Backups</h3><p className="muted">Browser storage can be cleared. Export an editable backup of each important notebook. Do not place private work in a GitHub repository.</p>
      <button onClick={()=>{setSettings(false);backupInput.current?.click()}}><Upload size={16}/> Restore from backup</button>
    </section></div>}
  </div>
}
export default App
