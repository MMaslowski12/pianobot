import {prompts} from './prompts.mjs'
import {tips} from './tips.mjs'
import fs from 'node:fs'
import {playable} from './lesson.mjs'
import {randomUUID,createHash} from 'node:crypto'
import {designer,canDesign,hasScore,designFile} from './designer.mjs'
import {prepare} from './evidence.mjs'
import {atomic} from './store.mjs'
import {dynamicsView} from './dynamics.mjs'
import {library,loadExercise,saveExercise} from './exercise-library.mjs'

const object=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false})
const list=items=>({type:'array',items}),str={type:'string'},num={type:'number'},int={type:'integer'}
const schema=object({
 scoreId:str,notation:str,
 anchors:list(object({bar:int,beat:num,pass:int,ms:num,beatMs:num})),
 marks:list(object({bar:int,beat:num,pass:int,hand:{type:'string',enum:['R','L','both']},
   kind:{type:'string',enum:['pitch','time','volume','accent','hold','hands','missing','extra','pedal','other']},
   tag:str,detail:str,from:num,to:num})),
 exercise:object({title:str,play:str,template:str,from:int,to:int,notation:str,reference:int,tolerance:num,timing:{type:'boolean'},bpm:num,html:str,htmlFile:{type:'boolean'},dynamics:str})
})

// A single structured answer can already drive the score and built-in grader.
// Only custom grading or unresolved notation needs a separate design turn.
const {scoreId,notation,anchors,marks}=schema.properties
export const withReview=(base,topics=Object.keys(tips))=>object({...base.properties,review:object({
 scoreId,notation,anchors,marks,
 ...(topics.length?{tipTopics:{...list({type:'string',enum:topics}),description:prompts['Random tips']}}:{}),
 exercise:object({title:str,play:str,from:int,to:int,notation:str,reference:int,tolerance:num,timing:{type:'boolean'},bpm:num}),
 needsDesigner:{type:'boolean'}
})})

export function sourceAtStart(ctx){
 const {s,score}=ctx
 const m=s.messages.find(m=>m.id===score?.id&&hasScore(m))
 if(!m||(!score.visible&&s.pages.some(p=>p.active)))return
 return {id:m.id,steps:score.steps}
}
export function reviewSubject(s,take){
 const source=take.score
 const m=source?s.messages.find(m=>m.id===source.id):null
 const {from,to,bpm,reference,tolerance}=m?.exercisePlan||{}
 return {title:m?.scoreTitle||take.title,notation:m?.notation,from,to,bpm,reference,tolerance,steps:source?.steps}
}
export function planReview(ctx,s,job,take){
 if(!['auto','manual'].includes(job.kind)||!take?.count||!canDesign(ctx,job))return
 const subject=reviewSubject(s,take)
 if(job.kind==='manual'&&!subject.notation&&!take.pages?.length&&!take.score)return
 job.reviewId=job.id
 job.stage='Comparing take and preparing exercise'
 return subject
}

export function startReview(ctx,s,job,take,subject,msg){
 const work={id:job.id,take:take.id,startedAt:Date.now(),session:s.id,stage:'Marking score and preparing exercise'}
 ctx.reviews.set(work.id,work)
 const lesson={text:msg.text,comparison:msg.actions.find(a=>a.op==='play'),review:msg.review}
 const finish=patch=>{
   if(work.cancelled||ctx.closed)return
   const target=ctx.s.id===s.id?ctx.s:ctx.store.read(s.id)
   const msg=target?.messages.find(m=>m.reviewId===job.id)
   if(msg){
     Object.assign(msg,patch)
     if(target===ctx.s)ctx.update(true)
     else ctx.store.save(target,false)
   }
 }
 work.promise=review(ctx,s,take,job,subject,work,lesson).then(review=>finish({review})).catch(error=>{
   finish({reviewError:error.message.slice(0,180)})
 }).finally(()=>{
   ctx.reviews.delete(job.id)
   if(!ctx.closed)fs.rmSync(designFile(ctx.store,work),{force:true})
   if(ctx.s.id===s.id)ctx.update()
 })
 return work
}

async function review(ctx,s,take,job,subject,work,lesson){
 const {store,c}=ctx
 const source={...s,sent:[],thread:null,pages:s.pages.filter(p=>take.pages?.includes(p.id))}
 const evidence=await prepare(ctx,source,{...job,id:work.id+'-score',pages:take.pages,freePlayEnd:0},null,designer.model)
 const data=JSON.parse(evidence.text)
 const recording=data.takes[0]
 const {notes}=JSON.parse(fs.readFileSync(store.file(take.dir,'events.json')))
 recording.notes=notes.map(n=>[n.ms,n.key,n.v,n.release,n.c,n.rv??null,n.end])
 const studio={library:library(store),designFile:ctx.project?designFile(store,work):undefined,results:data.studio?.results,
   savedScores:[...data.studio.scores,...data.studio.reviewScores],active:subject}
 const input={studio,lesson,student:data.student,context:data.recent,drill:job.drill,pages:data.pages,
   previous:s.messages.filter(m=>m.review).map(m=>({take:m.review.take,text:m.text})),
   notesFormat:data.notesFormat,eventsFormat:data.eventsFormat,recording}
 const prompt=[prompts['Detailed review']]
 if(evidence.files.length)prompt.push(prompts['Review movie'])
 work.threadId=await c.thread({...designer,prompt:prompt.join('\n\n'),cwd:ctx.project?.root||store.file('work')})
 if(work.cancelled)throw Error('Cancelled')
 const result=await c.turn(work.threadId,JSON.stringify(input),{...designer,schema,scratch:!!ctx.project,
   images:evidence.images,audio:evidence.audio,video:!!evidence.files.length})
 const r=JSON.parse(result.text)
 if(work.cancelled||ctx.closed)return
 return saveReview(store,s,take,job,subject,r,job.startedAt,ctx.project&&designFile(store,work),(lesson.review?.version||0)+1)
}

