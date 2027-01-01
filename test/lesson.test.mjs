import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import path from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {execFileSync} from 'node:child_process'
import practicePlan from '../ui/grading.js'
import {Engine} from '../host/engine.mjs'
import {Media,Store} from '../host/store.mjs'
import {edit,unpack,midi,noteEvents,Boundary} from '../host/music.mjs'
import {render,ff} from '../host/media.mjs'
import {prepare,actionsFrom,teach,playable} from '../host/lesson.mjs'
const root=fs.mkdtempSync(path.resolve('.build/fixture-'))
console.log(root)
const engines=[]
const engine=()=>{
 const e=new Engine(fs.mkdtempSync(root+'/lesson-'),()=>{},true)
 e.p.consent=true;e.p.camera=false;e.p.speak=false
 e.testTeach=async()=>null
 engines.push(e);return e
}
const media=new Media()
after(async()=>{for(const e of engines){e.closed=true;e.media.worker?.terminate();e.store.db.close()}await media.worker?.terminate()})
async function ready(check){
 for(let i=0;i<500;i++){if(check())return;await wait(20)}
 throw Error('Timed out')
}
const notes=(loud=false)=>[0,500,1000].map((ms,i)=>({key:60+i*2,v:loud?80-20*i:40+20*i,ms,end:ms+(loud?490:100),release:ms+(loud?490:100),c:0}))
const raw=ms=>({us:ms*1000,bytes:[144,60,70]})
function play(e){
 const now=e.now
 e.begin(now)
 e.key({...raw(0),us:now})
 e.key({bytes:[128,60,20],us:now+200000})
 e.finish(true,now+740000)
}
test('A05/A11 preserve dynamics and articulation, single field correction and audible render',()=>{
 for(const [loud,name] of [[false,'a'],[true,'b']]){
  const input=notes(loud),ev=noteEvents(input)
  const rows=unpack(ev,2000).notes
  assert.deepEqual(rows.map(n=>[n.v,n.release-n.ms]),input.map(n=>[n.v,n.release-n.ms]))
  const file=root+'/'+name+'.wav'
  render(file,rows,2000)
  const buf=fs.readFileSync(file)
  const energy=(start,end)=>{let sum=0;for(let i=start*48;i<end*48;i++)sum+=buf.readInt16LE(i*2+44)**2;return sum}
  assert.ok(energy(0,100)>100000)
  assert.equal(energy(0,100)>energy(1000,1100),loud)
  assert.equal(energy(370,465)>.005*energy(0,95),loud)
  assert.equal(midi(ev).subarray(0,4).toString(),'MThd')
  const time=edit(rows,0,1500,'ms',[0,600,1200])
  const touch=edit(rows,0,1500,'v',[80,80,80])
  assert.deepEqual(time.map(n=>[n.v,n.release-n.ms]),rows.map(n=>[n.v,n.release-n.ms]))
  assert.deepEqual(touch.map(n=>n.ms),[0,500,1000])
  assert.throws(()=>edit(rows,0,1500,'v',[80]))
 }
})
test('A06 held keys, retrigger, sustain, false start and velocity-zero releases',()=>{
 const events=[[144,61,50],[144,61,0],[176,64,127],[144,60,60],[128,60,1],[144,60,72],[144,62,87],[144,60,0],[128,62,0],[176,64,0]].map((bytes,i)=>({bytes,ms:i*50,us:i*50000}))
 const {notes,controls}=unpack(events,1000)
 assert.deepEqual(notes.map(n=>n.key),[61,60,60,62])
 assert.deepEqual(notes.map(n=>n.end),[50,450,450,450]);assert.equal(controls.length,2)
 const b=new Boundary()
 for(const x of events.slice(0,7))b.feed(x)
 assert.equal(b.lastRelease,null)
 events.slice(7,9).forEach(x=>b.feed(x))
 assert.equal(b.pedal.size,1);b.feed(events.at(-1));assert.equal(b.pedal.size,0)
})
test('A04/A08/A12 synthesize moving marker camera, mic off, frame fallback, annotated 0.5× side by side',async()=>{
 const dir=root+'/video';fs.mkdirSync(dir)
 ff('-f','lavfi','-i','testsrc=size=320x180:rate=10:duration=2','-q:v','3',dir+'/%d.jpg')
 const frames=Array.from({length:20},(_,i)=>({ms:100*i,file:dir+'/'+(i+1)+'.jpg'}))
 const data={dir,frames,events:noteEvents(notes()),duration:2000}
 fs.writeFileSync(dir+'/source.json',JSON.stringify(data))
 const result=await media.run('media',data)
 const probe=file=>JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',dir+'/'+file]))
 const av=probe('review.mp4')
 assert.equal(av.streams[1].codec_type,'audio')
 assert.ok(Math.abs(+av.streams[0].duration-2)<.12)
 assert.equal(result.mic,false)
 await media.run('annotate',{source:dir,dir,other:dir,otherStart:0,from:0,to:1000,speed:.5,mark:[.2,.3,.35,.2]})
 assert.ok(+probe('example.mp4').streams[0].duration>1.6)
 const e=engine()
 e.info={models:[{id:e.p.model,inputs:['text','image','audio']}]}
 e.s.takes.push({...result,duration:2000,dir:path.relative(e.store.root,dir),id:1,ready:true})
 assert.equal(e.p.fullVideo,false)
 const noVideo=await prepare(e,e.s,{ids:[1]})
 assert.deepEqual(noVideo.labels,['MIDI','Rendered piano'])
 assert.deepEqual(noVideo.images,[])
 e.p.fullVideo=true
 const r=await prepare(e,e.s,{ids:[1],quiet:false})
 assert.ok(r.images.length>=6);assert.equal(r.audio.length,1)
 assert.ok(!r.files.length);assert.equal(r.labels.at(-1),r.images.length+' timed frames')
})
test('A09 each take keeps its own lesson, with no speech or demonstration during or after a take',async()=>{
 const e=engine(),jobs=[],replies=[],states=[]
 e.p.speak=true
 e.player.play=()=>replies.push(true)
 e.send=event=>{if(event.type==='state')states.push(event.s.reviewing)}
 let unblock
 e.testTeach=async(c,s,j)=>{
   jobs.push(j.ids)
   if(jobs.length===1)await new Promise(r=>unblock=r)
   return {kind:j.kind,ids:j.ids,id:j.id,text:'Phrase',actions:[{op:'say',text:'Listen.'}],choices:[]}
 }
 e.start();play(e);await ready(()=>{e.tick();return !!unblock})
 play(e);play(e);unblock()
 await ready(()=>{e.tick();return jobs.length===3&&!e.busy})
 assert.deepEqual(jobs,[[1],[2],[3]])
 assert.deepEqual(e.s.messages.map(m=>m.waiting),[true,true,true])
 assert.ok(states.includes(1)&&states.includes(2)&&states.includes(3))
 assert.equal(states.at(-1),undefined)
 assert.equal(e.s.takes.length,3);assert.equal(replies.length,0)
 assert.equal(e.s.messages.length,3)
 assert.deepEqual(actionsFrom({text:''}),[])
 e.end(false)
})
test('A10 end take analyzes without any greeting, replay remains available across restart and respects Voice off',async()=>{
 const e=engine(),jobs=[],sounds=[]
 e.player.send=m=>{if(m.type==='sound'||m.type==='film')sounds.push(m)}
 e.testTeach=async(c,s,job)=>{
  jobs.push(job.kind)
  return {id:job.id,kind:job.kind,ids:job.ids,text:'The landing is early.',actions:[{op:'say',text:'Compare.'},{op:'play',file:'one.wav'},{op:'film',file:'one.mp4'},{op:'example',file:'two.wav'}],choices:[{label:'Again',intent:'repeat'},{label:'Isolate',intent:'guide'}],drill:'unsolicited'}
 }
 e.toggleTake();e.key(raw(e.now/1000));e.key({bytes:[128,60,0],us:e.now});e.offset+=6000000;e.tick()
 assert.ok(e.current);assert.deepEqual(jobs,[])
 e.toggleTake()
 await ready(()=>{e.tick();return !e.rendering.size&&!e.s.jobs.length&&!e.busy})
 assert.deepEqual(jobs,['auto'])
 assert.equal(e.s.drill,'')
 assert.deepEqual(sounds,[])
 const msg=e.s.messages[0]
 assert.equal(msg.choices.length,1)
 assert.ok(e.store.read(e.s.id).messages[0].waiting)
 e.playLesson(msg)
 assert.equal(sounds[0].file,'one.wav')
 e.key(raw(e.now/1000))
 assert.ok(e.player.current)
 e.player.played(sounds[0].token)
 assert.equal(sounds[1].type,'film')
 e.player.played(sounds[1].token)
 assert.equal(sounds[2].file,'two.wav')
 e.player.played(sounds[2].token)
 assert.ok(!e.player.current)
 e.end(true);await ready(()=>!e.busy)
 assert.deepEqual(jobs,['auto'])
 const saved=e.store.read(e.s.id).messages[0]
 assert.equal(saved.waiting,false)
 e.playLesson(saved)
 assert.equal(sounds.at(-1).file,'one.wav')
 assert.equal(jobs.length,1)
})
test('A17 worker termination is recoverable; interrupted capture recovers from raw journal',async()=>{
 const e=engine()
 e.start();e.toggleTake();e.key({us:e.now,bytes:[144,60,51]});e.key({us:e.now+200000,bytes:[128,60,10]})
 const reopened=new Engine(e.store.root,()=>{},true);engines.push(reopened)
 await ready(()=>!reopened.rendering?.size)
 assert.equal(reopened.s.takes[0].count,1)
 assert.equal(reopened.s.state,'paused')
 const proc=media.run('media',{dir:root+'/fault',events:noteEvents(notes()),duration:30000})
 media.worker.terminate()
 await assert.rejects(proc)
 assert.equal((await media.run('media',{dir:root+'/retry',events:[],duration:50})).count,0)
})

test('Preview only monitors the selected devices. Start, pause and book camera keep recording intent separate',()=>{
 const e=engine(),messages=[]
 e.send=x=>{if(x.type==='configure')messages.push(x)}
 const settings=()=>{e.configure();return messages.at(-1)}
 e.p.camera=true
 assert.equal(settings().camera,false)
 e.preview=true
 assert.equal(settings().camera,true)
 assert.equal(settings().record,undefined)
 assert.equal(settings().mic,false)
 e.p.mic=true
 assert.equal(settings().monitorMic,true)
 assert.equal(settings().mic,false)
 assert.equal(settings().recordCamera,false)
 e.frame({us:e.now,name:'ignored.jpg'})
 assert.deepEqual(e.ring,[])
 e.start()
 assert.equal(settings().record,undefined)
 e.toggleTake()
 assert.equal(settings().monitorMic,true)
 assert.equal(settings().recordCamera,true)
 assert.equal(settings().mic,true)
 assert.ok(settings().record)
 e.p.camera=false;e.bookPreview=true
 assert.equal(settings().camera,true)
 assert.equal(settings().recordCamera,false)
 e.end(false)
 assert.equal(settings().camera,false)
 assert.equal(settings().mic,false)
 assert.equal(settings().record,undefined)
})

test('A03 delivery requires a matching video source and actual returned frames',async()=>{
 const {receipt}=await import('../host/evidence.mjs')
 const evidence={text:JSON.stringify({takes:[],pages:[{page:4}]}),files:[{take:1,path:'one.mp4'},{take:2,path:'two.mp4'}],attached:[4],images:['page.jpg'],audio:['sound.wav']}
 const request={type:'userMessage',content:[{type:'text',text:evidence.text},{type:'localImage',path:'page.jpg'},{type:'localAudio',path:'sound.wav'}]}
 const metadata={type:'mcpToolCall',tool:'video_understanding.get_metadata',status:'completed',arguments:{path:'two.mp4'},result:{structuredContent:{source_ref:'two'}}}
 const view={type:'mcpToolCall',tool:'video_understanding.video_view',status:'completed',arguments:{source_ref:'two',start:1,end:3,fps:4},result:{content:[{type:'image'},{type:'audio'}]}}
 const result=receipt(evidence,[request,metadata,view])
 assert.deepEqual(result.movies,[{take:1,sampled:false},{take:2,sampled:true}])
 assert.ok(result.received)
 assert.deepEqual(result.attached,[4])
 assert.equal(result.calls[1].audio,true)
 const wrap=result=>({content:[{type:'text',text:JSON.stringify(result)}]})
 const nested=receipt(evidence,[request,metadata,{...view,result:wrap(wrap(view.result))}])
 assert.deepEqual(nested.calls,result.calls)
 for(const item of [{...view,status:'failed'},{...view,result:{content:[{type:'text'}]}},{...view,arguments:{source_ref:'other'}}]){
  const failed=receipt(evidence,[metadata,item])
  assert.ok(!failed.received&&!failed.movies.some(m=>m.sampled))
  assert.deepEqual(failed.attached,[])
 }
})

