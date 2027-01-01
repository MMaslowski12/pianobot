'use strict'
// A review owns the two native playback actions and their corrected onsets.
// Only the active, armed exercise consumes incoming attacks. No take is started.
const practice=(()=>{
 const box=document.getElementById('practice')
 const root=box.attachShadow({mode:'open'})
 const sheet=document.createElement('link')
 sheet.rel='stylesheet'
 sheet.href='practice.css'
 root.append(sheet)
 let view
 function hide(stop=false){
   if(!view)return
   if(stop&&state.passage?.practiceId===view.id)send('stop')
   view=null
   box.hidden=true
   root.replaceChildren(sheet)
   send('practiceView',{view:null})
   sheetMusic.sync()
 }
 function open(m,drill=false,whole=false){
   haltReplay()
   lessonReady.hidden=true
   if(view?.id===m.id)view.tab(drill)
   else view=mount(m,drill)
   box.hidden=false
   if(drill&&whole)view.whole()
   if(!drill)send('practiceView',{view:{id:m.id,mode:'compare'}})
   sheetMusic.sync()
 }
 function sync(old){
   if(state.record||old.s.id!==state.s.id||state.s.state==='ended'&&old.s.state!=='ended')return hide()
   const p=state.passage
   if(p?.practiceId&&state.playToken!==old.playToken){
     const m=state.s.messages.find(m=>m.id===p.practiceId)
     if(m?.practice)open(m)
   }else if(p&&!p.practiceId||state.playing==='film')return hide()
   view?.sound(p?.practiceId===view?.id?p?.active:null,state.paused)
 }
 function advance(p,ms){
   if(!view||view.id!==p.practiceId)return false
   view.advance(p.active,ms)
   return true
 }
 function buttons(m,bar){
   if(!m.practice)return
   bar.append(button('Compare',()=>open(m)),button('Exercise',()=>open(m,true),'choice'))
 }
 window.addEventListener('keydown',e=>{
   if(!view||$('panel').open||e.target===document.getElementById('ask'))return
   if(e.key==='Escape')hide(true)
   else view.shortcut(e)
 })
 function mount(m,drill){
   root.replaceChildren(sheet,document.getElementById('practiceTemplate').content.cloneNode(true))
   const $=selector=>root.querySelector(selector)
   const lesson=m.practice,{title,take,rows,tolerance}=lesson
   const plan=practicePlan(lesson),{focus}=plan
   $('h1').textContent=title
   $('#take').textContent='TAKE '+take
   const pitch=key=>['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][key%12]
   const octave=key=>Math.floor(key/12)-1
   const name=key=>pitch(key)+octave(key)
   const label=key=>pitch(key)+'<sub>'+octave(key)+'</sub>'
   function add(parent,tag,cls){
     const node=document.createElement(tag)
     if(cls)node.className=cls
     parent.append(node)
     return node
   }
   const tracks=rows.map(row=>plan.phrase.map(ids=>({
     ms:plan.time(ids,row.bars),notes:ids.map(i=>row.bars[i])
   })))
   const gap=(events,i)=>events[i].ms-events[i-1].ms
   const lengthMs=Math.max(...rows.map(row=>row.duration))
   const x=t=>100*t/lengthMs+'%'
   const notes=[]
   const clips=[]
   function advance(active,t){
     $('#cursor').hidden=active==null
     $('#cursor').style.left=x(t)
     for(const n of notes)n.node.classList.toggle('lit',n.row===active&&t>=n.from&&t<n.until)
   }
   function sound(active,paused){
     clips.forEach((b,i)=>{
       b.classList.toggle('on',i===active)
       b.classList.toggle('paused',i===active&&paused)
     })
     if(active==null)advance(null,0)
   }
   function timing(delta){
     return Math.round(Math.abs(delta))+' ms '+(delta<0?'early':'late')
   }
   tracks[1].forEach(n=>add($('#grid'),'i').style.left=x(n.ms))
   for(let t=0;t<lengthMs;t+=1000){
     const marker=add($('#grid'),'small')
     marker.style.left=x(t)
     marker.textContent=(t/1000)+' s'
   }
   const [mine,target]=tracks.map(track=>track[focus].ms)
   const difference=mine-target
   $('svg').style.left=x(Math.min(mine,target))
   $('svg').style.width=x(Math.abs(mine-target))
   $('path').setAttribute('d',mine<target?'M0 0 C0 55 100 45 100 100':'M100 0 C100 55 0 45 0 100')
   $('strong').textContent=timing(difference)
   const middle=(mine+target)/2
   const rightHalf=middle>lengthMs/2
   $('strong').style[rightHalf?'right':'left']='calc('+x(rightHalf?lengthMs-middle:middle)+' + 32px)'
   root.querySelectorAll('section').forEach((row,j)=>{
     const btn=row.querySelector('button')
     clips.push(btn)
     const track=tracks[j],end=rows[j].duration
     row.querySelector('hr').style.width=x(end)
     const bracket=row.querySelector('em')
     if(!focus)bracket.hidden=true
     else{
       bracket.style.left=x(track[focus-1].ms)
       bracket.style.width=x(gap(track,focus))
       bracket.firstChild.textContent=Math.round(gap(track,focus))+' ms'
     }
     track.forEach(({ms,notes:chord},i)=>{
       const key=add(row,'b',i===focus?'focus':'')
       key.style.left=x(ms)
       for(const [from,k] of [...chord].sort((a,b)=>a[1]-b[1])){
         const node=add(key,'span')
         node.innerHTML=label(k)
         notes.push({row:j,node,from,until:track[i+1]?.ms??end})
       }
     })
     btn.onclick=()=>{
       if(btn.classList.contains('on'))send('pauseSound')
       else send('play',{id:m.id,index:j===0?lesson.play:lesson.target})
     }
   })
   const play=$('#play'),wholeButton=$('#whole'),pulse=$('#pulse'),score=$('#score')
   const compare=$('#compare'),exercise=$('#exercise')
   pulse.style.setProperty('--period',lesson.pulse+'ms')
   pulse.setAttribute('aria-pressed','false')
   const targetNotes=rows[1].bars
   const shortcuts=new Map()
   let whole=false,armed=false,attempt=[]
   function result(check){
     if(!check.complete)return armed&&!attempt.length?'Play '+check.steps[0].ids.map(i=>name(targetNotes[i][1])).join(' + ')+' to start.':''
     if(check.pitchError)return 'Played '+name(check.pitchError.played)+'. Play '+name(targetNotes[check.pitchError.key][1])+'.'
     const pitchName=name(targetNotes[plan.focusNote][1])
     if(check.error==null)return 'The phrase needs a note before the timing change.'
     if(check.missed)return pitchName+' was '+timing(check.error)+'.'
     if(check.timingError){
       const {group,delta,together}=check.timingError
       if(together!=null)return 'Play the notes of chord '+(together+1)+' together.'
       return 'Gap '+group+' was '+Math.round(Math.abs(delta))+' ms too '+(delta>0?'long.':'short.')
     }
     return whole?pitchName+' was on time in the whole phrase.':'Drill correct. Try the whole phrase.'
   }
   function paint(){
     const check=plan.check(attempt,whole)
     const period=lesson.pulse*check.scale
     $('#target').textContent=check.complete?Math.round(60000/period)+' BPM · Tolerance ±'+Math.round(check.allowed)+' ms':'Your tempo'
     pulse.style.setProperty('--period',period+'ms')
     score.replaceChildren()
     score.style.setProperty('--count',check.steps.length)
     score.classList.toggle('long',check.steps.length>6)
     for(const [i,step] of check.steps.entries()){
       if(i){
         const gap=step.gap??(step.ms-check.steps[i-1].ms)*check.scale
         const ok=Math.abs(step.error)<=check.allowed
         const line=add(score,'div','gap '+(step.error!=null?(ok?'good':'miss'):''))
         add(line,'span').textContent=step.gap!=null?Math.round(gap)+' ms':''
         if(step.error!=null)add(line,'b').textContent=ok?'✓':'×'
       }
       const focused=step.ids.includes(plan.focusNote)
       const style=step.wrong||focused&&check.missed?'wrong':step.complete?'done':
         armed&&(!i||check.steps[i-1].complete)?'next':''
       const cell=add(score,'div','note '+style)
       for(const id of [...step.ids].sort((a,b)=>targetNotes[b][1]-targetNotes[a][1])){
         add(cell,'span',focused&&id===plan.focusNote?'goal':'').innerHTML=label(targetNotes[id][1])
       }
     }
     const next=score.querySelector('.next')
     if(next)score.scrollLeft=Math.max(0,next.offsetLeft-score.clientWidth/2)
     $('output').textContent=result(check)
     if(check.complete)send('practiceResult',{id:m.id,whole,beatMs:period,status:check.ok?'pass':'miss',text:result(check),attacks:attempt.map(n=>({key:n.key,ms:n.ms-attempt[0].ms}))})
   }
   function hit(key,ms){
     if($('#drill').hidden)return
     if(!armed||!attempt.length){
       if(!(whole?plan.phrase:plan.drill)[0].some(i=>targetNotes[i][1]===key))return
       if(!armed){attempt=[];armed=true}
     }
     attempt.push({key,ms})
     if(attempt.length===1){
       const dot=pulse.firstChild
       dot.style.animation='none'
       void dot.offsetWidth
       dot.style.animation=''
     }
     if(attempt.length===goals.length)armed=false
     paint()
   }
   let offset,goals
   function midi(key,us){
     if($('#drill').hidden)return
     offset??=performance.now()-us/1000
     hit(key,us/1000+offset)
   }
   function show(phrase,listen){
     armed=listen
     whole=phrase
     send('practiceView',{view:{id:m.id,mode:listen?(whole?'whole':'drill'):'compare'}})
     offset=null
     attempt=[]
     goals=(whole?plan.phrase:plan.drill).flat().map(i=>targetNotes[i][1])
     play.setAttribute('aria-pressed',!whole)
     wholeButton.setAttribute('aria-pressed',whole)
     shortcuts.clear()
     $('#keys').replaceChildren()
     for(const key of new Set(goals)){
       const button=add($('#keys'),'button')
       button.innerHTML=label(key)
       button.onpointerdown=()=>hit(key,performance.now())
       button.onclick=e=>{if(!e.detail)hit(key,performance.now())}
       shortcuts.set(pitch(key).toLowerCase(),key)
     }
     score.scrollLeft=0
     paint()
   }
   function tab(drill){
     if(drill===!$('#drill').hidden)return
     if(drill&&state.playing)send('stop')
     $('#chart').hidden=drill
     $('#drill').hidden=!drill
     compare.setAttribute('aria-pressed',!drill)
     exercise.setAttribute('aria-pressed',drill)
     show(false,drill)
   }
   compare.onclick=()=>tab(false)
   exercise.onclick=()=>tab(true)
   pulse.onclick=()=>pulse.setAttribute('aria-pressed',pulse.getAttribute('aria-pressed')!=='true')
   play.onclick=()=>show(false,true)
   wholeButton.onclick=()=>show(true,true)
   function shortcut(e){
     const key=shortcuts.get(e.key.toLowerCase())
     if(!e.repeat&&key!=null&&!e.metaKey&&!e.ctrlKey&&!e.altKey)hit(key,performance.now())
   }
   $('#dismiss').onclick=()=>hide(true)
   tab(drill)
   return {id:m.id,tab,advance,sound,midi,shortcut,whole:()=>show(true,true),get exercising(){return !$('#drill').hidden}}
 }
 return {open,hide,buttons,sync,advance,get exerciseId(){return view?.exercising?view.id:undefined},midi:(key,us)=>view?.midi(key,us)}
})()
