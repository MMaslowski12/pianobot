import {prompts} from './prompts.mjs'
import {randomTip} from './tips.mjs'
import {listVoices} from './voice.mjs'
import {wav} from './player.mjs'
import {openDrill,practiseBars,reviewAudio} from './review.mjs'
import {Engine} from './engine.mjs'
import {createInterface} from 'node:readline'
import {randomUUID} from 'node:crypto'
import {chunk,lessonText,playable} from './lesson.mjs'
import {atomic,defaults} from './store.mjs'
import fs from 'node:fs'
import path from 'node:path'
import {execFile} from 'node:child_process'
// The native pipe delivers states in order. Reuse the last chat snapshot
// during playback, device and timer updates, including large exercise HTML.
let lastSession,lastMessages
function send(o){
 if(o.type==='state'){
   const messages=JSON.stringify(o.s.messages)
   if(o.s.id===lastSession&&messages===lastMessages)delete o.s.messages
   lastSession=o.s.id;lastMessages=messages
 }
 process.stdout.write(JSON.stringify(o)+'\n')
}
const e=new Engine(process.argv[2],send,process.argv.includes('--offline'))
let resume=process.argv.includes('--resume')&&e.s.state==='paused'
const db=e.store
function shutdown(){
 if(e.closed)return
 e.closed=true;clearTimeout(e.reconnect);e.c.close()
 if(e.running){e.s.elapsed=e.elapsed;e.s.state='paused';e.finish(false)}
 db.save(e.s);e.media.worker?.terminate();db.db.close();process.exit()
}
function retryJob(job){
 delete job.cancelled
 e.enqueue(job.kind,job.text,job.ids,job.typed,job.question,job.rerun,job.replyTo)
}
async function handle(a){
 const {s,p,player}=e,latest=s.takes.at(-1),ids=latest?[latest.id]:[],t=s.takes.find(t=>t.id===a.take)
 const msg=s.messages.find(m=>m.id===a.id)
 switch(a.type){
 case 'ready':
    lastMessages=undefined
    e.syncClock(a.us)
    // A restarted service must start the timer on the same clock as MIDI.
    if(resume){resume=false;e.start()}
    else{e.configure();e.update()}
    if(!e.info)e.connect()
    return
 case 'shutdown':return shutdown()
 case 'reconnect':e.configure();if(!e.info)e.connect();return
 case 'devices':case 'av':case 'recording':case 'outputs':{
    const {type,...fields}=a
    Object.assign(e.hardware,fields);e.update();return
 }
 case 'gap':
    if(a.us!=null)e.syncClock(a.us)
    e.tick()
    if(e.running){s.gaps.push(a.text);e.current?.gaps.push(a.text);e.finish(false);e.controllers.clear()}
    e.notice(a.text);return
 case 'drop':if(e.current)e.current.gaps.push(a.us);return
 case 'notice':send(a);return
 case 'frame':return e.frame(a)
 case 'interaction':return e.interact()
 case 'movieStart':e.movies.set(a.start,Promise.withResolvers());return
 case 'movieReady':e.movies.get(a.start)?.resolve(a.ok);return
 case 'midi':return e.key(a)
 case 'scoreReady':case 'scoreVisible':case 'scoreProgress':case 'scoreDesign':return e.scoreEvent(a)
 case 'reviewView':e.reviewView=a.view;return
 case 'reviewAudio':return reviewAudio(e,msg,a)
 case 'reviewDrill':return openDrill(e,msg)
 case 'practiseBars':return practiseBars(e,msg,a.from,a.to)
 case 'stopReview':if(player.current?.passage?.review||!player.current)player.stop();return
 case 'practiceView':e.practiceView=a.view;return
 case 'practiceResult':
    s.exerciseResults??=[]
    s.exerciseResults.push({...a,at:Date.now()})
    db.save(s);return
 case 'login':{
    if(!e.c.proc)await e.connect()
    if(e.info?.auth==='chatgpt'){e.usage();return}
    const r=await e.c.call('account/login/start',{type:'chatgpt'})
    send({type:'auth',url:r.authUrl});return
 }
 case 'pref':
    if(!(a.key in defaults)||typeof a.value!==typeof defaults[a.key])return
    p[a.key]=a.value;db.put('prefs',p)
    if(['camera','mic','cameraID','midiID','micID'].includes(a.key)){
      if(!p.camera&&!p.mic)e.preview=false
      e.configure()
    }
    if(['pianoSounds','output','level'].includes(a.key))e.configure()
    if(a.key==='model'){
       const m=e.info?.models.find(m=>m.id===a.value)
       if(m&&!m.efforts.includes(p.effort))p.effort=m.efforts.includes('medium')?'medium':m.efforts[0]
       db.put('prefs',p);e.attached.clear()
       if(a.value!=='gpt-6.3-astra')e.nativeVideo=false
       else if(e.info)e.connect()
    }
    if(a.key==='speak'&&!p.speak||a.key==='demos'&&!p.demos)player.stop()
    if(a.key==='streamVoice'&&!a.value&&player.live)player.stop()
    break
 case 'preview':e.preview=!e.running&&a.on;e.configure();e.update();return
 case 'bookPreview':e.bookPreview=a.on;e.configure();return
 case 'ptt':
    e.ptt=a.on
    if(a.on)e.voiceChat=a.chatId
    if(a.on){player.stop();if(e.busy?.kind!=='page')e.epoch++}
    e.configure();return
 case 'questionAudio':{
    const raw=Buffer.from(a.pcm,'base64')
    if(!raw.length){e.notice('No mic audio captured. Hold to talk while speaking.');return}
    const id=randomUUID(),file=s.dir+'/questions/'+id+'.wav'
    atomic(db.file(file),wav(new Int16Array(raw.buffer,raw.byteOffset,raw.length/2)))
    return e.ask('',e.reviewView?[e.reviewView.take]:ids,{id,file},e.voiceChat)
 }
 case 'chat':{
    const text=a.text?.trim()
    if(text)e.ask(text,t?[t.id]:e.reviewView?[e.reviewView.take]:ids,undefined,a.chatId)
    return
 }
 case 'page':return e.page(a)
 case 'selectPage':{
    const page=s.pages.find(x=>x.id===a.id);if(!page)return
    s.pages.forEach(x=>x.active=x===page);s.title=a.title||page.title
    if(t){t.pages=[page.id];t.title=s.title}
    else if(s.takes.length)e.enqueue('page',s.title)
    break
 }
 case 'start':return e.start()
 case 'pause':return e.end(false)
 case 'end':return e.end(true,true)
 case 'finish':return e.toggleTake(a.us,a.practiceId)
 case 'cancelTake':return e.cancelTake()
 case 'pianoMessage':return e.pianoMessage(a.text,e.now,a.chatId)
 case 'rerunExercise':return e.rerun(msg,a.model,a.effort)
 case 'approveDesign':return e.approveDesign(msg)
 case 'analyze':if(!e.current&&s.takes.length)e.enqueue('manual',prompts['Manual request'],t?[t.id]:[s.takes.at(-1).id]);return
 case 'back':
    player.stop(true);e.epoch++;s.drill=''
    if(e.busy?.kind==='choice')e.cancel()
    s.jobs=s.jobs.filter(j=>j.kind!=='choice')
    s.messages.forEach(m=>{m.choices=[]});break
 case 'randomTip':{
    const tip=randomTip(db.get('tipTopics'),s.messages,e.availableTips)
    if(!tip)return
    s.messages.push({id:randomUUID(),kind:'tip',chatId:a.chatId,ids:[],actions:[],...tip})
    break
 }
 case 'learnTip':
    if(!msg?.more)return
    msg.text+='\n\n'+msg.more
    delete msg.more
    break
 case 'dismissTip':
    if(!msg?.tip)return
    e.dismissedTips.add(msg.tip)
    db.put('dismissedTips',[...e.dismissedTips])
    if(e.draft)e.draft.index-=s.messages.slice(0,e.draft.index).filter(m=>m.tip===msg.tip).length
    s.messages=s.messages.filter(m=>m.tip!==msg.tip)
    break
 case 'choice':{
    const choice=msg?.choices?.[a.index]
    if(!choice)return
    msg.choices=[]
    if(choice.intent==='tip')return handle({type:'randomTip',chatId:msg.chatId})
    if(choice.intent==='explain')return e.ask(choice.label,msg.ids,undefined,msg.chatId||msg.id)
    player.stop();e.epoch++
    if(choice.intent==='back')return handle({type:'back'})
    if(choice.intent==='guide')s.drill=choice.label
    if(choice.intent!=='repeat')e.enqueue('choice',choice.label,msg.ids?.length?msg.ids:ids)
    break
 }
 case 'stop':player.stop(true);e.epoch++;return
 case 'cancel':e.cancel(a.design,a.id);return
 case 'pauseSound':player.toggle();return
 case 'audible':{
    if(player.current?.token===a.token){player.current.preparing=false;player.current.seekable=a.seekable;e.update()}
    const r=s.times.at(-1)
    if(r&&!r.audio&&Date.now()-r.completed<5000)r.audio=Date.now()
    return
 }
 case 'played':return player.played(a.token)
 case 'submitted':s.cost[a.model]=(s.cost[a.model]||0)+a.count;break
 case 'voiceList':try{send({type:'voiceList',voices:await listVoices(e,a.search)})}catch{send({type:'voiceList',voices:[]})}return
 case 'testVoice':player.play([{op:'say',text:'Good. Now let me hear those last three notes again. Slowly.',audition:true}],true);return
 case 'click':player.click(a.bpm,a.accent,a.source);return
 case 'speakFrom':return e.playLesson(msg||(a.id===e.draft?.id?e.draft:null),a.index,a.offset)
 case 'play':{
    if(e.current)return
    if(t?.ready&&t.sound){
     const file=a.mic&&t.mic?'mic.wav':t.sound
     player.play(playable(db,[{op:'play',file:t.dir+'/'+file,take:t.id,replay:true,from:Math.max(0,a.from||0),to:Math.min(t.duration,a.to||t.duration),speed:a.speed||1}]),true)
    }
    else if(msg?.clip){
     player.play(playable(db,[{op:'play',file:msg.clip.file,from:0,to:msg.clip.duration}]),true)
    }
    else if(msg?.actions&&a.index!=null){
      const original=msg.actions[a.index]
      const action=original.op==='example'&&a.offset!=null?{...original,from:a.offset}:original
      const [clip]=playable(db,[action],a.index,msg.actions)
      const review=msg.review||s.messages.find(m=>m.reviewId===msg.relatedReview&&msg.relatedReview)?.review
      if(clip.passage&&review&&review.take===(action.take||action.origin)){
        const from=action.range?.[0]
        const edit=from!=null&&action.op==='example'?{id:msg.id,index:a.index,from,to:from+action.duration}:undefined
        clip.passage.review={id:review.id,at:(from??0)+clip.passage.from,track:edit?'example':'take',edit}
      }
      player.play([clip],true)
    }
    else if(msg)e.playLesson(msg)
    else if(a.id&&a.id===e.draft?.id)e.playLesson(e.draft)
    return
 }
 case 'fixture':{
    if(!e.running&&s.state!=='idle'&&!s.test){e.switchTo();if(s===e.s)return}
    if(!e.running)e.start(true)
    const base=e.now,fixtureSession=e.s
    e.begin(base,true)
    const fixtureCapture=e.current
    for(const [ms,key,v] of [[0,60,40],[500,62,60],[820,64,80]]){
      for(const [delay,bytes] of [[ms,[144,key,v]],[ms+220,[128,key,0]]])setTimeout(()=>{
       if(e.running&&e.s===fixtureSession)e.key({type:'midi',us:base+delay*1000,bytes,fixture:true,source:'Test without piano'})
      },delay)
    }
    setTimeout(()=>{if(e.current===fixtureCapture&&e.s===fixtureSession)e.finish()},1500)
    return
 }
 case 'history':send({type:'history',list:db.history()});return
 case 'new':return e.switchTo()
 case 'load':
    if(db.read(a.id)){
      e.switchTo(a.id)
      if(e.s!==s&&a.take)send({type:'showTake',take:a.take})
    }
    return
 case 'delete':
    if(a.id===s.id){e.switchTo();if(e.s===s)return}
    for(const review of e.reviews.values())if(review.session===a.id)e.cancelReview(review.id)
    db.remove(a.id);return handle({type:'history'})
 case 'retry':{
    if(!e.info&&!e.offline)await e.connect()
    for(const take of s.takes.filter(t=>t.error)){take.status='Saving';await e.render(s,take)}
    const jobs=s.failed.splice(0)
    for(const job of jobs){
     if(job.turnId&&(job.threadId||s.thread)){
      try{
       const {thread}=await e.c.call('thread/read',{threadId:job.threadId||s.thread,includeTurns:true})
       const turn=thread.turns.find(x=>x.id===job.turnId)
       if(turn?.status==='inProgress'){s.failed.push(job);continue}
       if(turn?.status==='completed'){
        const r=turn.items.filter(x=>x.type==='agentMessage').at(-1)
        const reply=JSON.parse(r.text),text=lessonText(reply),notation=reply.notation
        if((text||notation)&&!s.messages.some(m=>m.id===turn.id))s.messages.push({id:turn.id,kind:job.kind,ids:job.ids,waiting:['auto','manual'].includes(job.kind),text,notation,choices:[],actions:chunk(text||'')})
        continue
       }
      }catch{s.failed.push(job);e.notice('Reconnect before retrying the interrupted review.');continue}
     }
     retryJob(job)
    }
    break
 }
 case 'source':{
    const url=msg?.sources?.[a.index]?.url
    if(url)send({type:'source',url})
    return
 }
 case 'profile':
    send({type:'profile',prompt:db.teaching(),student:db.biography(),prior:db.get('prior')||'',observations:db.get('memory')||[]})
    return
 case 'saveProfile':
    if(a.prompt&&a.prompt!==db.teaching()){atomic(db.profile,a.prompt);e.attached.delete(s.id)}
    atomic(db.student,a.student);db.put('prior',a.prior)
    if(a.forget){db.put('memory',[]);db.put('tipTopics',[]);s.observations=[];s.thread=null;s.sent=[];e.attached.delete(s.id)}
    break
 case 'usage':
    e.usage();execFile('/usr/bin/du',['-sk',db.file(s.dir)],(_,out)=>send({type:'storage',kb:parseInt(out)}));return
 case 'export':case 'reveal':{
    atomic(db.file(s.dir,'session.json'),s)
    const file=a.index!=null?msg?.actions?.[a.index]?.file:null
    const target=file||(t?(a.movie&&t.video?t.dir+'/review.mp4':t.dir):a.summary?s.dir+'/summary.md':s.dir)
    if(fs.existsSync(db.file(target)))send({type:a.type,path:target})
    else e.notice('No saved review yet.')
    return
 }
 case 'cancelBuild':e.c.cancel(e.builderThread);e.previewResult?.(false);return
 case 'widgetResult':if(a.id===e.previewID)e.previewResult?.(a.ok);return
 case 'widgetSave':db.put('widgets',(db.get('widgets')||[]).map(w=>w.id===a.id?{...w,saved:a.saved}:w));return
 case 'undo':db.put('widgets',(db.get('widgets')||[]).filter(x=>x.id!==a.id));break
 default:return
 }
 e.update(true)
}
const fail=err=>e.notice(String(err.message).slice(0,220))
createInterface({input:process.stdin}).on('line',line=>{try{handle(JSON.parse(line)).catch(fail)}catch(err){fail(err)}}).on('close',shutdown)
setInterval(()=>{try{e.tick()}catch(err){fail(err)}},70)
process.on('SIGTERM',shutdown)
