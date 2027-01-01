'use strict'

// Each staff is cut at the same written bar lines before engraving, so the
// MIDI events and the visible score always describe the same passage.
function scoreRange(tune,from,to){
 if(!from&&!to)return
 const positions=new Map(),meter=tune.lines.find(line=>line.staff)?.staff[0]?.meter
 tune.lines=tune.lines.filter(line=>{
   if(!line.staff)return false
   let keep=false
   line.staff.forEach((staff,j)=>{
     staff.voices=staff.voices.map((voice,k)=>{
       const id=j+':'+k
       let bar=positions.get(id)||1
       const part=voice.filter(event=>{
         const include=bar>=(from||1)&&bar<=(to||Infinity)
         if(include&&event.el_type==='note')keep=true
         if(event.el_type==='bar')bar++
         return include
       })
       positions.set(id,bar)
       return part
     })
   })
   return keep
 })
 if(meter)for(const staff of tune.lines[0]?.staff||[])staff.meter??=meter
}

// Use one column per printed onset, even when a repeat visits it twice.
// Its highlight spans both hands and the gap ending at that onset.
function scoreColumns(svg,timed,timing){
 const lines=[...svg.querySelectorAll('.abcjs-staff-wrapper')],view=svg.viewBox.baseVal
 const extra=timing?68:0,columns=lines.map(()=>new Map())
 function draw(parent,tag,style,attrs){
   const el=document.createElementNS(svg.namespaceURI,tag)
   el.setAttribute('class',style)
   for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v)
   parent.append(el)
   return el
 }
 timed.forEach((t,i)=>{
   const row=columns[t.line],x=t.left+5
   if(!row.has(x))row.set(x,{x,indices:[]})
   row.get(x).indices.push(i)
 })
 let tallest=0
 const boxes=lines.map(line=>line.getBBox())
 lines.forEach((line,j)=>{
   const b=boxes[j],top=b.y-3,bottom=b.y+b.height+extra
   tallest=Math.max(tallest,bottom-top+6)
   const layer=draw(svg,'g','scoreColumns',{})
   svg.insertBefore(layer,line)
   if(j)for(const el of [layer,line])el.setAttribute('transform','translate(0 '+j*extra+')')
   const cells=[...columns[j].values()].sort((a,b)=>a.x-b.x)
   const y=bottom-43
   if(timing&&cells.length){
     const scale=Math.min(1,(cells[0].x-10)/75)
     for(const [r,name] of ['Gap (ms)','Target','± ms'].entries())
       draw(layer,'text','gapLabel heading',{x:8,y:y+r*18,transform:'scale('+scale+' 1)'}).textContent=name
   }
   cells.forEach((cell,k)=>{
     const {x}=cell
     const width=Math.min(50,x-(cells[k-1]?.x??0),(cells[k+1]?.x??view.width*2-x)-x)-2
     const group=cell.group=draw(layer,'g','scoreColumn',{transform:'translate('+x+' 0)'})
     cell.center=(top+bottom)/2+j*extra
     draw(group,'rect','beatMarker',{x:-width/2,y:top,width,height:bottom-top,rx:5})
     draw(group,'rect','pointer',{x:-width/2,y:bottom-2,width,height:3,rx:1.5})
     if(!timing)return
     draw(group,'rect','difference',{x:-width/2,y:y+22,width,height:19,rx:4})
     cell.values=['actual','target','delta'].map((style,r)=>{
       const text=draw(group,'text','gapLabel '+style,{x:0,y:y+r*18})
       return value=>{
         if(text.textContent===value)return
         text.textContent=value
         text.classList.toggle('pending',value==='–')
         const scale=Math.min(1,(width-5)/(value.length*8.8))
         text.setAttribute('transform','scale('+scale+' 1)')
       }
     })
   })
 })
 view.height+=extra*lines.length
 // Percentage padding tracks the outer sheet, even when the score is narrower.
 svg.parentElement.style.paddingBottom='0'
 svg.parentElement.style.aspectRatio=view.width+' / '+view.height
 return {cells:columns.flatMap(row=>[...row.values()]),aspect:view.width/(lines.length===1?view.height:tallest),height:view.height}
}

