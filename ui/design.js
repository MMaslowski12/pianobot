'use strict'

// WebKit treats the local stylesheet and a generated document as different
// origins. Share the engraving styles directly between both renderers.
const engravingStyles=`
#staff{position:relative;flex:none;margin:auto;max-width:100%;width:100%;color:#21342c}
#staff [data-name="lyric"]{fill:#416a60;transform:translateX(5px)}
#staff .scoreColumns{stroke:none;pointer-events:none}
#staff .beatMarker,#staff .difference,#staff .pointer{fill:none}
#staff .playing .beatMarker{fill:#e5f0ff}
#staff .playing .pointer{fill:#2674d5}
#staff .incorrect .beatMarker{fill:#fcece5}
#staff .gapLabel{fill:var(--ink);text-anchor:middle;font:600 14px -apple-system,sans-serif;font-variant-numeric:tabular-nums}
#staff .gapLabel.heading{text-anchor:start;font-size:12px;fill:var(--sub)}
#staff .gapLabel.target{font-weight:450;fill:var(--sub)}
#staff .playing .gapLabel.target{font-weight:650;fill:#095fd1}
#staff .gapLabel.delta{fill:var(--accent)}
#staff .scoreColumn .gapLabel.pending{fill:#b5bdb7;font-weight:400}
#staff .miss .actual{fill:#a33322}
#staff .miss .difference{fill:#b83b25}
#staff .miss .delta{fill:white}
#staff .abcjs-note:is(.played,.playing,.incorrect),#staff .abcjs-note:is(.played,.playing,.incorrect) *{fill:currentColor}
#staff .abcjs-note.played{color:#12865c}
#staff .abcjs-note.playing{color:#095fd1}
#staff .abcjs-note.incorrect{color:#b83b25}
`
const engravingStyle=document.createElement('style')
engravingStyle.textContent=engravingStyles
document.head.append(engravingStyle)

// The exercise sends timed notes. Samples and playback stay in the host page,
// separate from incoming MIDI and the student's recorded performance.
function exercisePiano(){
 const samples=new Map()
 let audio,current
 function sample(key,v){
   const root=Math.max(21,Math.min(108,Math.round(key/3)*3))
   const zone=(root-21)/3*16+Math.ceil(v/8)-1
   if(!samples.has(zone)){
     const load=window.webkit.messageHandlers.pianoSample.postMessage(zone).then(async({mp3,start})=>{
       const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(mp3):Uint8Array.from(atob(mp3),c=>c.charCodeAt(0))
       return {buffer:await audio.decodeAudioData(bytes.buffer),attack:start/44100,root}
     })
     samples.set(zone,load)
   }
   return samples.get(zone)
 }
 function stop(){
   if(!current)return
   const now=audio.currentTime
   current.out.gain.setTargetAtTime(0,now,.003)
   for(const source of current.sources)source.stop(now+.018)
   current=null
 }
 async function play({notes,offset=0,preload}){
   audio??=new AudioContext({latencyHint:'interactive'})
   const loaded=Promise.all(notes.map(([,key,v])=>sample(key,v)))
   if(preload){await loaded;return}
   stop()
   const run=current={out:audio.createGain(),sources:new Set()}
   const [recordings]=await Promise.all([loaded,audio.resume()])
   if(current!==run)return
   const now=audio.currentTime+.003
   run.out.connect(audio.destination)
   run.out.gain.setValueAtTime(0,now)
   run.out.gain.linearRampToValueAtTime(1,now+.004)
   notes.forEach(([at,key,v,hold],i)=>{
     const start=(at-offset)/1000,end=start+hold/1000
     if(end<=0)return
     const {buffer,attack,root}=recordings[i]
     const rate=2**((key-root)/12)
     const voice=audio.createBufferSource(),damper=audio.createGain()
     voice.buffer=buffer
     voice.playbackRate.value=rate
     voice.connect(damper).connect(run.out)
     damper.gain.value=.53*(v/100)**.45
     damper.gain.setTargetAtTime(0,now+end,2200/48000)
     run.sources.add(voice)
     voice.onended=()=>{
       run.sources.delete(voice)
       voice.disconnect();damper.disconnect()
       if(!run.sources.size)run.out.disconnect()
     }
     voice.start(now+Math.max(0,start),attack+Math.max(0,-start)*rate)
     voice.stop(now+end+1/3)
   })
 }
 return {play,stop,close(){stop();audio?.close();samples.clear()}}
}

// A teacher-authored exercise owns its document. It receives the same clock
// and grade as the standard screen without running in the native bridge.
function exerciseDesign(message,read){
 const id=message.id,box=$('exercisePage')
 const instrument=exercisePiano()
 const bridge=`<script>(()=>{
 const tell=data=>parent.postMessage({exercise:data},'*')
 window.piano={save:saved=>tell({saved}),result:result=>tell({result}),
   prepare:notes=>tell({audio:{notes,preload:true}}),
   play:(notes,offset)=>tell({audio:{notes,offset}}),
   stop:()=>tell({stop:true})}
 addEventListener('error',e=>tell({error:e.message}))
 addEventListener('unhandledrejection',e=>tell({error:String(e.reason)}))
 addEventListener('message',e=>{
   if(e.source!==parent||!e.data?.exercise)return
   const data=e.data.exercise
   window.renderExercise?.(data)
 })
 })()</script>`
 const frame=sandbox(bridge+message.exercisePlan.html,'design')
 frame.title=message.exercisePlan.title||message.scoreTitle||'Exercise'
 const theme=getComputedStyle(box)
 const vars=['--ink','--sub','--accent'].map(k=>k+':'+theme.getPropertyValue(k)).join(';')
 const styles='<style>'+engravingStyles+'#staff{'+vars+'}</style>'
 let saved=message.exerciseState,loaded=false
 const pending=[]
 function update(bytes,us){
   if(!frame.isConnected||box.hidden)return
   const data={...read(),bytes,us,saved}
   if(!loaded){
     if(bytes)pending.push(structuredClone(data))
     return
   }
   post(data)
 }
 function post(data){
   if(data.steps.length){
     const staff=$('staff')
     data.sheet=styles+'<div id="staff" style="aspect-ratio:'+staff.style.aspectRatio+'">'+staff.innerHTML+'</div>'
   }
   frame.contentWindow.postMessage({exercise:data},'*')
 }
 function receive(e){
   if(e.source!==frame.contentWindow||!e.data?.exercise)return
   const data=e.data.exercise
   if(data.audio)return instrument.play(data.audio).catch(error=>notice(error.message))
   if(data.stop)return instrument.stop()
   if(data.saved!==undefined)saved=data.saved
   if(data.error)close()
   send('scoreDesign',{id,saved:data.saved,result:data.result,error:data.error})
 }
 const resize=new ResizeObserver(()=>update())
 function close(){
   instrument.close()
   window.removeEventListener('message',receive)
   resize.disconnect();frame.remove()
 }
 window.addEventListener('message',receive)
 frame.onload=()=>{
   loaded=true
   for(const data of pending.splice(0))post(data)
   update()
 }
 box.append(frame)
 resize.observe(frame)
 return {update,close,stop:instrument.stop}
}