test('A08 all four takes keep separate tracks, page links, event order, hand coverage and follow-up sound',async()=>{
 const e=engine()
 const model={id:e.p.model,inputs:['text','image','audio']}
 e.info={models:[model]};e.nativeVideo=true;e.p.fullVideo=true
 const frames=Array.from({length:16},(_,i)=>({file:'frame'+i+'.jpg',ms:i*100}))
 const mic=e.store.file('sample.pcm');fs.writeFileSync(mic,Buffer.alloc(9600,3))
 for(const id of [1,2,3,4]){
  const dir='clip'+id;fs.mkdirSync(e.store.file(dir))
  const data={dir:e.store.file(dir),duration:1600,events:noteEvents(notes()).concat({ms:1377,bytes:[176,64,0]}),mic:[{ms:10,file:mic}]}
  const t=await media.run('media',data)
  fs.writeFileSync(e.store.file(dir,'source.json'),JSON.stringify({frames}))
  e.s.takes.push({...t,dir,id,ready:true,duration:1600,video:true,frames:frames.map(f=>f.ms),pages:[id]})
  e.s.pages.push({id,file:'page'+id+'.jpg'})
 }
 e.s.sent=[1]
 const job={id:'check',kind:'speak',ids:[1,2,3,4],pages:[4]}
 const out=await prepare(e,e.s,job)
 assert.equal(out.audio.length,8);assert.equal(out.files.length,4)
 assert.deepEqual(out.attached,[4,2,3])
 for(const item of JSON.parse(out.text).takes){
   assert.ok(item.frames.length>1)
   assert.equal(item.frames.at(-1).ms,1500)
   assert.equal(item.events.at(-1)[0],1377)
   assert.deepEqual(item.tracks.map(x=>path.basename(out.audio[x.audio-1])),['piano.wav','mic.wav'])
 }
 const more=await prepare(e,e.s,job,{take:2,from:500,to:1000})
 assert.equal(more.audio.length,2)
 assert.ok(Math.abs((fs.statSync(more.audio[0]).size-44)/96000-.5)<.001)
 assert.deepEqual(JSON.parse(more.text).takes[0].frames.map(f=>f.ms),[500,600,700,800,900,1000])
 e.p.fullVideo=false
 for(const range of [null,{take:2,from:500,to:1000}]){
   const clean=await prepare(e,e.s,job,range)
   assert.deepEqual(clean.attached,range?[4,2]:[4,2,3])
   assert.ok(clean.images.every(f=>f.includes('page')))
   assert.equal(clean.files.length,0)
   assert.equal(clean.audio.length,range?2:8)
   for(const take of JSON.parse(clean.text).takes)assert.ok(!take.frames&&!take.movie)
 }
 model.inputs=['text'];e.nativeVideo=false
 const limited=await prepare(e,e.s,job)
 assert.deepEqual(limited.labels,['MIDI'])
 assert.equal(limited.images.length+limited.files.length+limited.audio.length,0)
})

test('Manual take from idle or paused with MIDI ignores rests and includes the reaction after release',async()=>{
 const e=engine()
 e.hardware.input='MIDI'
 e.p.camera=e.p.fullVideo=true
 e.info={models:[{id:e.p.model,inputs:['image','audio','text']}]}
 for(const state of ['idle','paused']){
   assert.equal(e.s.state,state)
   e.toggleTake()
   assert.ok(e.running&&e.current.manual&&e.s.record.manual)
   const start=e.current.start
   e.key({us:start+50000,bytes:[144,60,80]})
   e.key({us:start+350000,bytes:[128,60,0]})
   e.offset+=6000000;e.tick();assert.ok(e.current)
   const folder=e.store.file(e.s.dir,'capture')
   ff('-f','lavfi','-i','testsrc=size=160x120:rate=5:duration=6','-q:v','5',folder+'/%d.jpg')
   for(let i=0;i<30;i++){
     const us=start+i*200000,name=us+'.jpg'
     fs.renameSync(folder+'/'+(i+1)+'.jpg',folder+'/'+name)
     e.frame({us,name})
   }
   e.toggleTake()
   assert.ok(!e.current&&e.running)
   await ready(()=>!e.rendering.size)
   const t=e.s.takes.at(-1)
   assert.ok(t.ready&&t.manual&&t.count===1&&t.start===start)
   const result=await prepare(e,e.s,{kind:'manual',ids:[t.id],pages:[]})
   const take=JSON.parse(result.text).takes[0]
   assert.equal(take.lastReleaseMs,350)
   assert.equal(take.frames.at(-1).ms,5800)
   assert.ok(take.frames.filter(f=>f.ms>350).length>=6)
   e.end(false)
 }
})

test('A photo reply survives a typed question and Stop sound silences pending speech, demos and click',async()=>{
 const e=engine(),sounds=[],messages=[]
 let done,voice
 e.p.speak=true
 e.send=x=>messages.push(x)
 e.player.send=x=>{if(x.type==='sound')sounds.push(x)}
 e.player.remote=async()=>new Promise(resolve=>voice=resolve)
 e.testTeach=async(_ctx,_s,job)=>{
   if(job.kind==='page')await new Promise(resolve=>done=resolve)
   return {id:job.id,kind:job.kind,text:'ok',actions:[{op:'say',text:job.kind}],choices:[]}
 }
 e.page({original:'YQ==',crop:'YQ==',title:'Can you see this?'})
 await ready(()=>done)
 e.ask('Hello?',[])
 done()
 await ready(()=>e.s.messages.some(m=>m.kind==='question')&&!e.busy)
 assert.equal(voice,undefined)
 assert.equal(e.player.current,null)
 const page=e.s.messages.find(m=>m.kind==='page')
 e.playLesson(page)
 await ready(()=>voice)
 assert.equal(e.player.current.text,'page')
 assert.equal(e.player.queue.length,0)
 e.player.click(60)
 e.player.stop(true)
 voice('niko.mp3');await wait(25)
 assert.equal(e.player.bpm,0)
 assert.equal(e.player.current,null)
 assert.ok(!sounds.some(x=>x.file==='niko.mp3'))
 assert.ok(!e.player.queue.length)
})

test('Questions wait in order, the score stays across takes, and a new lesson leaves the previous score in history',async()=>{
 const e=engine(),s=e.s,requests=[],waiting=[]
 e.send=a=>{if(a.type==='state')waiting.push(a.s.waitingForTake)}
 e.info={models:[{id:e.p.model,inputs:['text'],efforts:['medium','ultra']}]}
 e.c.thread=async()=> 'thread'
 e.testTeach=null
 const notation='X:1\nT:Middle C\nM:4/4\nL:1/4\nK:C\nC4 |]'
 e.c.turn=async(thread,text,{schema,effort})=>{
   const input=JSON.parse(text)
   if(effort==='ultra'){
     const building=!!schema.properties.actions
     return {id:building?'score':'offer',text:JSON.stringify({text:'Play middle C.',notation:building?notation:''}),items:[]}
   }
   requests.push(input.request||input.event)
   assert.ok(schema.required.includes('notation'))
   const reply={text:'Middle C.',notation:requests.length===1?notation:'',actions:[],choices:[]}
   return {id:String(requests.length),items:[{type:'userMessage',content:[{type:'text',text}]}],text:JSON.stringify(reply)}
 }
 e.toggleTake()
 for(const question of ['Show middle C','Which hand?','Which finger?'])e.ask(question,[])
 assert.equal(waiting.at(-1),true)
 assert.deepEqual(requests,[])
 e.toggleTake()
 await ready(()=>!e.rendering.size&&!e.busy&&!s.jobs.length)
 assert.equal(waiting.at(-1),false)
 assert.deepEqual(requests,['Show middle C','Which hand?','Which finger?','auto'])
 assert.deepEqual(s.messages.slice(0,6).map(m=>m.user?m.text:m.replyTo),['Show middle C',s.messages[0].id,'Which hand?',s.messages[2].id,'Which finger?',s.messages[4].id])
 assert.ok(!s.messages[1].notation)
 assert.ok(s.messages[1].proposal)
 await e.approveDesign(s.messages[1])
 assert.equal(e.store.read(s.id).messages.at(-1).notation,notation)
 e.toggleTake()
 assert.equal(e.s.id,s.id)
 assert.equal(e.s.messages.length,8)
 assert.equal(e.s.messages.at(-1).notation,notation)
 e.end(true)
 await ready(()=>!e.rendering.size)
 e.start()
 assert.notEqual(e.s.id,s.id)
 assert.equal(e.s.messages.length,0)
 assert.equal(e.store.read(s.id).messages.at(-1).notation,notation)
 e.end(false)
 await ready(()=>!e.rendering.size)
})

test('Stream just the written lesson and chat answer, keeping one place in history until completion',async()=>{
 const e=engine(),s=e.s,events=[],calls=[]
 e.send=a=>events.push(structuredClone(a))
 e.info={models:[{id:e.p.model,inputs:['text']}]}
 e.testTeach=null
 e.c.thread=async()=> 'teacher'
 e.c.turn=async(thread,text)=>{
   const gate=Promise.withResolvers()
   calls.push(gate)
   const reply=await gate.promise
   return {id:reply.id,items:[{type:'userMessage',content:[{type:'text',text}]}],text:JSON.stringify(reply)}
 }
 const start=()=>e.c.emit('event','item/started',{threadId:s.thread,item:{type:'agentMessage'}})
 const send=delta=>e.c.emit('event','item/agentMessage/delta',{threadId:s.thread,delta})
 e.enqueue('manual')
 await ready(()=>calls.length===1)
 start()
 send('{"te');send('xt":"Listen')
 assert.equal(events.at(-1).text,'Listen')
 assert.deepEqual(e.store.read(s.id).messages,[])
 e.ask('Where?',[])
 const answer='Listen to "one".\nSoftly \\ gently 🎹'
 for(const char of ' to \\"one\\".\\nSoftly \\\\ gently \\ud83c\\udfb9","notation":"hidden","profile":"hidden"}')send(char)
 const partials=events.filter(x=>x.type==='reply')
 assert.ok(partials.every(p=>p.id===e.busy.id&&answer.startsWith(p.text)))
 assert.equal(partials.at(-1).text,answer)
 calls[0].resolve({id:'review',text:answer})
 await ready(()=>calls.length===2)
 assert.deepEqual(s.messages.map(m=>m.text),[answer,'Where?'])
 assert.ok(s.messages[0].waiting)
 start()
 send('{"text":"Beat')
 assert.equal(events.at(-1).text,'Beat')
 calls[1].resolve({id:'question',text:'Beat four.'})
 await ready(()=>!e.busy)
 assert.equal(e.draft,null)
 assert.deepEqual(e.store.read(s.id).messages.map(m=>m.text),[answer,'Where?','Beat four.'])
 assert.equal(e.player.current,null)
 e.ask('Again?',[])
 await ready(()=>calls.length===3)
 start()
 send('{"text":"Unfinished')
 e.cancel()
 calls[2].resolve({id:'cancelled',text:'Unfinished'})
 await ready(()=>!e.busy)
 assert.equal(e.draft,null)
 assert.equal(e.store.read(s.id).messages.at(-1).text,'Again?')
})

test('Service reloads resume elapsed time on the native clock only once per restart',()=>{
 const e=engine(),s=e.s
 s.state='paused'
 s.elapsed=590300
 e.store.save(s)
 for(let i=0;i<2;i++){
   const ready={type:'ready',us:744441506744+i*1000000}
   const input=[ready,{type:'pause'},ready,{type:'shutdown'}].map(m=>JSON.stringify(m)).join('\n')+'\n'
   const output=execFileSync(process.execPath,['--disable-warning=ExperimentalWarning','host/main.mjs',e.store.root,'--offline','--resume'],{input,encoding:'utf8'})
   const states=output.trim().split('\n').map(line=>JSON.parse(line)).filter(m=>m.type==='state').map(m=>m.s)
   assert.equal(states[0].state,'active')
   assert.equal(states.at(-1).state,'paused')
   for(const state of [...states,e.store.read(s.id)]){
     assert.equal(state.id,s.id)
     assert.ok(state.elapsed>=s.elapsed&&state.elapsed<s.elapsed+5000)
   }
 }
})

test('Reopening recovers a negative timer from lesson start to last interaction only once',()=>{
 const e=engine(),s=e.s
 s.stamp-=85000
 e.start()
 e.end(false)
 const start=fs.statSync(e.store.file(s.dir,'journal.ndjson')).birthtimeMs
 s.elapsed=-467320302.907
 s.lastInteractionAt=Math.round(start)+590300
 e.store.save(s)
 const opened=new Engine(e.store.root,()=>{},true)
 engines.push(opened)
 assert.equal(opened.s.id,s.id)
 assert.ok(Math.abs(opened.elapsed-590300)<1)
 assert.equal(opened.store.read(s.id).elapsed,opened.elapsed)
 const repaired=opened.elapsed
 opened.s.lastInteractionAt+=60000
 opened.restore()
 assert.equal(opened.elapsed,repaired)
})

test('Playing after sleep keeps the lesson open even when MIDI is hours behind the process clock',()=>{
 const e=engine(),s=e.s
 e.start()
 const native=e.now-70157400000
 e.key({us:native,bytes:[159,60,32]})
 e.tick()
 assert.ok(e.running)
 assert.ok(e.freePlay[0][1]>=0)
 e.key({us:native+13501,bytes:[143,60,0]})
 assert.ok(Math.abs(e.freePlay[1][1]-e.freePlay[0][1]-13.501)<0.001)
 e.syncClock(native+20000)
 e.toggleTake(native+30000)
 e.key({us:native+40000,bytes:[159,60,32]})
 e.tick()
 assert.ok(e.current)
 e.cancelTake()
 e.end(false)
})

test('30 idle minutes end the take and session at the last input, excluding camera and mic activity',async()=>{
 const e=engine(),s=e.s,jobs=[]
 e.testTeach=async(_,s,job)=>{jobs.push(job.kind)}
 e.toggleTake()
 const start=e.current.start,folder=e.store.file(s.dir,'capture')
 const packet=(ms,ext)=>{
   const us=start+ms*1000,name=us+ext
   fs.writeFileSync(path.join(folder,name),Buffer.alloc(16))
   e.frame({us,name})
   return name
 }
 const keep=packet(100,'.pcm')
 e.key({us:start+200000,bytes:[144,60,40]})
 e.key({us:start+500000,bytes:[128,60,0]})
 e.interact(start+2000000)
 packet(1000000,'.jpg')
 packet(1799000,'.pcm')
 e.tick(s.lastInteractionAt+30*60000-1)
 assert.ok(e.current)
 e.tick(s.lastInteractionAt+30*60000)
 assert.equal(s.state,'ended')
 assert.ok(!e.current)
 assert.equal(s.takes[0].duration,2000)
 assert.equal(s.takes[0].finish,start+2000000)
 assert.ok(Math.abs(s.elapsed-2000)<50)
 await ready(()=>!e.rendering.size&&!e.media.pending.size&&!e.busy)
 assert.deepEqual(jobs,['end'])
 assert.equal(s.takes[0].count,1)
 assert.deepEqual(fs.readdirSync(folder),[keep])
 const journal=fs.readFileSync(e.store.file(s.dir,'journal.ndjson'),'utf8').trim().split('\n')
 assert.equal(journal.length,3)
})

