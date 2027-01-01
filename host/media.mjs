import fs from 'node:fs'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {parentPort} from 'node:worker_threads'
import {unpack,midi,edit,noteEvents} from './music.mjs'
export const samples=path.resolve(import.meta.dirname,'../samples')
const hz=48000,cache=new Map()
function voice({key,v}){
 const base=Math.max(21,Math.min(108,Math.round(key/3)*3))
 const file=['C','Ds','Fs','A'][base%12/3]+(Math.floor(base/12)-1)+'v'+Math.ceil(v/8)+'.mp3'
 return {file,step:Math.pow(2,(key-base)/12)}
}
// Share decoder startup across voices. Separate pipes preserve each sample's
// exact length and PCM, including the release tail.
function decode(files){
 const inputs=files.flatMap(file=>['-i',path.join(samples,file)])
 const outputs=files.flatMap((_,i)=>['-map',i+':a:0','-ac','1','-ar',String(hz),'-f','s16le','pipe:'+(i+3)])
 const r=spawnSync('ffmpeg',['-nostdin','-loglevel','error',...inputs,...outputs],
   {stdio:['ignore','ignore','pipe',...files.map(()=>'pipe')],maxBuffer:12e6*files.length})
 if(r.status!==0)throw Error(r.error?.message||r.stderr.toString().slice(-350))
 for(const [i,file] of files.entries()){
   if(cache.size>=48)cache.delete(cache.keys().next().value)
   const data=r.output[i+3]
   cache.set(file,new Int16Array(data.buffer,data.byteOffset,data.length/2))
 }
}
export function render(file,notes,ms){
 const len=Math.ceil(ms*hz/1000),head=Buffer.alloc(44)
 head.write('RIFF');head.writeUInt32LE(36+len*2,4);head.write('WAVEfmt ',8)
 head.writeUInt32LE(16,16);head.writeUInt16LE(1,20);head.writeUInt16LE(1,22)
 head.writeUInt32LE(hz,24);head.writeUInt32LE(hz*2,28);head.writeUInt16LE(2,32);head.writeUInt16LE(16,34);head.write('data',36);head.writeUInt32LE(len*2,40)
 const fd=fs.openSync(file+'.part','w')
 try{
  fs.writeSync(fd,head)
  const voices=notes.map(voice)
  for(let base=0;base<len;base+=hz*10){
   const b=new Float32Array(Math.min(len-base,hz*10))
   for(const [index,n] of notes.entries()){
    const start=Math.round(n.ms*48)-base,release=Math.round(n.end*48)-base
    if(release+16000<0||start>=b.length)continue
    const {file,step}=voices[index]
    if(!cache.has(file)){
      const missing=new Set()
      for(let i=index;i<voices.length&&missing.size<8;i++){
        if(!cache.has(voices[i].file))missing.add(voices[i].file)
      }
      decode([...missing])
    }
    const audio=cache.get(file)
    const end=Math.min(b.length,release+16000,start+Math.floor((audio.length-1)/step)),gain=.53*Math.pow(n.v/100,.45)
    for(let i=Math.max(start,0);i<end;i++){
      const u=(i-start)*step,j=Math.floor(u)
      b[i]+=(audio[j]+(audio[j+1]-audio[j])*(u-j))*gain*(i>release?Math.exp(-(i-release)/2200):1)
    }
   }
   const pcm=new Int16Array(b.length)
   for(let i=0;i<b.length;i++)pcm[i]=Math.min(32767,Math.max(-32767,Math.round(b[i])))
   fs.writeSync(fd,Buffer.from(pcm.buffer))
  }
 }finally{fs.closeSync(fd)}
 fs.renameSync(file+'.part',file)
}
export function ff(...args){
 const r=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y',...args],{timeout:300000,maxBuffer:10e6})
 if(r.status!==0)throw Error(r.error?.message||r.stderr.toString().slice(-350))
}
function camera({dir,frames,duration,hasNotes,mic,movie}){
 const output=path.join(dir,'review.mp4')
 if(!frames.length)return
 const sound=hasNotes?'piano.wav':mic?'mic.wav':null
 const audio=sound?['-i',path.join(dir,sound)]:[]
 const end=['-c:a','aac','-t',String(duration/1000),'-movflags','+faststart',output]
 if(movie){
   ff('-copyts','-i',movie,...audio,'-c:v','copy',...end)
   return
 }
 // The concat demuxer accepts variable inter-frame times. Force a ms timebase.
 const lines=['ffconcat version 1.0']
 frames.forEach((x,i)=>{
   lines.push("file '"+x.file.replaceAll("'","'\\''")+"'","option framerate 1000",'duration '+(Math.max(1,(frames[i+1]?.ms??duration)-x.ms)/1000).toFixed(6))
 })
 fs.writeFileSync(path.join(dir,'frames.txt'),lines.join('\n')+'\n')
 ff('-f','concat','-safe','0','-i',path.join(dir,'frames.txt'),...audio,'-vf','scale=trunc(iw/2)*2:trunc(ih/2)*2,tpad=start_duration='+frames[0].ms/1000+':stop_mode=clone:stop_duration=1,format=yuv420p','-r','30','-fps_mode','cfr','-c:v','libx264','-preset','veryfast','-crf','19',...end)
}
function media({dir,events,duration,frames=[],mic=[],framesOnly=false,movie}){
 const {notes,controls}=unpack(events,duration)
 fs.mkdirSync(dir,{recursive:true})
 fs.writeFileSync(path.join(dir,'events.json'),JSON.stringify({notes,controls,events}))
 fs.writeFileSync(path.join(dir,'performance.mid'),midi(events))
 if(notes.length)render(path.join(dir,'piano.wav'),notes,duration)
 if(mic.length){
  const buf=Buffer.alloc(Math.ceil(duration*48)*2)
  for(const x of mic){const p=Math.round(x.ms*48)*2;fs.readFileSync(x.file).copy(buf,Math.max(0,p),Math.max(0,-p))}
  ff('-f','s16le','-ar','48000','-ac','1','-i',write(dir,'mic.raw',buf),path.join(dir,'mic.wav'))
  fs.unlinkSync(path.join(dir,'mic.raw'))
 }
 if(!framesOnly)camera({dir,frames,duration,hasNotes:notes.length,mic:mic.length,movie})
 if(movie)fs.rmSync(movie,{force:true})
 const selected=overview(frames,notes)
 return {count:notes.length,first:notes[0]?.ms,notes:notes.map(n=>[n.ms,n.key,n.v,n.release]),frames:selected.map(f=>f.ms),allFrames:frames.map(f=>f.ms),sound:notes.length?'piano.wav':mic.length?'mic.wav':null,mic:!!mic.length,video:!!frames.length&&!framesOnly}
}
function write(dir,name,data){const file=path.join(dir,name);fs.writeFileSync(file,data);return file}
export function overview(frames,notes){
 if(frames.length<=12)return frames
 const set=new Set()
 for(let i=0;i<6;i++){
   set.add(frames[Math.round((frames.length-1)*i/5)])
   const n=notes[Math.round((notes.length-1)*i/5)]
   if(n)set.add(frames.find(f=>f.ms>=n.ms)||frames.at(-1))
 }
 return [...set].sort((a,b)=>a.ms-b.ms)
}
function example({dir,source,field,from,to,values,line,phrase}){
 const score=field==='score'
 const durationFile=path.join(dir,'duration.json')
 if(score&&fs.existsSync(durationFile))return JSON.parse(fs.readFileSync(durationFile))
 fs.mkdirSync(dir,{recursive:true})
 const notes=phrase?.length?phrase.map(([ms,key,v,d])=>{
   if(![ms,key,v,d].every(Number.isFinite)||!Number.isInteger(key)||key<0||key>127||v<1||v>127||ms<0||!score&&ms>120000||d<=0||d>60000)throw Error('Invalid phrase')
   return {ms,key,v,release:ms+d,end:ms+d}
 }):edit(JSON.parse(fs.readFileSync(path.join(source,'events.json'))).notes,from,to,field,values,line)
 const duration=notes.reduce((m,n)=>Math.max(m,n.end+440),0)
 if(!notes.length||duration>600000)throw Error('Invalid phrase length')
 render(path.join(dir,'example.wav'),notes,duration)
 write(dir,'example.mid',midi(noteEvents(notes)))
 write(dir,'edit.json',JSON.stringify({field,from,to,values,line,notes}))
 if(score)write(dir,'duration.json',JSON.stringify({duration}))
 return {duration}
}
function annotate({source,dir,from,to,mark,speed,other,otherStart}){
 const [x,y,w,h]=mark.map(x=>Math.max(0,Math.min(1,Number(x))))
 const filters=['setpts=(PTS-STARTPTS)/'+speed,'scale=-2:540']
 if(w&&h)filters.push('drawbox=x=iw*'+x+':y=ih*'+y+':w=iw*'+w+':h=ih*'+h+':color=yellow@0.9:t=4')
 const args=(src,start)=>['-ss',String(start/1000),'-t',String((to-from)/1000),'-i',path.join(src,'review.mp4')]
 fs.mkdirSync(dir,{recursive:true})
 ff(...args(source,from),...(other?[...args(other,otherStart),'-filter_complex','[0:v]'+filters.join(',')+'[a];[1:v]scale=-2:540,setpts=(PTS-STARTPTS)/'+speed+'[b];[a][b]hstack=shortest=1']:['-vf',filters.join(',')]),'-an','-r','30','-c:v','libx264','-pix_fmt','yuv420p','-movflags','+faststart',path.join(dir,'example.mp4'))
}
function excerpt({file,dest,from,to}){
 fs.mkdirSync(path.dirname(dest),{recursive:true})
 ff('-ss',String(from/1000),'-i',file,'-t',String((to-from)/1000),'-c:a','pcm_s16le',dest)
}
function prune(files){for(const file of files)fs.rmSync(file,{force:true})}
function preload(note){
 const {file}=voice(note)
 if(!cache.has(file))decode([file])
}
const operations={media,example,annotate,excerpt,prune,preload}
parentPort?.on('message',({id,op,input})=>{try{parentPort.postMessage({id,result:operations[op](input)})}catch(e){parentPort.postMessage({id,error:e.message})}})
