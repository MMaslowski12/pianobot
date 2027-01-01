'use strict'
// Speech and piano follow the same native playback clock. Times are clip
// milliseconds except for the speech alignment, which is in seconds.
const playback=(()=>{
 const pitches=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B']
 let cursor,reading,times=[],spans=[],lit=new Set()
 function keys(next,colour){
   for(const key of lit)if(!next.has(key))$('key'+key)?.classList.remove('sounding')
   for(const key of next)if(!lit.has(key)){
     const el=$('key'+key)
     if(el){el.style.setProperty('--playingKey',colour);el.classList.add('sounding')}
   }
   lit=next
 }
 function reset(hold){
   scoreReview.clearPlay()
   cursor=undefined;times=[];spans=[]
   reading?.classList.remove('reading');reading=null
   keys(new Set())
   if(!hold)$('passage').hidden=true
 }
 function read(){
   const index=state.speechIndex
   if(index==null||!times.length)return
   if(!spans[0]?.isConnected||Number(spans[0].dataset.speech)!==index){
     spans=[...$('messages').querySelectorAll('[data-speech="'+index+'"]')]
   }
   const word=spans.findLast(w=>times[w.dataset.offset]*1000<=cursor)
   if(word===reading)return
   reading?.classList.remove('reading');reading=word
   if(!word)return
   word.classList.add('reading')
   const list=$('messages'),area=list.getBoundingClientRect(),pos=word.getBoundingClientRect()
   if(pos.top<area.top||pos.bottom>area.bottom)list.scrollTop+=pos.top-area.top-area.height*.35
 }
 function draw({rows,active,from,replay}){
   const c=$('passage'),video=!!(replay&&current()?.video)
   c.classList.toggle('replay',!!replay);c.classList.toggle('video',video)
   c.hidden=false
   const w=c.clientWidth,h=c.clientHeight,scale=window.devicePixelRatio
   if(c.width!==Math.round(w*scale)||c.height!==Math.round(h*scale)){
     c.width=Math.round(w*scale);c.height=Math.round(h*scale)
   }
   const g=c.getContext('2d')
   g.setTransform(scale,0,0,scale,0,0);g.clearRect(0,0,w,h)
   const ms=cursor-from,duration=Math.max(...rows.map(r=>r.duration))
   const span=Math.min(8000,duration),left=Math.max(0,Math.min(duration-span,ms-span*.33))
   const margin=video?41:56,right=w-(video?12:23)
   const x=t=>margin+(t-left)/span*(right-margin)
   const visible=rows.map(r=>r.bars.filter(([start,,,end])=>start<left+span&&end>left))
   const notes=[...new Set(visible.flat().map(n=>n[1]))].sort((a,b)=>b-a)
   const next=new Set(),accent=['#166b58','#175fd0']
   const compact=video||h/rows.length<154,header=compact?26:46,foot=compact?16:28
   const section=(h-foot)/rows.length
   const step=(section-header-6)/Math.max(1,notes.length)
   const timeStep=span<=3200?500:1000
   g.textBaseline='middle'
   rows.forEach((row,i)=>{
     const y=section*i,playing=active===i,colour=accent[i]
     const top=y+header,bottom=y+section-6
     const center=y+header/2
     g.fillStyle=playing?colour:'#86918b'
     g.beginPath();g.arc(compact?15:23,center,4,0,2*Math.PI);g.fill()
     g.font=compact?'600 12px system-ui':'20px Georgia'
     g.textAlign='left';g.fillText(row.label,compact?26:36,center)
     g.font='11px system-ui';g.textAlign='right'
     notes.forEach((k,j)=>{
       const mid=top+(j+.5)*step
       g.fillStyle=j%2?'#f8f8f3':'#f0f2eb'
       g.fillRect(margin,top+j*step,right-margin,step)
       if(step>=12){
         g.fillStyle='#59665f'
         g.fillText(pitches[k%12]+(Math.floor(k/12)-1),margin-9,mid)
       }
     })
     for(let t=Math.ceil(left/timeStep)*timeStep;t<=left+span;t+=timeStep){
       g.fillStyle='#273f371c';g.fillRect(x(t),top,1,bottom-top)
     }
     for(const [start,key,v,end] of visible[i]){
       const on=playing&&start<=ms&&ms<end
       if(on)next.add(key)
       const mid=top+(notes.indexOf(key)+.5)*step
       const a=Math.max(margin,x(start)),b=Math.min(right,x(end))
       const height=Math.min(32,step*.83)*(.5+.5*v/127)
       g.fillStyle=colour;g.globalAlpha=on?1:playing?.58:.32
       g.beginPath();g.roundRect(a,mid-height/2,Math.max(2,b-a-1.5),height,Math.min(5,height/3));g.fill()
       g.globalAlpha=1
       if(on&&b-a>22&&height>=13){
         g.font='600 11px system-ui';g.textAlign='center';g.fillStyle='white'
         g.fillText(pitches[key%12],(a+b)/2,mid)
       }
     }
     if(playing){
       g.fillStyle=colour
       g.fillRect(x(ms)-1,top-2,2,bottom-top+4)
       g.beginPath();g.arc(x(ms),top-2,3.5,0,2*Math.PI);g.fill()
     }
   })
   g.fillStyle='#6c786e';g.font='11px system-ui';g.textAlign='center'
   for(let t=Math.ceil(left/timeStep)*timeStep;t<=left+span;t+=timeStep)g.fillText(t/1000+'s',x(t),h-foot*.55)
   keys(next,accent[active])
 }
 function refresh(){
   if(cursor==null)return
   const p=state.passage
   if(!p)return read()
   const t=cursor-p.from
   if(scoreReview.advance(p,t)){
     $('passage').hidden=true
     keys(new Set(p.rows[p.active].bars.filter(([start,,,end])=>start<=t&&t<end).map(n=>n[1])),p.active?'#175fd0':'#166b58')
   }else if(practice.advance(p,t)){
     $('passage').hidden=true
     keys(new Set(p.rows[p.active].bars.filter(([start,,,end])=>start<=t&&t<end).map(n=>n[1])),p.active?'#175fd0':'#166b58')
   }else draw(p)
 }
 function advance(a){
   if(a.token!==state.playToken)return
   if(a.times)times=a.times
   cursor=a.ms;refresh()
 }
 return {reset,advance,refresh}
})()
