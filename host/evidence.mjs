import fs from 'node:fs'
import {prompts} from './prompts.mjs'
import practicePlan from '../ui/grading.js'
import {randomUUID} from 'node:crypto'
import {hasScore,canDesign} from './designer.mjs'

function spaced(frames,limit){
 const count=Math.min(frames.length,limit)
 return Array.from({length:count},(_,i)=>frames[Math.round(i*(frames.length-1)/Math.max(1,count-1))])
}

// Number attachments in the same order as Codex.turn: first all images, then all audio.
// A page is reused only inside the thread which received that exact revision.
export async function prepare(ctx,s,job,more,model=ctx.p.model){
 const {store}=ctx,images=[],audio=[],files=[],labels=[],takes=[],attached=[],pages=[]
 const inputs=ctx.info.models.find(m=>m.id===model)?.inputs||['text']
 const canSee=inputs.includes('image'),canHear=inputs.includes('audio')
 let question
 if(job.question?.piano&&!more){
   const {dir,file,duration}=job.question
   const {notes,controls,events}=JSON.parse(fs.readFileSync(store.file(dir,'events.json')))
   question={source:prompts['Piano message'],
     duration,events:events.map(e=>[e.ms,...e.bytes]),controls,
     notes:notes.map(n=>[n.ms,n.key,n.v,n.release,n.c,n.rv??null,n.end])}
   labels.push('MIDI')
   if(canHear){question.audio=audio.push(store.file(file));labels.push('Rendered piano')}
 }else if(job.question&&!more){
   if(!canHear)throw Error('Choose an audio-capable model for spoken questions.')
   question={audio:audio.push(store.file(job.question.file)),source:prompts['Voice question']}
   labels.push('Voice question')
 }
 const ids=more?[more.take]:job.ids
 const selected=new Set(job.kind==='end'&&!more?[ids[0],ids[Math.floor(ids.length/2)],...ids.slice(-2)]:ids)
 const pageIDs=[...new Set([...(job.pages||[]),...ids.flatMap(id=>s.takes[id-1]?.pages||[])])]
 for(const id of pageIDs){
   const page=s.pages.find(x=>x.id===id)
   if(!page)continue
   const item={page:id,title:page.title,context:page.context}
   if(!canSee)item.image='unavailable'
   else if(s.sent?.includes(id))item.image='earlier in this thread'
   else{
     item.image=images.push(store.file(page.file))
     attached.push(id);labels.push('Page '+id)
   }
   pages.push(item)
 }
 const withFrames=s.takes.filter(t=>selected.has(t.id)&&t.frames?.length)
 const frameBudget=Math.max(1,Math.floor((26-images.length)/Math.max(withFrames.length,1)))
 let frameCount=0
 for(const id of ids){
  const t=s.takes.find(t=>t.id===id)
  if(!t?.ready)continue
  const {notes,controls,events}=JSON.parse(fs.readFileSync(store.file(t.dir,'events.json')))
  const from=more?Math.max(0,more.from):0,to=more?Math.min(t.duration,more.to):t.duration
  const within=e=>e.ms>=from&&e.ms<=to
  const item={take:id,page:t.pages,exercise:t.title,fixture:t.fixture,duration:t.duration,gaps:t.gaps,attacks:notes.length,manual:t.manual}
  if(t.practiceId&&['auto','manual'].includes(job.kind)){
    const review=s.messages.find(m=>m.id===t.practiceId)
    if(review?.practice){
      const lesson=review.practice,plan=practicePlan(lesson)
      const check=plan.check(notes,true)
      item.phraseCheck={take:lesson.take,previousLesson:review.text,groups:lesson.groups,
        targetMsAndKeys:lesson.rows[1].bars,focusIndex:plan.focusNote,anchorIndex:plan.anchor,
        originalErrorMs:plan.originalError,toleranceMs:lesson.tolerance,
        ...check.complete&&!check.pitchError?{newErrorMs:check.error,phrasePassed:check.ok}:{}}
    }
  }
  if(t.release!=null)item.lastReleaseMs=(t.release-t.start)/1000
  if(more)item.windowMs=[from,to]
  const rows=notes.filter(within).map(n=>[n.ms,n.key,n.v,n.release,n.c,n.rv??null,n.end])
  item.notes=rows.length>1500?[...rows.slice(0,700),'middle omitted, available via inspect',...rows.slice(-700)]:rows
  item.controls=controls.filter(within)
  if(more)item.events=events.filter(within).map(e=>[e.ms,...e.bytes])
  else if(events.length<=2000)item.events=events.map(e=>[e.ms,...e.bytes])
  else item.raw='Available by time range via inspect'
  if(events.length)labels.push('MIDI')
  takes.push(item)
  if(!selected.has(id)){item.media='Indexed only';continue}
  if(t.video&&store.p.fullVideo&&ctx.nativeVideo&&!more){
    item.movie=store.file(t.dir,'review.mp4')
    item.soundtrack=t.count?'synthesized from MIDI':t.mic?'recorded mic':'none'
    files.push({path:item.movie,take:id})
  }
  // The movie tool can fail or go unused. Send independent, synchronized inputs too.
  if(store.p.fullVideo&&canSee&&t.frames?.length){
    const capture=JSON.parse(fs.readFileSync(store.file(t.dir,'source.json')))
    const all=capture.frames.filter(within)
    let view=all
    if(!more){
      const overview=all.filter(f=>t.frames.includes(f.ms))
      // Preserve the student's reaction after the keys stop, even on a long take.
      const after=all.filter(f=>f.ms>=(item.lastReleaseMs??Math.max(0,t.duration-3000)))
      const ending=spaced(after,Math.min(6,Math.floor(frameBudget/2)))
      const earlier=spaced(overview.filter(f=>!ending.includes(f)),frameBudget-ending.length)
      view=[...earlier,...ending].sort((a,b)=>a.ms-b.ms)
    }else{
      view=spaced(all,Math.min(20,frameBudget))
    }
    item.frames=view.map(f=>({image:images.push(f.file),ms:f.ms}))
    frameCount+=view.length
  }
  if(canHear&&t.sound){
    item.tracks=[]
    const tracks=t.count&&t.mic?[t.sound,'mic.wav']:[t.sound]
    for(const track of tracks){
      const mic=track==='mic.wav'
      let file=store.file(t.dir,track)
      const end=Math.min(to,from+90000)
      if(from!==0||end<t.duration){
        const dest=store.file(s.dir,'turns',job.id,'audio',randomUUID()+'.wav')
        await ctx.media.run('excerpt',{file,dest,from,to:end});file=dest
      }
      item.tracks.push({audio:audio.push(file),source:mic?'recorded mic':'synthesized from MIDI',fromMs:from,toMs:end})
      labels.push(mic?'Mic':'Rendered piano')
    }
  }
 }
 if(frameCount)labels.push(frameCount+' timed frames')
 const through=job.freePlayEnd??ctx.freePlay?.length
 const sent=s.sentFreePlay?.thread===s.thread?s.sentFreePlay?.count||0:0
 const freePlay=through>0&&!more?{through,events:ctx.freePlay.slice(sent,through),
   format:'[after take number (0 before first take), ms from lesson start, ...raw MIDI bytes]'}:undefined
 if(freePlay?.events.length)labels.push('Free play MIDI')
 const live=job.live||ctx.score
 const resultsFrom=s.sentGrades?.thread===s.thread?s.sentGrades?.count||0:0
 const throughGrade=job.resultCount??s.exerciseResults?.length
 const studio=job.rerun?undefined:{
   designer:canDesign(ctx,job)?'Astra Ultra':undefined,
   build:ctx.design&&{goal:ctx.design.goal,stage:ctx.design.stage,seconds:Math.floor((Date.now()-ctx.design.startedAt)/1000)},
   pending:ctx.work?.().filter(w=>w.id!==job.id).map(({kind,take,question,stage,startedAt})=>({kind,take,question,stage,seconds:Math.floor((Date.now()-startedAt)/1000)})),
   followUps:job.parallel||job.chatId?undefined:s.messages.filter(m=>m.parallel||m.chatId&&m.replyTo&&m.chatId!==m.replyTo).map(m=>({question:s.messages.find(q=>q.id===m.replyTo)?.text,takes:m.ids,answer:m.text})),
   voice:{on:store.p.speak,playing:ctx.player?.lesson,preparing:ctx.player?.current?.preparing},
   proposal:s.messages.findLast(m=>m.proposal&&(!job.chatId||(m.chatId||m.replyTo||m.id)===job.chatId))?.proposal?.goal,
   project:job.kind==='question'?ctx.project?.root:undefined,
   midiConnected:!!ctx.hardware?.input,
   practiceView:ctx.practiceView,
   reviewView:job.reviewView,
   reviewScores:s.messages.filter(m=>m.review?.notation&&m.subject?.pages?.some(id=>job.pages?.includes(id))).slice(-1)
     .map(({review:r})=>({id:r.id,take:r.take,title:r.title,notation:r.notation})),
   reviews:s.messages.filter(m=>m.review).map(({review:r})=>({id:r.id,take:r.take,title:r.title,marks:r.marks,anchors:r.anchors,exercise:r.drill?.play,elapsedMs:r.elapsed})),
   drills:s.messages.filter(m=>m.practice).map(m=>({id:m.id,take:m.practice.take,title:m.practice.title,groups:m.practice.groups,target:m.practice.rows[1].bars})),
   scores:s.messages.filter(hasScore).map(m=>({id:m.id,title:m.scoreTitle,notation:m.notation,settings:m.exercisePlan,saved:m.exerciseState})),
   active:live?{...live,steps:live.steps|| (ctx.score?.id===live.id?ctx.score.steps:undefined)}:null,
   results:s.exerciseResults?.slice(resultsFrom,throughGrade),
   latestResult:resultsFrom&&resultsFrom===throughGrade?s.exerciseResults?.[resultsFrom-1]:undefined
 }
 const instructions=[]
 if(studio){
   instructions.push(job.reviewId?prompts['Quick review']:studio.designer?prompts.Dispatch:prompts.Creation)
   instructions.push(prompts.Grades)
 }
 if(job.kind==='question')instructions.push(prompts.Questions)
 if(studio?.project)instructions.push(prompts.Project)
 if(takes.some(t=>t.phraseCheck))instructions.push(prompts.Retry)
 if(['manual','auto'].includes(job.kind))instructions.push(prompts.Comparison)
 if(job.streamVoice)instructions.push(prompts.Streaming)
 const research=job.kind==='page'||pages.some(page=>!page.context?.sources?.length)
 instructions.push(job.reviewId?prompts['Teaching research']:research?prompts.Research:prompts['Saved research'])
 instructions.push(prompts.Media,files.length?prompts.Movie:prompts['No movie'])
 const instruction=instructions.join('\n\n')
 const index=s.takes.filter(t=>t.ready&&(!job.rerun||job.ids.includes(t.id))).map(t=>({take:t.id,page:t.pages,exercise:t.title,duration:t.duration,notes:t.count,frames:store.p.fullVideo?t.allFrames?.length||0:0,mic:t.mic}))
 const text=JSON.stringify({event:job.kind,request:job.text||'',question,studio,freePlay,exercise:job.title,previousReview:job.rerun?.lesson,score:(job.reviewId||job.rerun)?job.notation:undefined,activeDrill:job.drill||null,bookReference:pages.length?undefined:s.piece,lessonDate:new Date(s.stamp).toLocaleDateString(),student:store.biography(),prior:store.get('prior')||'',earlierLessons:(store.get('memory')||[]).filter(o=>o.session!==s.id).slice(-10),recent:job.kind==='end'?s.observations:s.observations.slice(-8),pages,index,notesFormat:'[ms,key,velocity,physical release ms or null,channel,release velocity or null,sounding end ms]',eventsFormat:'[ms,...raw MIDI bytes] in original order',takes,host:instruction})
 return {text,images,audio,labels:[...new Set(labels)],files,attached,freePlayEnd:freePlay?.events.length?through:undefined,gradesEnd:studio?.results?.length?throughGrade:undefined}
}