test('Only manual boundaries. Raw input reaches keys, notes, MIDI and teacher unchanged',async()=>{
 const e=engine(),keys=[]
 e.send=m=>{if(m.type==='key')keys.push(m.bytes)}
 e.info={models:[{id:e.p.model,inputs:['text']}]}
 const hit=(status,n,source='instrument')=>e.key({bytes:[status,n,61],us:e.now,source})
 e.start()
 hit(159,54);hit(143,54);hit(159,54,'other')
 assert.deepEqual(keys.map(k=>k[1]),[54,54,54])
 assert.equal(e.current,undefined)
 assert.equal(e.s.takes.length,0)
 e.toggleTake()
 for(const k of [51,54,58])hit(159,k)
 for(const k of [51,54,58])hit(143,k)
 e.offset+=8000000;e.tick()
 assert.equal(e.s.takes.length,0)
 e.toggleTake()
 hit(159,54);hit(143,54)
 await ready(()=>!e.rendering.size)
 assert.equal(e.s.takes.length,1)
 const t=e.s.takes[0],rows=JSON.parse(fs.readFileSync(e.store.file(t.dir,'events.json')))
 assert.deepEqual(rows.notes.map(n=>n.key),[51,54,58])
 assert.deepEqual(rows.events.map(n=>n.bytes[1]),[51,54,58,51,54,58])
 assert.ok(fs.readFileSync(e.store.file(t.dir,'performance.mid')).includes(Buffer.from([159,54,61])))
 assert.deepEqual(JSON.parse((await prepare(e,e.s,{kind:'manual',ids:[1]})).text).takes[0].notes.map(n=>n[1]),[51,54,58])
 e.end(false)
})

test('Opening a book and starting a lesson stays silent until a request, which receives the page',async()=>{
 const e=engine(),jobs=[]
 e.testTeach=async(_,s,job)=>{jobs.push(job)}
 e.page({original:'YQ==',crop:'YQ=='})
 e.start()
 e.key({us:e.now,bytes:[159,60,32]})
 e.tick()
 assert.deepEqual(jobs,[])
 assert.deepEqual(e.store.read(e.s.id).messages.map(m=>m.page),[1])
 e.ask('Can you see the page?',[])
 await ready(()=>!e.busy)
 assert.deepEqual(jobs.map(j=>[j.kind,j.pages]),[['question',[1]]])
 e.end(false)
})

test('An identified page needs a web search and the source context and student memory persist',async()=>{
 const e=engine(),s=e.s,asks=[]
 e.info={models:[{id:e.p.model,inputs:['text','image']}]}
 e.c.thread=async config=>{assert.ok(config.research);return 'thread'}
 const sources=[{title:'Faber',url:'https://pianoadventures.com/qr/ff1302/p36/'}]
 const reference='Russian Folk Song, Unit 2, p. 36. Practice and performance audio.'
 const profile='Working on pulse in Adult Piano Adventures Book 1.'
 e.c.turn=async (thread,text,opts)=>{
   asks.push(text)
   const items=[{type:'userMessage',content:[{type:'text',text},...(opts.images||[]).map(path=>({type:'localImage',path}))]}]
   if(asks.length===2)items.push({type:'webSearch',query:'Russian Folk Song Faber'})
   const reply={text:'Check the transition.',actions:[],choices:[],sources,exercise:'Russian Folk Song',reference,profile,observation:'Keep a single beat.'}
   return {id:String(asks.length),items,text:JSON.stringify(reply)}
 }
 s.pages.push({id:1,active:true,file:'book.jpg'})
 await teach(e,s,{kind:'page',ids:[],pages:[1],id:'page'})
 assert.equal(asks.length,2)
 assert.deepEqual(s.pages[0].context,{summary:reference,sources})
 const lesson=await teach(e,s,{kind:'auto',ids:[],pages:[1],id:'take'})
 assert.equal(asks.length,3)
 assert.deepEqual(JSON.parse(asks[2]).pages[0].context,{summary:reference,sources})
 assert.deepEqual(lesson.sources,sources)
 e.switchTo()
 const data=JSON.parse((await prepare(e,e.s,{kind:'auto',ids:[],pages:[]})).text)
 assert.equal(data.student,profile)
 assert.equal(data.earlierLessons.at(-1).note,'Keep a single beat.')
})

test('Only Start lesson requests speech. Starting a take stops it. Replay uses cached speech.',async()=>{
 const e=engine(),calls=[],sounds=[]
 e.p.speak=true
 e.player.send=m=>{if(m.type==='sound')sounds.push(m)}
 e.player.remote=async m=>{calls.push(m.text);return 'cached.mp3'}
 e.testTeach=async(c,s,job)=>({kind:job.kind,ids:job.ids,id:job.id,text:'Listen.',actions:[{op:'say',text:'Listen.'}],choices:[]})
 e.start();play(e)
 await ready(()=>!e.busy&&e.s.messages.length)
 assert.deepEqual(calls,[])
 e.playLesson(e.s.messages[0]);await ready(()=>sounds.length)
 assert.equal(sounds[0].file,'cached.mp3')
 e.toggleTake()
 assert.equal(e.player.current,null)
 e.playLesson(e.s.messages[0])
 assert.equal(calls.length,1)
 e.finish(false)
 await ready(()=>!e.rendering.size)
 e.playLesson(e.s.messages[0]);await ready(()=>sounds.length===2)
 assert.equal(sounds.at(-1).file,'cached.mp3')
 e.end(false)
})

test('Early voice waits for Start lesson, streams whole sentences and continues through the demo once',async()=>{
 const e=engine(),{p,s,c,player}=e
 assert.equal(p.streamVoice,false)
 p.speak=p.streamVoice=true
 const calls=[],sounds=[],response=Promise.withResolvers()
 player.remote=async m=>{calls.push(m.text);return 'fixture.mp3'}
 player.send=m=>{if(m.type==='sound')sounds.push(m)}
 e.testTeach=null
 e.info={models:[{id:p.model,inputs:['text']}]}
 c.thread=async()=> 'lesson'
 c.turn=async(thread,text,{schema})=>{
   assert.equal(schema.required[0],'opening')
   c.emit('event','item/started',{threadId:thread,item:{type:'agentMessage'}})
   return {text:await response.promise,id:'final',items:[{type:'userMessage',content:[{type:'text',text}]}]}
 }
 e.enqueue('manual')
 await ready(()=>e.readText)
 const delta=delta=>c.emit('event','item/agentMessage/delta',{threadId:s.thread,delta})
 const opening=['Count "one" for 1.25 beats.','Then play again.','Listen.']
 const reply={opening,text:'Keep it even.',actions:[{op:'count',args:'{"beats":1,"bpm":90}'},{op:'say',args:'{"text":"Keep it even."}'}]}
 const json=JSON.stringify(reply)
 const first=json.indexOf('","Then')+1,second=json.indexOf('","Listen')+1
 for(const ch of json.slice(0,first-1))delta(ch)
 assert.deepEqual(e.draft.opening,[])
 delta('"')
 assert.deepEqual(e.draft.opening,[opening[0]])
 assert.deepEqual(calls,[])
 e.playLesson(e.draft)
 await ready(()=>sounds.length===1)
 assert.deepEqual(calls,[opening[0]])
 player.current.preparing=false
 delta(json.slice(first,second))
 assert.deepEqual(calls,opening.slice(0,2))
 player.played(sounds[0].token)
 await ready(()=>sounds.length===2)
 const before=player.current.token
 e.playLesson(e.draft,1,5)
 await ready(()=>sounds.length===3)
 assert.equal(player.current.text,opening[1])
 assert.equal(sounds[2].wordOffset,5)
 player.played(before)
 assert.equal(player.current.text,opening[1])
 player.played(sounds[2].token)
 assert.ok(player.live&&!player.current)
 delta(json.slice(second))
 await ready(()=>sounds.length===4)
 assert.equal(player.current.text,'Listen.')
 assert.equal(e.draft.text,opening.join(' ')+'\n\n'+reply.text)
 response.resolve(json)
 await ready(()=>!e.busy)
 assert.equal(s.messages.length,1)
 assert.equal(s.messages[0].waiting,false)
 assert.equal(player.lesson,'final')
 assert.equal(player.live,false)
 assert.deepEqual(player.queue.map(a=>a.op),['count','say'])
 player.played(sounds[3].token)
 assert.equal(player.current.op,'count')
 player.played(sounds[4].token)
 await ready(()=>sounds.length===6)
 assert.equal(player.current.text,'Keep it even.')
 player.played(sounds[5].token)
 assert.equal(player.lesson,null)
 assert.deepEqual(calls,[...opening.slice(0,2),opening[1],'Listen.','Keep it even.'])
})

test('Stop and a new take prevent remaining streamed sentences from resuming playback',async()=>{
 for(const reason of ['stop','take','cancel']){
   const e=engine(),{s,player}=e,finish=Promise.withResolvers()
   e.p.streamVoice=e.p.speak=true
   e.start()
   const calls=[]
   player.remote=async m=>{calls.push(m.text);return 'fixture.mp3'}
   e.testTeach=()=>finish.promise
   s.thread='teacher'
   e.enqueue('manual')
   e.c.emit('event','item/started',{threadId:s.thread,item:{type:'agentMessage'}})
   e.readText('{"opening":["First."')
   e.playLesson(e.draft)
   if(reason==='stop')player.stop(true)
   if(reason==='take')e.toggleTake()
   if(reason==='cancel')e.cancel()
   e.c.emit('event','item/agentMessage/delta',{threadId:s.thread,delta:',"Second."],"text":""}'})
   finish.resolve({id:'ready',text:'First. Second.',actions:['First.','Second.'].map(text=>({op:'say',text}))})
   await ready(()=>!e.busy)
   assert.deepEqual(calls,['First.'])
   assert.equal(player.current,null)
   assert.equal(player.live,false)
   if(reason==='cancel')assert.equal(s.messages.length,0)
   else assert.ok(s.messages[0].waiting)
   e.end(false)
   await ready(()=>!e.rendering?.size)
 }
})

test('Jumping to a word in a finished reply skips earlier examples and preserves later ones',async()=>{
 const e=engine(),{player}=e
 e.p.speak=true
 player.remote=async()=> 'line.mp3'
 const msg={id:'reply',kind:'question',actions:[{op:'say',text:'Start.'},{op:'play',file:'one.wav'},{op:'say',text:'Play one and two.'},{op:'play',file:'two.wav'}]}
 e.playLesson(msg)
 const token=player.current.token
 e.playLesson(msg,2,9)
 player.played(token)
 assert.equal(player.current.text,'Play one and two.')
 assert.equal(player.current.wordOffset,9)
 assert.deepEqual(player.queue.map(a=>a.file),['two.wav'])
 player.stop()
})

test('Clicking repeated words seeks the same MP3 and reads legacy timings just once without submitting speech',async()=>{
 const e=engine(),{p,c,player}=e,sounds=[],tools=[]
 p.speak=true
 const text='Play 🎹 slowly, then play slowly.'
 const msg={id:'lesson',actions:[{op:'say',text}]}
 const key=createHash('sha256').update(JSON.stringify([p.remote,p.elevenModel,text])).digest('hex')
 const file='voice/'+key+'.mp3',path=e.store.file(file)
 fs.writeFileSync(path,'cached')
 fs.writeFileSync(path+'.request',JSON.stringify({flow_id:'flow',session_ids:['existing']}))
 player.send=m=>{if(m.type==='sound')sounds.push(m)}
 e.voiceThread=Promise.resolve('voice')
 c.voiceServer={name:'elevenlabs',tools:{creative_get_flow_run_status:{},creative_generate_speech:{}}}
 c.call=async(_,{tool,arguments:args})=>{
   tools.push(tool)
   assert.deepEqual(args.session_ids,['existing'])
   const words=['Play','🎹','slowly,','then','play','slowly.'].map((text,i)=>({text,start:i*.5}))
   return {structuredContent:{generation_links:[{kind:'audio',generation_id:'clip'}],media:[{generation_id:'clip',words}]}}
 }
 e.playLesson(msg)
 await ready(()=>sounds.length===1)
 for(const offset of [text.lastIndexOf('slowly'),text.indexOf('slowly'),0]){
   const count=sounds.length
   e.playLesson(msg,0,offset)
   await ready(()=>sounds.length>count)
   assert.equal(sounds.at(-1).file,file)
   assert.equal(sounds.at(-1).wordOffset,offset)
 }
 const times=JSON.parse(fs.readFileSync(path+'.times.json'))
 assert.equal(times[text.lastIndexOf('slowly')],2.5)
 assert.equal(times[text.indexOf('slowly')],1)
 assert.deepEqual(tools,['creative_get_flow_run_status'])
 assert.deepEqual(e.s.cost,{})
 player.stop()
})

test('Clicking a word before a streamed line finishes keeps the whole line for playback',async()=>{
 const e=engine(),{player}=e,sounds=[]
 e.p.streamVoice=e.p.speak=true
 e.busy={kind:'auto'}
 e.draft={id:'live',opening:['Start here.']}
 player.remote=async()=> 'fixture.mp3'
 player.send=m=>{if(m.type==='sound')sounds.push(m)}
 e.playLesson(e.draft)
 await ready(()=>sounds.length===1)
 e.playLesson(e.draft,1,5)
 player.append([{op:'say',text:'Then try again.'}])
 await ready(()=>sounds.length===2)
 assert.equal(player.current.text,'Then try again.')
 assert.equal(sounds[1].wordOffset,5)
 player.stop()
})

test('A click during prefetch shares the pending clip and later clicks seek in the active player',async()=>{
 const e=engine(),{player}=e,submitted=[],sent=[],pending=Promise.withResolvers()
 e.p.speak=true
 const msg={id:'prefetch',actions:[{op:'say',text:'First.'},{op:'say',text:'Now play again.'},{op:'count',beats:1,bpm:80}]}
 player.remote=async m=>{
   submitted.push(m.text)
   return m.text==='First.'?'first.mp3':pending.promise
 }
 player.send=m=>sent.push(m)
 e.playLesson(msg)
 await ready(()=>submitted.length===2)
 e.playLesson(msg,1,4)
 e.playLesson(msg,1,9)
 pending.resolve('next.mp3')
 await ready(()=>sent.some(m=>m.file==='next.mp3'))
 const clip=sent.at(-1)
 assert.equal(clip.wordOffset,9)
 player.current.preparing=false
 player.current.seekable=true
 e.playLesson(msg,1,4)
 assert.deepEqual(sent.at(-1),{type:'seekSpeech',token:clip.token,wordOffset:4})
 assert.deepEqual(submitted,['First.','Now play again.'])
 assert.equal(sent.filter(m=>m.type==='sound').length,2)
 player.played(clip.token)
 assert.equal(player.current.op,'count')
 player.stop()
})

