import {prompts,teacherPrompt,exerciseTools} from './prompts.mjs'
import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {atomic} from './store.mjs'
import {schema as normalSchema,voiceSchema} from './contract.mjs'
import {noteEvents} from './music.mjs'
import {dynamicsView} from './dynamics.mjs'
import {library,loadExercise,saveExercise} from './exercise-library.mjs'
import {prepare,receipt} from './evidence.mjs'
import {withReview,saveReview,reviewSubject} from './review.mjs'
import {canDesign,hasScore,designer,designTask,designImages,proposeExercise,designFile} from './designer.mjs'
export {prepare}
const takeOf=(s,id)=>s.takes.find(t=>t.id===id)
const sentence=text=>({op:'say',text})
export const lessonText=reply=>[reply.opening?.join(' '),reply.text].filter(Boolean).join('\n\n')
// Only the opening sentences and readable text are public. A closing
// JSON quote marks a whole sentence, even with decimals or abbreviations.
export function streamLessonText(show,voice=false){
 let prefix=voice?'{"opening":[':'{"text":"',literal='',escaped=false,done=false
 const opening=[]
 return delta=>{
   if(done)return
   for(const char of delta){
     if(prefix){
       if(!char.trim())continue
       if(char!==prefix[0]){done=true;return}
       prefix=prefix.slice(1)
       if(!prefix&&!voice)literal='"'
       continue
     }
     if(voice&&!literal){
       if(char===']'){voice=false;prefix=',"text":"'}
       else if(char==='"')literal='"'
       continue
     }
     if(char==='"'&&!escaped){
       if(!voice){done=true;break}
       let line
       try{line=JSON.parse(literal+'"')}catch{done=true;return}
       literal=''
       if(line){
         opening.push(line)
         show(opening.join(' '),opening.slice())
       }
       continue
     }
     literal+=char
     escaped=char==='\\'&&!escaped
   }
   if(literal.length<2)return
   let text
   try{text=JSON.parse(literal+'"')}catch{return} // split JSON escape
   if(text.isWellFormed())show([opening.join(' '),text].filter(Boolean).join(voice?' ':'\n\n'))
 }
}
export const chunk=text=>{
 const items=[]
 for(const p of text.split('\n').filter(Boolean)){
  let part=''
  for(const word of p.split(' ')){
    part+=(part?' ':'')+word
    if(part.length>240&&['.','!','?'].includes(part.at(-1))){items.push(sentence(part));part=''}
  }
  if(part)items.push(sentence(part))
 }
 return items
}
export function actionsFrom(response){
 return (response.actions||[]).slice(0,48).flatMap(({op,args})=>{
  try{const a=JSON.parse(args);if(typeof a==='object'&&a)return [{...a,op}]}catch{}
  return []
 })
}
export async function teach(ctx,s,job) {
 const {store,c}=ctx,p=store.p,original=store.biography()
 const background=job.kind==='design'
 let {model,effort}=background?designer:job.rerun||p
 if(job.reviewId){model=designer.model;effort='medium'}
 const project=(job.kind==='question'||background)&&ctx.project
 const handoff=canDesign(ctx,job)
 let edit=false,before,cwd=ctx.project?.root
 // A reroll has its own conversation so changing the model for this exercise
 // does not detach the teacher's thread, reuse a different score or change defaults.
 if(background)s={...s,thread:null,carryHistory:false,threadVideo:false}
 // A follow-up can finish before the active lesson or software change.
 // Only the regular teacher thread owns the session's attachment cursors.
 const side=job.parallel||job.kind==='question'&&job.chatId
 if(side)s={...s,thread:null,sent:[],carryHistory:true,threadVideo:false}
 if(job.rerun)s={...s,thread:null,sent:[],carryHistory:false,observations:[],piece:job.piece,
   pages:s.pages.filter(page=>job.pages.includes(page.id)).map(page=>({...page}))}
 const base=job.streamVoice?voiceSchema:normalSchema
 const schema=job.reviewId?withReview(base,ctx.availableTips):base
 if(!ctx.info?.models?.length)throw Error('Connect ChatGPT to review.')
 // A resumed model thread still contains images from previous turns. Move
 // the discussion across once without those attachments, and resend the score.
 const hadCamera=s.threadVideo??(s.thread&&s.takes.some(t=>t.video||t.frames?.length))
 if(!job.rerun&&!p.fullVideo&&hadCamera){
   s.thread=null;s.sent=[];s.threadVideo=false;s.carryHistory=true
   ctx.attached.delete(s.id)
 }
 if(background||job.rerun||side||!ctx.attached.has(s.id)||s.model!==model){
   const prompt=teacherPrompt(store.teaching())
   if(s.model!==model){s.thread=null;s.sent=[]}
   s.thread=await c.thread({id:s.thread,model,effort,prompt,cwd:cwd||store.file('work'),research:!background})
   if(background||job.rerun||side)job.threadId=s.thread
   else{ctx.attached.add(s.id);s.model=model;store.save(s)}
 }
 const page=s.pages.find(x=>x.id===job.pages?.at(-1))
 const known=page?page.context:s.piece
 let result,reply,actions,extra,evidence,labels=[],receipts=[],searched=false
 const usedWeb=result=>result.items.some(i=>i.type==='webSearch')
 if(background){
   // Give the designer the approved passage on its own thread. The teacher
   // remains available on the original thread throughout the build.
   const score=s.messages.find(m=>m.id===job.scoreId)
   const studio={library:library(store),savedScores:s.messages.filter(hasScore).map(m=>({id:m.id,title:m.scoreTitle,notation:m.notation,settings:m.exercisePlan})),active:job.live,notation:score?.notation,settings:score?.exercisePlan,
     saved:score?.exerciseState,result:s.exerciseResults?.findLast(r=>r.id===job.scoreId),
     designFile:project?designFile(store,job):undefined}
   if(job.cancelled)throw Error('Cancelled')
   job.stage='Building with Ultra…';ctx.update()
   const request=[prompts.Build,job.goal,prompts.Creation,exerciseTools].join('\n\n')
   result=await c.turn(s.thread,JSON.stringify({request,studentRequest:job.request,student:original,context:job.context,studio}),
     {model,effort,schema,images:designImages(store,s,job.pages),scratch:!!project,edit:false})
   if(job.cancelled)throw Error('Cancelled')
   reply=JSON.parse(result.text)
   actions=actionsFrom(reply)
 }else for(let pass=0;pass<2;pass++){
   evidence=await prepare(ctx,s,job,extra,model)
   if(job.cancelled)throw Error('Cancelled')
   if(s.carryHistory){
     const end=job.replyTo?s.messages.findIndex(m=>m.id===job.replyTo):ctx.draft?.index
     const history=s.messages.slice(0,end)
       .filter(m=>!job.chatId||(m.chatId||m.replyTo||m.reviewId||m.id)===job.chatId)
       .map(m=>({user:!!m.user,takes:m.ids,text:m.text}))
     evidence.text=JSON.stringify({...JSON.parse(evidence.text),history})
   }
   if(evidence.files.length||evidence.images.length>evidence.attached.length)s.threadVideo=true
   else s.threadVideo??=false
   job.request=Date.now()
   result=await c.turn(s.thread,evidence.text,{model,effort,images:evidence.images,audio:evidence.audio,schema,video:!!evidence.files.length,edit,scratch:false,cwd})
   delete s.carryHistory
   if(job.cancelled)throw Error('Cancelled')
   if(usedWeb(result))searched=true
   const delivery=receipt(evidence,result.items)
   if(delivery.received&&evidence.freePlayEnd)s.sentFreePlay={thread:s.thread,count:evidence.freePlayEnd}
   if(delivery.received&&evidence.gradesEnd)s.sentGrades={thread:s.thread,count:evidence.gradesEnd}
   receipts.push(delivery)
   s.sent=[...new Set([...(s.sent||[]),...delivery.attached])]
   if(delivery.received)labels.push(...evidence.labels)
   reply=JSON.parse(result.text)
   actions=actionsFrom(reply);extra=actions.find(a=>a.op==='inspect')
   if(!extra||!takeOf(s,extra.take))break
 }
 const change=!background&&project&&actions.find(a=>a.op==='edit')
 if(job.reviewId){
   reply.notation=''
   actions=actions.filter(a=>!['design','exercise','artifact'].includes(a.op))
 }
 const task=!job.reviewId&&!change&&!background&&!job.rerun&&job.kind!=='end'&&designTask(reply,actions)
 let proposal
 if(task){
   if(!handoff)throw Error('Astra Ultra is unavailable. Your exercise is unchanged.')
   const direct=job.kind==='question'||job.kind==='choice'
   const together=direct&&actions.some(a=>a.op==='design')&&lessonText(reply)
   if(direct&&!together&&ctx.draft?.id===job.id){
     ctx.draft.text='';ctx.draft.opening=[]
     ctx.readText=null
   }
   if(!direct)task.context||=lessonText(reply)
   proposal=await proposeExercise(ctx,s,job,task,reply.transcript||job.text)
   if(job.cancelled)throw Error('Cancelled')
   if(direct){
     reply={text:together||proposal.text,transcript:reply.transcript}
     actions=together?actions.filter(a=>!['design','exercise','artifact','say'].includes(a.op)):[]
     model=designer.model;effort=designer.effort
   }else{
     reply.notation=''
     actions=actions.filter(a=>!['design','exercise','artifact'].includes(a.op)).map(({practice,...a})=>a)
   }
 }
 let lookup,changes,releaseEdit,first,firstActions
 try{
  if(change){
    // Serialize only the writable snapshots. Questions and score work stay live.
    const preceding=ctx.editing
    ctx.editing=new Promise(resolve=>{releaseEdit=resolve})
    if(preceding){
      job.stage='Waiting for previous edit';ctx.update()
      await preceding
      if(job.cancelled||ctx.closed)throw Error('Cancelled')
    }
    if(handoff){model=designer.model;effort=designer.effort}
    edit=true
    before=project.snapshot()
    cwd=before.root
    job.stage='Editing Piano';ctx.update()
    result=await c.turn(s.thread,prompts.Edit+'\n'+(change.goal||job.text),{model,effort,schema,edit,cwd})
    if(job.cancelled)throw Error('Cancelled')
    searched||=usedWeb(result)
    first=reply;firstActions=actions
    reply=JSON.parse(result.text)
    actions=actionsFrom(reply)
  }
  // A title alone is insufficient. Ask for the actual search if the first turn skipped it.
  lookup=!edit&&!job.reviewId&&!background&&!proposal&&reply.exercise&&(job.kind==='page'||(!known?.sources?.length&&reply.exercise!==job.title))
  if(lookup&&!searched){
    const request=prompts.Lookup
    try{
      const followup=await c.turn(s.thread,request,{model,effort,schema,edit,cwd})
      if(usedWeb(followup)){
        reply=JSON.parse(followup.text)
        result=followup;searched=true;actions=actionsFrom(reply)
      }
    }catch(error){if(job.cancelled)throw error}
    if(job.cancelled)throw Error('Cancelled')
  }
  if(ctx.busy===job&&['auto','manual'].includes(job.kind)){
    job.stage='Preparing lesson…';ctx.update()
  }
  if(edit&&result.items.some(i=>i.type==='commandExecution'||i.type==='fileChange')){
    job.stage='Rebuilding Piano';ctx.update()
    try{changes=await project.publish(before)}
    catch(error){
      if(job.cancelled)throw error
      result=await c.turn(s.thread,prompts.Repair+'\n'+(error.stderr||error.message),{model,effort,schema,edit,cwd})
      if(job.cancelled)throw Error('Cancelled')
      changes=await project.publish(before)
      reply=JSON.parse(result.text);actions=actionsFrom(reply)
    }
    if(changes?.some(dir=>dir!=='native'))ctx.refresh={host:ctx.refresh?.host||changes.includes('host')}
  }
  if(first){
    reply.transcript||=first.transcript
    const answer=lessonText(first)
    if(answer){
      reply.text=[answer,lessonText(reply)].filter(Boolean).join('\n\n')
      reply.opening=[]
      actions=[...firstActions,...actions].filter(a=>!['edit','say'].includes(a.op))
    }
  }
 }finally{releaseEdit?.();before?.release()}
 const at=Date.now(),turn={model,effort,changes,id:result.id,kind:job.kind,ids:job.ids,text:lessonText(reply),notation:reply.notation,choices:reply.choices||[],actions:[],labels:[...new Set(labels)],calls:receipts.flatMap(r=>r.calls),movies:receipts.flatMap(r=>r.movies),unverified:receipts.some(r=>!r.received),at,drill:reply.drill}
 if(['auto','manual'].includes(job.kind)){
   const {title,drill,pages,notation,piece}=job
   turn.subject={title,drill,pages,notation,piece}
   if(job.rerun){turn.rerunOf=job.rerun.id;turn.notation='';turn.drill=''}
 }
 // A new score, a selected range and a retry all go through the same
 // engraver and MIDI grader. Keep the previous score addressable in chat.
 const exercise=actions.find(a=>a.op==='exercise')
 if(exercise?.review&&!job.rerun){
   const owner=s.messages.find(m=>m.id===exercise.review&&m.practice)
   if(!owner)throw Error('This review has no saved drill.')
   turn.openPractice={id:owner.id,mode:exercise.mode||'drill'}
 }else if(background&&exercise?.template&&!exercise.html&&!exercise.htmlFile){
   Object.assign(turn,loadExercise(store,exercise.template))
 }else if(exercise&&!job.rerun){
   const {op,source,htmlFile,template,...settings}=exercise
   if(htmlFile&&project){
     const file=designFile(store,job)
     settings.html=fs.readFileSync(file,'utf8')
     fs.unlinkSync(file)
   }
   if(settings.dynamics&&!settings.html)settings.html=dynamicsView(typeof settings.dynamics==='string'?JSON.parse(settings.dynamics):settings.dynamics)
   const prior=source&&source!=='current'?s.messages.find(m=>m.id===source&&hasScore(m)):
     s.messages.find(m=>m.id===job.scoreId&&hasScore(m))||(!background?s.messages.findLast(hasScore):undefined)
   const reuse=!reply.notation&&source!=='none'
   turn.notation=reply.notation||(reuse&&prior?.notation)||''
   turn.exercisePlan={...(reuse?prior?.exercisePlan:null),...settings}
   if(reuse&&turn.exercisePlan.html===prior?.exercisePlan?.html)turn.exerciseState=prior?.exerciseState
   if(reuse&&prior&&('timing' in settings||'html' in settings)&&
     ['from','to','bpm','tolerance','reference'].every(k=>turn.exercisePlan[k]===prior.exercisePlan?.[k])){
     const last=s.exerciseResults?.findLast(r=>r.attacks)
     if(last&&(last.id===prior.id||last.id===prior.displayResult))turn.displayResult=last.id
   }
   if(!hasScore(turn))throw Error('No score attached to this exercise.')
 }
 for(const a of actions.filter(a=>a.op==='review')){
   const owner=s.messages.find(m=>m.review&&m.review.id===a.id)
   if(!owner)continue
   const r=owner.review
   if(a.anchors){r.anchors=a.anchors;r.version++}
   if(a.marks){r.marks=a.marks;r.version++}
   if(a.mark){
     if(a.index==null)a.index=r.marks.push(a.mark)-1
     else r.marks[a.index]={...r.marks[a.index],...a.mark}
     r.version++
   }
   if(a.remove){r.marks.splice(a.index,1);r.version++}
   if(a.remove||a.index==null)continue
   turn.links??=[]
   turn.links.push({id:r.id,index:a.index,after:a.after})
 }
 if(job.kind==='question')turn.relatedReview=job.reviewView?.id||s.messages.findLast(m=>m.reviewId&&m.ids.includes(job.ids[0]))?.reviewId
 if(proposal)turn.proposal=proposal
 if(searched&&reply.sources?.length){
   turn.sources=reply.sources
   if(reply.exercise&&reply.reference){
     const context={summary:reply.reference,sources:turn.sources}
     if(page&&(job.kind==='page'||page.title===reply.exercise||!page.context))page.context=context
     if(!page){s.title=reply.exercise;s.piece=context}
   }
 }else if(lookup&&turn.text)ctx.notice('Publisher lookup unavailable for this piece.')
 else if(known?.sources?.length&&['auto','manual'].includes(job.kind))turn.sources=known.sources
 if(job.question&&!job.question.piano){
   const message=s.messages.find(m=>m.id===job.question.id)
   if(message)message.text=reply.transcript||'Voice question'
 }
 if(job.kind==='page'&&page&&reply.exercise){
   page.title=reply.exercise
   if(page.active)s.title=page.title
 }
 if(!background&&!job.rerun&&!job.cancelled&&!s.test)store.remember(s,job,reply.profile,original)
 if(!background&&!job.rerun&&reply.observation){
   const item={session:s.id,date:new Date(s.stamp).toLocaleDateString(),takes:job.ids,note:reply.observation}
   s.observations.push(item)
   if(!s.test&&!s.takes.some(t=>t.fixture))store.put('memory',[...(store.get('memory')||[]),item])
 }
 const here=s.dir+'/turns/'+job.id
 const manifest=[]
 let timing
 const append=(a)=>turn.actions.push(a)
 const hasSay=actions.some(a=>a.op==='say')
 if(!hasSay&&reply.text&&!reply.opening?.length)turn.actions.push(...chunk(reply.text))
 for(const [i,a] of actions.entries()){
  const t=takeOf(s,a.take),dir=here+'/'+i,abs=store.file(dir)
  const from=Number(a.from),to=Math.min(t?.duration||0,Number(a.to))
  const range=t?.ready&&Number.isFinite(from)&&from>=0&&to>from
  try{
   if(a.op==='say'&&typeof a.text==='string')turn.actions.push(...chunk(a.text).map(x=>({...x,tone:a.tone})))
   if(a.op==='pause')append({op:a.op,ms:Number(a.ms)})
   if(a.op==='click'||a.op==='count')append({op:a.op,bpm:Number(a.bpm),accent:Number(a.accent),beats:Number(a.beats)})
   if(a.op==='metronome')turn.metronome={bpm:Number(a.bpm),accent:Number(a.accent)||0}
   if(a.op==='widget'&&typeof a.html==='string'&&a.html.length<500000){
     turn.widgets??=[]
     turn.widgets.push({op:a.op,title:a.title,html:a.html})
   }
   const dry=a.op==='play'&&a.pedal===false
   if(a.op==='play'&&!dry&&range){
     if(t.sound)append({op:'play',file:t.dir+'/'+t.sound,from,to,take:t.id})
     else if(p.fullVideo&&t.video)append({op:'film',file:t.dir+'/review.mp4',from,to,take:t.id})
   }
   if(((dry||['time','touch'].includes(a.op))&&range)||a.op==='compose'){
     const field=dry?'dry':a.op==='time'?'ms':a.op==='touch'?'v':'compose'
     const {duration}=await ctx.media.run('example',{dir:abs,source:t&&store.file(t.dir),field,from,to,values:a.values,line:a.line,phrase:a.op==='compose'?a.phrase:null})
     const example={op:'example',file:dir+'/example.wav',field,duration,from:0,origin:t?.id,range:[from,to]}
     append(example)
     if(field==='ms'&&a.practice)timing={example,practice:a.practice,line:a.line}
   }
   if(p.fullVideo&&a.op==='film'&&range&&t.video){
     const other=takeOf(s,a.other)
     await ctx.media.run('annotate',{dir:abs,source:store.file(t.dir),from,to,mark:Array.isArray(a.mark)?a.mark:[],speed:[.25,.5,1].includes(a.speed)?a.speed:.5,other:other?.video?store.file(other.dir):null,otherStart:Math.max(0,a.otherStart||0)})
     append({op:'film',file:dir+'/example.mp4',from:0,take:t.id,range:[from,to]})
   }
   if(a.op==='artifact'&&typeof a.html==='string'&&a.html.length<500000){
     atomic(store.file(dir,'index.html'),a.html)
     append({op:'artifact',title:String(a.title),html:a.html,file:dir+'/index.html'})
   }
   if(a.op==='build'&&job.typed&&job.text&&ctx.epoch===job.epoch)ctx.build(job.text,s)
   if(a.op==='prompt'&&job.typed&&ctx.epoch===job.epoch&&typeof a.text==='string'){
     atomic(store.profile,a.text);ctx.attached.delete(s.id)
   }
   if(fs.existsSync(abs))for(const name of fs.readdirSync(abs)){
    const file=path.join(abs,name)
    manifest.push({id:randomUUID(),file:dir+'/'+name,source:t?.id,from,to,bytes:fs.statSync(file).size,derived:true,mime:({'.wav':'audio/wav','.mid':'audio/midi','.mp4':'video/mp4','.html':'text/html','.json':'application/json'})[path.extname(name)]})
   }
  }catch(e){ctx.notice('One example could not play. '+e.message.slice(0,140))}
 }
 if(!hasSay&&reply.text&&reply.opening?.length)turn.actions.push(...chunk(reply.text))
 // Consecutive spoken paragraphs are a single utterance. Keep demos and intentional pauses in place.
 turn.actions=turn.actions.reduce((timeline,action)=>{
   const last=timeline.at(-1)
   if(action.op==='say'&&last?.op==='say'&&last.text.length+action.text.length+2<=p.maxChars)last.text+='\n\n'+action.text
   else timeline.push(action)
   return timeline
 },[])
 if(reply.opening?.length)turn.actions.unshift(...reply.opening.filter(Boolean).map(sentence))
 if(timing){
   const {example,practice,line}=timing
   const mine=turn.actions.find(a=>matches(a,example))
   if(mine){
     const {rows}=playable(store,[mine,example])[0].passage
     const {groups,focus,start,count,pulse,tolerance,notes}=practice
     // The short line and the full phrase share the same corrected MIDI attacks.
     const attacks=rows.map(row=>row.bars.filter(n=>n[0]>=0))
     if(Array.isArray(groups)&&groups.every(n=>Number.isInteger(n)&&n>0)&&
        attacks.every(notes=>notes.length===groups.reduce((a,b)=>a+b,0))&&
        [focus,start,count].every(Number.isInteger)&&start>=0&&start<focus&&focus<start+count&&
        start+count<=groups.length&&
        Number.isFinite(pulse)&&pulse>0&&Number.isFinite(tolerance)&&tolerance>0){
       example.practiceId=turn.id
       turn.practice={title:takeOf(s,mine.take).title,take:mine.take,play:turn.actions.indexOf(mine),
         target:turn.actions.indexOf(example),groups,focus,start,count,pulse,tolerance,notes,line,
         rows:rows.map((row,i)=>({duration:row.duration,bars:attacks[i].map(([ms,key])=>[ms,key])}))}
     }
   }
 }
 if(job.reviewId&&reply.review){
   const take=takeOf(s,job.ids[0]),r=reply.review
   turn.review=saveReview(store,s,take,job,reviewSubject(s,take),r,job.startedAt)
   if(!s.test&&!take.fixture&&r.tipTopics)store.put('tipTopics',r.tipTopics)
   job.needsDesigner=r.needsDesigner
 }
 if(background&&turn.exercisePlan?.html&&(exercise.html||exercise.htmlFile)&&!job.cancelled){
   saveExercise(store,turn,[job.title||s.title,turn.text||job.goal].filter(Boolean).join(' · '))
 }
 atomic(store.file(here,'manifest.json'),{version:1,session:s.id,model,job,turn,receipts,evidence:reply.evidence||[],manifest})
 return turn
}
const matches=(original,edit)=>original.op==='play'&&edit.op==='example'&&['ms','v'].includes(edit.field)&&
 edit.origin===original.take&&edit.range?.[0]===original.from&&edit.range?.[1]===original.to