const sheetMusic=(()=>{
 const get=id=>document.getElementById(id)
 const box=get('exercisePage'),sheet=get('sheet'),staff=get('staff')
 const title=get('scoreTitle'),result=get('scoreResult'),tempo=get('scoreTempo')
 let id,grader,steps,groups,visible,columns,design,reviewBars
 function active(){
   return !!(grader||design)&&!box.hidden&&get('practice').hidden&&get('lessonReady').hidden&&
     get('passage').hidden&&get('demo').hidden&&(state.s.state!=='ended'||reviewBars)
 }
 function sync(takeChanged=false){
   if(!id)return
   const on=active()
   if(takeChanged&&!state.record)design?.stop()
   if(on&&visible&&takeChanged)design?.update()
   if(on===visible)return
   visible=on
   send('scoreVisible',{id,visible})
   if(visible)requestAnimationFrame(()=>{paint(true);design?.update()})
 }
 function fit(){
   if(!grader||box.hidden)return
   staff.style.width=Math.min(sheet.clientWidth-20,(sheet.clientHeight-4)*columns.aspect)+'px'
   paint(true)
 }
 new ResizeObserver(fit).observe(sheet)
 function paint(scroll){
   if(!grader||box.hidden)return
   const s=grader.state
   const done=s.status==='pass'||s.status==='miss'
   const at=done?-1:Math.min(s.index,steps.length-1)
   const misses=new Set(s.errors.map(error=>error.index))
   let cursor
   for(const cell of columns.cells){
     const missed=done?cell.indices.find(n=>misses.has(n)):undefined
     const i=missed??cell.indices.findLast(n=>n<=s.index)??cell.indices[0]
     const color=i===at?'playing':misses.has(i)?'incorrect':i<s.index?'played':''
     if(i===at)cursor=cell
     if(cell.color!==color){
       cell.color=color
       cell.group.setAttribute('class','scoreColumn '+color)
       for(const node of groups[i]){
         for(const c of ['playing','played','incorrect'])node.classList.toggle(c,c===color)
       }
     }
     if(!cell.values)continue
     const gap=grader.interval(i)
     const [actual,target,delta]=cell.values
     const pending=i?'–':''
     actual(gap?.actual==null?pending:String(Math.round(gap.actual)))
     target(gap?.target==null?pending:String(Math.round(gap.target)))
     const d=Math.round(gap?.delta)
     delta(Number.isFinite(d)?(d<0?'−':d>0?'+':'')+Math.abs(d):pending)
     cell.group.classList.toggle('miss',!!gap?.miss)
   }
   if(scroll&&cursor&&sheet.scrollHeight>sheet.clientHeight){
     const center=cursor.center*staff.clientHeight/columns.height
     sheet.scrollTop=center-sheet.clientHeight/2
   }
   result.textContent=s.text
   get('scoreFeedback').dataset.grade=s.status
   tempo.textContent=s.beatMs?Math.round(60000/s.beatMs)+' BPM':tempo.hidden?'':'Your tempo'
 }
 function load(m,saved){
   design?.close();design=null
   id=m?.id;grader=null;visible=undefined
   staff.replaceChildren();sheet.scrollTop=0
   if(!m)return
   const config=m.exercisePlan||{}
   tempo.hidden=config.timing===false
   reviewBars=!!config.reviewBars
   if(config.html){
     design=exerciseDesign(m,()=>({
       title:title.textContent,steps,state:grader?.state,takeStart:state.record??null,
       intervals:steps.map((_,i)=>grader?.interval(i))
     }))
     if(!m.notation){
       steps=[]
       title.textContent=config.title||state.s.title||'Exercise'
       result.textContent='';tempo.textContent=''
       send('scoreReady',{id,title:title.textContent,steps,custom:true})
       sync();return
     }
   }
   try{
     const [tune]=renderAbc(staff,m.notation,{
       selectTypes:false,responsive:'resize',add_classes:true,staffwidth:530,paddingtop:6,paddingbottom:6,paddingleft:8,paddingright:8,
       format:{stretchlast:1,vocalfont:'Helvetica 11',gchordfont:'Helvetica 12'},
       wrap:{minSpacing:1.45,maxSpacing:2.5,preferredMeasuresPerLine:3},
       afterParsing(tune){
         title.textContent=tune.metaText.title||state.s.title||'Exercise'
         if(reviewBars)title.textContent+=' · '+m.text
         delete tune.metaText.title
         scoreRange(tune,config.from,config.to)
         // A short review selection can straddle a line break in the full piece.
         if(reviewBars&&config.to-config.from<3&&tune.lines.length>1){
           const [first,...rest]=tune.lines
           first.staff.forEach((staff,j)=>staff.voices.forEach((voice,k)=>{
             for(const line of rest)voice.push(...(line.staff[j]?.voices[k]||[]))
           }))
           tune.lines=[first]
         }
       }
     })
     tune.setUpAudio({qpm:60})
     const times=tune.setTiming(60,0)
     const timed=times.filter(t=>t.midiPitches?.length)
     const starts=new Map()
     for(const t of times)if(!starts.has(t.measureNumber))starts.set(t.measureNumber,t.milliseconds)
     const beat=tune.getBeatLength()
     steps=timed.map(t=>{
       const keys=[...new Set(t.midiPitches.map(n=>n.pitch))].sort((a,b)=>a-b)
       return {measure:(config.from||1)+t.measureNumber,beat:t.milliseconds/1000,position:1+(t.milliseconds-starts.get(t.measureNumber))/1000,keys,
         holds:keys.map(k=>Math.max(...t.midiPitches.filter(n=>n.pitch===k).map(n=>n.duration/beat)))}
     })
     if(!steps.length)throw Error('No playable notes in this passage.')
     groups=timed.map(t=>t.elements.flat().filter(n=>n.classList.contains('abcjs-note')))
     const svg=staff.querySelector('svg')
     columns=scoreColumns(svg,timed,config.timing!==false)
     const previous=saved&&(saved.id===id||saved.id===m.displayResult)?saved:null
     grader=liveScore(steps,config,previous)
     send('scoreReady',{id,title:title.textContent,steps,reference:grader.reference,tolerance:grader.tolerance,bpm:config.bpm||null,timing:config.timing!==false,custom:!!design})
     if(previous){
       const {index,status,beatMs,text}=grader.state
       send('scoreProgress',{id,index,status,beatMs,text})
     }
     fit();sync()
   }catch(error){
     grader=null;steps=[]
     result.textContent=error.message;tempo.textContent=''
     send('scoreReady',{id,error:error.message})
   }
 }
 function packet(bytes,us){
   if(!active())return
   const [status,key,v]=bytes,op=status>>4
   if(grader&&(op===8||op===9))midi(key,us,op===9&&v>0)
   design?.update(bytes,us)
 }
 function midi(key,us,down){
   const before=grader.state.status
   const s=grader.midi(key,us/1000,down)
   if(!s)return
   const finished=(s.status==='pass'||s.status==='miss')&&s.status!==before
   paint(down)
   send('scoreProgress',{id,index:s.index,status:s.status,beatMs:s.beatMs,text:s.text,
     result:finished?{errors:s.errors,attacks:s.attacks.map(a=>({...a,ms:a.ms-s.attacks[0].ms}))}:undefined})
 }
 return {load,packet,sync}
})()
