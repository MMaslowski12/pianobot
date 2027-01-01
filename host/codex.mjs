import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {EventEmitter} from 'node:events'
export const env = {HOME:process.env.HOME, USER:process.env.USER, TMPDIR:process.env.TMPDIR, LANG:'en_US.UTF-8', PATH:'/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin'}
export const preferred = 'gpt-6.3-astra'
export class Codex extends EventEmitter {
  constructor(cwd,project) { super(); this.cwd=cwd; this.project=project; this.serial=0; this.pending=new Map(); this.active=new Map() }
  async connect() {
    if(this.proc) return this.info
    const off=['hooks','plugin_hooks','browser_use','computer_use','js_repl','multi_agent','image_generation','code_mode','goals','in_app_browser','in_app_local_automation']
    if(!this.project)off.push('shell_tool')
    const p=this.proc=spawn('codex',['app-server','--stdio','-c','model_provider="openai"','-c','apps._default.enabled=false','-c','apps.connector_openai_video_tool.enabled=true','-c','apps._default.destructive_enabled=false','-c','apps._default.open_world_enabled=false','-c','approval_policy="never"','-c','sandbox_mode="read-only"',...off.flatMap(f=>['--disable',f])],{cwd:this.cwd,env,stdio:'pipe'})
    p.stderr.on('data',b=>{if(!this.info && b.toString().includes('error:'))this.startError=b.toString().slice(0,220)})
    p.stdin.on('error',()=>{})
    createInterface({input:p.stdout}).on('line',line=>{let obj;try{obj=JSON.parse(line)}catch{return}this.receive(obj)})
    const lost=()=>{if(this.proc!==p)return;this.proc=null;this.info=null
      for(const req of [...this.pending.values(),...this.active.values()])req.fail(Error(this.startError||'Codex disconnected'))
      this.emit('offline')}
    p.on('error',lost);p.on('exit',lost)
    const hello=await this.call('initialize',{clientInfo:{name:'piano_local',title:'Piano',version:'0.1.0'},capabilities:{experimentalApi:false}})
    this.send({method:'initialized'})
    this.version=hello.userAgent?.split(' ')[0]
    return this.discover()
  }
  send(o){this.proc?.stdin.write(JSON.stringify(o)+'\n')}
  call(method,params={},ms=30000){
    return new Promise((resolve,reject)=>{
      if(!this.proc)return reject(Error('Codex offline'))
      const id=++this.serial
      const finish=(f,v)=>{clearTimeout(timer);this.pending.delete(id);f(v)}
      const timer=setTimeout(()=>finish(reject,Error(method+' timed out')),ms)
      this.pending.set(id,{ok:v=>finish(resolve,v),fail:e=>finish(reject,e)})
      this.send({method,id,params})
    })
  }
  receive({method,id,result,error,params:q}){
    if(id!=null){
      if(method)return this.send({id,error:{code:-32601,message:'Unavailable in Piano'}})
      const r=this.pending.get(id)
      return error?r?.fail(Error(error.message)):r?.ok(result)
    }
    this.emit('event',method,q)
    const job=this.active.get(q?.threadId)
    if(!job)return
    if(method==='turn/started')job.id=q.turn.id
    if(method==='item/completed'){
      job.items.push(q.item)
      if(q.item.type==='agentMessage')job.reply=q.item.text
    }
    if(method==='turn/completed'){
      if(q.turn.status!=='completed'||!job.reply)job.fail(Error(q.turn.error?.message||'Turn '+q.turn.status))
      else job.done({text:job.reply,id:q.turn.id,items:job.items})
    }
  }
  async pages(method,params={}){
    let cursor,rows=[]
    do{const r=await this.call(method,{...params,cursor});rows.push(...r.data);cursor=r.nextCursor}while(cursor)
    return rows
  }
  async discover(){
    const {account}=await this.call('account/read',{refreshToken:false})
    const settings={version:this.version,auth:account?.type,plan:account?.planType,models:[],video:[]}
    if(account?.type==='chatgpt'){
      const rows=await this.pages('model/list')
      settings.models=rows.map(m=>({id:m.model,name:m.displayName,efforts:m.supportedReasoningEfforts.map(x=>x.reasoningEffort),inputs:m.inputModalities}))
      this.info=settings
    }
    return this.info=settings
  }
  async tools(threadId){
    const list=await this.pages('mcpServerStatus/list',threadId?{threadId}:{})
    this.plugins=[...new Set(list.map(x=>x.pluginId).filter(Boolean))]
    this.servers=list.map(x=>x.name)
    this.voiceServer=list.find(x=>x.name==='elevenlabs'&&x.tools?.creative_list_voices)
    this.info.voicesConnected=!!this.voiceServer
    return this.info.video=list.flatMap(x=>Object.entries(x.tools||{}).filter(([name])=>name.includes('video_understanding')||name.includes('analyze_video')).map(([name,t])=>({server:x.name,name,input:t.inputSchema})))
  }
  async thread({id,model=preferred,effort='medium',prompt,cwd=this.cwd,research=false}){
    if(this.info?.auth!=='chatgpt')throw Error('Sign in with ChatGPT')
    if(!this.info.models.some(m=>m.id===model&&m.efforts.includes(effort)))throw Error('Choose an available model and effort')
    const cfg={cwd,model,modelProvider:'openai',approvalPolicy:'never',sandbox:'read-only',baseInstructions:prompt,config:{web_search:research?'live':'disabled','features.shell_tool':!!this.project&&cwd===this.project}}
    const r=await this.call(id?'thread/resume':'thread/start',id?{...cfg,threadId:id,excludeTurns:true}:cfg)
    if(r.modelProvider!=='openai'||r.model!==model)throw Error('Model selection changed. Check Settings.')
    return r.thread.id
  }
  async turn(threadId,text,{model=preferred,effort='medium',images=[],audio=[],schema,video=false,edit=false,scratch=false,cwd}={}){
    if(this.active.has(threadId))throw Error('Teacher busy')
    const {account}=await this.call('account/read',{refreshToken:false})
    if(account?.type!=='chatgpt')throw Error('Please sign in with ChatGPT')
    const input=[{type:'text',text},...images.map(path=>({type:'localImage',path})),...audio.map(path=>({type:'localAudio',path}))]
    return new Promise((resolve,reject)=>{
      const finish=(f,v)=>{clearTimeout(timer);this.active.delete(threadId);f(v)}
      const timer=setTimeout(()=>{this.cancel(threadId);finish(reject,Error('No response from Codex'))},edit||effort==='ultra'?600000:150000)
      const job={items:[],done:v=>finish(resolve,v),fail:e=>finish(reject,e)}
      this.active.set(threadId,job)
      const workspace=edit?cwd:scratch?this.cwd:null
      const sandboxPolicy=workspace?{type:'workspaceWrite',writableRoots:[workspace],networkAccess:false}:{type:'readOnly',networkAccess:false}
      this.call('turn/start',{threadId,input,effort,model,cwd:workspace||cwd,outputSchema:schema,disabledPluginIds:video?(this.plugins||[]).filter(id=>!id.includes('video-tool')):this.plugins,approvalPolicy:'never',sandboxPolicy}).then(r=>{job.id=r.turn.id}).catch(job.fail)
    })
  }
  cancel(threadId){const j=this.active.get(threadId);if(j?.id)this.call('turn/interrupt',{threadId,turnId:j.id}).catch(()=>{})}
  close(){
    const p=this.proc
    if(!p)return
    p.stdin.end()
    p.kill()
    setTimeout(()=>{if(p.exitCode==null&&p.signalCode==null)p.kill('SIGKILL')},4000).unref()
  }
}
