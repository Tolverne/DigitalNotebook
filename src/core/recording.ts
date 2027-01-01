import { saveChunk } from './db'
import { uid, type Recording, type LessonEvent } from './model'
export class LessonRecorder {
  private recorder: MediaRecorder
  private stream: MediaStream
  private queue: Promise<unknown> = Promise.resolve()
  private index=0
  private elapsed=0
  private resumedAt=0
  private ended=false
  private writeError:unknown
  readonly data:Recording
  private onUpdate:(r:Recording)=>void
  private onError:(message:string)=>void
  private constructor(stream:MediaStream,recorder:MediaRecorder,onUpdate:(r:Recording)=>void,onError:(message:string)=>void){
    this.stream=stream;this.recorder=recorder;this.onUpdate=onUpdate;this.onError=onError
    this.data={id:uid(),name:'Lesson recording',mime:recorder.mimeType||'audio/webm',started:Date.now(),duration:0,status:'recording',events:[]}
    recorder.ondataavailable=e=>{
      if(e.data.size){
        const index=this.index++
        // A failed write must remain visible and must not prevent later chunks being attempted.
        this.queue=this.queue.then(()=>saveChunk(this.data.id,index,e.data)).catch(err=>{this.writeError=err;this.onError('An audio chunk could not be saved locally. Check available storage.')})
        this.data.duration=this.duration;this.emit()
      }
    }
    recorder.onerror=()=>{this.onError('Microphone recording failed.');void this.stop()}
    recorder.onstop=()=>{void this.finalise()}
  }
  static async create(onUpdate:(r:Recording)=>void,onError:(message:string)=>void){
    if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined')throw new Error('Audio recording needs a supported browser and a secure (HTTPS or localhost) page.')
    const stream=await navigator.mediaDevices.getUserMedia({audio:true})
    try{
      const mime=['audio/webm;codecs=opus','audio/mp4','audio/webm'].find(t=>MediaRecorder.isTypeSupported(t))
      return new LessonRecorder(stream,new MediaRecorder(stream,mime?{mimeType:mime,audioBitsPerSecond:48000}:{audioBitsPerSecond:48000}),onUpdate,onError)
    }catch(e){stream.getTracks().forEach(t=>t.stop());throw e}
  }
  get duration(){return this.elapsed+(this.recorder.state==='recording'?performance.now()-this.resumedAt:0)}
  get paused(){return this.recorder.state==='paused'}
  private emit(){this.onUpdate({...this.data,events:[...this.data.events]})}
  start(pageId:string,label:string){
    try{this.recorder.start(4000);this.resumedAt=performance.now();this.event('page',pageId,label)}
    catch(e){this.stream.getTracks().forEach(t=>t.stop());throw e}
  }
  event(kind:LessonEvent['kind'],pageId:string,label:string){
    if(this.ended)return
    this.data.events.push({kind,pageId,label,at:this.duration});this.data.duration=this.duration;this.emit()
  }
  pause(){if(this.recorder.state==='recording'){this.elapsed=this.duration;this.recorder.pause();this.data.duration=this.elapsed;this.emit()}}
  resume(){if(this.recorder.state==='paused'){this.resumedAt=performance.now();this.recorder.resume()}}
  private finalisePromise?:Promise<void>
  private finalise(){
    return this.finalisePromise??= (async()=>{
      this.ended=true;this.stream.getTracks().forEach(t=>t.stop())
      await this.queue
      this.data.status=this.writeError?'interrupted':'complete'
      this.data.duration=Math.max(this.data.duration,this.elapsed)
      this.emit()
    })()
  }
  async stop(){
    if(this.recorder.state!=='inactive'){
      this.elapsed=this.duration
      const stopped=new Promise<void>(resolve=>this.recorder.addEventListener('stop',()=>resolve(),{once:true}))
      this.recorder.stop()
      await stopped
    }
    await this.finalise()
  }
}