test('Native take clicks share the MIDI clock even if the process clock is seconds behind',async()=>{
 const e=engine()
 e.info={models:[{id:e.p.model,inputs:['text']}]}
 const start=e.now+3500000
 e.toggleTake(start)
 e.key({us:start+150000,bytes:[144,60,68]})
 e.key({us:start+350000,bytes:[128,60,68]})
 e.toggleTake(start+1300000)
 await ready(()=>!e.rendering.size)
 const t=e.s.takes[0]
 assert.equal(t.first,150)
 assert.equal(t.duration,1300)
 const data=await prepare(e,e.s,{kind:'auto',ids:[1],pages:[]})
 assert.equal(JSON.parse(data.text).takes[0].notes[0][0],150)
 const wave=fs.readFileSync(e.store.file(t.dir,t.sound))
 assert.ok(wave.subarray(44).some(byte=>byte!==0))
 e.end(false)
})

test('Closing a session saves a summary and carries the refreshed student profile to the next lesson silently',async()=>{
 const e=engine(),sounds=[]
 const summary='The last note crept forward. Try the first phrase with an even pulse.'
 const profile='Adult beginner working on the length of the final beat.'
 e.p.speak=true
 e.player.play=()=>sounds.push(true)
 e.info={models:[{id:e.p.model,inputs:['text']}]}
 e.c.thread=async()=> 'thread'
 e.c.turn=async (thread,text)=>{
   const input=JSON.parse(text)
   assert.equal(input.event,'end')
   assert.equal(input.takes.length,1)
   assert.equal(input.recent.length,12)
   return {id:'recap',items:[{type:'userMessage',content:[{type:'text',text}]}],text:JSON.stringify({text:summary,profile,observation:'One attempt',evidence:[],choices:[],actions:[]})}
 }
 e.start();play(e)
 await ready(()=>!e.rendering.size&&!e.busy)
 for(let i=0;i<12;i++)e.s.observations.push({note:String(i)})
 e.testTeach=null
 e.end(true,true)
 await ready(()=>!e.busy)
 assert.equal(e.s.state,'ended')
 assert.equal(e.s.messages.at(-1).text,summary)
 assert.equal(fs.readFileSync(e.store.file(e.s.dir,'summary.md'),'utf8'),summary)
 assert.equal(e.store.biography(),profile)
 assert.deepEqual(sounds,[])
 e.switchTo()
 const context=JSON.parse((await prepare(e,e.s,{kind:'auto',ids:[],pages:[]})).text)
 assert.equal(context.prior,summary);assert.equal(context.student,profile)
})

test('A no-video rerun moves text and the score out of a camera thread only once',async()=>{
 const e=engine(),{s,p,c}=e
 e.info={models:[{id:p.model,inputs:['text','image','audio']}]}
 s.model=p.model;s.thread='movie-thread';s.sent=[1];s.takes=[{id:1,video:true}]
 s.pages=[{id:1,file:'score.jpg',active:true,context:{sources:[{title:'Score'}]}}]
 e.attached.add(s.id)
 s.messages=[{user:true,text:'Compare my beat.'},{text:'Here is the phrase.',ids:[1]}]
 const threads=[],requests=[]
 c.thread=async opts=>{threads.push(opts.id);return 'text-thread'}
 c.turn=async (thread,text,opt)=>{
   assert.equal(thread,'text-thread')
   requests.push([JSON.parse(text),opt])
   return {id:'fresh',items:[{type:'userMessage',content:[{type:'text',text}]}],text:JSON.stringify({opening:['Try it evenly.'],text:'',actions:[]})}
 }
 e.testTeach=null
 for(let i=0;i<2;i++){e.enqueue('manual','Review my playing.',[1]);await ready(()=>!e.busy)}
 assert.deepEqual(threads,[null])
 assert.deepEqual(requests[0][0].history.map(m=>m.text),['Compare my beat.','Here is the phrase.'])
 assert.equal(requests[0][1].images.length,1)
 assert.equal(requests[1][0].history,undefined)
 assert.equal(requests[0][1].video,false)
 assert.equal(s.messages.length,4)
})

test('Playback compares original and corrected MIDI in excerpt time, keeping the original speech index',()=>{
 const {store}=engine()
 const source=notes().map(n=>({...n,ms:n.ms+500,end:n.end+500,release:n.release+500}))
 const corrected=edit(source,500,1850,'ms',[0,650,1300])
 fs.writeFileSync(store.file('events.json'),JSON.stringify({notes:source,events:noteEvents(source)}))
 fs.writeFileSync(store.file('edit.json'),JSON.stringify({notes:corrected}))
 const actions=[{op:'say',text:'Yours.'},{op:'play',file:'piano.wav',take:13,from:500,to:1850},{op:'pause',ms:120},{op:'example',origin:13,field:'ms',file:'example.wav',range:[500,1850],from:0,duration:1900},{op:'say',text:'Now repeat.'}]
 const played=playable(store,actions.slice(1),1)
 const {rows,active}=played[0].passage
 assert.equal(active,0)
 assert.deepEqual(rows.map(r=>r.bars.map(n=>n[0])),[[0,500,1000],[0,650,1300]])
 assert.deepEqual(played[2].passage.rows,rows)
 assert.equal(played[2].passage.active,1)
 assert.equal(played[3].speechIndex,4)
 assert.equal(playable(store,[actions[3]],3,actions)[0].passage.rows.length,2)
})

test('A timed lesson keeps its comparison, exercise and native key clock with the reviewed take',async()=>{
 const e=engine(),{s,c,store,p}=e
 const keys=[]
 e.send=a=>{if(a.type==='key')keys.push(a)}
 e.info={models:[{id:p.model,inputs:['text','audio'],efforts:['medium','ultra']}]}
 e.start()
 const at=e.now
 e.begin(at)
 for(const [ms,k] of [[100,57],[110,64],[620,62],[930,62],[1400,60],[1800,60]]){
   e.key({us:at+ms*1000,bytes:[159,k,65]})
 }
 for(const k of [57,64,62,60])e.key({us:at+1910000,bytes:[143,k,0]})
 e.finish(false,at+2150000)
 await ready(()=>!e.rendering.size)
 assert.deepEqual(keys[3],{type:'key',us:at+930000,bytes:[159,62,65]})
 const range={take:1,from:50,to:2100}
 const practice={groups:[2,1,1,1,1],start:1,count:4,focus:2,tolerance:50,pulse:500}
 const values=[50,60,570,1070,1570,2070]
 c.thread=async()=> 'practice'
 c.turn=async(id,text,opts)=>{
   if(!opts.schema.properties.actions)return {id:'plan',text:JSON.stringify({text:'Practice the repeated D in context.'}),items:[]}
   if(opts.effort==='medium')assert.ok(JSON.parse(text).host.includes('practice'))
   const actions=[{op:'play',args:JSON.stringify(range)},{op:'time',args:JSON.stringify({...range,values,practice})}]
   return {id:opts.effort+'-timing',text:JSON.stringify({opening:['Listen for the second D.'],text:'One note per click.',actions}),items:[{type:'userMessage',content:[{type:'text',text}]}]}
 }
 e.testTeach=null;p.streamVoice=true;p.speak=true
 e.enqueue('manual','Review my playing.',[1])
 await ready(()=>!e.busy)
 const review=s.messages.at(-1)
 assert.ok(review.proposal)
 assert.equal(review.practice,undefined)
 assert.ok(review.actions.some(a=>a.op==='example'))
 await e.approveDesign(review)
 const m=store.read(s.id).messages.at(-1)
 const {play:original,target,rows}=m.practice
 assert.equal(m.actions[original].op,'play')
 assert.equal(m.actions[target].field,'ms')
 assert.deepEqual(rows[0].bars.map(n=>n[0]),[50,60,570,880,1350,1750])
 assert.deepEqual(rows[1].bars.map(n=>n[0]),values)
 assert.equal(m.practice.take,1)
 assert.equal(m.practice.tolerance,50)
 for(const i of [original,target]){
   const {passage}=playable(store,[m.actions[i]],i,m.actions)[0]
   assert.equal(passage.practiceId,m.id)
   assert.equal(passage.active,i===target?1:0)
 }
})

test('Correcting the middle of a connected melody preserves both release gaps across the bass',()=>{
 const notes=[[19655,67,19829],[19845,71,20244],[20262,50,20854],[20263,74,20594]]
   .map(([ms,key,release])=>({ms,key,v:65,release,end:release}))
 const values=[755,1059,1362,1363]
 const fixed=edit(notes,18900,20940,'ms',values,[0,1,3])
 assert.deepEqual(fixed.map(n=>n.ms),values)
 assert.deepEqual(fixed.map(n=>n.release),[1043,1344,1954,1694])
 assert.deepEqual(fixed.map(n=>n.end),fixed.map(n=>n.release))
 assert.deepEqual(notes.map(n=>n.release),[19829,20244,20854,20594])
})

test('Two pedal-off examples follow key releases in audio, keyboard and external MIDI',async()=>{
 const source=root+'/pedalled'
 fs.mkdirSync(source)
 const notes=[[13578,14817,16430],[19189,21946,22037]].map(([ms,release,end])=>({ms,key:79,v:78,c:0,release,end}))
 fs.writeFileSync(source+'/events.json',JSON.stringify({notes}))
 const store={file:f=>f,p:{destination:true}}
 for(const [i,from] of [13500,19110].entries()){
   const dir=source+'/'+i,to=from+3480
   const {duration}=await media.run('example',{source,dir,field:'dry',from,to})
   const file=dir+'/example.wav'
   const [a]=playable(store,[{op:'example',field:'dry',file,duration,range:[from,to]}])
   const end=notes[i].release-from
   assert.equal(a.events[1].ms,end)
   assert.deepEqual(a.passage.rows[0].bars,[[notes[i].ms-from,79,78,end]])
   const wave=fs.readFileSync(file)
   assert.equal(wave.readUInt32LE(40),96*(end+440))
 }
 assert.deepEqual(JSON.parse(fs.readFileSync(source+'/events.json')).notes,notes)
})


function earlyC(){
 const original=[[53,45],[54,76],[451,72],[694,52],[907,69],[1332,74],[1338,43]]
 const corrected=structuredClone(original)
 corrected[2][0]=480
 return {groups:[2,1,1,1,2],start:1,count:3,focus:2,line:[1,2,4],pulse:639,tolerance:21,
   rows:[original,corrected].map(bars=>({bars,duration:1690}))}
}
const attacks=row=>row.bars.map(([ms,key])=>({ms,key}))

test('C1 grades the actual edited C against high E even when the suggested focus is the bass',()=>{
 const lesson=earlyC(),plan=practicePlan(lesson)
 assert.equal(plan.focus,1)
 assert.equal(plan.delta,-29)
 const [old,fixed]=lesson.rows.map(attacks)
 const isolate=row=>plan.drill.flat().map(i=>row[i])
 assert.deepEqual(isolate(fixed).map(a=>a.key),[76,72,69])
 assert.equal(plan.check(isolate(old)).error,-29)
 assert.equal(plan.check(isolate(old)).ok,false)
 assert.equal(plan.check(isolate(fixed)).ok,true)
 assert.equal(plan.check(old,true).ok,false)
 old[3].ms=686
 const compensated=plan.check(old,true)
 assert.equal(compensated.error,-29)
 assert.equal(compensated.ok,false)
 assert.equal(plan.check(fixed,true).ok,true)
 assert.equal(plan.check(fixed.slice(1),true).complete,false)
 const reversed=structuredClone(fixed)
 reversed[0].ms+=4
 ;[reversed[0],reversed[1]]=[reversed[1],reversed[0]]
 assert.equal(plan.check(reversed,true).ok,true)
 reversed[1].ms+=93
 assert.equal(plan.check(reversed,true).ok,false)
 const wrong=structuredClone(fixed)
 wrong[3].key=53
 assert.equal(plan.check(wrong,true).pitchError.key,3)
 assert.equal(plan.check(wrong,true).ok,false)
 delete lesson.line
 const saved=practicePlan(lesson)
 assert.equal(saved.focus,1)
 assert.ok(saved.drill[0].includes(1))
 assert.equal(saved.check(old,true).ok,false)
})

