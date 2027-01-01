import {prompts} from './prompts.mjs'
import {preferred} from './codex.mjs'
import {library} from './exercise-library.mjs'

export const designer={model:preferred,effort:'ultra'}
export const designFile=(store,job)=>store.file('work','exercise-'+job.id+'.html')
export const hasScore=m=>!m.waiting&&(m.notation||m.exercisePlan?.html)
export const canDesign=(ctx,job)=>!job.rerun&&job.kind!=='end'&&job.kind!=='design'&&
  ctx.info?.models.some(m=>m.id===designer.model&&m.efforts?.includes(designer.effort))

// The chat model can operate the current sheet. All new material, including
// an inline draft from an older teacher thread, goes to Ultra for design.
export function designTask(reply,actions){
 const handoff=actions.find(a=>a.op==='design')
 if(handoff)return {context:handoff.goal}
 const exercise=actions.find(a=>a.op==='exercise'&&!a.review)
 if(reply.notation||actions.some(a=>a.practice||a.op==='artifact')||
    exercise&&(exercise.template||exercise.html||exercise.htmlFile||exercise.from!=null||exercise.to!=null||
      exercise.reference!=null||exercise.tolerance!=null||!exercise.source))
   return {source:exercise?.source}
}

export const planSchema={type:'object',properties:{text:{type:'string'}},required:['text'],additionalProperties:false}

// Each designer has a fresh thread, even when the teacher already saw the page.
export function designImages(store,s,pages){
 return pages.map(id=>store.file(s.pages.find(p=>p.id===id).file))
}

export async function proposeExercise(ctx,s,job,task,request){
 const {c,store}=ctx
 const scoreId=task.source&&task.source!=='current'?task.source:job.scoreId
 const score=s.messages.find(m=>m.id===scoreId&&hasScore(m))
 const {html,...settings}=score?.exercisePlan||{}
 const input={request,student:store.biography(),context:task.context,title:score?.scoreTitle||job.title,notation:score?.notation,library:library(store),
   settings,custom:!!html,drill:job.drill,latest:s.exerciseResults?.findLast(r=>r.id===scoreId)}
 job.planning=true
 job.stage='Planning with Ultra…'
 ctx.update()
 job.threadId=await c.thread({...designer,prompt:[prompts.Proposal,prompts['Red feedback']].join('\n\n'),cwd:store.file('work')})
 if(job.cancelled)throw Error('Cancelled')
 const pages=job.pages||[]
 const plan=await c.turn(job.threadId,JSON.stringify(input),{...designer,images:designImages(store,s,pages),schema:planSchema,edit:false,scratch:false})
 const text=JSON.parse(plan.text).text
 return {text,goal:text,request,context:task.context,scoreId,pages}
}
