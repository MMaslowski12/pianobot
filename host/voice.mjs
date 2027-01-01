import {prompts} from './prompts.mjs'
import {createHash} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import fs from 'node:fs'
import {atomic} from './store.mjs'

// Voice calls go directly to the signed-in plugin, outside the teacher conversation.
// Only the text meant for playback and the chosen voice/model are sent for speech.
export async function voiceTool(ctx,tool,args) {
 const c=ctx.c
 if(!c.voiceServer)await c.tools()
 if(!c.voiceServer?.tools[tool])throw Error('Sign in to the ElevenLabs plugin in Codex.')
 ctx.voiceThread??=c.thread({model:ctx.p.model,prompt:prompts.Speech})
   .catch(error=>{ctx.voiceThread=null;throw error})
 const r=await c.call('mcpServer/tool/call',{threadId:await ctx.voiceThread,server:c.voiceServer.name,tool,arguments:args},65000)
 if(r.isError)throw Error('ElevenLabs could not complete the request.')
 const data=r.structuredContent??JSON.parse(r.content.find(c=>c.type==='text').text)
 if(data?.has_failures&&tool==='creative_get_flow_run_status'){
   throw Object.assign(Error('ElevenLabs generation failed.'),{generationFailed:true})
 }
 if(data?.requires_upgrade||data?.has_failures||data?.error)throw Error('Check ElevenLabs voice access and allowance.')
 return data
}
export async function listVoices(ctx,search){
 const result=await voiceTool(ctx,'creative_list_voices',{context:prompts['Voice list'],...(search?{search}:{})})
 return result.voices.map(v=>({id:v.voice_id,name:[v.name,v.labels?.accent].filter(Boolean).join(' · ')}))
}
// The transcript sends UTF-16 offsets. Each position in a spoken word points
// to that occurrence's start time in the original recording, in seconds.
function saveTimes(save,text,status){
 const audio=status.generation_links?.find(x=>x.kind==='audio')
 const words=status.media?.find(m=>m.generation_id===audio?.generation_id)?.words
 if(!words?.length)return
 const times=Array(text.length).fill(0)
 let pos=0
 for(const word of words){
   const start=text.indexOf(word.text,pos)
   if(start<0)continue
   pos=start+word.text.length
   times.fill(word.start,start,pos)
 }
 atomic(save+'.times.json',JSON.stringify(times))
}
export async function speech(ctx,msg,active){
 const {store,s}=ctx
 const key=createHash('sha256').update(JSON.stringify([msg.remote,msg.model,msg.text])).digest('hex')
 const file='voice/'+key+'.mp3',save=store.file(file)
 const pending=save+'.request'
 const existing=fs.existsSync(pending)
 if(fs.existsSync(save)){
  // Older recordings kept the run ID but not its timestamps. Read the
  // existing run once. Even offline, keep using the original audio.
  if(msg.wordOffset!=null&&existing&&!fs.existsSync(save+'.times.json')){
    try{
      const run=JSON.parse(fs.readFileSync(pending))
      if(run.session_ids)saveTimes(save,msg.text,await voiceTool(ctx,'creative_get_flow_run_status',run))
    }catch{}
  }
  return file
 }
 let run
 if(existing){
  run=JSON.parse(fs.readFileSync(pending))
  if(!run.session_ids)throw Error('Unconfirmed previous submission. No additional request made.')
 }else{
  if(!active()||msg.cachedOnly)return
  atomic(pending,{started:Date.now()})
  ctx.submitted(msg.model,msg.text.length)
  const result=await voiceTool(ctx,'creative_generate_speech',{voice_id:msg.remote,model_id:msg.model,prompt:msg.text,generations_count:1,...(s.flow?{flow_id:s.flow}:{})})
  if(!result.flow_id||!result.session_ids?.length)throw Error('No ElevenLabs audio run was returned.')
  s.flow=result.flow_id
  run={flow_id:s.flow,session_ids:result.session_ids}
  atomic(pending,run)
 }
 let delay=fs.statSync(pending).mtimeMs<Date.now()-60000?0:1
 // This run has already been submitted. Finish caching it even if playback
 // stops or changes to a comparison while ElevenLabs is still rendering.
 for(let i=0;i<14&&!ctx.closed;i++){
  await wait(delay*1000)
  if(ctx.closed)return
  let status
  try{status=await voiceTool(ctx,'creative_get_flow_run_status',run)}
  catch(error){
    // A user-initiated audition may replace a confirmed failed job. A timeout
    // in our own transport cannot establish failure and must never resubmit.
    if(existing&&error.generationFailed&&msg.audition&&active()&&!msg.cachedOnly&&!msg.retried){
      fs.renameSync(pending,save+'.failed')
      return speech(ctx,{...msg,retried:true},active)
    }
    throw error
  }
  delay=Math.max(1,status.poll_after_seconds||2)
  if(!status.all_completed)continue
  const item=status.generation_links?.find(x=>x.kind==='audio')
  if(!item)continue
  for(const raw of [item.download_url,item.fallback_download_url].filter(Boolean)){
    const url=new URL(raw)
    if(url.protocol!=='https:')continue
    const res=await fetch(url,{signal:AbortSignal.timeout(12000)}).catch(()=>null)
    if(!res?.ok)continue
    const buf=Buffer.from(await res.arrayBuffer())
    if(buf.length>64&&buf.length<50e6){
     saveTimes(save,msg.text,status)
     atomic(save,buf)
     return file
    }
  }
  // Ask for fresh links for the same run if neither download succeeded.
 }
 throw Error('ElevenLabs audio was unavailable.')
}