test('The normal take from an exercise keeps the original timing target when the whole phrase returns',async()=>{
 const e=engine(),{s,p}=e
 e.info={models:[{id:p.model,inputs:['text']}]}
 const practice=earlyC()
 s.messages.push({id:'c',kind:'manual',text:'Early C',practice})
 e.start()
 for(const [i,row] of practice.rows.entries()){
   const at=e.now
   e.toggleTake(at,'c')
   for(const [ms,k] of row.bars)e.key({us:at+ms*1000,bytes:[144,k,68]})
   e.finish(false,at+1800000)
   await ready(()=>!e.rendering.size)
   const packet=await prepare(e,s,{id:'follow',kind:'auto',ids:[i+1]})
   const {phraseCheck}=JSON.parse(packet.text).takes[0]
   assert.equal(phraseCheck.newErrorMs,i===0?-29:0)
   assert.equal(phraseCheck.phrasePassed,i===1)
   assert.equal(phraseCheck.previousLesson,'Early C')
 }
})
test('Re-run sends only the chosen review context and uses the selected model once',async()=>{
 const e=engine(),{s,c,p}=e
 e.start()
 const at=e.now
 e.begin(at)
 e.key({us:at+2000,bytes:[144,76,70]})
 e.finish(false,at+800000)
 await ready(()=>!e.rendering.size)
 s.thread='normal'
 s.model=p.model
 s.drill='New piece'
 const msg={kind:'auto',id:'original',text:'Check C',ids:[1],subject:{drill:'Two hands',title:'First study',pages:[],notation:'Original score'}}
 s.messages.push(msg)
 e.info={models:[{id:'another',inputs:['text']},{id:p.model,inputs:['text']}]}
 c.thread=async opts=>{assert.equal(opts.model,'another');assert.equal(opts.effort,'ultra');assert.equal(opts.id,null);return 'alternate'}
 c.turn=async(id,str,opts)=>{
   const data=JSON.parse(str)
   assert.equal(id,'alternate')
   assert.equal(opts.effort,'ultra')
   assert.equal(data.score,'Original score')
   assert.equal(data.previousReview,'Check C')
   assert.equal(data.exercise,'First study')
   assert.equal(data.activeDrill,'Two hands')
   assert.deepEqual(data.takes.map(t=>t.take),[1])
   return {id:'new',text:JSON.stringify({text:'A new drill',drill:'replace',notation:'replace',profile:'replace',actions:[]}),items:[]}
 }
 e.testTeach=null
 e.rerun(msg,'another','ultra')
 await ready(()=>!e.busy)
 assert.equal(s.thread,'normal')
 assert.equal(s.model,p.model)
 assert.equal(p.effort,'medium')
 assert.equal(s.drill,'New piece')
 assert.equal(s.messages[0],msg)
 assert.equal(s.messages[1].rerunOf,'original')
 assert.equal(s.messages[1].notation,'')
 assert.equal(s.messages[1].effort,'ultra')
 assert.equal(s.messages[1].model,'another')
})

test('History groups a resumed lesson by local practice day and labels untitled sessions from the summary',()=>{
 const e=engine(),s=e.s
 const at=(day,hour)=>new Date(2026,11,day,hour).getTime()
 s.title='Book'
 s.takes=[{id:1,title:'First piece',closed:at(1,23)},{id:2,title:'Next piece',closed:at(2,0)},{id:3,title:'Next piece',closed:at(2,1)}]
 e.store.save(s)
 const other=e.store.create()
 other.stamp=at(3,10)
 other.messages=[{user:true,text:'Help'},{kind:'end',text:'Even notes'}]
 e.store.save(other)
 assert.deepEqual(e.store.history().map(x=>[x.title,x.stamp,x.count,x.take]),[
  ['Even notes',at(3,10),0,null],['Next piece',at(2,0),2,2],['First piece',at(1,23),1,1]
 ])
})

test('Changing the book photo leaves earlier takes linked to their original page',async()=>{
 const e=engine()
 const page=title=>e.page({original:'YQ==',crop:'YQ==',title})
 page('First');await ready(()=>!e.busy)
 e.start();play(e);await ready(()=>!e.busy&&e.s.takes[0].ready)
 page('Second');await ready(()=>!e.busy)
 assert.deepEqual(e.s.takes[0].pages,[1])
 assert.deepEqual(e.s.pages.filter(p=>p.active).map(p=>p.id),[2])
 e.begin(e.now)
 assert.deepEqual(e.current.pages,[2])
 e.end(false)
 await ready(()=>e.s.takes[1].ready)
})

test('Startup closes previous days, preserves the book in History and starts with no prior lesson on screen',()=>{
 const e=engine()
 const old=e.s,other=e.store.create()
 old.stamp=other.stamp=Date.now()-3*86400000
 other.state='paused';other.messages.push({text:'Earlier practice'})
 e.store.save(other)
 old.state='ended';old.pages.push({id:1,active:true,title:'Old page'})
 e.store.save(old)
 const opened=new Engine(e.store.root,()=>{},true);engines.push(opened)
 assert.equal(opened.store.read(other.id).state,'ended')
 assert.equal(opened.s.state,'idle')
 assert.deepEqual(opened.s.pages,[])
 assert.equal(opened.store.history().length,2)
 opened.switchTo(old.id)
 assert.equal(opened.s.pages[0].title,'Old page')
 opened.start()
 assert.equal(opened.running,true)
 assert.notEqual(opened.s.id,old.id)
 assert.deepEqual(opened.s.pages,[])
 opened.end(false)
})

test('A lesson left open over a sleeping night closes and clears the screen while its chat stays saved',async()=>{
 const e=engine(),s=e.s
 e.start();s.messages.push({text:'Yesterday'})
 const tomorrow=Date.now()+86400000
 e.tick(tomorrow)
 await ready(()=>!e.busy)
 e.tick(tomorrow)
 assert.equal(e.store.read(s.id).state,'ended')
 assert.equal(e.store.read(s.id).messages[0].text,'Yesterday')
 assert.equal(e.s.state,'idle')
 assert.deepEqual(e.s.messages,[])
})

test('All ungraded MIDI stays with its lesson across takes and restarts, separate from the take journal',async()=>{
 const e=engine(),s=e.s,packets=[]
 e.info={models:[{id:e.p.model,inputs:['text','audio']}]}
 e.c.thread=async()=> 'lesson-thread'
 e.testTeach=null
 e.c.turn=async(thread,text,{audio})=>{
   packets.push(JSON.parse(text))
   const content=[{type:'text',text},...audio.map(path=>({type:'localAudio',path}))]
   return {id:'m'+packets.length,text:JSON.stringify({text:'OK',actions:[]}),items:[{type:'userMessage',content}]}
 }
 e.start()
 const now=e.now
 e.key({us:now-95000000,bytes:[144,55,67]})
 e.key({us:now-1500000,bytes:[144,64,73]})
 e.key({us:now-1300000,bytes:[176,64,127]})
 e.key({us:now-1250000,bytes:[128,64,5]})
 e.key({us:now-900000,bytes:[176,64,0]})
 e.tick()
 assert.equal(s.takes.length,0)
 assert.equal(s.messages.length,0)
 assert.equal(s.jobs.length,0)
 assert.equal(fs.statSync(e.store.file(s.dir,'journal.ndjson')).size,0)
 assert.equal(fs.readFileSync(e.freeFile,'utf8').trim().split('\n').length,5)
 e.connecting=true
 e.ask('What did I play?',[])
 assert.equal(e.store.read(s.id).jobs[0].freePlayEnd,5)
 e.key({us:now,bytes:[144,67,76]})
 e.ask('',[],{id:'q',file:'spoken.wav'})
 e.connecting=false;e.pump()
 await ready(()=>packets.length===2&&!e.busy)
 assert.deepEqual(packets[0].freePlay.events.map(row=>row.slice(2)),[[144,55,67],[144,64,73],[176,64,127],[128,64,5],[176,64,0]])
 assert.deepEqual(packets[1].freePlay.events.map(row=>row.slice(2)),[[144,67,76]])
 assert.equal(packets[1].question.audio,1)
 assert.deepEqual(packets[0].takes,[])
 e.key({us:e.now,bytes:[128,67,0]})
 play(e)
 await ready(()=>!e.rendering.size&&!e.busy&&packets.length===3)
 assert.equal(packets[2].freePlay.through,7)
 assert.deepEqual(packets[2].freePlay.events[0].slice(2),[128,67,0])
 assert.deepEqual(packets[2].takes[0].notes.map(n=>n[1]),[60])
 e.key({us:e.now,bytes:[144,74,60]})
 e.end(true,true)
 await ready(()=>!e.busy&&packets.length===4)
 assert.equal(packets[3].freePlay.events[0][0],1)
 assert.equal(packets[3].freePlay.through,8)
 const reopened=new Engine(e.store.root,()=>{},true);engines.push(reopened)
 assert.deepEqual(reopened.freePlay,[])
 reopened.switchTo(s.id)
 assert.deepEqual(reopened.freePlay,e.freePlay)
 reopened.info=e.info
 const fresh=await prepare(reopened,{...reopened.s,thread:'another'},{kind:'question',ids:[]})
 assert.deepEqual(JSON.parse(fresh.text).freePlay.events,e.freePlay)
 reopened.c.emit('event','thread/compacted',{threadId:s.thread})
 assert.equal(reopened.s.sentFreePlay,undefined)
})
test('Tempo suggestions preset the main metronome while other widgets stay inline, without starting playback',async()=>{
 const e=engine(),events=[]
 e.info={models:[{id:e.p.model,inputs:['text']}]}
 e.c.thread=async()=>'chat'
 e.testTeach=null
 e.player.send=x=>events.push(x)
 e.c.turn=async(id,text,{schema})=>{
   const widgets=[{op:'metronome',bpm:72,accent:3},{op:'widget',title:'Key',html:'<output></output>'}]
   const actions=widgets.map(({op,...args})=>({op,args:JSON.stringify(args)}))
   return {id:'reply',text:JSON.stringify({text:'Try this.',actions}),items:[{type:'userMessage',content:[{type:'text',text}]}]}
 }
 e.ask('Metronome and a key display, please.',[])
 await ready(()=>!e.busy)
 const reply=e.store.read(e.s.id).messages.at(-1)
 assert.deepEqual(reply.metronome,{bpm:72,accent:3})
 assert.deepEqual(reply.widgets,[{op:'widget',title:'Key',html:'<output></output>'}])
 assert.equal(e.store.get('widgets'),null)
 e.playLesson(reply)
 assert.ok(!events.some(a=>a.type==='sound'))
 e.player.click(reply.metronome.bpm,reply.metronome.accent,reply.id)
 assert.equal(e.player.clickSource,reply.id)
 assert.equal(e.player.bpm,72)
 assert.equal(events.at(-1).loop,true)
 e.player.click(0)
 assert.equal(events.at(-1).type,'stopClick')
 assert.equal(e.player.bpm,0)
})

import liveScore from '../ui/live-score.js'
function openingSteps(){
 return [[57,60,64],[57,60,64],[57,60,64],[57,60,64],[62],[62],[60],[60],[59],[57]].map((keys,i)=>({
  measure:i<4?1:i<8?2:3,beat:i<9?i:10,position:i<8?1+i%4:i===8?1:3,keys,holds:keys.map(()=>i<8?1:2)
 }))
}
function openingAttempt(grader,beat,rush=false,short=false){
 let t=0
 for(const [i,step] of openingSteps().entries()){
   const gap=beat*(i<8?1:2)*(rush&&i>=4?.5:1)
   for(const k of [...step.keys].reverse())grader.midi(k,t,true)
   for(const k of step.keys)grader.midi(k,t+gap*(short&&i===9?.5:.95),false)
   t+=gap
 }
 return grader.state
}
test('Score auto-starts on either hand, uses the four chords as pulse, and rearms after a miss or a pass',()=>{
 const g=liveScore(openingSteps())
 assert.equal(g.midi(88,0,true),undefined)
 assert.equal(g.state.status,'ready')
 assert.equal(g.reference,4)
 for(const beat of [600,740,900]){
   const delayed=openingAttempt(g,beat,true)
   assert.equal(delayed.status,'miss')
   assert.equal(delayed.beatMs,beat)
   assert.equal(delayed.errors[0].index,5)
   assert.equal(delayed.errors[0].delta,-beat/2)
   assert.equal(openingAttempt(g,beat).status,'pass')
 }
 const last=openingAttempt(g,600,false,true)
 assert.equal(last.status,'miss')
 assert.equal(last.errors[0].index,9)
 assert.equal(openingAttempt(g,600).status,'pass')
 const fixed=liveScore(openingSteps(),{bpm:100})
 assert.equal(openingAttempt(fixed,900).status,'miss')
 assert.equal(openingAttempt(fixed,600).status,'pass')
})
test('Teacher can open a saved range and gets the local grade on the next question without making a take',async()=>{
 const e=engine(),s=e.s,packets=[]
 e.info={models:[{id:e.p.model,inputs:['text'],efforts:['medium','ultra']}]}
 e.hardware.input='keyboard'
 e.c.thread=async()=> 'lesson'
 e.testTeach=null
 const notation='X:1\nT:Exercise\nM:4/4\nL:1/4\nK:C\nCDEF | GABc | cBAG | FEDC |]'
 s.messages.push({id:'prior',kind:'question',notation,text:'Score',actions:[]})
 s.messages.push({id:'saved',kind:'auto',practice:earlyC(),text:'Practice',actions:[]})
 e.c.turn=async(thread,text,{schema})=>{
   if(!schema.properties.actions)return {id:'plan',text:JSON.stringify({text:'Play the first three measures.'}),items:[]}
   if(JSON.parse(text).studio?.notation)return {id:'approved',text:JSON.stringify({text:'Ready',actions:[{op:'exercise',args:JSON.stringify({source:'current',from:1,to:3,reference:4,tolerance:.15})}]}),items:[]}
   assert.ok(schema.properties.actions.items.properties.op.enum.includes('exercise'))
   packets.push(JSON.parse(text))
   const args=packets.length===1?{source:'prior',from:1,to:3,reference:4,tolerance:.15}:{review:'saved',mode:'whole'}
   const response={text:'Ready',actions:[{op:'exercise',args:JSON.stringify(args)}]}
   return {id:'reply'+packets.length,text:JSON.stringify(response),items:[{type:'userMessage',content:[{type:'text',text}]}]}
 }
 e.ask('Isolate the opening',[])
 await ready(()=>!e.busy)
 assert.equal(s.messages.at(-1).proposal.scoreId,'prior')
 await e.approveDesign(s.messages.at(-1))
 assert.equal(s.messages.at(-1).notation,notation)
 assert.equal(s.messages.at(-1).exercisePlan.to,3)
 e.scoreEvent({type:'scoreReady',id:'approved',steps:openingSteps(),reference:4,tolerance:.15})
 e.scoreEvent({type:'scoreVisible',id:'approved',visible:true})
 const {status,text,index,beatMs,errors,attacks}=openingAttempt(liveScore(openingSteps()),600,true)
 e.scoreEvent({type:'scoreProgress',id:'approved',index,status,beatMs,text,result:{errors,attacks}})
 e.ask('Check this, then open the whole phrase from my previous drill',[])
 await ready(()=>!e.busy)
 const {studio}=packets[1]
 assert.equal(studio.active.visible,true)
 assert.equal(studio.active.beatMs,600)
 assert.equal(studio.midiConnected,true)
 assert.equal(studio.results[0].errors[0].delta,-300)
 assert.deepEqual(s.messages.at(-1).openPractice,{id:'saved',mode:'whole'})
 assert.equal(s.takes.length,0)
})
test('Saved review drills and the full phrase grade the same correction when tempo changes',()=>{
 const ex=earlyC(),p=practicePlan(ex)
 for(const factor of [.7,1.6]){
   const [old,fixed]=ex.rows.map(r=>attacks(r).map(n=>({...n,ms:n.ms*factor})))
   for(const [row,ok] of [[old,false],[fixed,true]]){
     assert.equal(p.check(row,true).ok,ok)
     assert.equal(p.check(p.drill.flat().map(i=>row[i])).ok,ok)
   }
 }
})