export function playable(store,actions,startIndex=0,context=actions){
 const clips=new Map()
 function clip(a){
   if(clips.has(a))return clips.get(a)
   const dir=path.dirname(store.file(a.file)),mine=a.op==='play'
   const file=path.join(dir,mine?'events.json':'edit.json')
   if(!fs.existsSync(file))return
   const {notes,events}=JSON.parse(fs.readFileSync(file))
   const start=a.from||0,end=a.to??a.duration
   // Both rows use time relative to the same passage. The edited WAV
   // can last longer than the student's original excerpt.
   const bars=notes.filter(n=>n.ms<end&&n.end>start).map(n=>[n.ms-start,n.key,n.v,Math.min(end,n.end)-start])
   const row={label:mine?'Yours':a.field==='ms'?'Timing':a.field==='v'?'Touch':a.field==='dry'?'Pedal off':'Example',duration:end-start,bars}
   const data={row,events:store.p.destination?(mine?events:noteEvents(notes)):undefined}
   clips.set(a,data)
   return data
 }
 return actions.map((a,i)=>{
   if(a.op==='say')return {...a,speechIndex:startIndex+i}
   if(a.op!=='play'&&a.op!=='example')return a
   const active=clip(a)
   if(!active)return a
   const mine=a.op==='play'
   const other=context.find(b=>mine?matches(a,b):matches(b,a))
   const pair=other&&clip(other)
   const rows=pair?(mine?[active.row,pair.row]:[pair.row,active.row]):[active.row]
   const passage=active.row.bars.length?{rows,active:rows.indexOf(active.row),from:a.from||0,replay:a.replay}:undefined
   if(passage&&(a.take||a.origin))passage.take=a.take||a.origin
   if(passage&&a.origin&&a.range)passage.origin=a.range[0]
   if(passage&&pair)passage.practiceId=(mine?other:a).practiceId
   return {...a,events:active.events,passage}
 }).filter(a=>a.op!=='artifact')
}
