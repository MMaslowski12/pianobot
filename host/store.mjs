import {prompts} from './prompts.mjs'
import {DatabaseSync} from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {Worker} from 'node:worker_threads'

export function atomic(file,data) {
 fs.mkdirSync(path.dirname(file),{recursive:true})
 fs.writeFileSync(file+'.part',typeof data==='string'||Buffer.isBuffer(data)?data:JSON.stringify(data,null,2))
 fs.renameSync(file+'.part',file)
}
export const defaults={
 model:'gpt-6.3-astra',effort:'medium',camera:false,mic:false,speak:false,streamVoice:false,demos:true,
 pianoSounds:false,volume:.87,level:.86,pace:170,remote:'v9e5F9pKWRDItizJqtVi',provider:'ElevenLabs via Codex',elevenModel:'eleven_flash_v2_5',maxChars:1200,output:'',instrument:'',midiID:'',cameraID:'',micID:'',destination:'',consent:false,fullVideo:false,voiceConsent:false
}
export class Store {
 constructor(root){
  this.root=root
  for(const dir of ['voice','profile','sessions','work','changes'])fs.mkdirSync(this.file(dir),{recursive:true})
  this.db=new DatabaseSync(this.file('piano.sqlite'))
  this.db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS data(id TEXT PRIMARY KEY, value TEXT);CREATE TABLE IF NOT EXISTS session(id TEXT PRIMARY KEY,stamp INTEGER,state TEXT);')
  this.get=k=>JSON.parse(this.db.prepare('select value from data where id=?').get(k)?.value||'null')
  this.put=(k,v)=>this.db.prepare('insert or replace into data values (?,?)').run(k,JSON.stringify(v))
  this.profile=this.file('profile','teacher.md')
  this.student=this.file('profile','student.md')
  if(!fs.existsSync(this.student))atomic(this.student,this.get('student')??'')
  const saved=this.get('prefs')||{}
  this.p={...defaults,...saved,camera:defaults.camera}
  delete this.p.mode;delete this.p.limit;delete this.p.voice;delete this.p.eleven;delete this.p.hands
  if(!saved.provider&&!saved.remote){this.p.remote=defaults.remote;this.p.elevenModel=defaults.elevenModel;this.p.speak=false}
  if(saved.remote&&!saved.provider)this.p.provider='ElevenLabs API key'
 }
 file(...parts){return path.join(this.root,...parts)}
 teaching(){return fs.existsSync(this.profile)?fs.readFileSync(this.profile,'utf8'):prompts.Style}
 biography(){return fs.readFileSync(this.student,'utf8')}
 remember(s,job,update,original){
  if(!update?.trim() || this.biography()!==original || s.takes.some(t=>t.fixture))return
  const entry={session:s.id,turn:job.id,stamp:Date.now(),takes:job.ids}
  this.put('profileSource',entry)
  atomic(this.student,update.trim())
 }
 closePastLessons(midnight){
  this.db.prepare(`
    update session set state=json_set(state,'$.state','ended')
    where state->>'state' in ('idle','paused')
      and coalesce(state->>'lastInteractionAt',state->>'$.takes[#-1].closed',stamp) < ?
  `).run(midnight)
 }
 history(){
  // A lesson can span several practice days. Keep its chat and files together.
  return this.db.prepare(`
    with practice as (
      select s.id,coalesce(t.value->>'closed',s.stamp) stamp,t.value->>'id' take,
             nullif(t.value->>'title','') exercise,nullif(s.state->>'title','') title
      from session s left join json_each(s.state,'$.takes') t
      where t.value is not null or json_array_length(s.state,'$.messages')>0
            or json_array_length(s.state,'$.pages')>0 or s.state->>'elapsed'>0 or s.state->>'freePlayCount'>0
    ), days as (
      select id,min(stamp) stamp,min(take) firstTake,count(take) count,
             coalesce(group_concat(distinct exercise),title) title
      from practice group by id,date(stamp/1000,'unixepoch','localtime')
    )
    select d.id,d.stamp,d.count,
           case when count(*) over(partition by d.id)>1 then d.firstTake end as take,
           coalesce(d.title,(select m.value->>'text' from json_each(s.state,'$.messages') m
                              where m.value->>'text' != '' order by (m.value->>'kind'='end') desc,m.key limit 1)) title
    from days d join session s on s.id=d.id order by d.stamp desc
  `).all()
 }
 save(s,last=true){this.db.prepare('insert or replace into session values (?,?,?)').run(s.id,s.stamp,JSON.stringify(s));if(last)this.put('last',s.id)}
 read(id){const row=this.db.prepare('select state from session where id=?').get(id);if(row)return JSON.parse(row.state)}
 create(){
  const id=randomUUID(),dir='sessions/'+id
  fs.mkdirSync(this.file(dir,'capture'),{recursive:true})
  return {id,dir,stamp:Date.now(),title:'',state:'idle',elapsed:0,pages:[],takes:[],messages:[],jobs:[],failed:[],observations:[],drill:'',muted:false,gaps:[],times:[],cost:{},tokens:{},automatic:0}
 }
 remove(id){const s=this.read(id);if(!s)return;this.put('memory',(this.get('memory')||[]).filter(x=>x.session!==id));this.db.prepare('delete from session where id=?').run(id);fs.rmSync(this.file(s.dir),{recursive:true,force:true})}
}
export class Media {
 pending=new Map()
 run(op,input){
  if(!this.worker){
   const w=this.worker=new Worker(new URL('media.mjs',import.meta.url))
   w.on('message',({id,error,result})=>{const job=this.pending.get(id);this.pending.delete(id);if(error)job.reject(Error(error));else job.resolve(result)})
   const lost=()=>{if(w!==this.worker)return;this.worker=null;for(const j of this.pending.values())j.reject(Error('Rendering interrupted. Retry this take.'));this.pending.clear()}
   w.on('error',lost);w.on('exit',lost)
  }
  return new Promise((resolve,reject)=>{const id=randomUUID();this.pending.set(id,{resolve,reject});this.worker.postMessage({id,op,input})})
 }
}