test('The score shows the graded milliseconds, restores them, and clears them on retry',()=>{
 const steps=openingSteps()
 const g=liveScore(steps)
 let now=0
 for(const [i,n] of steps.entries()){
   const dt=[1190,1186,1181,1199,653,1210,1165,1183,2378,2362][i]
   for(const k of n.keys)g.midi(k,now,true)
   if(i===1)assert.deepEqual(g.interval(1),{actual:1190,target:null,delta:undefined,miss:false})
   if(i===3)assert.equal(g.interval(1).delta,4)
   if(i===5)assert.deepEqual(g.interval(i),{actual:653,target:1186,delta:-533,miss:true})
   for(const k of n.keys)g.midi(k,now+dt*.95,false)
   now+=dt
 }
 const restored=liveScore(steps,{},JSON.parse(JSON.stringify(g.state)))
 assert.equal(restored.state.status,'miss')
 assert.equal(restored.interval(5).delta,-533)
 assert.equal(restored.interval(9).target,2372)
 restored.midi(60,now,true)
 assert.equal(restored.interval(5).actual,undefined)
 assert.equal(restored.state.status,'playing')
})
test('Custom work waits for approval, runs separately and leaves later simple edits fast',async()=>{
 const e=engine(),s=e.s,requests=[],events=[]
 e.send=m=>events.push(m)
 e.info={models:[{id:e.p.model,inputs:['text','image'],efforts:['medium','ultra']}]}
 s.pages.push({id:1,file:'original.jpg',active:true})
 s.model=e.p.model;s.thread='lesson';s.sent=[1]
 e.project={root:'/test-project',snapshot:()=>({}),publish:async()=>undefined}
 e.c.thread=async({cwd,effort})=>cwd===e.store.file('work')?'plan-thread':effort==='ultra'?'design-thread':'lesson'
 e.testTeach=null
 const notation='X:1\nT:Test\nM:4/4\nL:1/4\nK:C\nCDEF|GABc|]'
 const html='<output></output><script>window.renderExercise=d=>document.querySelector("output").textContent=d.state.status</script>'
 const act=(op,args)=>({op,args:JSON.stringify(args)})
 const replies=[
   {text:'',actions:[act('design',{goal:'Animate my pulse.'})]},
   {text:'Follow the moving pulse.'},
   {text:'Play the opening.',notation,actions:[act('exercise',{html,reference:4,from:1,to:2,tolerance:.12})]},
   {text:'Timing on.',actions:[act('exercise',{source:'current',timing:true})]},
   {text:'Use my tempo.',actions:[act('exercise',{source:'current',html:'',bpm:null})]}
 ]
 e.c.turn=async(id,text,opts)=>{
   requests.push({id,text,...opts})
   return {id:'msg'+requests.length,text:JSON.stringify(replies.shift()),items:[{type:'userMessage',content:[{type:'text',text}]}]}
 }
 e.ask('Make a new pulse animation.',[])
 await ready(()=>!e.busy)
 assert.equal(requests.length,2)
 const offer=s.messages.at(-1)
 assert.equal(offer.proposal.context,'Animate my pulse.')
 assert.equal(offer.text,'Follow the moving pulse.')
 s.pages[0].active=false
 s.pages.push({id:2,file:'next.jpg',active:true})
 await e.approveDesign(offer)
 assert.deepEqual(requests.map(r=>[r.id,r.effort,r.edit]),[['lesson','medium',false],['plan-thread','ultra',false],['design-thread','ultra',false]])
 assert.deepEqual(requests.map(r=>r.images),[[],[e.store.file('original.jpg')],[e.store.file('original.jpg')]])
 assert.equal(s.thread,'lesson')
 assert.equal(offer.proposal,undefined)
 assert.equal(s.messages.length,3)
 assert.equal(s.messages.at(-1).exercisePlan.html,html)
 assert.equal(s.messages.at(-1).effort,'ultra')
 assert.equal(e.p.effort,'medium')
 e.scoreEvent({id:'msg3',type:'scoreReady',steps:openingSteps(),custom:true})
 e.scoreEvent({id:'msg3',type:'scoreDesign',saved:{tries:3},result:{gap:653}})
 assert.equal(e.store.read(s.id).messages.at(-1).exerciseState.tries,3)
 e.ask('Show milliseconds',[])
 await ready(()=>!e.busy)
 const context=JSON.parse(requests[3].text).studio
 assert.equal(context.results[0].result.gap,653)
 assert.equal(context.scores[0].saved.tries,3)
 assert.equal(requests.length,4)
 assert.equal(s.messages.at(-1).exercisePlan.timing,true)
 assert.equal(s.messages.at(-1).exercisePlan.html,html)
 assert.equal(s.messages.at(-1).exercisePlan.to,2)
 e.ask('Switch back to the plain sheet.',[])
 await ready(()=>!e.busy)
 assert.equal(s.messages.at(-1).exercisePlan.html,'')
 assert.equal(s.messages.at(-1).exercisePlan.tolerance,.12)
 assert.equal(s.messages.at(-1).notation,notation)
})
test('Standard notation, animations and graded drills require an Ultra proposal. Explicit reruns keep their chosen effort.',async()=>{
 const {canDesign,designTask}=await import('../host/designer.mjs')
 const e=engine()
 e.info={models:[{id:e.p.model,efforts:['medium','ultra']}]}
 assert.ok(canDesign(e,{kind:'question'}))
 assert.ok(canDesign(e,{kind:'manual'}))
 assert.ok(!canDesign(e,{kind:'manual',rerun:{effort:'high'}}))
 assert.ok(designTask({},[{op:'design',goal:'Make an animation'}]))
 assert.ok(designTask({notation:'X:1'},[]))
 assert.ok(designTask({},[{op:'time',practice:{}}]))
 assert.ok(designTask({},[{op:'exercise',source:'current',reference:4}]))
 assert.ok(!designTask({},[{op:'exercise',source:'current',bpm:60}]))
 assert.ok(!designTask({},[{op:'exercise',review:'saved'}]))
 e.p.effort='ultra'
 assert.ok(canDesign(e,{kind:'question'}))
 assert.ok(!canDesign(e,{kind:'design'}))
})

test('A request for a permanent tool change reaches the project in Ultra and reload waits until after playing',async()=>{
 const e=engine(),s=e.s,requests=[],events=[],publishes=[]
 e.info={models:[{id:e.p.model,inputs:['text'],efforts:['medium','ultra']}]}
 const checkout={root:'/temporary-copy',release(){publishes.push('released')}}
 e.project={root:'/installed',snapshot:()=>checkout,publish:async v=>{publishes.push(v);return ['ui','host']}}
 e.c.thread=async()=> 'lesson'
 e.testTeach=null
 e.send=msg=>events.push(msg)
 e.c.turn=async(id,input,options)=>{
   requests.push(options)
   const response=requests.length===1?{text:'',actions:[{op:'edit',args:'{"goal":"Change the action itself"}'}]}:{text:'Changed the action.',actions:[]}
   return {id:'turn'+requests.length,text:JSON.stringify(response),items:[{type:'userMessage',content:[{type:'text',text:input}]},...(options.edit?[{type:'fileChange'}]:[])]}
 }
 e.score={id:'current',visible:true,status:'playing'}
 e.ask('Change how the exercise action works in the app.',[])
 await ready(()=>!e.busy)
 assert.equal(requests[0].cwd,'/installed')
 assert.equal(requests[1].cwd,checkout.root)
 assert.equal(requests[1].edit,true)
 assert.equal(requests[1].effort,'ultra')
 assert.deepEqual(publishes,[checkout,'released'])
 assert.deepEqual(e.store.read(s.id).messages.at(-1).changes,['ui','host'])
 e.tick()
 assert.ok(!events.some(x=>x.type==='refreshPiano'))
 e.score.status='pass'
 e.tick();e.tick()
 assert.deepEqual(events.filter(x=>x.type==='refreshPiano'),[{type:'refreshPiano',host:true,resume:false}])
})
test('An Ultra exercise written with the project tools is embedded in the lesson, with no draft path needed to reopen it',async()=>{
 const e=engine(),s=e.s
 e.info={models:[{id:e.p.model,inputs:['text'],efforts:['medium','ultra']}]}
 e.project={root:'/source',snapshot:()=>({}),publish:async()=>undefined}
 e.p.effort='ultra'
 e.c.thread=async()=> 'file-test'
 e.testTeach=null
 let file
 const html='<output>Interval</output><script>window.renderExercise=({bytes})=>{if(bytes)piano.save(bytes)}</script>'
 e.c.turn=async(id,input,options)=>{
   assert.equal(options.edit,false)
   assert.equal(options.scratch,true)
   file=JSON.parse(input).studio.designFile
   assert.equal(path.dirname(file),e.store.file('work'))
   fs.writeFileSync(file,html)
   const text=JSON.stringify({text:'Play.',actions:[{op:'exercise',args:'{"source":"none","htmlFile":true}'}]})
   return {id:'visual',text,items:[{type:'userMessage',content:[{type:'text',text:input}]},{type:'fileChange'}]}
 }
 const msg={id:'proposal',text:'Set up a visual for my live MIDI keys.',proposal:{goal:'Build the visual.'}}
 s.messages.push(msg)
 await e.approveDesign(msg)
 assert.equal(fs.existsSync(file),false)
 assert.equal(e.store.read(s.id).messages.at(-1).exercisePlan.html,html)
 assert.equal(loadExercise(e.store,library(e.store).at(-1).id).exercisePlan.html,html)
 e.scoreEvent({id:'visual',type:'scoreReady',steps:[],custom:true})
 assert.equal(e.score.custom,true)
})

test('An incomplete released chord cannot contribute keys to the next repetition',()=>{
 const g=liveScore(openingSteps())
 g.midi(60,0,true);g.midi(64,9,true)
 g.midi(60,410,false);g.midi(64,440,false)
 assert.equal(g.state.status,'ready')
 assert.deepEqual(g.state.partial,[])
 for(const [start,keys,times] of [
   [944,[57,60,64],[0,8,9]],
   [1896,[57,64,60],[0,2,13]],
   [2731,[57,64,60],[0,5,16]],
   [3624,[57,64,60],[0,5,16]]
 ]){
   keys.forEach((key,i)=>g.midi(key,start+times[i],true))
   keys.forEach((key,i)=>g.midi(key,start+510+i,false))
 }
 assert.deepEqual(g.state.attacks.map(a=>a.spread),[9,13,16,16])
 assert.ok(g.state.attacks.every(a=>Object.keys(a.holds).length===3))
 assert.deepEqual(g.state.errors,[])
 assert.equal(g.state.beatMs,893)
 assert.equal(g.state.index,4)
 g.midi(57,4517,true);g.midi(60,4521,true)
 g.midi(57,5017,false);g.midi(60,5021,false)
 assert.equal(g.state.errors[0].text,'Missing E4')
 assert.equal(g.state.errors[0].measure,1)
})
test('Looping the opening triad keeps complete groups and the next note, with real errors still graded',()=>{
 for(const bpm of [undefined,100]){
   const g=liveScore(openingSteps(),{bpm})
   const chord=(start,spread)=> {
     for(const [key,offset] of [[64,0],[57,4],[60,spread]])g.midi(key,start+offset,true)
     for(const key of [60,57,64])g.midi(key,start+400,false)
   }
   chord(0,7);chord(700,12);chord(1400,8);chord(2100,11)
   for(const [i,width] of [9,13,16,16].entries())chord(6000+i*640,width)
   assert.equal(g.state.beatMs,bpm?600:640)
   assert.deepEqual(g.state.attacks.map(a=>a.spread),[9,13,16,16])
   assert.deepEqual(g.state.errors,[])
   assert.equal(g.state.index,4)
   assert.ok(g.state.attacks.every(a=>a.holds[60]===400-a.spread))
   g.midi(62,8560,true);g.midi(62,8850,false)
   g.midi(62,8880,true)
   assert.equal(g.state.errors[0].index,5)
   assert.equal(g.state.errors[0].delta,320-g.state.beatMs)
 }
 const g=liveScore(openingSteps(),{bpm:100})
 for(const [key,t] of [[57,0],[60,4],[64,165]])g.midi(key,t,true)
 assert.equal(g.state.errors[0].delta,165)
 for(const key of [57,60,64])g.midi(key,320,false)
 g.midi(57,600,true);g.midi(60,611,true)
 g.midi(60,820,false);g.midi(57,850,false)
 assert.equal(g.state.status,'miss')
 assert.equal(g.state.errors[1].text,'Missing E4')
 assert.equal(openingAttempt(g,600).status,'pass')
})

test('Paused practice survives a relaunch with recent MIDI, then expires after 30 idle minutes',()=>{
 const e=engine(),s=e.s,now=new Date(2026,11,28,12).getTime()
 s.state='paused'
 s.stamp=s.lastInteractionAt=now-45*60000
 e.store.save(s)
 fs.writeFileSync(e.freeFile,JSON.stringify([0,44*60000,144,60,70])+'\n')
 e.restore()
 e.openToday(now)
 assert.equal(e.s.id,s.id)
 assert.equal(e.s.lastInteractionAt,now-60000)
 const release=Date.now()
 e.key({us:e.now,bytes:[128,60,0]})
 assert.ok(s.lastInteractionAt>=release)
 e.openToday(s.lastInteractionAt+30*60000)
 assert.notEqual(e.s.id,s.id)
})