// Codex can wrap media tool content in a serialized result envelope.
function mediaBlocks(result){
 let blocks=result?.content||[]
 while(blocks.length===1&&blocks[0].type==='text'){
  let nested
  try{nested=JSON.parse(blocks[0].text)}catch{break}
  if(!Array.isArray(nested?.content))break
  blocks=nested.content
 }
 return blocks
}

// Keep the transport's acknowledgment separate from the video tool's actual results.
// Never retain file handles, uploaded source references or media bytes in receipts.
export function receipt(evidence,items){
 const inputs=items.find(i=>i.type==='userMessage')?.content||[]
 const images=new Set(inputs.filter(i=>i.type==='localImage').map(i=>i.path))
 const audio=new Set(inputs.filter(i=>i.type==='localAudio').map(i=>i.path))
 const text=inputs.some(i=>i.type==='text'&&i.text===evidence.text)
 const received=text&&evidence.images.every(f=>images.has(f))&&evidence.audio.every(f=>audio.has(f))
 const attached=evidence.attached.filter((id,i)=>images.has(evidence.images[i]))
 const sources=new Map(),calls=[]
 for(const i of items){
   if(i.type!=='mcpToolCall')continue
   const args=i.arguments||{},ok=i.status==='completed'&&!i.error
   if(i.tool==='video_understanding.get_metadata'){
     const file=evidence.files.find(f=>f.path===args.path)
     if(!file)continue
     const ref=i.result?.structuredContent?.source_ref
     if(ok&&ref)sources.set(ref,file.take)
     calls.push({tool:i.tool,status:i.status,take:file.take})
   }else if(i.tool==='video_understanding.video_view'){
     const take=sources.get(args.source_ref)
     if(take==null)continue
     const content=ok?mediaBlocks(i.result):[]
     calls.push({tool:i.tool,status:i.status,take,from:args.start??0,to:args.end,fps:args.fps,
       frames:content.filter(x=>x.type==='image').length,audio:content.some(x=>x.type==='audio')})
   }
 }
 const movies=evidence.files.map(({take})=>({take,sampled:calls.some(c=>c.take===take&&c.frames>0)}))
 const {pages,takes}=JSON.parse(evidence.text)
 const coverage=takes.map(t=>({take:t.take,frames:t.frames?.map(f=>f.ms),tracks:t.tracks,notes:t.notes?.length,rawEvents:t.events?.length}))
 return {received,attached,calls,movies,pages:pages.map(p=>p.page),coverage}
}
