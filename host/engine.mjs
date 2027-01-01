import {prompts} from './prompts.mjs'
import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {Store,Media,atomic,defaults} from './store.mjs'
import {planReview,startReview,sourceAtStart} from './review.mjs'
import {Boundary} from './music.mjs'
import {Codex} from './codex.mjs'
import {teach,playable,streamLessonText} from './lesson.mjs'
import {speech} from './voice.mjs'
import {Player} from './player.mjs'
import {buildWidget} from './builder.mjs'
import {pianoProject} from './project.mjs'
import {tips} from './tips.mjs'
import {hasScore,designFile} from './designer.mjs'
const mono=()=>Number(process.hrtime.bigint()/1000n)
const idleLimitMs=30*60*1000
const verified=JSON.parse(fs.readFileSync(path.join(import.meta.dirname,'media-test.json')))
export class Engine{
 constructor(root,send,offline=false){
  this.store=new Store(root);this.send=send;this.offline=offline
  this.dismissedTips=new Set(this.store.get('dismissedTips'))
  this.project=pianoProject()
  this.c=new Codex(this.store.file('work'),this.project?.root);this.media=new Media()
  this.player=new Player(this.store,send,()=>this.update())
  this.player.remote=(msg,active)=>speech(this,msg,active)
  this.reviews=new Map();this.attached=new Set();this.hardware={};this.epoch=0;this.offset=0
  this.bound=new Boundary();this.ring=[];this.controllers=new Map();this.movies=new Map();this.generation=0
  this.s=this.store.read(this.store.get('last'))||this.store.create()
  this.restore()
  this.openToday()
  this.c.on('offline',()=>{this.info=null;this.attached.clear();this.voiceThread=null;this.update()
    if(!this.closed&&!this.offline){clearTimeout(this.reconnect);this.reconnect=setTimeout(()=>this.connect(),this.backoff=Math.min(30000,(this.backoff||1000)*2))}
  })
  this.c.on('event',(method,q)=>{
    if(method==='account/login/completed'&&q.success)this.connect()
    if(method==='thread/compacted'&&q.threadId===this.s.thread){this.s.sent=[];delete this.s.sentFreePlay;delete this.s.sentGrades;this.store.save(this.s)}
    if(this.design&&q.threadId===this.design.threadId&&method==='item/started'){
      const stage={commandExecution:'Running a command…',fileChange:'Writing exercise…',agentMessage:'Finishing exercise…'}[q.item?.type]
      if(stage){this.design.stage=stage;this.update()}
    }
    if(method==='account/rateLimits/updated')this.setQuota(q.rateLimits)
    if(method==='thread/tokenUsage/updated'){
      this.s.tokens[q.threadId]=q.tokenUsage.total.totalTokens
    }
    if(method==='item/started'&&this.reviews.size){
      const work=[...this.reviews.values()].find(w=>w.threadId===q.threadId)
      const stage={commandExecution:'Preparing exercise',fileChange:'Writing exercise',agentMessage:'Finishing marked review'}[q.item?.type]
      if(work&&stage){work.stage=stage;this.update()}
    }
    const other=this.s.parallel?.find(job=>job.threadId===q.threadId&&q.threadId)
    if(other){
      if(method==='turn/started'){other.turnId=q.turn.id;this.store.save(this.s)}
      if(method==='item/started'){
        const stage={webSearch:'Looking up the piece',fileChange:'Editing Piano',agentMessage:'Writing answer'}[q.item?.type]
        if(stage&&!other.reviewId){other.stage=stage;this.update()}
      }
      return
    }
    const thread=this.busy?.threadId||this.s.thread
    if(method==='turn/started'&&this.busy&&q.threadId===thread){
      this.busy.turnId=q.turn.id;this.store.save(this.s)
    }
    if(!this.busy||q.threadId!==thread)return
    if(method==='item/started'){
      if(q.item?.type==='agentMessage'){
        const draft=this.draft
        // Keep one visible reply while a lookup or inspection finishes.
        this.readText=draft&&!draft.text?streamLessonText((text,opening)=>{
          if(opening){
            draft.text=text
            const more=opening.slice(draft.opening.length)
            draft.opening=opening
            if(this.player.lesson===draft.id)this.player.append(more.map((text,i)=>({op:'say',text,speechIndex:opening.length-more.length+i})))
            this.update()
            return
          }
          if(text===draft.text)return
          draft.text=text
          this.send({type:'reply',id:draft.id,text})
        },this.busy.streamVoice&&!this.busy.planning):null
      }
      if(q.item?.type==='webSearch')this.busy.stage='Looking up the piece…'
      if(q.item?.type==='mcpToolCall'&&q.item.tool==='video_understanding.video_view')this.busy.stage='Reviewing video…'
      if(this.busy.stage)this.update()
    }
    if(method==='item/agentMessage/delta'&&!this.busy.cancelled){
      if(!this.busy.first){
        this.busy.first=Date.now()
        if(!this.busy.planning&&!this.busy.reviewId)this.busy.stage=this.busy.kind==='end'?'Writing summary…':this.busy.kind==='question'?'Writing answer':'Preparing lesson…'
        this.update()
      }
      this.readText?.(q.delta)
    }
  })
 }
 restore(){
  const s=this.s
  this.reviewView=null
  this.clip=null
  this.score=null
  this.practiceView=null
  this.freeFile=this.store.file(s.dir,'free-play.ndjson')
  this.freeOrigin=null
  this.freePlay=fs.existsSync(this.freeFile)?fs.readFileSync(this.freeFile,'utf8').trimEnd().split('\n').flatMap(line=>{
    try{return [JSON.parse(line)]}catch{return []}
  }):[]
  s.freePlayCount=this.freePlay.length
  // Older builds only advanced lastInteractionAt while recording or active.
  // Free-play timestamps are milliseconds relative to this lesson's stamp.
  if(s.state==='paused'&&this.freePlay.length)
    s.lastInteractionAt=Math.max(s.lastInteractionAt??s.stamp,s.stamp+this.freePlay.at(-1)[1])
  // Older reloads mixed two clocks. The journal is created at Start lesson,
  // which can be later than the creation of the empty session.
  if(s.elapsed<0){
    const journal=fs.statSync(this.store.file(s.dir,'journal.ndjson'),{throwIfNoEntry:false})
    s.elapsed=Math.max(0,(s.lastInteractionAt??s.stamp)-(journal?.birthtimeMs??s.stamp))
  }
  if(s.state==='active'||s.record){
    s.state='paused';s.gaps.push('Recording interrupted before the last close')
    if(s.record){
      const lines=fs.readFileSync(this.store.file(s.dir,'journal.ndjson'),'utf8').trim().split('\n')
      const events=lines.flatMap(line=>{try{return [JSON.parse(line)]}catch{return []}}).filter(e=>e.bytes&&e.us>=s.record.first)
      this.current={...s.record,events}
      const cap=this.store.file(s.dir,'capture')
      this.ring=fs.readdirSync(cap).flatMap(name=>{const us=Number(name.split('.')[0]);return us>=s.record.start?[{name,us}]:[]})
      this.finish(false,Math.max(events.at(-1)?.us||0,this.current.first)+600000)
    }
  }
  if(s.inFlight){s.failed.push(s.inFlight);delete s.inFlight}
  if(s.parallel){s.failed.push(...s.parallel);delete s.parallel}
  s.failed.push(...s.jobs);s.jobs=[]
  for(const t of s.takes)if(!t.ready&&!t.error&&!this.rendering?.has(t.dir))this.render(s,t)
  this.store.save(s)
 }
 get p(){return this.store.p}
 get running(){return this.s.state==='active'}
 syncClock(us){
  // Node's clock advances through sleep. CoreMIDI's host clock pauses.
  this.offset=us-mono()
  this.freeOrigin=null
 }
 get now(){return mono()+this.offset}
 get elapsed(){return this.s.elapsed+(this.running&&this.started?(this.now-this.started)/1000:0)}
 scoreEvent(a){
  const s=this.s
  if(a.type==='scoreReady'){
    const owner=s.messages.find(m=>m.id===a.id&&hasScore(m))
    if(!owner)return
    owner.scoreTitle=a.title
    this.score={id:a.id,title:a.title,steps:a.steps,reference:a.reference,tolerance:a.tolerance,timing:a.timing,custom:a.custom,
      bpm:a.bpm,status:a.error?'error':'ready',error:a.error,visible:false,index:0}
    this.store.save(s)
    return
  }
  if(this.score?.id!==a.id)return
  if(a.type==='scoreVisible'){this.score.visible=a.visible;return}
  if(a.type==='scoreDesign'){
    const owner=s.messages.find(m=>m.id===a.id)
    if(a.error)this.score.designError=a.error
    if(a.saved!==undefined){owner.exerciseState=a.saved;this.score.saved=a.saved}
    if(a.result!==undefined){
      s.exerciseResults??=[]
      s.exerciseResults.push({id:a.id,at:Date.now(),result:a.result})
    }
    this.store.save(s)
    return
  }
  const {index,status,beatMs,text}=a
  Object.assign(this.score,{index,status,beatMs,text})
  if(a.result){
    s.exerciseResults??=[]
    s.exerciseResults.push({id:a.id,at:Date.now(),status,beatMs,text,errors:a.result.errors,attacks:a.result.attacks})
    this.store.save(s)
  }
 }
 openToday(now=Date.now()){
  // Finish recovery before changing sessions, including an interrupted take.
  if(this.running||this.busy||this.s.parallel?.length||this.rendering?.size||this.building||this.design||this.s.jobs.length)return
  const day=new Date(now),midnight=day.setHours(0,0,0,0)
  this.nextDay=day.setDate(day.getDate()+1)
  this.store.closePastLessons(midnight)
  const s=this.s,last=s.lastInteractionAt??s.takes.at(-1)?.closed??s.stamp
  if(s.state==='ended'||last<midnight||s.state==='paused'&&now-last>=idleLimitMs){
    if(s.state!=='ended'){s.state='ended';this.store.save(s)}
    this.switchTo()
  }
 }
 submitted(model,count){if(this.player.current)this.player.current.submitted=true;this.s.cost[model]=(this.s.cost[model]||0)+count;this.update(true)}
 notice(text){this.send({type:'notice',text})}
 get availableTips(){return Object.keys(tips).filter(topic=>!this.dismissedTips.has(topic))}
 update(save=false){
  if(this.closed)return
  const s=this.s
  if(save)this.store.save(s)
  const reviewing=[s.inFlight,...(s.parallel||[]),...s.jobs].find(job=>job&&(job.kind==='auto'||job.kind==='manual'))?.ids.at(-1)
  const {messages,takes,pages,dir,state,title,id,drill,failed,gaps,cost,tokens,times,baseline,automatic}=s
  this.send({type:'state',s:{messages,takes,pages,dir,state,title,id,drill,reviewing,gaps,cost,tokens,times,baseline,automatic,failed:failed.length,elapsed:this.elapsed,queued:s.jobs.length,waitingForTake:!!this.current&&s.jobs[0]?.kind==='question'},
   p:this.p,hw:this.hardware,info:this.info,quota:this.quota,nativeVideo:this.nativeVideo,clip:!!this.clip,noTips:!this.availableTips.length,
   lastScore:s.exerciseResults?.findLast(r=>r.attacks),
   work:this.work(),
   design:this.design&&{stage:this.design.stage,startedAt:this.design.startedAt},startedAt:this.busy?.startedAt,
   stage:this.busy?.stage,busy:this.busy?.kind,draft:this.draft,record:this.current?.first,playing:this.player.current?.preparing?'generating':this.player.current?.op,paused:this.player.paused,bpm:this.player.bpm,preview:this.preview,
   speaking:this.player.current?.op==='say'||this.player.live?this.player.lesson:null,
   playToken:this.player.current?.token,speechIndex:this.player.current?.speechIndex,passage:this.player.current?.passage,clickSource:this.player.bpm?this.player.clickSource:undefined,
   clickAccent:this.player.bpm?this.player.accent:undefined,
   building:this.building,widgets:process.env.NO_WIDGETS?[]:this.store.get('widgets')||[],saving:this.rendering?.size||0})
 }
 async connect(){
  if(this.connecting||this.offline)return
  this.connecting=true
  try{
   this.info=this.c.proc?await this.c.discover():await this.c.connect()
   this.backoff=1000;this.update()
   if(this.info.auth!=='chatgpt')return
   this.usage()
   const tools=await this.c.tools()
   this.nativeVideo=verified.verified&&verified.plan===this.info.plan&&verified.model===this.p.model&&this.info.version===verified.version&&['get_metadata','video_view'].every(op=>tools.some(t=>t.name==='video_understanding.'+op))
   this.update()
  }catch(e){this.notice('Codex • '+e.message.slice(0,160));this.update()}
  finally{this.connecting=false;this.pump()}
 }
 setQuota(value){
   if(!value)return
   this.quota={stamp:Date.now(),windows:[value.primary,value.secondary].filter(Boolean).sort((a,b)=>a.windowDurationMins-b.windowDurationMins)}
   if(this.running&&!this.s.baseline)this.s.baseline=this.quota
   this.update()
 }
 async usage(){
   if(this.refreshing||!this.info?.plan)return
   this.refreshing=true
   try{this.setQuota((await this.c.call('account/rateLimits/read')).rateLimits)}catch{}finally{this.refreshing=false}
 }
 configure(){
  const p=this.p,monitor=this.running&&!this.s.test,record=monitor&&!!this.current
  this.send({type:'configure',record:record&&(p.camera||p.mic)?this.s.dir+'/capture':undefined,takeStart:record?this.current.start:undefined,
   camera:!!(this.bookPreview||(this.preview||monitor)&&p.camera),recordCamera:record&&p.camera,
   monitorMic:!!(this.preview||monitor)&&p.mic,mic:record&&p.mic,ptt:this.ptt,
   pianoSounds:p.pianoSounds,output:p.output,level:p.level,
   midiID:p.midiID,micID:p.micID,cameraID:p.cameraID})
 }
 interact(at=this.now){
  // Trim recordings on the native timeline. Measure inactivity from receipt.
  this.lastInteraction=at
  this.s.lastInteractionAt=Date.now()
  this.idleBytes=0
 }
 start(test=false){
  if(this.running)return
  if(this.s.state==='ended'){
    this.switchTo()
    if(this.s.state==='ended')return
  }
  const s=this.s
  if(test){s.test=true;s.title||='Test without piano'}
  this.started=this.now;s.state='active';s.origin??=this.started;s.baseline??=this.quota
  this.preview=false;this.interact()
  this.journal=fs.openSync(this.store.file(s.dir,'journal.ndjson'),'a')
  this.configure();this.update(true);this.usage()
 }
 switchTo(id){
  if(this.current||this.busy||this.s.parallel?.length||this.rendering?.size||this.building||this.design||this.s.jobs.length){this.notice('Finish the current take and review first.');return}
  if(this.running)this.end(false)
  this.player.stop(true);this.epoch++;this.ring=[];this.s=id?this.store.read(id):this.store.create()
  this.restore();this.update(true)
 }
 end(end,review=false,at=this.now){
  const s=this.s
  this.preview=false;this.bookPreview=false;this.ptt=false;this.clip=null
  if(this.running){s.elapsed+=Math.max(0,at-this.started)/1000;s.state=end?'ended':'paused';this.configure();this.finish(false,at)
    fs.closeSync(this.journal);this.journal=null
  }else{s.state=end?'ended':'paused';this.configure()}
  this.player.stop(true);this.epoch++
  if(end){
    if(review&&(s.takes.length||s.messages.length))this.enqueue('end',prompts.Recap,s.takes.map(t=>t.id))
    this.usage()
  }
  this.update(true)
 }
 begin(now,fixture=false,practiceId){
  if(!this.running||this.current)return
  const s=this.s
  this.epoch++;this.player.stop()
  const start=now
  this.interact(start)
  this.current={first:now,start,practiceId,score:sourceAtStart(this),title:s.title,pages:s.pages.filter(p=>p.active).map(p=>p.id),fixture,events:[...this.controllers.values()].map(e=>({...e,us:start,carried:true})),gaps:[],manual:true}
  this.current.journalOffset=fs.fstatSync(this.journal).size
  s.record={...this.current,events:[]}
  this.configure();this.update(true)
 }
 // Both clicks and all MIDI, camera and mic packets use the Mac host clock.
 toggleTake(at=this.now,practiceId){
  if(this.clip)return
  if(this.current)return this.finish(true,at)
  if(!this.running)this.start()
  if(this.running)this.begin(at,false,practiceId)
 }
 key(a){
  const [status,k]=a.bytes,op=status>>4
  this.send({type:'key',bytes:a.bytes,us:a.us})
  if(this.clip&&a.us>=this.clip.start)this.clip.events.push(a)
  if(!this.current&&!this.s.test&&this.p.consent&&this.s.state!=='ended'){
    if(this.s.state==='paused')this.interact(a.us)
    this.freeOrigin??=a.us-(Date.now()-this.s.stamp)*1000
    const row=[this.s.takes.length,(a.us-this.freeOrigin)/1000,...a.bytes]
    fs.appendFileSync(this.freeFile,JSON.stringify(row)+'\n')
    this.s.freePlayCount=this.freePlay.push(row)
    if(this.s.freePlayCount===1)this.store.save(this.s)
  }
  if(!this.running||this.s.test&&!a.fixture)return
  this.interact(a.us)
  if(op===11)this.controllers.set((status&15)*128+k,a)
  if(!this.current)return
  const attack=this.bound.feed(a)
  if(this.journal!=null)fs.writeSync(this.journal,JSON.stringify({...a,relativeUs:a.us-this.s.origin})+'\n')
  this.current.events.push(a)
  // Never queue a backlog of sample decodes ahead of End take.
  // The normal render still loads any missing samples.
  if(attack&&!this.media.pending.size)this.media.run('preload',{key:k,v:a.bytes[2]}).catch(()=>{})
 }
 cancelTake(){
  if(!this.current)return
  const {s,current:c}=this
  this.current=null;delete s.record
  this.bound=new Boundary()
  this.configure()
  this.interact()
  fs.ftruncateSync(this.journal,c.journalOffset)
  const files=this.ring.map(f=>this.store.file(s.dir,'capture',f.name))
  this.ring=[]
  if(files.length)this.media.run('prune',files).catch(e=>this.notice(e.message))
  const movie=this.movies.get(c.start)
  if(movie){
    this.movies.delete(c.start)
    movie.promise.then(()=>this.media.run('prune',[this.store.file(s.dir,'capture',c.start+'.mov')])).catch(e=>this.notice(e.message))
  }
  this.update(true)
  if(s.staged){const staged=s.staged;delete s.staged;this.page(staged)}
  this.pump()
 }
 async pianoMessage(text='',at=this.now,chatId){
  const {s,clip}=this
  if(this.current||!this.p.consent||s.state==='ended')return
  this.interact(at)
  if(!clip){
    this.player.stop()
    this.clip={start:at,chatId,events:[...this.controllers.values()].map(e=>({...e,us:at,carried:true}))}
    this.update()
    return
  }
  this.clip=null
  this.update()
  const id=randomUUID(),dir=s.dir+'/questions/'+id
  const duration=Math.max(100,(at-clip.start)/1000)
  const events=clip.events.map(e=>({...e,ms:(e.us-clip.start)/1000}))
  const {sound}=await this.media.run('media',{dir:this.store.file(dir),duration,events})
  if(s!==this.s||this.closed)return
  if(!sound)return this.notice('No MIDI notes received.')
  this.ask(text,[],{id,piano:true,dir,file:dir+'/'+sound,duration},clip.chatId)
 }
 finish(auto=true,now=this.now){
  if(!this.current)return
  if(this.running)this.interact(now)
  const s=this.s,c=this.current;this.current=null;delete s.record
  this.configure()
  if(this.journal!=null)fs.fsyncSync(this.journal)
  const id=s.takes.length+1,dir=s.dir+'/takes/'+id
  const duration=Math.max(100,(now-c.start)/1000)
  const events=c.events.map(e=>({...e,ms:(e.us-c.start)/1000}))
  const t={id,dir,duration,start:c.start,firstUs:c.first,finish:now,release:this.bound.lastRelease,closed:Date.now(),pages:c.pages,title:c.title,practiceId:c.practiceId,score:c.score,fixture:c.fixture,manual:c.manual,gaps:c.gaps,status:'Saving'}
  this.bound=new Boundary()
  const relevant=this.ring.filter(f=>f.us>=c.start&&f.us<=now).sort((a,b)=>a.us-b.us)
  const packets=relevant.map(f=>({...f,ms:(f.us-c.start)/1000,file:this.store.file(s.dir,'capture',f.name)}))
  const frames=packets.filter(f=>f.name.endsWith('.jpg')),mic=packets.filter(f=>f.name.endsWith('.pcm'))
  this.ring=[]
  atomic(this.store.file(dir,'source.json'),{events,duration,frames,mic})
  s.takes.push(t);this.render(s,t)
  if(auto)this.enqueue('auto','', [id])
  this.update(true)
  if(s.staged){const staged=s.staged;delete s.staged;this.page(staged)}
 }
 async render(s,t){
  const dir=this.store.file(t.dir)
  this.rendering??=new Set();this.rendering.add(t.dir)
  try{
    const source=JSON.parse(fs.readFileSync(path.join(dir,'source.json')))
    const movie=this.movies.get(t.start)
    if(movie){
      const timer=setTimeout(()=>movie.resolve(false),5000)
      if(await movie.promise)source.movie=this.store.file(s.dir,'capture',t.start+'.mov')
      clearTimeout(timer);this.movies.delete(t.start)
    }
    const result=await this.media.run('media',{...source,dir})
    Object.assign(t,result,{ready:true,status:'Saved',mediaReady:Date.now(),error:null})
    atomic(path.join(dir,'manifest.json'),{...t,version:1,session:s.id,synthesized:!!t.count})
  }catch(e){t.status='Retry';t.error=e.message;this.notice('Take saved. Rendering failed. '+t.error.slice(0,140))}
  finally{this.rendering.delete(t.dir);this.update(true);this.pump()}
 }
 frame(a){
  if(!this.running||!this.current)return
  this.ring.push({us:a.us,name:a.name,pts:a.pts,scale:a.scale})
  if(this.journal!=null)this.idleBytes+=fs.writeSync(this.journal,JSON.stringify({us:a.us,name:a.name,pts:a.pts,scale:a.scale})+'\n')
 }
 tick(wall=Date.now()){
  if(this.refresh&&!this.current&&!this.busy&&!this.s.parallel?.length&&!this.s.jobs.length&&!this.rendering?.size&&!this.player.current&&
    !this.building&&!this.design&&!this.reviews.size&&!this.ptt&&!(this.score?.visible&&['playing','holding'].includes(this.score.status))){
    this.send({type:'refreshPiano',host:this.refresh.host,resume:this.running})
    this.refresh=null
  }
  if(this.running&&wall-this.s.lastInteractionAt>=idleLimitMs){
   const cutoff=this.lastInteraction
   const idle=this.ring.filter(f=>f.us>cutoff).map(f=>this.store.file(this.s.dir,'capture',f.name))
   if(this.idleBytes)fs.ftruncateSync(this.journal,fs.fstatSync(this.journal).size-this.idleBytes)
   if(this.current)this.current.gaps=this.current.gaps.filter(us=>us<=cutoff)
   this.end(true,true,cutoff)
   if(idle.length)this.media.run('prune',idle).catch(e=>this.notice(e.message))
  }
  if(!this.nextDay||wall>=this.nextDay)this.openToday(wall)
  if(this.running&&(!this.diskCheck||Date.now()-this.diskCheck>5000)){
   this.diskCheck=Date.now()
   const st=fs.statfsSync(this.store.root)
   if(st.bavail*st.bsize<450e6){this.end(false);this.notice('Disk space low. Recording paused.')}
  }
  this.pump()
 }
 rerun(msg,model,effort){
  if(!msg||!['auto','manual'].includes(msg.kind)||!msg.ids?.length||this.current)return
  const take=this.s.takes[msg.ids[0]-1]
  const source=msg.subject||{title:take.title,pages:take.pages,drill:'',
    notation:this.s.messages.slice(0,this.s.messages.indexOf(msg)).findLast(m=>m.notation)?.notation}
  const text=prompts.Rerun
  this.enqueue('manual',text,msg.ids,false,undefined,{id:msg.id,model,effort,source,lesson:msg.text})
 }
 work(){
  const {s}=this
  const tasks=[this.busy,...(s.parallel||[]),this.design].filter(Boolean).map(job=>({
    id:job.id,kind:job.kind,stage:job.stage,startedAt:job.startedAt,
    chatId:job.chatId||job.replyTo||job.id,
    question:job.kind==='question'?job.text:job.kind==='design'?job.request:undefined,
    take:['auto','manual'].includes(job.kind)?job.ids?.[0]:undefined
  }))
  for(const {id,session,take,startedAt,stage} of this.reviews.values()){
    if(session===s.id)tasks.push({id,chatId:id,kind:'review',take,startedAt,stage})
  }
  return tasks
 }
 enqueue(kind,text='',ids=[],typed=false,question,rerun,replyTo){
  const s=this.s
  if(!this.p.consent)return
  const pages=[...new Set([...ids.flatMap(i=>s.takes[i-1]?.pages||[]),...s.pages.filter(p=>p.active).map(p=>p.id)])]
  const job={kind,text,ids,typed,question,replyTo,pages,title:s.title,id:randomUUID(),epoch:this.epoch,drill:s.drill}
  if(replyTo)job.chatId=s.messages.find(m=>m.id===replyTo)?.chatId
  // Keep each request tied to what had been played when the student sent it.
  job.freePlayEnd=this.freePlay.length
  if(!rerun){
    job.scoreId=this.score?.id
    job.reviewView=this.reviewView
    job.resultCount=s.exerciseResults?.length||0
    if(this.score){
      const {steps,...live}=this.score
      job.live=live
    }
  }
  if(rerun)Object.assign(job,rerun.source,{rerun})
  else if(kind==='auto'||kind==='manual'){
   const original=s.takes.find(t=>t.id===ids[0])
   if(original){
    job.scoreId=original.score?.id
    job.pages=original.pages??pages
    job.title=original.title
    job.live=original.score
    job.notation=s.messages.find(m=>m.id===job.scoreId)?.notation
   }
   job.piece=s.piece
  }
  // Keep questions received during recording in order ahead of the next review.
  if(kind==='question')s.jobs.splice(s.jobs.findLastIndex(j=>j.kind==='question')+1,0,job)
  else s.jobs.push(job)
  this.update(true);this.pump()
 }
 async pump(){
  const s=this.s
  if(!s.jobs.length||this.closed||this.connecting||this.current)return
  const job=s.jobs[0],takes=job.ids.map(id=>s.takes[id-1]).filter(Boolean)
  if(this.busy){
    const followUp=job.kind==='question'&&(this.busy.kind==='question'||this.busy.planning||this.busy.reviewId)
    const lesson=this.busy.kind==='question'&&['auto','manual'].includes(job.kind)
    if(!followUp&&!lesson)return
  }
  if(job.kind==='end'&&s.parallel?.length)return
  if(takes.some(t=>this.rendering?.has(t.dir)))return
  s.jobs.shift()
  job.startedAt=Date.now()
  const parallel=!!this.busy
  if(parallel){
    job.parallel=true
    s.parallel??=[]
    s.parallel.push(job)
  }else{this.busy=job;s.inFlight=job}
  const anchor=job.replyTo||s.messages.at(-1)?.id
  const replyIndex=()=>anchor?s.messages.findIndex(m=>m.id===anchor)+1:s.messages.length
  const index=replyIndex()
  job.streamVoice=this.p.streamVoice&&this.p.speak
  if(!parallel)this.draft={id:job.id,chatId:job.chatId||job.replyTo||job.id,ids:job.ids,kind:job.kind,index,text:'',opening:[]}
  if(job.kind==='auto')s.automatic++
  const subject=planReview(this,s,job,takes[0])
  this.update(true)
  try{
   if(takes.some(t=>t.error))throw Error('Rendering needs retry')
   const result=await (this.testTeach||teach)(this,s,job)
   if(subject&&result)result.reviewId=job.id
   const stale=this.epoch!==job.epoch
   if(!job.cancelled){
    if(['auto','manual'].includes(job.kind))for(const t of takes)t.status='Reviewed'
    if(result&&(subject||result.text||result.proposal||hasScore(result)||result.openPractice||result.actions.length||result.metronome||result.widgets?.length||result.choices?.length)){
      if(job.kind==='auto'||job.kind==='manual'){
        result.waiting=true
        result.choices=(result.choices||[]).filter(choice=>choice.intent!=='repeat')
      }
      if(!job.rerun&&!stale&&result.drill&&(s.drill||job.kind==='choice'))s.drill=result.drill==='done'?'':result.drill
      if(job.replyTo)result.replyTo=job.replyTo
      result.chatId=job.chatId||job.replyTo||job.id
      if(parallel){
        let at=replyIndex()
        if(!job.replyTo&&anchor&&s.messages[at]?.replyTo===anchor)at++
        result.parallel=true
        s.messages.splice(at,0,result)
        if(this.draft&&this.draft.index>=at)this.draft.index++
      }else s.messages.splice(this.draft.index,0,result)
      if(subject&&(!result.review||job.needsDesigner))startReview(this,s,job,takes[0],subject,result)
      // Continue the same playback across the draft-to-history transition.
      // A replacement answer from a second turn must never splice into it.
      if(this.player.lesson===job.id&&this.player.live){
        const {opening}=this.draft
        if(opening.every((text,i)=>result.actions[i]?.op==='say'&&result.actions[i].text===text)){
          result.started=true;result.waiting=false
          this.player.live=false;this.player.lesson=result.id
          this.draft=null
          this.player.append(playable(this.store,result.actions.slice(opening.length),opening.length))
        }
      }
      if(job.kind==='end'){
        s.drill='';result.choices=[]
        atomic(this.store.file(s.dir,'summary.md'),result.text)
        if(!s.takes.some(t=>t.fixture))this.store.put('prior',result.text)
      }
    }
    if(job.kind==='auto'){
     const last=takes.at(-1)
     if(last?.release)s.times.push({take:last.id,delay:(last.finish-last.release)/1000,boundary:last.closed,media:last.mediaReady,request:job.request,first:job.first,completed:Date.now(),useful:!!result?.text})
    }
   }
  }catch(e){
   if(subject&&!job.cancelled){
     const msg={id:job.id,reviewId:job.id,kind:job.kind,ids:job.ids,text:'',actions:[]}
     s.messages.splice(index,0,msg)
     startReview(this,s,job,takes[0],subject,msg)
     this.notice(e.message.slice(0,200))
   }else if(!job.cancelled){s.failed.push(job);if(job.kind!=='question')takes.forEach(t=>t.status='Retry');this.notice(e.message.slice(0,200))}
  }finally{
    if(parallel)s.parallel.splice(s.parallel.indexOf(job),1)
    else{this.readText=null;this.draft=null;this.busy=null;delete s.inFlight}
    if(this.player.live&&this.player.lesson===job.id)this.player.stop()
    this.update(true);this.usage();this.pump()
  }
 }
 async approveDesign(msg){
   if(!msg?.proposal||this.design||this.current||!this.p.consent)return
   const s=this.s,index=s.messages.length
   const job=this.design={...msg.proposal,id:randomUUID(),kind:'design',ids:msg.ids||[],
     chatId:msg.chatId||msg.replyTo||msg.reviewId||msg.id,
     startedAt:Date.now(),stage:'Starting Ultra…',pages:msg.proposal.pages||[],epoch:this.epoch}
   if(this.score&&this.score.id===job.scoreId)job.live=structuredClone(this.score)
   this.interact()
   this.update()
   try{
     const result=await teach(this,s,job)
     if(job.cancelled||this.closed)return
     delete msg.proposal
     result.chatId=job.chatId
     s.messages.splice(index,0,result)
     if(this.draft&&this.draft.index>=index)this.draft.index++
   }catch(error){
     if(!job.cancelled&&!this.closed)this.notice(error.message.slice(0,200))
   }finally{
     fs.rmSync(designFile(this.store,job),{force:true})
     this.design=null
     this.update(true)
   }
 }
 cancel(design=false,id){
  const other=this.s.parallel?.find(j=>j.id===id)
  if(other){
    other.cancelled=true
    if(other.threadId)this.c.cancel(other.threadId)
    this.update()
  }else if(id&&this.reviews.has(id))this.cancelReview(id)
  else if(design&&this.design){
    this.design.cancelled=true
    if(this.design.threadId)this.c.cancel(this.design.threadId)
  }else if(this.busy&&(!id||this.busy.id===id)){
    this.busy.cancelled=true
    if(this.player.live&&this.player.lesson===this.busy.id)this.player.stop()
    this.c.cancel(this.busy.threadId||this.s.thread)
    this.cancelReview(this.busy.reviewId)
  }else if(!id)this.cancelReview([...this.reviews.values()].find(w=>w.session===this.s.id)?.id)
 }
 cancelReview(id){
   const work=this.reviews.get(id)
   if(!work)return
   work.cancelled=true
   if(work.threadId)this.c.cancel(work.threadId)
   this.reviews.delete(id)
   this.update()
 }
 playLesson(msg,index,offset){
   if(this.current||!msg)return
   const live=msg===this.draft
   if(live&&(!this.p.streamVoice||!this.p.speak||!msg.opening.length||this.busy.cancelled))return
   let actions=live?msg.opening.map(text=>({op:'say',text})):msg.actions||[]
   if(index!=null){
     if(this.player.lesson!==msg.id)return
     if(live&&index===actions.length){
       this.player.play([],false,msg.id,true)
       this.player.pendingWord=offset
       return
     }
     if(actions[index]?.op!=='say')return
     actions=actions.slice(index)
     actions[0]={...actions[0],wordOffset:offset}
   }else if(!live){
     msg.waiting=false
     msg.started=true
     this.update(true)
   }
   this.player.play(playable(this.store,actions,index??0),false,msg.id,live)
 }
 ask(text,ids,question,chatId){
  if(this.running||this.s.state==='paused')this.interact()
   const id=question?.id||randomUUID()
   this.s.messages.push({id,user:true,text,chatId,clip:question?.piano?question:undefined})
   this.epoch++
   if(question)this.player.stop()
   this.enqueue('question',text,ids,!question,question,undefined,id)
 }
 page(a){
   const s=this.s
   if(this.current){s.staged=a;this.notice('Page queued for the next take.');return}
   const id=s.pages.length+1,dir=s.dir+'/pages/'+id
   if(!a.add)s.pages.forEach(p=>p.active=false)
   for(const [name,base64] of [['original',a.original],['exercise',a.crop]])atomic(this.store.file(dir,name+'.jpg'),Buffer.from(base64,'base64'))
   s.title='Page '+id
   s.messages.push({id:randomUUID(),user:true,page:id,text:a.title||''})
   s.pages.push({id,file:dir+'/exercise.jpg',original:dir+'/original.jpg',title:s.title,active:true})
   this.bookPreview=false;this.configure()
   if(a.title||s.takes.length)this.enqueue('page',a.title||prompts['Page request'])
   else this.update(true)
 }
 async build(text,s){
  if(this.building)return
  this.building=true;this.update()
  try{await buildWidget(this,text,s)}
  catch(e){this.notice('Change left inactive. '+e.message.slice(0,175))}
  finally{this.building=false;this.update(true)}
 }
}