test('Even a simple inline Medium score must go through an Ultra proposal and approval. Chat stays available',async()=>{
 const e=engine(),s=e.s,requests=[],updates=[]
 const profile='Prefers self-paced practice.'
 fs.writeFileSync(e.store.student,profile)
 e.info={models:[{id:e.p.model,inputs:['text'],efforts:['medium','ultra']}]}
 e.send=m=>updates.push(m)
 e.testTeach=null
 e.c.thread=async({effort})=>effort==='ultra'?'designer':'teacher'
 const notation='X:1\nT:Test\nM:4/4\nL:1/4\nK:C\nCDEF|GABc|]'
 let finish
 e.c.turn=async(id,text,{effort,schema,scratch})=>{
   const data=JSON.parse(text)
   requests.push({id,effort,data})
   const respond=(name,text,actions=[],abc='')=>({id:name,text:JSON.stringify({text,actions,notation:abc}),items:[{type:'userMessage',content:[{type:'text',text:JSON.stringify(data)}]}]})
   if(id==='designer'){
     if(!schema.properties.actions){
       assert.equal(scratch,false)
       return respond('ultra-proposal','Set the pulse with the opening chords.')
     }
     if(!data.studio.notation)return respond('basic','Play.',[{op:'exercise',args:'{"tolerance":0.25}'}],notation)
     assert.equal(data.studio.notation,notation)
     return new Promise(resolve=>{finish=()=>resolve(respond('custom','Ready.',[{op:'exercise',args:'{"source":"current","html":"<div>Visual</div>"}'}]))})
   }
   if(data.request==='New exercise')return respond('unapproved','Ready.',[{op:'exercise',args:'{"tolerance":0.25}'}],'Discard this draft')
   if(data.request==='Animate')return respond('offer','Custom animation will take a few minutes.',[{op:'design',args:'{"goal":"Animate these notes"}'}])
   return respond('chat','Two beats.')
 }
 e.ask('New exercise',[])
 await ready(()=>!e.busy)
 assert.deepEqual(requests.map(x=>x.effort),['medium','ultra'])
 assert.deepEqual(requests.map(x=>x.data.student),[profile,profile])
 assert.ok(!s.messages.at(-1).notation)
 assert.equal(s.messages.at(-1).proposal.request,'New exercise')
 assert.equal(s.messages.at(-1).text,'Set the pulse with the opening chords.')
 const updated=profile+' Reserve red for a failed attempt.'
 fs.writeFileSync(e.store.student,updated)
 await e.approveDesign(s.messages.at(-1))
 assert.equal(requests.at(-1).effort,'ultra')
 assert.equal(requests.at(-1).data.student,updated)
 assert.equal(s.messages.at(-1).notation,notation)
 assert.equal(s.messages.at(-1).exercisePlan.tolerance,.25)
 assert.ok(updates.some(m=>m.busy&&m.startedAt))
 e.scoreEvent({type:'scoreReady',id:'basic',steps:openingSteps(),reference:4})
 e.scoreEvent({type:'scoreProgress',id:'basic',status:'pass',result:{attacks:[],errors:[]}})
 e.ask('Animate',[])
 await ready(()=>!e.busy)
 assert.equal(requests[3].data.studio.results.length,1)
 const offer=s.messages.at(-1)
 const building=e.approveDesign(offer)
 await ready(()=>!!finish)
 assert.equal(e.busy,null)
 assert.ok(updates.some(m=>m.design?.startedAt))
 e.ask('How long do I hold this?',[])
 await ready(()=>!e.busy)
 assert.equal(requests.at(-1).id,'teacher')
 assert.equal(requests.at(-1).data.studio.build.goal,'Set the pulse with the opening chords.')
 assert.equal(requests.at(-1).data.studio.results.length,0)
 assert.equal(requests.at(-1).data.studio.latestResult.status,'pass')
 assert.equal(s.messages.at(-1).text,'Two beats.')
 finish()
 await building
 assert.equal(s.messages.at(-1).text,'Two beats.')
 assert.equal(s.messages.find(m=>m.id==='custom').notation,notation)
 assert.equal(e.design,null)
 assert.equal(s.thread,'teacher')
})

test('An unavailable Ultra leaves the existing score untouched instead of publishing another model’s exercise',async()=>{
 const e=engine(),s=e.s,events=[]
 e.send=m=>events.push(m)
 e.info={models:[{id:e.p.model,inputs:['text'],efforts:['medium']}]}
 e.c.thread=async()=> 'chat'
 e.testTeach=null
 s.messages.push({id:'keep',notation:'X:1\nK:C\nC4 |]',text:'Current exercise',actions:[]})
 e.c.turn=async(id,text)=>({
   id:'new',text:JSON.stringify({text:'Ready',notation:'X:1\nK:C\nD4 |]',actions:[]}),
   items:[{type:'userMessage',content:[{type:'text',text}]}]
 })
 e.ask('Make a simple drill',[])
 await ready(()=>!e.busy)
 assert.equal(s.messages.findLast(m=>m.notation).id,'keep')
 assert.ok(events.some(m=>m.type==='notice'&&m.text.includes('Ultra is unavailable')))
})

function reviewingEngine(){
 const e=engine()
 e.testTeach=null
 e.info={models:[{id:e.p.model,inputs:['text'],efforts:['medium','ultra']}]}
 e.s.title='Original etude'
 e.s.messages.push({id:'original-score',notation:'X:1\nM:4/4\nL:1/4\nK:C\nC D E F |]',exercisePlan:{from:1,to:1},actions:[]})
 e.scoreEvent({type:'scoreReady',id:'original-score',title:e.s.title,steps:[60,62,64,65].map((key,i)=>({keys:[key],beat:i,measure:1,position:i+1,holds:[1]}))})
 e.scoreEvent({type:'scoreVisible',id:'original-score',visible:true})
 const requests=[]
 e.c.thread=async({effort})=>'thread-'+effort
 e.c.turn=async(thread,text,opts)=>{
   const deferred=Promise.withResolvers()
   requests.push({thread,input:JSON.parse(text),opts,reply(value){
     deferred.resolve({id:'reply-'+requests.indexOf(this),items:[{type:'userMessage',content:[{type:'text',text}]}],text:JSON.stringify(value)})
   },reject:deferred.reject})
   return deferred.promise
 }
 function take(){
   if(!e.running)e.start()
   const at=e.now
   e.begin(at)
   for(const [i,k] of [60,62,64,65].entries()){
     e.key({us:at+500000*i,bytes:[144,k,80]})
     e.key({us:at+500000*i+400000,bytes:[128,k,0]})
   }
   e.finish(true,at+2000000)
 }
 return {e,requests,take}
}
const report={notation:'',marks:[{bar:1,beat:2,pass:1,hand:'R',kind:'time',tag:'Beat two',detail:'Keep D on the click.',from:0,to:1550}],
 anchors:[{bar:1,beat:1,pass:1,ms:0,beatMs:500}],exercise:{title:'Four notes',play:'Count the four beats.',from:1,to:1,bpm:0,reference:2,tolerance:.14}}
const quickAnswer={text:'Listen for D.',actions:[],exercise:'Original etude'}
test('Medium remains available, and a late Ultra reply updates exactly one saved take without opening a drill',async()=>{
 const {e,requests,take}=reviewingEngine()
 take()
 await ready(()=>requests.length===1)
 requests[0].reply(quickAnswer)
 await ready(()=>requests.length===2)
 const quick=requests.find(r=>r.opts.effort==='medium'),deep=requests.find(r=>r.opts.effort==='ultra')
 assert.equal(deep.input.studio.active.steps.length,4)
 assert.equal(deep.input.recording.notes.length,4)
 assert.equal(deep.input.recording.take,1)
 await ready(()=>!e.busy)
 const m=e.s.messages.at(-1)
 assert.equal(m.text,quickAnswer.text)
 assert.equal(e.reviews.size,1)
 e.ask('What was the second note?',[1])
 await ready(()=>requests.length===3)
 assert.equal(requests[2].thread,quick.thread)
 requests[2].reply({...quickAnswer,text:'D.'})
 await ready(()=>!e.busy)
 assert.equal(e.s.messages.at(-1).text,'D.')
 e.s.messages.push({id:'second-score',notation:'X:2\nK:C\nA2 B2|]'})
 e.scoreEvent({type:'scoreReady',id:'second-score',steps:[]})
 take()
 await ready(()=>requests.length===4)
 requests[3].reply({...quickAnswer,text:'Second take.'})
 await ready(()=>requests.length===5)
 const last=requests.slice(3)
 last.find(r=>r.opts.effort==='ultra').reply({...report,marks:[]})
 await ready(()=>e.reviews.size===1)
 await ready(()=>!e.busy)
 deep.reply(report)
 await ready(()=>!e.reviews.size)
 const saved=e.store.read(e.s.id).messages.filter(x=>x.review)
 assert.equal(saved.length,2)
 assert.deepEqual(saved.map(x=>x.review.take),[1,2])
 assert.equal(saved[0].review.notation,e.s.messages[0].notation)
 assert.deepEqual(saved[0].review.marks,report.marks)
 assert.equal(saved[1].review.marks.length,0)
 assert.equal(e.score.id,'second-score')
 assert.equal(e.s.messages.at(-1).text,'Second take.')
 const {openDrill}=await import('../host/review.mjs')
 openDrill(e,m)
 assert.equal(e.s.messages.at(-1).notation,saved[0].review.notation)
 assert.equal(e.s.messages.at(-1).exercisePlan.tolerance,.14)
 assert.equal(e.s.messages.at(-1).exercisePlan.bpm,null)
})
test('Ultra can supply custom MIDI code. A chat correction persists and links back to that same score.',async()=>{
 const {e,requests,take}=reviewingEngine()
 e.project={root:'/test-only'}
 take()
 await ready(()=>requests.length===1)
 requests[0].reply(quickAnswer)
 await ready(()=>requests.length===2)
 const deep=requests.find(r=>r.opts.effort==='ultra')
 assert.equal(deep.opts.scratch,true)
 const html='<script>window.renderExercise=({state})=>document.body.textContent=state.text</script>'
 fs.writeFileSync(deep.input.studio.designFile,html)
 deep.reply({...report,exercise:{...report.exercise,htmlFile:true}})
 await ready(()=>!e.busy&&!e.reviews.size)
 const msg=e.s.messages.at(-1),id=msg.review.id
 assert.equal(msg.review.drill.exercisePlan.html,html)
 assert.equal(loadExercise(e.store,library(e.store).at(-1).id).exercisePlan.html,html)
 e.reviewView={id,take:1,index:0}
 e.ask('Update this marking.',[1])
 await ready(()=>requests.length===3)
 assert.equal(requests[2].input.studio.reviewView.id,id)
 const args=JSON.stringify({id,index:0,after:1,mark:{detail:'Listen for the D.'}})
 requests[2].reply({text:'Listen here.',actions:[{op:'review',args}]})
 await ready(()=>!e.busy)
 const saved=e.store.read(e.s.id)
 assert.equal(saved.messages[1].review.marks[0].detail,'Listen for the D.')
 assert.equal(saved.messages.at(-1).links[0].id,id)
 const {reviewAudio}=await import('../host/review.mjs')
 await reviewAudio(e,msg,{track:'take',from:0,to:1550})
 assert.equal(e.player.current.passage.review.id,id)
 assert.equal(e.player.current.passage.rows[0].bars[1][1],62)
 await reviewAudio(e,msg,{track:'score',from:0,to:1550,phrase:[[0,60,71,430],[500,62,70,440]]})
 assert.equal(e.player.current.passage.review.track,'score')
 assert.equal(e.player.current.passage.rows[0].bars.length,2)
 const scoreFile=e.player.current.file
 await reviewAudio(e,msg,{track:'score',from:0,to:1550,at:500,phrase:[[0,60,71,430],[500,62,70,440]]})
 assert.equal(e.player.current.file,scoreFile)
 assert.equal(e.player.current.from,500)
 assert.equal(e.player.current.passage.review.at,500)
 assert.deepEqual(e.player.current.passage.rows[0].bars,[[0,62,70,440]])
 await reviewAudio(e,msg,{track:'take',from:0,to:1550,at:500})
 assert.equal(e.player.current.from,500)
 assert.equal(e.player.current.passage.review.at,500)
 assert.equal(e.player.current.passage.rows[0].bars[0][0],0)
 await reviewAudio(e,msg,{track:'score',from:500,to:1550,at:1000,phrase:[[0,60,71,430],[500,62,70,440]]})
 assert.equal(e.player.current.from,500)
 assert.equal(e.player.current.passage.review.at,1000)
 assert.equal(e.player.current.to,1050)
 e.player.stop()
})
test('A failed deep review leaves the Medium lesson and the live score intact',async()=>{
 const {e,requests,take}=reviewingEngine()
 take()
 await ready(()=>requests.length===1)
 requests[0].reply(quickAnswer)
 await ready(()=>requests.length===2)
 requests.find(r=>r.opts.effort==='ultra').reject(Error('Review unavailable'))
 await ready(()=>!e.busy&&!e.reviews.size)
 const msg=e.store.read(e.s.id).messages.at(-1)
 assert.equal(msg.text,quickAnswer.text)
 assert.equal(msg.reviewError,'Review unavailable')
 assert.equal(e.score.id,'original-score')
})
test('A piano message sends the bounded MIDI and its piano sound as one question, with no take or review',async()=>{
 const e=engine()
 e.info={models:[{id:e.p.model,inputs:['text','audio'],efforts:['medium','ultra']}]}
 e.s.state='paused'
 const at=e.now
 e.key({us:at-1000,bytes:[144,70,100]})
 let packet,request
 e.testTeach=async(c,s,j)=>{request=j;packet=await prepare(c,s,j)}
 await e.pianoMessage('',at)
 const inputs=[[100,144,60,82],[107,144,64,63],[200,176,64,127],[430,128,60,5],[455,128,64,4],[550,176,64,0]]
 for(const [ms,...bytes] of inputs)e.key({us:at+ms*1000,bytes})
 await e.pianoMessage('Were they together?',at+610000)
 await ready(()=>packet&&!e.busy)
 const data=JSON.parse(packet.text)
 assert.equal(request.kind,'question')
 assert.equal(data.request,'Were they together?')
 assert.deepEqual(data.takes,[])
 assert.deepEqual(data.question.events,inputs)
 assert.deepEqual(data.question.notes[0],[100,60,82,430,0,5,550])
 assert.equal(data.question.audio,1)
 assert.equal(packet.audio.length,1)
 assert.equal(fs.readFileSync(packet.audio[0]).toString('ascii',0,4),'RIFF')
 assert.equal(e.s.state,'paused')
 assert.equal(e.s.takes.length,0)
 assert.equal(e.s.automatic,0)
 assert.equal(e.reviews.size,0)
 const msg=e.store.read(e.s.id).messages[0]
 assert.equal(msg.text,data.request)
 assert.equal(msg.clip.duration,610)
 const [play]=playable(e.store,[{op:'play',file:msg.clip.file,from:0,to:msg.clip.duration}])
 assert.equal(play.passage.rows[0].bars.length,2)
 e.info.models[0].inputs=['text']
 const silent=await prepare(e,e.s,request)
 assert.deepEqual(JSON.parse(silent.text).question.events,inputs)
 assert.deepEqual(silent.audio,[])
})
test('Cancelling a take discards the capture, keeps queued questions and reuses the number',async()=>{
 const e=engine(),jobs=[]
 e.testTeach=async(c,s,j)=>jobs.push(j.kind)&&null
 e.start()
 const at=e.now
 e.begin(at)
 e.key({us:at+1000,bytes:[144,60,70]})
 e.ask('Can we start over?',[])
 assert.ok(e.current)
 const journal=e.store.file(e.s.dir,'journal.ndjson')
 assert.ok(fs.statSync(journal).size)
 e.cancelTake()
 await ready(()=>!e.busy)
 assert.equal(e.current,null)
 assert.equal(e.store.read(e.s.id).record,undefined)
 assert.equal(fs.statSync(journal).size,0)
 assert.deepEqual(jobs,['question'])
 assert.equal(e.s.takes.length,0)
 assert.equal(e.s.messages[0].text,'Can we start over?')
 assert.equal(e.running,true)
 e.begin(at+100000)
 e.key({us:at+120000,bytes:[144,69,75]})
 e.key({us:at+240000,bytes:[128,69,75]})
 e.finish(false,at+400000)
 await ready(()=>!e.rendering.size)
 assert.deepEqual(e.s.takes.map(t=>[t.id,t.count,t.notes?.[0]?.[1]]),[[1,1,69]])
 e.end(false)
})
test('Ultra can select the whole saved piece after a short exercise was left open',async()=>{
 const {e,requests,take}=reviewingEngine()
 const full=e.s.messages[0].notation+'\nG A B c |]'
 e.s.messages.unshift({id:'whole',notation:full,actions:[]})
 take()
 await ready(()=>requests.length===1)
 requests[0].reply(quickAnswer)
 await ready(()=>requests.length===2)
 const deep=requests.find(r=>r.opts.effort==='ultra')
 assert.equal(deep.input.studio.savedScores[0].id,'whole')
 deep.reply({...report,scoreId:'whole'})
 await ready(()=>!e.busy&&!e.reviews.size)
 const {review}=e.s.messages.at(-1)
 assert.equal(review.notation,full)
 assert.equal(review.to,undefined)
 assert.equal(e.score.id,'original-score')
})

