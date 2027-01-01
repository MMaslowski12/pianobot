import {randomUUID} from 'node:crypto'
import {atomic} from './store.mjs'
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,Number(v)||0))
export function wav(samples){
 const buf=Buffer.alloc(samples.length*2+44)
 buf.write('RIFF');buf.writeUInt32LE(buf.length-8,4);buf.write('WAVEfmt ',8);buf.writeUInt32LE(16,16);buf.writeUInt16LE(1,20);buf.writeUInt16LE(1,22);buf.writeUInt32LE(48000,24);buf.writeUInt32LE(96000,28);buf.writeUInt16LE(2,32);buf.writeUInt16LE(16,34);buf.write('data',36);buf.writeUInt32LE(buf.length-44,40)
 Buffer.from(samples.buffer).copy(buf,44);return buf
}
export class Player {
 constructor(store,send,state){
  this.store=store;this.send=send;this.state=state;this.current=null;this.queue=[];this.serial=0;this.timers=[];this.keys=new Set()
  this.loading=new Map()
 }
 get prefs(){return this.store.p}
 stop(all=false){
  clearInterval(this.midiClock)
  this.serial++;this.queue=[];this.prepared=null;this.current=null;this.paused=false
  this.lesson=null;this.live=false;this.pendingWord=null
  for(const t of this.timers)clearTimeout(t)
  this.timers=[]
  for(const key of this.keys)this.out([128,key,0])
  if(this.keys.size)this.out([176,64,0])
  this.keys.clear()
  if(all)this.bpm=0
  this.send({type:'stop',all});this.state()
 }
 out(bytes){this.send({type:'midiOut',id:this.destination,bytes})}
 play(actions,manual=false,lesson=null,live=false){
  const jump=actions[0]?.wordOffset!=null&&lesson===this.lesson
  if(jump&&this.current?.op==='say'&&this.current.text===actions[0].text&&(this.current.seekable||this.prefs.provider==='ElevenLabs API key')){
   this.current.speechIndex=actions[0].speechIndex
   this.queue=[]
   this.append(actions.slice(1))
   this.paused=false
   this.send({type:'seekSpeech',token:this.current.token,wordOffset:actions[0].wordOffset})
   this.state()
   return
  }
  this.stop()
  this.manual=manual;this.lesson=lesson;this.live=live
  this.append(actions)
 }
 append(actions){
  // A word may have arrived before its sentence or demonstration is finished.
  if(this.pendingWord!=null){
   let offset=this.pendingWord
   this.pendingWord=null
   const index=actions.findIndex(a=>{
    if(a.op!=='say')return false
    if(offset<a.text.length)return true
    offset-=a.text.length+2
    return false
   })
   actions=index<0?[]:actions.slice(index)
   if(actions.length)actions[0]={...actions[0],wordOffset:offset}
  }
  const next=actions.filter(a=>this.manual||(a.op==='say'?this.prefs.speak:a.op==='pause'||this.prefs.demos))
  if(next.some(a=>a.op!=='pause'))this.queue.push(...next)
  if(!this.current)this.next()
  else if(this.live||!this.current.preparing)this.prepare()
 }
 // Replaying a lesson or seeking to a word can reuse a pending recording.
 // The playback serial still prevents a stopped lesson from starting again.
 loadSpeech(voice){
  const loading=this.loading,key=JSON.stringify([voice.remote,voice.model,voice.text])
  if(!loading.has(key)){
   const serial=this.serial
   const file=this.remote(voice,()=>this.serial===serial).finally(()=>loading.delete(key))
   loading.set(key,file)
  }
  return loading.get(key)
 }
 prepare(){
  const p=this.prefs
  if(this.prepared||this.manual||p.provider!=='ElevenLabs via Codex')return
  const action=this.queue.find(x=>x.op==='say')
  if(action&&action.text.length<=p.maxChars){
   const voice={remote:p.remote,model:p.elevenModel,text:action.text}
   this.prepared={action,...voice,file:this.loadSpeech(voice).catch(error=>error)}
  }
 }
 toggle(){if(this.current){this.paused=!this.paused;this.send({type:'toggleAudio'});this.state()}}
 played(token){if(token===this.current?.token)this.next()}
 click(bpm,accent=0,source){
  this.clickSource=source
  if(!bpm){this.bpm=0;this.send({type:'stopClick'});this.state();return}
  this.bpm=clamp(bpm,15,320);this.accent=Math.floor(clamp(accent,0,16))
  const step=48000*60/this.bpm, bar=new Int16Array(Math.round(step*(this.accent||1)))
  for(let beat=0;beat<(this.accent||1);beat++){
   for(let i=0;i<2400;i++)bar[Math.round(step*beat)+i]=10000*Math.sin(i*(beat===0&&this.accent?.215:.15))*Math.exp(-i/440)
  }
  atomic(this.store.file('voice','metronome.wav'),wav(bar))
  this.send({type:'sound',loop:true,file:'voice/metronome.wav',device:this.prefs.instrument,volume:this.prefs.level})
  this.state()
 }
 count(a){
  const step=48000*60/clamp(a.bpm,20,240),beats=Math.floor(clamp(a.beats,1,16))
  const bar=new Int16Array(Math.round(step*beats))
  for(let i=0;i<beats;i++){
    for(let j=0;j<2400;j++)bar[Math.round(step*i)+j]=10000*Math.sin(j*(i===0?.215:.15))*Math.exp(-j/440)
  }
  atomic(this.store.file('voice/count.wav'),wav(bar))
  return 'voice/count.wav'
 }
 async next(){
  clearInterval(this.midiClock)
  const a=this.queue.shift(),serial=this.serial
  if(!a){this.current=null;if(!this.live)this.lesson=null;this.state();return}
  const p=this.prefs,token=randomUUID()
  this.current={...a,token,preparing:a.op==='say'};this.state()
  const later=(fn,ms)=>this.timers.push(setTimeout(()=>{if(this.serial===serial)fn()},ms))
  if(a.op==='film')return this.send({type:'film',token,file:a.file,from:a.from,to:a.to})
  if(a.op==='pause')return later(()=>this.next(),clamp(a.ms,0,10000))
  if(a.op==='click'){this.click(a.bpm,a.accent);return this.next()}
  const msg={type:'sound',token,volume:p.level,device:p.instrument,file:a.file,from:a.from,to:a.to,speed:a.speed}
  if(a.reviewLoop)msg.reviewLoop=a.reviewLoop
  if(a.op==='say'){
    if(!p.remote||a.text.length>p.maxChars){
      this.send({type:'notice',text:!p.remote?'Choose an ElevenLabs voice.':'This line exceeds the ElevenLabs character limit.'})
      this.next();return
    }
    Object.assign(msg,{text:a.text,volume:p.volume,device:p.output,pace:p.pace,remote:p.remote,model:p.elevenModel,audition:!!a.audition})
    if(a.wordOffset!=null)msg.wordOffset=a.wordOffset
    if(this.manual&&!a.audition)msg.cachedOnly=true
  }else if(a.op==='count'){
    try{msg.file=this.count(a)}catch{if(this.serial===serial)this.next();return}
  }else if(p.destination && a.events?.length){
    this.destination=p.destination
    const start=performance.now()
    this.midiClock=setInterval(()=>this.send({type:'playhead',token,ms:(a.from||0)+(performance.now()-start)*(a.speed||1)}),32)
    for(const {bytes,ms} of a.events){
      const op=bytes[0]>>4
      if(![8,9].includes(op)&&!(op===11&&bytes[1]===64))continue
      if(ms<(a.from||0)||ms>=(a.to??Infinity))continue
      later(()=>{this.out([op<<4,bytes[1],bytes[2]]);if(op===9&&bytes[2])this.keys.add(bytes[1]);else if(op!==11)this.keys.delete(bytes[1])},(ms-(a.from||0))/(a.speed||1))
    }
    return later(()=>{
      for(const k of this.keys)this.out([128,k,0])
      this.keys.clear();this.out([176,64,0])
      if(a.reviewLoop){this.timers=[];this.queue.unshift({...a,from:0})}
      this.next()
    },((a.to||a.duration)-(a.from||0))/(a.speed||1))
  }
  if(msg.remote&&p.provider==='ElevenLabs via Codex'){
    try{
      const pending=this.prepared
      this.prepared=null
      const file=pending?.action===a&&pending.remote===p.remote&&pending.model===p.elevenModel?await pending.file:await this.loadSpeech(msg)
      if(file instanceof Error)throw file
      if(serial!==this.serial)return
      if(!file)throw Error('No ElevenLabs recording is cached for this reply.')
      msg.file=file;delete msg.text;delete msg.remote
    }catch(err){
      if(serial!==this.serial)return
      this.send({type:'notice',text:err.message})
      this.next();return
    }
  }
  if(serial!==this.serial)return
  this.send(msg)
  // Prepare the next passage while the student hears this one and the examples.
  if(a.op==='say')this.prepare()
 }
}