export function saveReview(store,s,take,job,subject,r,startedAt,designPath,version=1){
 const chosen=r.scoreId&&(s.messages.find(m=>m.id===r.scoreId&&m.notation)||
   s.messages.find(m=>m.review?.id===r.scoreId)?.review)
 const selection=chosen?chosen.exercisePlan||chosen:subject
 const review={id:job.id,take:take.id,integrated:true,title:take.title||subject.title,notation:r.notation||chosen?.notation||subject.notation,
   from:r.notation?undefined:selection.from,to:r.notation?undefined:selection.to,anchors:r.anchors,marks:r.marks,version,elapsed:Date.now()-startedAt}
 if(r.exercise?.template&&!r.exercise.html&&!r.exercise.htmlFile){
   const {title,play,template}=r.exercise
   review.drill={title,play,...loadExercise(store,template)}
 }else if(r.exercise?.play){
   const {title,play,notation,from,to,reference,tolerance,bpm,html,htmlFile,dynamics}=r.exercise
   const plan={from:from||undefined,to:to||undefined,reference:reference||undefined,
     tolerance:tolerance||undefined,bpm:bpm||null}
   if(r.exercise.timing===false)plan.timing=false
   if(htmlFile&&designPath)plan.html=fs.readFileSync(designPath,'utf8')
   else if(html)plan.html=html
   else if(dynamics)plan.html=dynamicsView(typeof dynamics==='string'?JSON.parse(dynamics):dynamics)
   if(notation||review.notation||plan.html)
     review.drill={title,play,notation:notation||review.notation,exercisePlan:plan}
   if(plan.html&&(html||htmlFile))saveExercise(store,review.drill,[review.title,title,play].filter(Boolean).join(' · '))
 }
 atomic(store.file(s.dir,'turns',job.id,'review.json'),review)
 return review
}

export function openDrill(ctx,msg){
 const drill=msg?.review?.drill
 if(!drill||ctx.current)return
 const id=randomUUID()
 ctx.player.stop()
 ctx.s.messages.push({id,kind:'design',model:msg.model,effort:msg.effort,ids:[msg.review.take],
   text:drill.play,actions:[],notation:drill.notation,exercisePlan:drill.exercisePlan,reviewSource:msg.review.id})
 ctx.update(true)
}

export function practiseBars(ctx,msg,from,to){
 const r=msg?.review
 if(ctx.current||!r?.notation)return
 ctx.player.stop()
 const label=from===to?'Bar '+from:'Bars '+from+'–'+to
 ctx.s.messages.push({id:randomUUID(),kind:'design',ids:[r.take],reviewSource:r.id,
   text:label,actions:[],notation:r.notation,exercisePlan:{from,to,reviewBars:true}})
 ctx.update(true)
}

// Reuse the same sampler, selected speaker or MIDI destination and playback
// clock as lesson excerpts. A slow render cannot start over a newer take.
export async function reviewAudio(ctx,msg,a){
 const r=msg?.review,s=ctx.s,t=s.takes.find(t=>t.id===r?.take)
 if(ctx.current||!t?.ready)return
 const player=ctx.player
 player.stop()
 const serial=player.serial
 const at=Math.max(0,a.at??a.from)
 let action
 if(a.phrase?.length){
   const key=createHash('sha256').update(JSON.stringify(a.phrase)).digest('hex')
   const dir=s.dir+'/turns/'+r.id+'/reference/'+key
   const result=await ctx.media.run('example',{dir:ctx.store.file(dir),phrase:a.phrase,field:'score'})
   // Keep the rendered phrase intact. Seeking only moves its playback offset.
   action={op:'example',field:'score',file:dir+'/example.wav',from:at-a.from,duration:result.duration,
     to:a.loop?a.to-a.from:Math.min(result.duration,a.to-a.from)}
 }else if(t.sound){
   action={op:'play',file:t.dir+'/'+t.sound,take:t.id,from:at,to:Math.min(t.duration,a.to)}
 }
 if(!action||action.from>=action.to||player.serial!==serial||ctx.current||ctx.closed||s!==ctx.s)return
 // The note rows cover the entire loop, even when switching midway through it.
 const start=a.track==='score'?0:a.from
 const length=Math.min(t.duration,a.to)-a.from
 const [clip]=playable(ctx.store,[a.loop?{...action,from:start,to:start+length}:action])
 clip.passage??={from:clip.from,active:0,rows:[{bars:[],duration:clip.to-clip.from}]}
 if(a.loop){
   clip.reviewLoop={start,length}
   clip.from=at-a.from
   clip.to=length
   clip.passage.from=0
   if(clip.events)clip.events=clip.events.filter(e=>e.ms>=start&&e.ms<start+length).map(e=>({...e,ms:e.ms-start}))
 }
 clip.passage.review={id:r.id,track:a.track,at:a.loop?a.from:at,loop:!!a.loop}
 player.play([clip],true)
}
