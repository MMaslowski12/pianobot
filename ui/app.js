'use strict'
const $=id=>document.getElementById(id), make=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n}
const send=(type,fields={})=>window.webkit.messageHandlers.host.postMessage({type,...fields})
const media=p=>'lesson://local/'+p
const paths={
 keys:'M2 5h20v14H2zM7 5v8h2V5m-1 8v6m7-14v8h2V5m-1 8v6',
 review:'M4 4h16v16H4zM7 9l2 2 3-4m2 2h3M7 15l2 2 3-4m2 2h3',
 play:'M7 4 20 12 7 20Z',pause:'M8 5v14M16 5v14',stop:'M6 6h12v12H6z',send:'M12 19V5m-7 7 7-7 7 7',sound:'M3 10v4m4-8v12m5-15v18m5-15v12m4-8v4',
 mic:'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 11a7 7 0 0 0 14 0m-7 7v3m-3 0h6',
 close:'M6 6l12 12m0-12L6 18',expand:'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6',more:'M5 12h.2m6.8 0h.2m6.8 0h.2',
 book:'M12 6q-4-3-10-1v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
 exercise:'M9 17V5l12-2v12M9 8l12-2M9 17a3.5 2.5 0 1 1-7 0 3.5 2.5 0 0 1 7 0Zm12-2a3.5 2.5 0 1 1-7 0 3.5 2.5 0 0 1 7 0Z',
 camera:'M3 6h12v12H3a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Zm12 4 7-4v12l-7-4Z',
 history:'M3 4v6h6M3 10a9 9 0 1 1 1 7m8-10v5l3 2',
 settings:'M3 6h5m4 0h9M3 12h11m4 0h3M3 18h3m4 0h11M8 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0m6 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M6 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
 attach:'M21 11 11 21A6 6 0 0 1 3 13L14 2a4 4 0 0 1 6 6L9 19a2 2 0 0 1-3-3l10-10',
 prev:'M6 5v14m12-13-9 6 9 6z',next:'M18 5v14M6 6l9 6-9 6z'
}
function icon(n,k,text){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
 for(const [attr,v] of Object.entries({viewBox:'0 0 24 24',width:18,height:18,fill:['play','stop','prev','next'].includes(k)?'currentColor':'none',stroke:'currentColor','stroke-width':k==='more'?3.5:1.7,'stroke-linejoin':'round','stroke-linecap':'round'}))svg.setAttribute(attr,v)
 const line=document.createElementNS(svg.namespaceURI,'path');line.setAttribute('d',paths[k]);svg.append(line)
 n.replaceChildren(svg,text||'');if(n.title)n.setAttribute('aria-label',n.title)
}
document.querySelectorAll('[data-icon]').forEach(n=>icon(n,n.dataset.icon,n.textContent))
const button=(text,fn,cls)=>{const b=make('button',cls,text);b.onclick=fn;return b}
const row=(...els)=>{const r=make('div','row');r.append(...els);return r}
const pref=(key,value)=>send('pref',{key,value})
const time=ms=>[Math.floor(ms/60000),Math.floor(ms/1000)%60].map(n=>String(n).padStart(2,'0')).join(':')
const active=(id,v)=>$(id).classList.toggle('on',!!v)
const on=(ids,fn)=>ids.split(' ').forEach(id=>$(id).onclick=()=>fn(id))
const lessonVoices=[
 {id:'SAz9YHcvj6GT2YYXdXww',name:'River · Neutral American'},
 {id:'EXAVITQu4vr4xnSDxMaL',name:'Sarah · Reassuring American'},
 {id:'JBFqnCBsd6RMkjVDRZzb',name:'George · Warm British'},
 {id:'CwhRBWXzGAHq8TQ4Fs17',name:'Roger · Laid-back American'},
 {id:'v9e5F9pKWRDItizJqtVi',name:'Niko · Russian & Slavic Comedy Accent'},{id:'5UMgKj4onct4FrNhrI4c',name:'Eve · Russian-accented English'},{id:'XcbVjZ8fjgkzLxGucHTj',name:'Anna · Ukrainian-accented English'},{id:'7J0saxKdSMiecCwLywpu',name:'Elena · Eastern European'}
]
const voiceSelect=$('lessonVoice')
for(const v of lessonVoices){
 const option=new Option(v.name.split(' · ')[0],v.id)
 option.title=v.name
 voiceSelect.add(option)
}
voiceSelect.onchange=()=>pref('remote',voiceSelect.value)
let state={s:{takes:[],pages:[],messages:[]},p:{},hw:{}},clock=0,selected=0,emphasis='',movieFile='',msgKey='',takesKey='',widgetKey='',noticeTimer
const current=()=>state.s.takes.find(t=>t.id===selected)
const page=()=>state.s.pages.filter(x=>current()?current().pages.includes(x.id):x.active).at(-1)
const exercise=()=>state.s.messages.findLast(m=>!m.waiting&&(m.notation||m.exercisePlan?.html))
const chatOf=m=>m.chatId||m.replyTo||m.reviewId||m.id
let currentChat,allScroll
function openChat(id){
 if(!currentChat)allScroll=$('messages').scrollTop
 currentChat=id
 $('allChats').hidden=!id
 msgKey=''
 messages()
 showStatus()
 $('messages').scrollTop=id?0:allScroll
 $('ask').focus()
}
$('allChats').onclick=()=>openChat()
on('randomTip',()=>send('randomTip',{chatId:currentChat}))
function notice(text){$('toast').hidden=false;$('toast').textContent=text;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('toast').hidden=true,6800)}
$('toast').onclick=()=>$('toast').hidden=true
function keybed(){
 let i=0
 for(let k=21;k<=108;k++){
  const black=[1,3,6,8,10].includes(k%12),b=make('div',black?'black':'white')
  b.id='key'+k;b.style.width=(black?.62:1)*100/52+'%';b.style.left=(i-(black?.31:0))*100/52+'%'
  if(!black)i++
  $('piano').append(b)
 }
}
keybed()
function press(bytes,us){
 const [status,k,v]=bytes,op=status>>4
 for(const frame of document.querySelectorAll('#messages .chatWidget'))frame.contentWindow.postMessage({bytes,us},'*')
 sheetMusic.packet(bytes,us)
 if(op!==8&&op!==9)return
 const key=$('key'+k);if(key){key.style.setProperty('--v',(25+v*.58)+'%');key.classList.toggle('down',op===9&&v>0)}
 if(op===9&&v>0)practice.midi(k,us)
 for(const iframe of $('widgets').children)iframe.contentWindow.postMessage({bytes},'*')
}
function render(next){
 const old=state
 next.s.messages??=old.s.messages
 const previousScore=exercise()
 if(next.s.id!==old.s.id){
   currentChat=undefined;$('allChats').hidden=true
   toolbarMetro.preset={bpm:60,accent:0}
   scoreReview.reset();selected=0;emphasis='';haltReplay();msgKey='';takesKey='';widgetKey='';$('preview').removeAttribute('src');$('messages').replaceChildren()
 }
 state=next;clock=performance.now()
 if(state.playToken!==old.playToken)playback.reset(state.playing==='pause')
 const {s,p,hw,info,busy,quota}=state,running=s.state==='active'
 $('title').textContent=s.title
 $('time').textContent=time(s.elapsed)
 const preview=!!(running||state.preview)&&(p.camera||p.mic)
 $('live').textContent=[state.record?'Recording':preview?'Preview':'',hw.video?'Camera':'',hw.audio?'Mic':'',state.saving?'Saving':''].filter(Boolean).join(' · ')
 $('mic').classList.toggle('listening',!!hw.audio)
 if(!hw.audio)$('mic').style.removeProperty('--level')
 if(!hw.video){$('preview').removeAttribute('src');$('liveFrame').removeAttribute('src')}
 const previewLabel=p.camera?(p.mic?'Preview camera & mic':'Preview camera'):p.mic?'Preview mic':'Enable camera & preview'
 icon($('previewToggle'),p.camera||!p.mic?'camera':'mic',preview?'Stop preview':previewLabel)
 if(state.preview&&!old.preview&&p.camera){selected=0;emphasis='camera';haltReplay()}
 const score=exercise(),newScore=score&&score.id!==previousScore?.id
 if(newScore){haltReplay();practice.hide();selected=0;emphasis='exercise'}
 const online=info?.auth==='chatgpt',choice=info?.models?.find(x=>x.id===p.model)
 const selects={model:info?.models?.map(m=>({id:m.id,name:m.name}))||[],effort:(choice?.efforts||[]).map(id=>({id,name:id[0].toUpperCase()+id.slice(1)}))}
 for(const [id,opts] of Object.entries(selects)){
  const el=$(id)
  el.hidden=!online||!opts.length
  if(el.dataset.key!==JSON.stringify(opts)){
   el.dataset.key=JSON.stringify(opts)
   el.replaceChildren(...opts.map(o=>{const opt=make('option','',o.name);opt.value=o.id;return opt}))
  }
  el.value=p[id]
 }
 $('usage').textContent=!info?'Connect':!online?'Sign in':!choice?'Choose model':quota?.windows?.length?quota.windows[0].usedPercent+'% used':'Usage'
 $('usage').classList.toggle('online',online)
 $('talk').disabled=!choice?.inputs?.includes('audio')
 $('talk').title=$('talk').disabled?'Choose an audio-capable model to talk':'Hold to send a voice question'
 $('talk').setAttribute('aria-label',$('talk').title)
 const pianoMessage=$('pianoMessage')
 pianoMessage.disabled=!!state.record||s.state==='ended'
 pianoMessage.title=state.clip?'Send piano message':'Record piano message'
 pianoMessage.setAttribute('aria-pressed',String(!!state.clip))
 icon(pianoMessage,state.clip?'stop':'keys')
 $('midi').textContent=hw.inputs?.find(x=>x.id===hw.input)?.name||'No piano connected'
 $('midi').classList.toggle('online',!!hw.input)
 if(voiceSelect.value!==p.remote){
   voiceSelect.value=p.remote
   if(!voiceSelect.value&&p.remote){
     voiceSelect.add(new Option('Custom voice',p.remote))
     voiceSelect.value=p.remote
   }
 }
 icon($('voice'),'sound',p.speak?'Voice on':'Voice off');active('voice',p.speak);$('voice').title='ElevenLabs · New speech uses credits.'
 for(const [id,name,glyph] of [['pianoSounds','Piano sound','keys'],['camera','Camera','camera'],['mic','Mic','mic']]){
  active(id,p[id])
  $(id).title=(p[id]?'Disable ':'Enable ')+name.toLowerCase()
  icon($(id),glyph,name+(p[id]?' on':' off'))
  $(id).setAttribute('aria-pressed',String(p[id]))
 }
 const pending=s.messages.findLast(m=>m.waiting)
 const closing=busy==='end'
 updateLessonReady(old)
 practice.sync(old)
 if(s.id===old.s.id&&!state.record){
   const request=s.messages.findLast(m=>m.openPractice&&!old.s.messages.some(n=>n.id===m.id))?.openPractice
   if(request){
     const source=s.messages.find(m=>m.id===request.id)
     if(source?.practice){practice.hide(true);practice.open(source,request.mode!=='compare',request.mode==='whole')}
   }
 }
 const ready=!state.record&&(earlyLesson()||pending?.waiting&&!s.reviewing&&!closing)
 const archived=s.state==='ended'
 $('startLesson').hidden=running
 $('startLesson').disabled=archived&&!!(busy||s.queued||state.saving||state.building)
 $('end').hidden=!running&&s.state!=='paused'
 $('finish').hidden=archived
 $('finish').disabled=!!state.clip
 $('cancelTake').hidden=!state.record
 $('feedback').hidden=!ready
 $('progress').hidden=(!s.reviewing&&!closing)||!!state.record
 const phase=state.saving?'Saving take…':closing?'Summarizing session…':'Analyzing take '+s.reviewing+'…'
 $('progress').textContent=phase
 icon($('finish'),state.record?'stop':'play',state.record?'End take':'Start take')
 $('finish').classList.toggle('primary',running&&!ready)
 $('finish').classList.toggle('recording',!!state.record)
 $('stop').hidden=!state.playing&&!state.speaking&&!state.bpm
 $('back').hidden=!s.drill;$('back').title=s.drill
 $('randomTip').disabled=!!state.noTips
 showStatus()
 $('cancel').hidden=!state.building
 $('pauseSound').hidden=!['say','play','example','count','film'].includes(state.playing);$('pauseSound').textContent=state.paused?'Resume':'Pause'
 $('retry').hidden=!s.failed&&!s.takes.some(t=>t.error)
 if(!p.consent&&!$('panel').open)disclosure()
 stage();messages();widgets()
 const proposed=s.messages.findLast(m=>m.proposal)
 if(proposed&&!old.s.messages.some(m=>m.id===proposed.id&&m.proposal)){
   const card=$('messages').children[s.messages.indexOf(proposed)]
   card?.querySelector('.actions .primary')?.scrollIntoView({block:'nearest'})
 }
 playback.refresh()
 if(newScore||!score&&previousScore)sheetMusic.load(score,state.lastScore)
 sheetMusic.sync(old.record!==state.record)
}
function showStatus(){
 const {s,work=[]}=state
 const jobs=$('jobs')
 const names={auto:'Comparing performance',manual:'Comparing performance',question:'Answering',page:'Reading page',end:'Summarizing session',choice:'Preparing lesson'}
 for(const [i,task] of work.entries()){
   let line=jobs.children[i]
   if(line?.jobId!==task.id){
     const cancel=button('Cancel',()=>send('cancel',{id:task.id,design:task.kind==='design'}))
     const fresh=make('div','workRow')
     fresh.jobId=task.id
     const link=button('',()=>openChat(chatOf(task)),'workChat')
     fresh.append(link,make('time'),cancel)
     if(line)line.replaceWith(fresh)
     else jobs.append(fresh)
     line=fresh
   }
   const label=[task.take?'Take '+task.take:'',task.stage||names[task.kind],currentChat===chatOf(task)?'':task.question].filter(Boolean).join(' · ')
   if(line.title!==label)line.firstChild.textContent=line.title=label
   line.children[1].textContent=time(Math.max(0,Date.now()-task.startedAt))
 }
 while(jobs.children.length>work.length)jobs.lastChild.remove()
 const label=[
   s.waitingForTake?'Waiting for take to finish, then I’ll answer':'',
   state.building?'Building…':'',state.playing?(state.paused?'Paused':state.playing==='generating'?'Preparing voice…':state.playing==='say'?'Speaking':'Playing'):'',state.bpm?state.bpm+' bpm':''
 ].filter(Boolean).join(' · ')
 if($('thinking').textContent!==label)$('thinking').textContent=label
 $('status').hidden=!!work.length&&!label&&!s.failed&&!s.takes.some(t=>t.error)
}
setInterval(()=>{
 if(state.s.state==='active')$('time').textContent=time(state.s.elapsed+performance.now()-clock)
 if(state.work?.length)showStatus()
},250)
async function loadMovie(video,file){
 const request=Symbol()
 video.loadRequest=request
 const parts=[]
 let offset=0
 for(;;){
  const encoded=await window.webkit.messageHandlers.movie.postMessage({file,offset})
  if(video.loadRequest!==request)return false
  if(!encoded)break
  const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(encoded):Uint8Array.from(atob(encoded),x=>x.charCodeAt(0))
  parts.push(bytes);offset+=bytes.length
 }
 if(video.src.startsWith('blob:'))URL.revokeObjectURL(video.src)
 const ready=new Promise(resolve=>{
  const done=()=>{video.removeEventListener('loadedmetadata',done);video.removeEventListener('error',done);resolve(!video.error&&video.loadRequest===request)}
  video.addEventListener('loadedmetadata',done)
  video.addEventListener('error',done)
 })
 video.src=URL.createObjectURL(new Blob(parts,{type:'video/mp4'}))
 return ready
}
let movieReady,desiredTime=0
function stage(){
 const t=current(),pg=page(),cam=state.hw.video,score=exercise()
 const review=scoreReview.current()
 const available={page:pg,camera:cam,exercise:score,review}
 const mode=t?'replay':available[emphasis]?emphasis:cam?'camera':pg?'page':score?'exercise':'empty'
 $('reviewView').disabled=!scoreReview.latest(t?.id??state.s.takes.at(-1)?.id)
 $('reviewView').setAttribute('aria-pressed',String(mode==='review'))
 scoreReview.show(mode==='review'?review:null)
 $('empty').hidden=mode!=='empty'
 $('exercisePage').hidden=mode!=='exercise'
 sheetMusic.sync()
 $('cameraView').disabled=!cam
 $('exerciseView').disabled=!score&&!selectedExercise()
 for(const [id,view] of [['book','page'],['cameraView','camera'],['exerciseView','exercise']]){
   $(id).setAttribute('aria-pressed',String(mode===view))
 }
 $('score').hidden=mode!=='page';$('preview').hidden=mode!=='camera'
 $('changePhoto').hidden=mode!=='page'
 $('previewToggle').hidden=!!state.record
 $('liveView').hidden=!cam||mode==='camera'
 if(!$('liveView').hidden&&$('preview').src)$('liveFrame').src=$('preview').src
 if(pg&&$('score').src!==media(pg.file)){
   $('score').style.transform=''
   $('score').src=media(pg.file)
 }
 $('swap').hidden=!t
 $('expand').hidden=mode==='empty'
 $('movie').hidden=!t?.video;$('roll').hidden=!t||t.video
 $('transport').hidden=!t?.ready;$('overlay').hidden=!t?.video||!$('overlay').width
 if(t?.video&&movieFile!==t.dir+'/review.mp4'){
  movieFile=t.dir+'/review.mp4'
  const video=$('movie')
  video.muted=true
  video.onloadedmetadata=()=>{video.currentTime=desiredTime}
  movieReady=loadMovie(video,movieFile).catch(()=>false)
 }
 if(t?.ready){$('seek').max=t.duration/1000;if(!t.video)roll(t)}
 const key=JSON.stringify([selected,state.s.takes.map(t=>[t.id,t.status])])
 if(key!==takesKey){
  takesKey=key
  const list=$('takes');list.replaceChildren(...state.s.takes.map(t=>{
   const b=button((t.fixture?'Test ':'Take ')+t.id+'  ·  '+time(t.duration),()=>selectTake(t.id),selected===t.id?'on':'')
   b.title=t.status+' · '+(t.title||'')+(t.count?' · Synthesized from MIDI':'');b.disabled=!t.ready;return b
  }))
  if(!t)list.scrollLeft=list.scrollWidth
 }
}
function selectTake(id,start){
 practice.hide(true)
 haltReplay();selected=selected===id&&start==null?0:id;$('overlay').width=0;stage();seek(start||0)
}
function roll(t){
 const c=$('roll'),g=c.getContext('2d')
 c.width=c.clientWidth*2;c.height=c.clientHeight*2
 const notes=t.notes||[],keys=notes.map(n=>n[1]),lo=Math.min(...keys,60)-2,hi=Math.max(...keys,64)+2,step=(c.height-140)/(hi-lo+1)
 for(let i=lo;i<=hi;i++){
  const y=36+(hi-i)*step
  g.fillStyle='#73897c29';g.fillRect(0,y,c.width,1)
  g.fillStyle='#3b5c5266';g.font='19px system-ui';g.fillText(['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][i%12]+(Math.floor(i/12)-1),14,y+step*.63)
 }
 for(const [ms,k,v,end] of notes){
  g.fillStyle='rgba(21,95,78,'+(.3+.7*v/127)+')'
  g.beginPath();g.roundRect(64+ms*(c.width-75)/t.duration,39+(hi-k)*step,Math.max(5,((end??t.duration)-ms)*(c.width-75)/t.duration),Math.max(3,step-6),6);g.fill()
 }
 g.fillStyle='#263e36';g.fillRect(64+Number($('seek').value)*1000*(c.width-75)/t.duration,30,2,c.height-145)
}
// Some Mac windows can decode and seek video while WebKit blocks autoplay.
// Keep the silent picture on the playback clock in that case.
async function playPicture(video){
 try{await video.play();return true}
 catch(error){if(error.name==='NotAllowedError'&&video.readyState)return false;throw error}
}
let replayClock,frame,micTrack=false
function haltReplay(){cancelAnimationFrame(frame);clearTimeout(replayClock?.timer);replayClock=null;$('movie').pause();icon($('playTake'),'play')}
function seek(ms){
 const t=current();if(!t)return
 const n=Math.max(0,Math.min(t.duration,ms))
 $('seek').value=n/1000;$('position').textContent=(n/1000).toFixed(1)
 if(t.video){desiredTime=n/1000;if($('movie').readyState)$('movie').currentTime=desiredTime}else roll(t)
}
async function runReplay(until){
 const t=current();if(!t)return
 if(replayClock){send('stop');haltReplay();return}
 const speed=parseFloat($('rate').value),end=typeof until==='number'?until:t.duration
 let ms=Number($('seek').value)*1000
 if(ms>=t.duration-50)ms=0
 if(!ms&&t.first>700)ms=t.first-450
 seek(ms)
 const run=replayClock={paused:0,elapsed:ms}
 icon($('playTake'),'pause')
 if(t.video){
   try{
    if(!await movieReady)throw Error()
    if(replayClock!==run)return
    $('movie').playbackRate=speed
    $('movie').currentTime=ms/1000
    run.step=!await playPicture($('movie'))
   }catch{if(replayClock===run)notice('Video playback unavailable.')}
 }
 if(replayClock!==run)return
 const playingVideo=t.video&&!$('movie').paused
 const start=performance.now()
 if(t.sound)send('play',{take:t.id,from:ms,to:end,speed,mic:micTrack})
 function update(){
   if(replayClock!==run)return
   if(run.pausedAt)return
   const elapsed=playingVideo&&!$('movie').error?$('movie').currentTime*1000:ms+(performance.now()-start-run.paused)*speed
   if(run.step&&!$('movie').seeking)$('movie').currentTime=Math.min(end,elapsed)/1000
   run.elapsed=elapsed
   $('seek').value=elapsed/1000;$('position').textContent=(elapsed/1000).toFixed(1)
   if(!t.video)roll(t)
   if(elapsed>=end||t.video&&$('movie').ended){haltReplay();return}
   if(run.step)run.timer=setTimeout(update,1000/30)
   else frame=requestAnimationFrame(update)
 }
 run.update=update;update()
}
$('playTake').onclick=runReplay
$('seek').oninput=()=>{if(replayClock){send('stop');haltReplay()}seek($('seek').value*1000)}
$('rate').onchange=()=>{if(replayClock){haltReplay();runReplay()}}
on('prev next',id=>{const t=current(),ms=$('seek').value*1000,points=t.video?t.allFrames:t.notes?.map(n=>n[0]);haltReplay();send('stop');seek((id==='prev'?points?.findLast(x=>x<ms-.5):points?.find(x=>x>ms+.5))??ms+(id==='prev'?-33:33))})
function selectedExercise(){
 if(!$('reviewPage').hidden)return scoreReview.exerciseFor()
 const m=scoreReview.latest((current()||state.s.takes.at(-1))?.id)
 if(m&&(current()||state.s.messages.indexOf(m)>state.s.messages.indexOf(exercise())))return scoreReview.exerciseFor(m)
}
on('reviewView',()=>scoreReview.open(scoreReview.latest((current()??state.s.takes.at(-1))?.id)))
on('book cameraView exerciseView swap liveView',id=>{
 const drill=id==='exerciseView'&&selectedExercise()
 if(drill&&!state.record){lessonReady.hidden=true;return drill()}
 practice.hide(true)
 if(id==='book'&&!state.s.pages.some(p=>p.active))return book()
 if(replayClock||!$('demo').hidden)send('stop')
 haltReplay();selected=0
 emphasis=id==='book'?'page':id==='exerciseView'?'exercise':'camera'
 stage()
})
on('previewToggle',()=>{
 if(state.s.state==='active'){
  if(state.p.camera||state.p.mic)send('pause')
  else pref('camera',true)
  return
 }
 if(!state.preview&&!state.p.camera&&!state.p.mic)pref('camera',true)
 send('preview',{on:!state.preview})
})
on('expand',()=>{$('stage').classList.toggle('big');stage()})
on('score movie preview',id=>{$(id).style.transform=$(id).style.transform?'':'scale(1.75)'})
for(const id of ['score','movie','preview'])$(id).onmousemove=e=>{if($(id).style.transform)$(id).style.transformOrigin=e.offsetX+'px '+e.offsetY+'px'}
$('roll').onclick=e=>{const t=current();if(t){const x=(e.offsetX*2-64)/($('roll').width-75)*t.duration;seek(t.notes.reduce((best,n)=>Math.abs(n[0]-x)<Math.abs(best-x)?n[0]:best,Infinity))}}
window.onresize=()=>{if(current())stage();playback.refresh()}
function earlyLesson(){
 return state.p.streamVoice&&state.p.speak&&state.draft?.opening?.length&&state.speaking!==state.draft.id
}
const lessonReady=$('lessonReady')
let readyId
function updateLessonReady(old){
 const {draft,s,record}=state
 if(s.id!==old.s.id||record){
   lessonReady.hidden=true
   readyId=null
   return
 }
 const opening=earlyLesson()&&['auto','manual'].includes(draft.kind)?draft:null
 const completed=s.messages.findLast(m=>m.waiting&&!old.s.messages.some(prev=>prev.id===m.id))
 // When a streamed opening becomes a saved lesson, keep Back dismissed and
 // make a still-visible button follow the same lesson into the conversation.
 if(completed&&readyId&&old.draft?.id===readyId){
   readyId=completed.id
 }else if(completed||opening&&opening.id!==readyId){
   const lesson=completed||opening
   readyId=lesson.id
   lessonReady.hidden=lesson.kind==='auto'&&lesson.ids.at(-1)!==s.takes.at(-1)?.id
 }else if(!lessonReady.hidden&&opening?.id!==readyId&&!s.messages.some(m=>m.id===readyId&&m.waiting)){
   lessonReady.hidden=true
 }
}
on('readyBack',()=>lessonReady.hidden=true)
on('hearLesson',()=>playMessage(state.draft?.id===readyId?state.draft:state.s.messages.find(m=>m.id===readyId)))
const words=new Intl.Segmenter('en',{granularity:'word'})
// The spoken script can spell out numbers and differ from the printed lesson.
// Link the actual words being read to their exact position in each speech clip.
function speechWords(el,id,index,text){
 for(const part of words.segment(text)){
   // WebKit reports spoken numbers such as tempos as non-word segments.
   if(!part.isWordLike&&Number.isNaN(parseFloat(part.segment))){el.append(part.segment);continue}
   const word=make('span','spokenWord',part.segment)
   word.dataset.speech=index
   word.dataset.offset=part.index
   word.onclick=()=>send('speakFrom',{id,index,offset:part.index})
   el.append(word)
 }
}
function showDraft(draft){
 if(currentChat&&chatOf(draft)!==currentChat)return
 const list=$('messages')
 let text=$('replyText')
 if(!text){
   const el=make('div','message')
   if(draft.kind==='end')el.append(make('strong','', 'Session summary\n'))
   text=make('span');text.id='replyText';el.append(text)
   if(draft.ids?.length)el.append(make('small','',draft.ids.map(id=>'Take '+id).join(' · ')))
   list.insertBefore(el,list.children[draft.index]||null)
 }
 if(state.speaking===draft.id){
   if(!text.lastElementChild){
     draft.opening.forEach((line,i)=>{
       if(i)text.append(' ')
       speechWords(text,draft.id,i,line)
     })
     text.append(make('span'))
   }
   const rest=draft.text.slice(draft.opening.join(' ').length),tail=text.lastElementChild
   tail.replaceChildren(rest.slice(0,rest.length-rest.trimStart().length))
   speechWords(tail,draft.id,draft.opening.length,rest.trimStart())
 }else text.textContent=draft.text
}
function reviewOptions(m,bar){
 practice.buttons(m,bar)
 if(state.record||!['auto','manual'].includes(m.kind)||!m.ids?.length||!state.info?.models?.length)return
 const menu=make('select','rerun')
 menu.setAttribute('aria-label','Re-run exercise for take '+m.ids.join(', '))
 const label=new Option('Re-run exercise','',true,true)
 label.disabled=true
 menu.add(label)
 for(const model of state.info.models){
   const group=make('optgroup')
   group.label=model.name
   for(const effort of model.efforts){
     const name=effort[0].toUpperCase()+effort.slice(1)
     group.append(new Option(model.name+' · '+name,JSON.stringify([model.id,effort])))
   }
   menu.append(group)
 }
 menu.onchange=()=>{
   const [model,effort]=JSON.parse(menu.value)
   menu.selectedIndex=0
   practice.hide(true)
   send('rerunExercise',{id:m.id,model,effort})
 }
 bar.append(menu)
}
function messages(){
 const list=$('messages'),ms=state.s.messages,key=JSON.stringify([state.info?.models,state.noTips,!!state.design,state.draft?.id,state.draft?.opening?.length,state.speaking,!!state.record,$('feedback').hidden,ms.map(m=>[m.id,m.choices?.length,m.text?.length,m.waiting,m.started,!!m.proposal,m.review?.version,m.reviewError])])
 if(key===msgKey)return
 const scrollTop=list.scrollTop,pinned=list.scrollHeight-scrollTop-list.clientHeight<52
 const newTip=ms.at(-1)?.kind==='tip'&&list.lastElementChild?.messageId!==ms.at(-1).id
 msgKey=key
 // Keep the conversation mounted. A new message can arrive before a later
 // question, and the streaming draft sits between the saved messages.
 const ids=new Set(ms.map(m=>m.id))
 for(const node of [...list.children])if(!ids.has(node.messageId))node.remove()
 const reviews=ms.filter(m=>m.review).map(m=>[m.review.id,m.review.version])
 ms.forEach((m,i)=>{
  const existing=list.children[i]
  const card=existing?.messageId===m.id?existing:make('div','message'+(m.user?' user':''))
  card.hidden=!!currentChat&&chatOf(m)!==currentChat
  const review=m.kind==='auto'||m.kind==='manual'
  const speaking=state.speaking===m.id
  const renderKey=JSON.stringify([m,speaking,i===ms.length-1,
    !!(state.record&&(review||m.waiting||m.choices?.length)),m.choices?.length&&state.noTips,
    review&&state.info?.models,m.proposal&&!!state.design,m.waiting&&($('feedback').hidden||earlyLesson()),
    (m.links||m.relatedReview)&&reviews])
  if(card.renderKey===renderKey)return
  card.renderKey=renderKey
  const el=make('div')
  if(card===existing)card.firstChild.replaceWith(el)
  else{
    card.messageId=m.id
    card.append(el)
    if((m.user||m.kind==='design'&&m.text)&&chatOf(m)===m.id||m.reviewId){
      card.append(button('Open chat',()=>openChat(chatOf(m)),'openChat'))
    }
    // Older lessons saved tempo suggestions alongside inline widgets.
    m.widgets?.forEach((w,j)=>{
      if(w.op==='metronome')toolbarMetro.suggest(w,m.id+'-'+j)
      else card.append(chatWidget(w))
    })
    if(m.metronome)toolbarMetro.suggest(m.metronome,m.id)
    list.insertBefore(card,existing||null)
  }
  el.textContent=m.text||''
  if(m.clip){
    const play=button('',()=>send('play',{id:m.id}),'clip take')
    icon(play,'play','Piano · '+time(m.clip.duration))
    el.append(play)
  }
  const variant=m.rerunOf?' · '+m.model+' · '+m.effort:''
  if(speaking&&!m.waiting){
    el.replaceChildren()
    m.actions.forEach((a,index)=>{
      if(a.op!=='say')return
      if(el.childNodes.length)el.append(m.actions[index-1]?.op==='say'?' ':'\n\n')
      speechWords(el,m.id,index,a.text)
    })
  }
  if(!m.user)scoreReview.inText(m,el,speaking&&!m.waiting)
  if(m.proposal){
    const heading=make('strong','proposal','Ultra · Exercise proposal')
    if(m.waiting)el.textContent=''
    if(!m.waiting&&m.text===m.proposal.text)el.prepend(heading)
    else el.append(heading,document.createTextNode(m.proposal.text||m.proposal.goal))
    if(!state.design){
      const controls=make('div','actions')
      controls.append(button('Build with Ultra',()=>send('approveDesign',{id:m.id}),'primary'))
      el.append(controls)
    }
  }
  if(m.choices?.length&&!state.record&&(review||i===ms.length-1)){
    const options=make('div','actions')
    m.choices.forEach((c,index)=>{
      if(c.intent==='repeat'||c.intent==='tip'&&state.noTips)return
      options.append(button(c.label,()=>send('choice',{id:m.id,index}),'choice'))
    })
    el.append(options)
  }
  if(m.waiting){
    const ready=make('div','ready','Take '+m.ids.join(', ')+' · Lesson ready'+variant)
    if(!state.record&&(i<ms.length-1||$('feedback').hidden||earlyLesson()))ready.append(button('Hear feedback',()=>playMessage(m)))
    el.append(ready)
    if((review||m.practice)&&!state.record){
      const bar=make('div','actions')
      reviewOptions(m,bar);el.append(bar)
    }
    return
  }
  if(review)card.dataset.lesson=m.id
  if(m.kind==='end')el.prepend(make('strong','', 'Session summary\n'))
  if(m.page){
    const page=state.s.pages.find(x=>x.id===m.page)
    if(page){const img=make('img','photo');img.alt=page.title;img.src=media(page.file);el.prepend(img)}
  }
  if(m.user)return
  if(m.tip){
    const controls=make('div','actions')
    if(m.more)controls.append(button('Learn more',()=>send('learnTip',{id:m.id}),'tipAction choice'))
    controls.append(button('Dismiss',()=>send('dismissTip',{id:m.id}),'tipAction'))
    el.append(controls)
  }
  const meta=(m.ids||[]).map(id=>'Take '+id)
  if(variant)meta.push(m.model+' · '+m.effort)
  if(m.labels?.length)meta.push(m.labels.join(' · ')+' provided')
  if(m.unverified)meta.push('Delivery unverified')
  if(m.movies?.length){
    const count=m.movies.filter(f=>f.sampled).length
    meta.push(m.movies.length===1?(count?'Video sampled':'Video unverified'):count+' of '+m.movies.length+' videos sampled')
  }
  if(meta.length)el.append(make('small','',meta.join(' · ')))
  const bar=make('div','actions')
  reviewOptions(m,bar)
  if(m.actions?.some(a=>a.op!=='artifact'))bar.append(button(review?'Replay lesson':m.started?'Replay':'Play answer',()=>playMessage(m)))
  m.actions?.forEach((a,index)=>{
   
   if(a.op==='artifact')bar.append(button(a.title,()=>artifact(m,index)))
   if(a.op==='film')bar.append(button('Watch',()=>send('play',{id:m.id,index})))
   if(a.op==='play'&&state.s.takes[a.take-1]?.video)bar.append(button('Hands',()=>{selectTake(a.take,a.from);runReplay(a.to)}))
  })
  m.sources?.forEach((source,index)=>bar.append(button(source.title,()=>send('source',{id:m.id,index}),'source')))
  el.append(bar)
 })
 if(state.draft?.text)showDraft(state.draft)
 // The message body holds playback and lesson actions. Live widgets are
 // siblings of the body and remain usable during a take.
 list.querySelectorAll('.message > div:first-child button:not(.source,.tipAction)').forEach(b=>b.disabled=!!state.record)
 list.scrollTop=pinned||newTip||(!state.record&&ms.at(-1)?.kind==='end')?list.scrollHeight:scrollTop
 if(focusLesson){
  const el=[...list.children].find(el=>el.dataset.lesson===focusLesson)
  if(el){list.scrollTop+=el.getBoundingClientRect().top-list.getBoundingClientRect().top;focusLesson=null}
 }
}
let focusLesson
function playMessage(m){
 if(!m||state.record)return
 practice.hide()
 lessonReady.hidden=true
 haltReplay()
 if(m.waiting)focusLesson=m.id
 if(m===state.draft)$('replyText')?.scrollIntoView({block:'start'})
 send('play',{id:m.id})
}
const panel=$('panel'),body=$('body')
let showingBook=false,photoQueue=[],draft='',pageImage,rotation=0,crop,zoom=1
function openPanel(title,wide=false){
 $('panelTitle').textContent=title;body.replaceChildren();panel.classList.toggle('wide',wide)
 if(!panel.open)panel.showModal()
 panel.scrollTop=0
}
function close(){panel.close()}
$('close').onclick=close
panel.onclose=()=>{
 if(showingBook){showingBook=false;send('bookPreview',{on:false});photoQueue=[]}
 body.replaceChildren()
}
function disclosure(){
 openPanel('Before you play')
 body.append(make('p','','Piano saves takes and free-play MIDI on this Mac. Teacher requests send your playing, including free-play MIDI, selected page, hand images or video, questions and lesson context to Codex through ChatGPT. Deleting a lesson here won’t remove copies already sent.'),
 make('small','','Camera starts off. The mic stays off unless you enable it or use voice input. Optional ElevenLabs speech sends spoken lines and voice settings.'),
 row(button('Continue',()=>{pref('consent',true);close()},'primary')))
}
function book(){
 openPanel(state.s.pages.length?'Change photo':'Show book',true);showingBook=true
 const img=make('img');img.id='pagePreview';img.alt='Camera preview'
 if(state.hw.video)img.src=$('preview').src
 body.append(img,row(button('Take photo',()=>send('snap'),'primary'),button('Import',()=>send('import')),button('Paste',()=>send('paste'))))
 send('bookPreview',{on:true})
 if(state.s.pages.length)body.append(row(...state.s.pages.map(p=>button(p.title,()=>{send('selectPage',{id:p.id});emphasis='page';close()}))))
}
const jpeg=canvas=>canvas.toDataURL('image/jpeg',.96).split(',')[1]
function photo(data){
 if(!showingBook)return
 if($('board')){photoQueue.push(data);return}
 draft=data;rotation=0;crop=null;zoom=1
 const img=new Image();pageImage=img
 img.onload=()=>{
  openPanel('Choose the exercise',true)
  const board=make('canvas');board.id='board'
  const wrap=make('div');wrap.style.cssText='max-height:54vh;overflow:auto';wrap.append(board)
  const field=make('input');field.id='exercise';field.placeholder='Which exercise? (optional)'
  const add=make('input');add.type='checkbox';add.checked=photoQueue.length>0&&state.s.pages.length>0
  const label=make('label');label.append(add,'Add page')
  const draw=()=>{
    const rotated=rotation%2
    board.width=rotated?img.height:img.width;board.height=rotated?img.width:img.height
    board.style.maxWidth=(zoom*100)+'%';board.style.maxHeight=(zoom*52)+'vh'
    const g=board.getContext('2d');g.save();g.translate(board.width/2,board.height/2);g.rotate(rotation*Math.PI/2);g.drawImage(img,-img.width/2,-img.height/2);g.restore()
    if(crop){g.fillStyle='#12312969';g.beginPath();g.rect(0,0,board.width,board.height);g.rect(...crop);g.fill('evenodd');g.lineWidth=board.width/400;g.strokeStyle='#11604a';g.strokeRect(...crop)}
  }
  let origin
  const point=e=>[e.offsetX*board.width/board.clientWidth,e.offsetY*board.height/board.clientHeight]
  board.onpointerdown=e=>{origin=point(e);board.setPointerCapture(e.pointerId)}
  board.onpointermove=e=>{if(origin){const [x,y]=point(e);crop=[Math.min(x,origin[0]),Math.min(y,origin[1]),Math.abs(x-origin[0]),Math.abs(y-origin[1])];draw()}}
  board.onpointerup=()=>{origin=null;if(crop&&(crop[2]<4||crop[3]<4)){crop=null;draw()}}
  function use(){
    const rect=crop||[0,0,board.width,board.height];crop=null;draw()
    const out=make('canvas');out.width=rect[2];out.height=rect[3]
    out.getContext('2d').drawImage(board,...rect,0,0,out.width,out.height)
    send('page',{original:draft,crop:jpeg(out),title:field.value.trim(),add:add.checked})
    emphasis='page';selected=0
    if(photoQueue.length){board.remove();photo(photoQueue.shift())}else close()
  }
  body.append(wrap,row(button('Retake',book),button('Rotate',()=>{rotation++;crop=null;draw()}),button('Zoom',()=>{zoom=zoom===1?2:1;draw()}),button('Reset crop',()=>{crop=null;draw()}),make('small','','Drag on the page to crop.')),row(field,label,button(state.record?'Stage page':'Use page',use,'primary')))
  draw()
 }
 img.src='data:image/jpeg;base64,'+data
}
function line(label,value){
 const n=make('div','line');n.append(label,make('span','',value??'Unavailable'));body.append(n)
}
function setting(label,key,opts,min,max,step){
 const l=make('label'),v=state.p[key]
 const i=make(opts?'select':'input')
 if(opts){
  for(const o of opts){const opt=make('option','',typeof o==='string'?o:o.name);opt.value=typeof o==='string'?o:o.id;i.append(opt)}
  i.value=v
 }else if(typeof v==='boolean'){i.type='checkbox';i.checked=v}
 else if(typeof v==='number'){i.type=step?'range':'number';i.min=min;i.max=max;i.step=step||1;i.value=v}
 else i.value=v
 i.onchange=()=>pref(key,typeof v==='boolean'?i.checked:typeof v==='number'?Math.max(min,Math.min(max,Number(i.value))):i.value)
 l.append(label,i);body.append(l)
 return i
}
const heading=t=>body.append(make('h3','',t))
function settings(){
 openPanel('Settings')
 const {hw,info,p}=state
 const list=(x,name='System default')=>[{name,id:''},...(x||[])]
 if(info?.auth!=='chatgpt')body.append(button('Sign in with ChatGPT',()=>{send('login');close()}))
 else {
   setting('Model','model',info.models.map(m=>({id:m.id,name:m.name})))
   setting('Reasoning effort','effort',info.models.find(m=>m.id===p.model)?.efforts||[])
 }
 setting('Piano input','midiID',list(hw.inputs,'First piano'))
 setting('Piano sound','pianoSounds')
 setting('Camera','cameraID',list(hw.cameras))
 setting('Microphone','micID',list(hw.microphones))
 setting('Play demonstrations','demos')
 body.append(row(...($('previewToggle').hidden?[]:[button($('previewToggle').textContent,()=>{close();$('previewToggle').click()})]),button('Test without piano',()=>{close();send('fixture')}),button('Teacher & memory',()=>send('profile'))))
 heading('Voice')
 setting('Stream lesson voice','streamVoice')
 if(p.provider==='ElevenLabs API key')setting('Speed','pace',90,255,1)
 setting('Volume','volume',0,1,.01)
 setting('Voice output','output',list(hw.outputs))
 body.append(row(button('ElevenLabs',eleven)))
 heading('Demonstrations')
 setting('Piano volume','level',0,1,.01);setting('Piano sound','instrument',list(hw.outputs))
 setting('MIDI output','destination',list(hw.destinations,'Off'))
 body.append(make('small','','Choose MIDI output only if your piano receives MIDI. Avoid a loopback port.'))
 heading('Recording')
 setting('Include camera in reviews','fullVideo')
 body.append(row(button('Usage',()=>send('usage')),button('Recordings',()=>send('reveal')),button('Camera access',()=>send('openSettings'))))
 if(state.widgets.length){heading('App changes');for(const w of state.widgets)body.append(row(make('span','',w.title),button('Undo',()=>{send('undo',{id:w.id});close()})))}
 body.append(row(button('Reset Piano…',()=>send('reset'),'resetPiano')))
}
function eleven(){
 openPanel('ElevenLabs')
 body.append(make('p','','Only spoken lines and voice settings go to ElevenLabs. New lines use credits. Identical replays are cached. The voice test is 59 characters.'))
 const route=setting('Connection','provider',['ElevenLabs via Codex','ElevenLabs API key'])
 route.addEventListener('change',()=>{key.hidden=route.value!=='ElevenLabs API key'})
 const key=button('Set API key',()=>send('key'));key.hidden=state.p.provider!=='ElevenLabs API key'
 body.append(key)
 const choice=setting('Voice','remote',lessonVoices)
 choice.id='voiceChoice'
 if(!choice.value){choice.add(new Option(state.p.remote,state.p.remote));choice.value=state.p.remote}
 const query=make('input');query.placeholder='Voice name or accent'
 const go=button('Find voices',()=>{send('voiceList',{search:query.value});go.textContent='Looking…'});go.id='findVoice'
 body.append(row(query,go))
 const field=setting('Voice ID','remote')
 field.id='voiceId';choice.onchange=()=>{field.value=choice.value;pref('remote',choice.value)}
 setting('Speech model','elevenModel',['eleven_v4','eleven_v3','eleven_multilingual_v2','eleven_flash_v2_5','eleven_turbo_v2_5'])
 setting('Character limit per line','maxChars',1,10000)
 body.append(row(button('Test selected voice',()=>send('testVoice')),button('Back',settings)))
}
function voiceList(voices){
 const select=$('voiceChoice');if(!select)return
 $('findVoice').textContent=voices.length?'Find voices':'No results'
 for(const v of voices)if(![...select.options].some(o=>o.value===v.id))select.add(new Option(v.name,v.id))
 if(voices.length){select.value=voices[0].id;select.onchange()}
}
function profile(a){
 openPanel('Teacher & memory',true)
 const prompt=make('textarea'),student=make('textarea'),prior=make('textarea')
 prompt.value=a.prompt;prompt.style.height='35vh';student.value=a.student;prior.value=a.prior
 heading('Teaching instructions');body.append(prompt);heading('Student profile · updated during lessons');body.append(student);heading('Previous review');body.append(prior)
 for(const o of a.observations)body.append(make('p','',[o.date,o.takes?.length?'Take '+o.takes.join(', '):'',o.note].filter(Boolean).join(' · ')))
 const save=forget=>{send('saveProfile',{prompt:prompt.value,student:student.value,prior:prior.value,forget});close()}
 body.append(row(button('Save',()=>save(false),'primary'),button('Forget observations',()=>save(true))))
}
function usage(kb){
 openPanel('Usage')
 const {quota,info,s}=state
 line('ChatGPT',info?.plan);line('Codex',info?.version)
 if(!quota?.windows?.length)line('Allowance')
 for(const w of quota?.windows||[]){
   const base=s.baseline?.windows.find(x=>x.windowDurationMins===w.windowDurationMins&&x.resetsAt===w.resetsAt)
   line((w.windowDurationMins/60)+' hours',w.usedPercent+'% used')
   if(w.resetsAt)line('Resets',new Date(w.resetsAt*1000).toLocaleString())
   line('Observed change',base?(w.usedPercent-base.usedPercent)+' percentage points':null)
 }
 if(quota)body.append(make('small','','Last read '+new Date(quota.stamp).toLocaleTimeString()+'. Other activity can affect these totals.'))
 heading('This lesson')
 line('Session',time(s.elapsed));line('Takes',s.takes.length);line('Automatic reviews',s.automatic);line('Queued',s.queued)
 line('Performance time',time(s.takes.reduce((sum,t)=>sum+t.duration-(t.first||0),0)))
 const delays=s.times.filter(t=>t.useful).map(t=>t.completed-t.boundary+t.delay).sort((a,b)=>a-b)
 line('Median to feedback',delays.length?(delays[Math.floor(delays.length/2)]/1000).toFixed(1)+'s · '+delays.length+' reviews':null)
 line('Tokens',Object.keys(s.tokens).length?Object.values(s.tokens).reduce((a,b)=>a+b,0).toLocaleString():null)
 for(const [id,n] of Object.entries(s.cost))line(id,n+' characters submitted')
 line('Local storage',Number.isFinite(kb)?(kb/1024).toFixed(1)+' MB':null)
 for(const gap of s.gaps)body.append(make('small','',gap))
 body.append(row(button('Export session',()=>send('export')),button('Export summary',()=>send('export',{summary:true}))))
}
function history(items){
 openPanel('History');body.append(button('New session',()=>{send('new');close()},'primary'))
 const dayFormat=new Intl.DateTimeFormat(undefined,{dateStyle:'full'})
 const timeFormat=new Intl.DateTimeFormat(undefined,{timeStyle:'short'})
 let previous
 for(const it of items){
   const date=new Date(it.stamp),day=dayFormat.format(date)
   if(previous!==day){heading(day);previous=day}
   const title=button(it.title||'Practice',()=>{send('load',{id:it.id,take:it.take});close()},'historyTitle')
   title.title=title.textContent
   const when=timeFormat.format(date)
   body.append(row(title,make('small','',when+' · '+it.count+(it.count===1?' take':' takes')),button('Delete',()=>{
     if(confirm('Delete this entire session and all its local recordings?'))send('delete',{id:it.id})
   })))
 }
}
function options(){
 openPanel('Practice')
 setting('Play demonstrations','demos')
 if(!state.record&&state.s.takes.length)body.append(row(button('Analyze again',()=>{close();send('analyze',{take:selected})})))
 body.append(row(button('New session',()=>{send('new');close()}),button('Test without piano',()=>{close();send('fixture')})))
}
function takeOptions(){
 const t=current();if(!t)return
 openPanel((t.fixture?'Test ':'Take ')+t.id)
 line('Exercise',t.title||'—');line('Audio',t.count?'Synthesized from MIDI':t.mic?'Recorded mic':'None')
 if(t.mic)body.append(button(micTrack?'Use piano':'Use mic track',()=>{micTrack=!micTrack;close()}))
 if(t.video)body.append(row(button('Pin frame',()=>{
   const v=$('movie'),o=$('overlay');o.width=v.videoWidth;o.height=v.videoHeight;o.getContext('2d').drawImage(v,0,0);o.hidden=false;close()
 }),button('Hide overlay',()=>{$('overlay').width=0;close()})))
 body.append(row(button('Export take',()=>send('export',{take:t.id})),button('Show files',()=>send('reveal',{take:t.id}))))
 if(t.video)body.append(row(button('Export video for manual review',()=>send('export',{take:t.id,movie:true}))))
 if(state.s.pages.length){heading('Reassign');body.append(row(...state.s.pages.map(p=>button(p.title,()=>{send('selectPage',{id:p.id,take:t.id});close()}))))}
}
function stopFilm(){
 const v=$('demo')
 v.onended=v.onerror=v.ontimeupdate=v.onloadedmetadata=null
 clearTimeout(v.timer);v.timer=null;v.loadRequest=null
 v.pause();v.hidden=true
 if(v.src.startsWith('blob:'))URL.revokeObjectURL(v.src)
 v.removeAttribute('src')
}
function film(a){
 const v=$('demo')
 haltReplay()
 const ended=()=>{stopFilm();send('played',{token:a.token})}
 v.hidden=false;v.onended=v.onerror=ended
 v.muted=true
 v.onloadedmetadata=async()=>{
   const first=(a.from||0)/1000
   v.currentTime=first
   try{
     if(await playPicture(v))return
     let last=performance.now(),at=first
     const advance=()=>{
       if(v.onended!==ended)return
       const now=performance.now()
       if(!state.paused)at+=(now-last)/1000
       last=now
       if(at>=(a.to?a.to/1000:v.duration)){ended();return}
       if(!v.seeking)v.currentTime=at
       v.timer=setTimeout(advance,1000/30)
     }
     advance()
   }catch{if(v.onended===ended)ended()}
 }
 if(a.to)v.ontimeupdate=()=>{if(v.currentTime*1000>=a.to)ended()}
 loadMovie(v,a.file).catch(()=>{if(v.onended===ended){notice('Video playback unavailable.');ended()}})
}
function sandbox(html,cls){
 const frame=make('iframe',cls);frame.sandbox='allow-scripts'
 frame.srcdoc='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:; form-action \'none\'; base-uri \'none\'"><style>body{margin:0;font:13px system-ui}</style><script>window.onerror=()=>window.failed=true;addEventListener("load",()=>setTimeout(()=>parent.postMessage({tested:!window.failed&&!!document.body.children.length},"*"),100))<\/script>'+html
 return frame
}
function artifact(msg,index){
 const a=msg.actions[index];openPanel(a.title,true)
 body.append(sandbox(a.html,'artifact'),row(button('Export',()=>send('export',{id:msg.id,index}))))
}
function metronome(){
 const box=make('div','row')
 box.id='toolbarMetro'
 box.preset={bpm:60,accent:0}
 box.suggest=({bpm,accent},source)=>{
   if(!state.bpm)box.preset={bpm,accent,source}
 }
 const tempo=make('input')
 tempo.type='number';tempo.min=15;tempo.max=320
 tempo.setAttribute('aria-label','Metronome tempo in BPM')
 const start=()=>send('click',box.preset)
 const toggle=button('',()=>box.running?send('click',{...box.preset,bpm:0}):start(),'primary')
 tempo.onchange=()=>{
   if(!tempo.value||!tempo.validity.valid){tempo.value=box.preset.bpm;return}
   box.preset.bpm=tempo.valueAsNumber
   if(box.running)start()
   else box.sync()
 }
 tempo.onkeydown=e=>{if(e.key==='Enter')tempo.blur()}
 const adjust=step=>{if(step>0)tempo.stepUp();else tempo.stepDown();tempo.onchange()}
 const minus=button('−',()=>adjust(-1)),plus=button('+',()=>adjust(1))
 minus.title='Slower';plus.title='Faster'
 const value=make('label');value.append(tempo,'BPM')
 box.append('Metronome',minus,value,plus,toggle)
 let shown
 box.sync=()=>{
   const running=!!state.bpm
   if(running){
     box.preset={bpm:state.bpm,accent:state.clickAccent}
     if(state.clickSource)box.preset.source=state.clickSource
   }
   // Unrelated state updates must not overwrite a number being typed.
   if(shown!==box.preset.bpm)tempo.value=shown=box.preset.bpm
   if(running===box.running)return
   box.running=running
   toggle.title=running?'Stop metronome':'Start metronome'
   icon(toggle,running?'stop':'play',running?'Stop':'Start')
 }
 box.sync()
 return box
}
const toolbarMetro=metronome()
$('lesson').after(toolbarMetro)
function chatWidget(w){
 const frame=sandbox(w.html,'chatWidget')
 frame.title=w.title
 frame.onload=()=>frame.contentWindow.postMessage({bpm:state.bpm||0},'*')
 return frame
}
function widgets(){
 const key=state.widgets.map(w=>w.id).join()
 if(key!==widgetKey){
   widgetKey=key;$('widgets').replaceChildren()
   for(const w of state.widgets){
     const f=sandbox(w.html,'widget');f.title=w.title;f.dataset.id=w.id
     f.onload=()=>f.contentWindow.postMessage({bpm:state.bpm||0,saved:w.saved},'*')
     $('widgets').append(f)
   }
 }
 toolbarMetro.sync()
 for(const f of document.querySelectorAll('#widgets iframe,#messages .chatWidget'))f.contentWindow.postMessage({bpm:state.bpm||0},'*')
}
window.onmessage=e=>{
 const f=[...document.querySelectorAll('iframe')].find(x=>x.contentWindow===e.source)
 if(!f||!e.data)return
 if(f.className==='trial'){
   if(typeof e.data.tested==='boolean'){send('widgetResult',{id:f.dataset.id,ok:e.data.tested});f.remove()}
   return
 }
 if(f.className==='widget'&&e.data.save&&JSON.stringify(e.data.save).length<10000)send('widgetSave',{id:f.dataset.id,saved:e.data.save})
 const {bpm,accent}=e.data
 if(Number.isFinite(bpm)&&(bpm===0||(bpm>=15&&bpm<=320))&&document.activeElement===f)send('click',{bpm,accent})
}
function event(a){
 switch(a.type){
  case 'state':render(a);break
  case 'playhead':playback.advance(a);break
  case 'reply':{
    if(a.id!==state.draft?.id)break
    const list=$('messages'),pinned=list.scrollHeight-list.scrollTop-list.clientHeight<52
    state.draft.text=a.text
    showDraft(state.draft)
    if(pinned)list.scrollTop=list.scrollHeight
    break
  }
  case 'voiceList':voiceList(a.voices);break
  case 'key':press(a.bytes,a.us);break
  case 'photo':photo(a.data);break
  case 'preview':{
    const src='data:image/jpeg;base64,'+a.data
    $('preview').src=src
    if(!$('liveView').hidden)$('liveFrame').src=src
    if($('pagePreview'))$('pagePreview').src=src
    break
  }
  case 'level':if(state.hw.audio)$('mic').style.setProperty('--level',a.value*100+'%');break
  case 'notice':notice(a.text);break
  case 'storage':usage(a.kb);break
  case 'profile':profile(a);break
  case 'history':history(a.list);break
  case 'showTake':selectTake(a.take,0);break
  case 'film':film(a);break
  case 'stop':if(!$('demo').hidden)stopFilm();if(a.all)haltReplay();break
  case 'widgetTest':{const f=sandbox(a.widget.html,'trial');f.dataset.id=a.widget.id;document.body.append(f);break}
 }
}
window.piano=event
on('show attach changePhoto',book)
on('settings midi',settings)
on('usage',()=>!state.info?send('reconnect'):state.info.auth==='chatgpt'?send('usage'):send('login'))
on('cancelTake',()=>send('cancelTake'))
on('finish',()=>{
 if(!state.record){haltReplay();selected=0;stage()}
 send('finish',practice.exerciseId?{practiceId:practice.exerciseId}:{})
})
on('startLesson',()=>send('start'))
on('feedback',()=>playMessage(earlyLesson()?state.draft:state.s.messages.findLast(m=>m.waiting)))
on('voice',()=>{if(!state.p.speak&&!state.p.voiceConsent){
   if(!confirm('Use ElevenLabs for spoken feedback? Only the lines to speak and voice settings are sent. New lines use credits, typically about one per character with this voice. Replays use the local cache.'))return
   pref('voiceConsent',true)
  }
  pref('speak',!state.p.speak)
})
on('pianoSounds camera mic',id=>pref(id,!state.p[id]))
on('end',()=>{if(confirm(state.record?'End this lesson and save the current take?':'End this lesson?'))send('end')})
on('retry history back stop',id=>send(id))
on('pauseSound',()=>{
 if(!$('demo').hidden&&!$('demo').timer){if(state.paused)$('demo').play();else $('demo').pause()}
 if(replayClock?.update){
   if(state.paused){
    replayClock.paused+=performance.now()-replayClock.pausedAt;replayClock.pausedAt=0
    if(current()?.video&&!replayClock.step)$('movie').play()
    frame=requestAnimationFrame(replayClock.update)
   }else{replayClock.pausedAt=performance.now();$('movie').pause();cancelAnimationFrame(frame)}
 }
 send('pauseSound')
})
on('cancel',()=>send('cancelBuild'))
on('more',options);on('takeMore',takeOptions)
for(const id of ['model','effort'])$(id).onchange=()=>pref(id,$(id).value)
on('pianoMessage',()=>state.clip?$('composer').requestSubmit():send('pianoMessage',{chatId:currentChat}))
$('composer').onsubmit=e=>{
 e.preventDefault();const text=$('ask').value.trim()
 if(state.clip||text){
   if(state.clip)send('pianoMessage',{text})
   else send('chat',{text,take:selected,chatId:currentChat})
   $('ask').value='';$('ask').style.height=''
 }
}
$('ask').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('composer').requestSubmit()}}
$('ask').oninput=()=>{$('ask').style.height='auto';$('ask').style.height=$('ask').scrollHeight+'px'}
$('talk').onpointerdown=e=>{$('talk').setPointerCapture(e.pointerId);active('talk',true);send('ptt',{on:true,chatId:currentChat})}
$('talk').onlostpointercapture=()=>{active('talk',false);send('ptt',{on:false})}
window.addEventListener('keydown',e=>{if(e.key==='Escape'){$('stage').classList.remove('big');haltReplay()}})
for(const type of ['pointerdown','keydown','wheel'])window.addEventListener(type,()=>{
 if(state.s.state==='active'||state.s.state==='paused')send('interaction')
},{passive:true})
document.addEventListener('paste',e=>{if([...e.clipboardData.items].some(x=>x.type.startsWith('image/'))){e.preventDefault();if(!showingBook)book();send('paste')}})
send('ready')