import {library,loadExercise} from '../host/exercise-library.mjs'

test('An Ultra review can load saved code locally without replacing the reviewed score',async()=>{
 const {e,requests,take}=reviewingEngine()
 take()
 await ready(()=>requests.length===1)
 requests[0].reply(quickAnswer)
 await ready(()=>requests.length===2)
 const deep=requests.find(r=>r.opts.effort==='ultra')
 assert.ok(deep.input.studio.library.some(x=>x.id==='hold-meter'))
 deep.reply({...report,exercise:{title:'Timing',play:'Play.',template:'hold-meter'}})
 await ready(()=>!e.busy&&!e.reviews.size)
 const review=e.s.messages.at(-1).review
 assert.equal(review.notation,e.s.messages[0].notation)
 assert.equal(review.drill.exercisePlan.html,fs.readFileSync('host/exercises/hold-meter.html','utf8'))
 assert.equal(review.drill.exercisePlan.from,5)
})

test('New Ultra code survives reopening and is selectable in a later approved exercise',async()=>{
 const {e,requests}=reviewingEngine()
 const html='<output>Live MIDI</output><script>window.renderExercise=()=>{}</script>'
 const notation=e.s.messages[0].notation
 async function build(args,score=''){
   const msg={id:'proposal-'+requests.length,text:'Play.',proposal:{goal:'Practice.'}}
   e.s.messages.push(msg)
   const index=requests.length
   const done=e.approveDesign(msg)
   await ready(()=>requests.length>index)
   const req=requests[index]
   assert.equal(req.opts.effort,'ultra')
   req.reply({text:'Play.',notation:score,actions:[{op:'exercise',args:JSON.stringify(args)}]})
   await done
   return e.s.messages.at(-1)
 }
 const original=await build({source:'none',html,reference:2},notation)
 const reopened=new Store(e.store.root)
 const entry=library(reopened).at(-1)
 assert.equal(loadExercise(reopened,entry.id).exercisePlan.html,html)
 reopened.db.close()
 original.exerciseState={attempt:5}
 const next=await build({template:entry.id})
 assert.ok(requests[1].input.studio.library.some(x=>x.id===entry.id))
 assert.deepEqual(next.exercisePlan,original.exercisePlan)
 assert.equal(next.notation,notation)
 assert.equal(next.exerciseState,undefined)
 assert.equal(library(e.store).length,3)
})

test('A loop follows the same passage on the take and score and converts to a repeatable exercise from history',async()=>{
 const {reviewAudio,practiseBars}=await import('../host/review.mjs')
 const {e,requests,take}=reviewingEngine()
 take()
 await ready(()=>requests.length===1)
 requests[0].reply(quickAnswer)
 await ready(()=>requests.length===2)
 requests.find(r=>r.opts.effort==='ultra').reply(report)
 await ready(()=>!e.busy&&!e.reviews.size)
 const msg=e.s.messages.at(-1)
 const at=1000,from=500,to=1750
 const loop={loop:true,from,to,at}
 await reviewAudio(e,msg,{...loop,track:'take'})
 const recorded=e.player.current
 assert.deepEqual(recorded.reviewLoop,{start:500,length:1250})
 assert.equal(recorded.passage.from,0)
 assert.equal(recorded.passage.review.at,500)
 assert.equal(recorded.from,500)
 assert.equal(recorded.passage.rows[0].bars[0][0],0)
 const phrase=[[0,62,70,440],[500,64,70,440],[1000,65,70,240]]
 await reviewAudio(e,msg,{...loop,track:'score',phrase})
 const scored=e.player.current
 assert.deepEqual(scored.reviewLoop,{start:0,length:1250})
 assert.equal(scored.from,recorded.from)
 assert.equal(scored.to,recorded.to)
 assert.equal(scored.passage.review.at,recorded.passage.review.at)
 assert.equal(scored.passage.rows[0].bars[0][0],0)
 e.end(true)
 await reviewAudio(e,msg,{...loop,track:'take'})
 practiseBars(e,msg,1,1)
 const saved=e.store.read(e.s.id)
 assert.equal(e.player.current,null)
 assert.equal(saved.state,'ended')
 assert.equal(saved.takes.length,1)
 const drill=saved.messages.at(-1)
 assert.equal(drill.reviewSource,msg.review.id)
 assert.equal(drill.notation,msg.review.notation)
 assert.deepEqual(drill.exercisePlan,{from:1,to:1,reviewBars:true})
 assert.equal(requests.length,2)
})

test('A simple take delivers one playable, marked comparison and matching drill in the first turn',async()=>{
 const {e,requests,take}=reviewingEngine()
 take()
 await ready(()=>requests.length===1)
 assert.ok(requests[0].opts.schema.required.includes('review'))
 assert.equal(e.work()[0].take,1)
 const action=(op,args)=>({op,args:JSON.stringify(args)})
 const clip={take:1,from:0,to:1550}
 requests[0].reply({...quickAnswer,review:{...report,needsDesigner:false},actions:[
   action('play',clip),action('time',{...clip,values:[0,440,1000,1500],
    practice:{groups:[1,1,1,1],start:0,count:3,focus:1,pulse:500,tolerance:30}})
 ]})
 await ready(()=>!e.busy)
 const msg=e.store.read(e.s.id).messages.at(-1)
 assert.equal(requests.length,1)
 assert.deepEqual(e.work(),[])
 assert.equal(msg.review.marks[0].to,clip.to)
 assert.equal(msg.review.drill.exercisePlan.from,1)
 assert.equal(msg.practice.rows[1].bars[1][0],440)
 assert.equal(msg.review.id,msg.reviewId)
 assert.equal(e.score.id,'original-score')
 assert.equal(e.player.current,null)
})

test('Questions can complete out of order during a review, with their own cancellation, context and replies',async()=>{
 const {e,requests,take}=reviewingEngine()
 let serial=0
 e.c.thread=async()=>'conversation-'+(++serial)
 const interruptions=[]
 e.c.cancel=id=>interruptions.push(id)
 take()
 await ready(()=>requests.length===1)
 const primary=e.s.thread
 e.ask('Which bar?',[1])
 e.ask('Is it still running?',[1])
 await ready(()=>requests.length===3)
 assert.equal(new Set(requests.map(r=>r.thread)).size,3)
 assert.equal(requests[1].input.studio.pending[0].take,1)
 assert.deepEqual(requests[2].input.studio.pending.map(w=>w.kind),['auto','question'])
 assert.ok(requests[2].input.history.some(m=>m.text==='Which bar?'))
 assert.equal(e.work().length,3)
 const chatId=e.work().find(w=>w.question==='Which bar?').chatId
 requests[2].reply({text:'I am comparing take 1.'})
 await ready(()=>e.s.parallel.length===1)
 assert.equal(e.s.messages.at(-1).text,'I am comparing take 1.')
 e.ask('Cancel just this one.',[])
 await ready(()=>requests.length===4)
 e.cancel(false,e.work().at(-1).id)
 assert.deepEqual(interruptions,[requests[3].thread])
 requests[3].reply({text:'Must be discarded.'})
 requests[1].reply({text:'Bar one.'})
 await ready(()=>!e.s.parallel.length)
 assert.equal(e.busy.kind,'auto')
 requests[0].reply({...quickAnswer,review:{...report,needsDesigner:false}})
 await ready(()=>!e.busy)
 const s=e.store.read(e.s.id)
 assert.equal(s.thread,primary)
 assert.deepEqual(s.messages.slice(1).map(m=>m.text),[quickAnswer.text,'Which bar?','Bar one.','Is it still running?','I am comparing take 1.','Cancel just this one.'])
 assert.equal(s.failed.length,0)
 e.ask('What did we decide?',[])
 await ready(()=>requests.length===5)
 assert.equal(requests[4].thread,primary)
 assert.deepEqual(requests[4].input.studio.followUps.map(a=>a.answer),['Bar one.','I am comparing take 1.'])
 requests[4].reply({text:'Bar one.'})
 await ready(()=>!e.busy)
 e.ask('Which beat in that bar?',[],undefined,chatId)
 await ready(()=>requests.length===6)
 assert.deepEqual(requests[5].input.history.map(m=>m.text),['Which bar?','Bar one.'])
 assert.notEqual(requests[5].thread,primary)
 requests[5].reply({text:'The second beat.'})
 await ready(()=>!e.busy)
 const reopened=e.store.read(e.s.id)
 assert.deepEqual(reopened.messages.filter(m=>(m.chatId||m.id)===chatId).map(m=>m.text),
   ['Which bar?','Bar one.','Which beat in that bar?','The second beat.'])
 assert.equal(reopened.thread,primary)
})

test('An app edit leaves the teacher free to answer, review a new take and play requested speech',async()=>{
 const {e,requests,take}=reviewingEngine()
 const gate=Promise.withResolvers(),events=[]
 e.player.send=o=>events.push(o)
 e.p.speak=true
 e.player.remote=()=>gate.promise
 const lesson={id:'speaker',actions:[{op:'say',text:'Here is the comparison.'}]}
 e.playLesson(lesson)
 let serial=0
 e.c.thread=async()=>'t'+(++serial)
 const turn=e.c.turn,edit=Promise.withResolvers()
 e.project={root:'/installed',snapshot:()=>({root:'/copy',release(){}}),publish:async()=>['ui']}
 e.c.turn=(id,input,opts)=>opts.edit?edit.promise:turn(id,input,opts)
 e.ask('What is the tempo? Also change this control.',[])
 await ready(()=>requests.length===1)
 requests[0].reply({text:'The tempo is 72.',actions:[{op:'edit',args:'{"goal":"Change control"}'}]})
 await ready(()=>e.busy?.stage==='Editing Piano')
 e.ask('What about take 1?',[])
 await ready(()=>requests.length===2)
 assert.equal(requests[1].input.studio.pending[0].stage,'Editing Piano')
 requests[1].reply({text:'It is next.'})
 await ready(()=>!e.s.parallel.length)
 assert.equal(e.s.messages.at(-1).text,'It is next.')
 gate.resolve('cached.mp3')
 await ready(()=>events.some(x=>x.type==='sound'&&x.file==='cached.mp3'))
 assert.equal(e.player.lesson,lesson.id)
 take()
 await ready(()=>requests.length===3)
 assert.equal(requests[2].input.event,'auto')
 requests[2].reply({...quickAnswer,review:{...report,needsDesigner:false}})
 await ready(()=>!e.s.parallel.length)
 assert.ok(e.s.messages.at(-1).review)
 edit.resolve({text:JSON.stringify({text:'Changed it.'}),id:'done',items:[{type:'fileChange'}]})
 await ready(()=>!e.busy)
 assert.equal(e.s.messages[2].text,'The tempo is 72.\n\nChanged it.')
 assert.equal(e.s.messages[4].text,'It is next.')
 assert.equal(e.s.messages.at(-1).review.take,1)
})
