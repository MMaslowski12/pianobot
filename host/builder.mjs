import {prompts} from './prompts.mjs'
import {randomUUID} from 'node:crypto'
import {atomic} from './store.mjs'
import {designer} from './designer.mjs'
import fs from 'node:fs'
const schema={type:'object',properties:{title:{type:'string'},html:{type:'string'},reason:{type:'string'}},required:['title','html','reason'],additionalProperties:false}
export async function buildWidget(ctx,text,s){
 const {store,c}=ctx,id=randomUUID()
 const {model,effort}=ctx.info.models.some(m=>m.id===designer.model&&m.efforts?.includes(designer.effort))?designer:store.p
 const dir=store.file('changes',id)
 fs.mkdirSync(dir,{recursive:true})
 const thread=ctx.builderThread=await c.thread({model,effort,prompt:prompts.Widget,cwd:dir})
 const r=await c.turn(thread,text,{schema,model,effort})
 const {title,html,reason}=JSON.parse(r.text)
 if(!html||html.length>120000)throw Error(reason||'No compatible control returned')
 atomic(store.file('changes',id,'widget.html'),html)
 const widget={id,title,html}
 const ok=await new Promise(resolve=>{
  const timer=setTimeout(()=>resolve(false),7000)
  ctx.previewID=id;ctx.previewResult=v=>{clearTimeout(timer);resolve(v)}
  ctx.send({type:'widgetTest',widget})
 })
 ctx.previewResult=null;ctx.builderThread=null
 atomic(store.file('changes',id,'record.json'),{id,title,request:text,thread,ok})
 if(!ok)throw Error('Control failed preview.')
 store.put('widgets',[...(store.get('widgets')||[]),widget])
 ctx.notice(title+' added.')
}
