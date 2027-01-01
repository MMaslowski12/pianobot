'use strict'
// A review belongs to the take and its written score. It never replaces the
// active live grader. The same selected mark drives the staff, chat and sound.
const scoreReview=(()=>{
 let id,version,rendered,shown,focus,activeCell,grid,spots=[],targets=[]
 let head=0,track,drag,cue,needle,edit
 let range,picking=false,anchor
 const owner=key=>state.s.messages.find(m=>m.review&&m.review.id===key)
 const latest=take=>state.s.messages.findLast(m=>m.review&&(!take||m.review.take===take))
 const current=()=>owner(id)
 const takeOf=r=>state.s.takes.find(t=>t.id===r.take)
 const location=m=>m.bar?'Bar '+m.bar+' · Beat '+m.beat+(m.pass>1?' · Pass '+m.pass:''):(m.from/1000).toFixed(1)+' s'
 const tone=m=>['extra','missing','pitch'].includes(m.kind)&&m.detail?.trim()?'pitch':['accent','volume'].includes(m.kind)?'tone':'time'
 const pitch=k=>['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][k%12]
 const name=k=>pitch(k)+(Math.floor(k/12)-1)
 function writtenKeys(cell,nodes){
   // A timing event merges both staves. Match the marked voice by its ABC
   // source position, not by guessing the hand from the pitch or register.
   const t=cell.t
   const starts=t.startCharArray.filter((_,i)=>t.elements[i].some(n=>nodes.includes(n)))
   const keys=t.midiPitches.filter(p=>starts.includes(p.startChar)).map(p=>p.pitch)
   return [...new Set(keys)].sort((a,b)=>a-b)
 }
 const svg=(parent,tag,attrs,text)=>{
   const el=document.createElementNS('http://www.w3.org/2000/svg',tag)
   for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v)
   if(text!=null)el.textContent=text
   parent.append(el)
   return el
 }
 function reset(){
   range=anchor=null;picking=false
   head=0;track=drag=cue=needle=edit=null
   id=shown=rendered=focus=version=activeCell=null;spots=[];grid=null;targets=[]
 }
 // New reviews put the lesson issue first. Older score annotations were in
 // score order, so follow the actual comparison clip in those lessons too.
 function primary(m){
   const clip=m.actions?.find(a=>a.op==='play'&&a.take===m.review.take)
   const index=clip?m.review.marks.findIndex(a=>a.from<clip.to&&a.to>clip.from):-1
   return index>=0?index:m.review.marks.length?0:null
 }
 function exerciseTarget(m,i){
   if(!m?.review)return
   if(i===primary(m)&&m.practice)return ()=>practice.open(m,true)
   const r=m.review,bar=r.marks[i]?.bar
   if(i===primary(m)&&r.drill&&(r.integrated||!bar||!r.notation))return ()=>send('reviewDrill',{id:m.id})
   if(bar&&r.notation)return ()=>send('practiseBars',{id:m.id,from:bar,to:bar})
   if(r.drill)return ()=>send('reviewDrill',{id:m.id})
 }
 function exerciseFor(m=current()){
   return exerciseTarget(m,m&&m===current()?focus:m&&primary(m))
 }
 function open(m,index){
   if(!m?.review)return
   const r=m.review
   const change=id!==r.id
   practice.hide(true);haltReplay();selected=0
   lessonReady.hidden=true;emphasis='review';id=r.id
   if(change){focus=index??primary(m);head=r.marks[focus]?.from??0;track=drag=cue=edit=range=anchor=null;picking=false}
   stage()
   if(index!=null||!change&&!range)select(index??primary(m),true)
 }
 function show(m){
   $('reviewPage').hidden=!m
   if(!m){
     if(shown){
       if(range)send('stopReview')
       send('reviewView',{view:null});shown=null;clearPlay()
     }
     return
   }
   const r=m.review
   if(shown===r.id&&version===r.version){
     const hear=$('reviewNote').querySelector('.hearLesson')
     if(hear)hear.hidden=!state.p.speak
     return
   }
   shown=r.id
   if(rendered===r.id&&version===r.version){
     loopControls()
     point(head)
     select(focus,focus!=null)
     return
   }
   rendered=r.id;version=r.version
   $('reviewTitle').textContent=(r.title?r.title+' · ':'')+'Take '+r.take
   $('reviewMusic').replaceChildren()
   $('reviewKeySpeed').hidden=true
   $('reviewScroll').scrollTop=0
   spots=[];targets=[];grid=needle=activeCell=null
   if(r.notation){
     try{engrave(r)}catch{ $('reviewMusic').replaceChildren();grid=null;targets=[];spots=[] }
   }
   if(!grid)timeline(r)
   const controls=$('reviewListen')
   controls.replaceChildren(...sounds(m))
   const seek=$('reviewSeek')
   $('reviewLoop').onclick=()=>{
     if(range)choose(null)
     else{picking=!picking;loopControls()}
   }
   $('makeExercise').onclick=()=>{
     lessonReady.hidden=true
     picking=false;anchor=null
     send('practiseBars',{id:m.id,from:range.first,to:range.last})
   }
   loopControls()
   seek.oninput=()=>{
     drag??={track:state.paused?null:track}
     point(Number(seek.value))
   }
   seek.onchange=()=>{
     const resume=drag?.track,at=Number(seek.value)
     drag=null
     if(resume)jump(at,resume)
     else{
       cue=at
       if(track)send('stopReview')
       point(at)
     }
   }
   point(head)
   select(focus!=null&&r.marks[focus]?focus:null,focus!=null)
 }
 function highlight(first,last){
   for(const el of $('reviewMusic').querySelectorAll('.reviewSelection,.reviewBar')){
     const bar=Number(el.dataset.bar)
     el.classList.toggle('selected',bar>=first&&bar<=last)
   }
 }
 function loopControls(){
   const b=$('reviewLoop'),seek=$('reviewSeek')
   b.hidden=!grid?.bars.length
   b.setAttribute('aria-pressed',String(!!range||picking))
   b.textContent=range?'Loop '+range.first+(range.first===range.last?'':'–'+range.last)+' ×':picking?'Select bars ×':'Loop'
   b.title=range?'Clear loop':'Click the first and last bar or drag across the music'
   $('reviewMusic').classList.toggle('picking',picking)
   $('makeExercise').hidden=!range
   seek.min=range?.from??0
   seek.max=range?.to??takeOf(current().review).duration
   $('reviewEnd').textContent=time(Number(seek.max))
   highlight(range?.first,range?.last)
 }
 function choose(next,extend=false){
   const playing=track&&!state.paused
   range=next;anchor=extend?next.first:null;picking=extend
   loopControls()
   if(next&&focus!=null)select(null,false)
   const at=next&&(head<next.from||head>=next.to)?next.from:head
   point(at)
   if(playing)jump(at,track)
   else{
     cue=at
     if(track)send('stopReview')
   }
 }
 function selectBars(a,b,extend){
   const first=Math.min(a,b),last=Math.max(a,b)
   const begin=grid.bars.find(x=>x.bar===first&&x.pass===activeCell?.pass)||grid.bars.find(x=>x.bar===first)
   const end=grid.bars.find(x=>x.bar===last&&x.order>=begin.order)
   if(end&&end.to>begin.from)choose({first,last,from:begin.from,to:end.to},extend)
 }
 function barGestures(root){
   const barAt=el=>Number(el?.closest('[data-bar]')?.dataset.bar)
   let start,finish,moved=false
   root.onpointerdown=e=>{
     start=barAt(e.target);finish=start;moved=false
   }
   root.onpointermove=e=>{
     if(!start||!e.buttons)return
     const bar=barAt(document.elementFromPoint(e.clientX,e.clientY))
     if(!bar||bar===finish)return
     finish=bar;moved=true
     highlight(Math.min(start,bar),Math.max(start,bar))
   }
   root.onpointerup=()=>{
     if(moved)selectBars(start,finish,false)
     start=null
   }
   root.onpointercancel=()=>{start=null;loopControls()}
   root.addEventListener('click',e=>{
     const bar=barAt(e.target)
     if(!moved&&!(bar&&(picking||e.target.closest('.reviewBar'))))return
     e.stopPropagation()
     if(!moved)selectBars(anchor??bar,bar,anchor==null)
     moved=false
   },true)
 }
 function timeGrid(r,tune){
   tune.setUpAudio({qpm:60})
   const times=tune.setTiming(60,0),first=new Map(),visits=new Map(),written=new Map()
   const cells=[]
   for(const t of times){
     if(!first.has(t.measureNumber))first.set(t.measureNumber,t.milliseconds)
     if(!t.midiPitches?.length)continue
     const nodes=t.elements.flat().filter(e=>e.classList.contains('abcjs-note'))
     const key=nodes[0]||t
     const pass=(visits.get(key)||0)+1
     visits.set(key,pass)
     if(!written.has(key))written.set(key,{bar:(r.from||1)+t.measureNumber,
       beat:1+(t.milliseconds-first.get(t.measureNumber))/1000})
     cells.push({t,nodes,x:t.left+5,...written.get(key),pass,unit:t.milliseconds/1000})
   }
   const locate=m=>cells.find(c=>c.bar===m.bar&&c.beat===m.beat&&c.pass===(m.pass||1))
   const anchors=r.anchors.map(a=>{
     const point=locate(a)||cells.find(c=>c.bar===a.bar)
     return point&&{...a,unit:point.unit+a.beat-point.beat}
   }).filter(a=>a?.beatMs>0).sort((a,b)=>a.unit-b.unit)
   const beat=tune.getBeatLength()
   for(const c of cells){
     const anchor=anchors.findLast(a=>a.unit<=c.unit)||anchors[0]
     if(!anchor)continue
     c.ms=anchor.ms+(c.unit-anchor.unit)*anchor.beatMs
     c.pulse=anchor.beatMs
     for(const p of c.t.midiPitches){
       const duration=p.duration/beat*c.pulse
       targets.push([c.ms,p.pitch,Math.round(p.volume||72),duration])
     }
   }
   const bars=[]
   for(const c of cells){
     if(c.ms==null||bars.at(-1)?.measure===c.t.measureNumber)continue
     const from=Math.max(0,c.ms-(c.beat-1)*c.pulse)
     if(bars.length)bars.at(-1).to=Math.min(from,takeOf(r).duration)
     bars.push({measure:c.t.measureNumber,bar:c.bar,pass:c.pass,order:bars.length,from})
   }
   if(bars.length){
     const last=cells.at(-1)
     bars.at(-1).to=Math.min(takeOf(r).duration,last.ms+(times.at(-1).milliseconds/1000-last.unit)*last.pulse)
   }
   alignStrikes(cells,takeOf(r).notes||[])
   return {cells,locate,bars}
 }
 // An early strike belongs to the upcoming beat, not necessarily the beat
 // playing underneath it. Split adjacent score positions at their midpoint
 // and match each key separately, regardless of the order within a chord.
 function alignStrikes(cells,notes){
   let n=0
   for(const [i,c] of cells.entries()){
     c.keys=[...new Set(c.t.midiPitches.map(p=>p.pitch))].sort((a,b)=>b-a)
     c.strikes=new Map()
     if(c.ms==null)continue
     const begin=((cells[i-1]?.ms??c.ms-c.pulse)+c.ms)/2
     const end=(c.ms+(cells[i+1]?.ms??c.ms+c.pulse))/2
     while(n<notes.length&&notes[n][0]<end){
       const note=notes[n++], [ms,key]=note
       if(ms<begin||!c.keys.includes(key))continue
       const other=c.strikes.get(key)
       if(!other||Math.abs(ms-c.ms)<Math.abs(other[0]-c.ms))c.strikes.set(key,note)
     }
   }
 }
 function strikeRows(layer,columns,cells,y,width){
   const played=cells.filter(c=>c.strikes.size)
   if(!played.length)return 0
   $('reviewKeySpeed').hidden=false
   const passes=[...new Set(played.map(c=>c.pass))]
   const step=17
   let height=0
   for(const pass of passes){
     const row=played.filter(c=>c.pass===pass)
     const top=y+height
     svg(layer,'text',{class:'strikeHeading',x:8,y:top},'Beat')
     if(passes.length>1)svg(layer,'text',{class:'strikeHeading',x:8,y:top+step},'Pass '+pass)
     for(const c of row){
       const k=columns.findIndex(a=>a.x===c.x)
       const space=Math.min(c.x-(columns[k-1]?.x??0),(columns[k+1]?.x??width)-c.x)-3
       const g=c.values=svg(c.g,'g',{class:'strikeColumn',transform:'translate('+c.x+' '+top+')','data-bar':c.bar,'data-beat':c.beat,'data-pass':pass})
       svg(g,'text',{class:'strikeBeat',y:0},c.beat)
       for(const [i,key] of c.keys.entries()){
         const v=c.strikes.get(key)?.[2]
         if(v==null)continue
         const t=svg(g,'text',{class:'strikeKey',y:(i+1)*step})
         const sameLetter=c.keys.some(a=>a!==key&&pitch(a)===pitch(key))
         svg(t,'tspan',{},sameLetter?name(key):pitch(key))
         svg(t,'tspan',{class:'strikeValue',dx:4},v)
         svg(t,'title',{},location(c)+' · '+name(key)+' · Key speed '+v)
       }
       const size=g.getBBox().width
       if(size>space)g.setAttribute('transform',g.getAttribute('transform')+' scale('+space/size+' 1)')
     }
     height+=(1+Math.max(...row.map(c=>c.keys.length)))*step
   }
   return height
 }
 function engrave(r){
   const paper=$('reviewMusic')
   // Review owns selection. ABC's separate mouse handler paints nearby notes red.
   const [tune]=renderAbc(paper,r.notation,{selectTypes:false,responsive:'resize',staffwidth:610,paddingtop:10,paddingbottom:12,paddingleft:14,paddingright:14,
     add_classes:true,format:{stretchlast:1},wrap:{minSpacing:1.35,maxSpacing:2.6,preferredMeasuresPerLine:3},
     afterParsing:t=>{delete t.metaText.title;scoreRange(t,r.from,r.to)}})
   grid=timeGrid(r,tune)
   const root=paper.querySelector('svg'),view=root.viewBox.baseVal
   barGestures(root)
   const lines=[...root.querySelectorAll('.abcjs-staff-wrapper')]
   const boxes=lines.map(line=>line.getBBox())
   const notes=takeOf(r).notes||[]
   const pitches=[...new Set(notes.map(n=>n[1]))].sort((a,b)=>b-a)
   const lane=key=>12*pitches.indexOf(key)/Math.max(1,pitches.length-1)
   let offset=0
   for(const [j,line] of lines.entries()){
     const cells=grid.cells.filter(c=>c.t.line===j)
     const layer=svg(root,'g',{class:'reviewLayer',stroke:'none'})
     root.insertBefore(layer,line)
     const hits=svg(root,'g',{class:'reviewHits',stroke:'none'})
     const bounds=boxes[j],y=bounds.y,h=bounds.height
     const lanes=[]
     const marked=[]
     for(const [index,m] of r.marks.entries()){
       const c=grid.locate(m)
       if(!c||c.t.line!==j)continue
       const w=Math.max(55,m.tag.length*6.8+15)
       const first=c===cells.find(a=>a.bar===c.bar)
       const x=Math.max(w/2+2,Math.min(view.width-w/2-2,c.x+(first?w/2:0)))
       let lane=lanes.findIndex(end=>end+4<x-w/2)
       if(lane<0)lane=lanes.length
       lanes[lane]=x+w/2
       marked.push({index,c,m,x,w,lane})
     }
     offset+=Math.max(1,lanes.length)*25
     for(const el of [line,layer,hits])el.setAttribute('transform','translate(0 '+offset+')')
     const columns=[...new Map(cells.map(c=>[c.x,c])).values()].sort((a,b)=>a.x-b.x)
     for(const [k,c] of columns.entries()){
       const left=k?(columns[k-1].x+c.x)/2:c.x-17
       const right=columns[k+1]?.x??bounds.x+bounds.width
       const w=Math.min(36,2*(right-c.x),c.x-(columns[k-1]?.x??0))
       const g=svg(layer,'g',{class:'reviewBeat'})
       svg(g,'rect',{class:'reviewStripe',x:c.x-w/2,y:y-3,width:w,height:h+7,rx:5})
       if(!k||columns[k-1].bar!==c.bar){
         if(c.ms==null)svg(g,'text',{x:c.x-15,y:y-8,class:'reviewNumber'},c.bar)
         else{
           const after=columns.slice(k+1).find(b=>b.bar!==c.bar)
           const end=after?after.x-17:bounds.x+bounds.width
           const shade=svg(layer,'rect',{class:'reviewSelection','data-bar':c.bar,x:c.x-17,y:y-3,width:end-c.x+17,height:h+26,rx:5})
           layer.insertBefore(shade,g)
           const badge=svg(hits,'g',{class:'reviewBar','data-bar':c.bar,role:'button',tabindex:0,'aria-label':'Loop bar '+c.bar})
           svg(badge,'rect',{x:c.x-21,y:y-25,width:22,height:19,rx:5})
           svg(badge,'text',{x:c.x-10,y:y-11},c.bar)
           badge.onkeydown=e=>{
             if(['Enter',' '].includes(e.key)){e.preventDefault();selectBars(anchor??c.bar,c.bar,anchor==null)}
           }
         }
       }
       const visits=cells.filter(a=>a.x===c.x)
       for(const copy of visits)Object.assign(copy,{g,right,y:y-3+offset,bottom:y+h+23+offset})
       if(c.ms==null)continue
       const zone=svg(hits,'rect',{class:'reviewJump','data-bar':c.bar,x:left,y:y-3,
         width:(columns[k+1]?(c.x+right)/2:right)-left,height:h+10})
       zone.onclick=()=>jump((visits.find(a=>a.pass===activeCell?.pass)||visits[0]).ms)
       const next=grid.cells[grid.cells.indexOf(c)+1]
       const duration=(next?.ms??(c.ms+Math.max(...c.t.midiPitches.map(p=>p.duration/tune.getBeatLength()))*c.pulse))-c.ms
       svg(g,'line',{x1:c.x,x2:c.x,y1:y+h+8,y2:y+h+22,stroke:'#bdcabb'})
       // Map actual onset and physical release onto the spacing between written
       // beats. No pitch matching, grading or inferred tempo in the overlay.
       for(const [ms,key,v,release] of notes){
         if(ms<c.ms||ms>=c.ms+duration)continue
         const X=c.x+(ms-c.ms)/duration*(right-c.x)
         const end=release??ms
         const durationPx=(end-ms)*(right-c.x)/duration
         const bar=svg(g,'rect',{x:X,y:y+h+8+lane(key),width:Math.max(2,Math.min(bounds.x+bounds.width-X,durationPx)-1),
           height:3.5,rx:1.75,class:'performed',opacity:.4+v/210})
         bar.onclick=()=>jump(ms,'take')
       }
     }
     const extra=strikeRows(layer,columns,cells,y+h+40,view.width)
     for(const {index,c,m,x,w,lane} of marked){
       const top=y-26-lane*25
       const nodes=c.nodes.filter(n=>m.hand==='both'||c.nodes.length===1||
         m.hand===(n.classList.contains('abcjs-v0')?'R':'L'))
       const label=[location(m),writtenKeys(c,nodes).map(name).join(' + ')].filter(Boolean).join(' · ')
       const group=svg(hits,'g',{class:'reviewMark '+tone(m),'data-bar':c.bar,role:'button',tabindex:0,'aria-label':label+' '+m.tag})
       group.onclick=()=>goTo(current(),index)
       if(c.values){
         c.values.classList.add('marked')
         c.values.onclick=group.onclick
       }
       // Place the click targets above the seek layer, on the marked notes only.
       for(const n of nodes){
         n.classList.add('reviewInk',tone(m))
         n.onclick=group.onclick
         const b=n.getBBox()
         svg(group,'rect',{x:b.x-5,y:b.y-5,width:b.width+10,height:b.height+10,rx:5,class:'reviewHot'})
       }
       svg(group,'path',{d:'M'+x+' '+(top+20)+' L'+c.x+' '+y,stroke:'var(--mark)',fill:'none'})
       svg(group,'rect',{x:x-w/2,y:top,width:w,height:21,rx:6,class:'reviewBadge'})
       svg(group,'text',{x,y:top+14,class:'reviewLabel'},m.tag)
       group.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();group.onclick()}}
       spots[index]={group,cell:c,label}
     }
     offset+=29+extra
   }
   view.height+=offset
   needle=svg(root,'line',{class:'reviewNeedle',visibility:'hidden'})
   root.parentNode.style.paddingBottom='0'
   root.parentNode.style.aspectRatio=view.width+' / '+view.height
   for(const [i,m] of r.marks.entries())if(!spots[i])paper.append(button(location(m)+' · '+m.tag,()=>select(i,false),'unplaced'))
 }
 function timeline(r){
   const el=$('reviewMusic'),t=takeOf(r)
   const chart=svg(el,'svg',{viewBox:'0 0 620 128',class:'reviewRoll'})
   for(const [ms,k,v,end] of t.notes||[])svg(chart,'rect',{x:ms/t.duration*610+5,y:120-k*.9,width:Math.max(1,((end??ms)-ms)/t.duration*610),height:2,fill:'#16725c'})
   needle=svg(chart,'line',{class:'reviewNeedle',y1:4,y2:124})
   chart.onclick=e=>jump((new DOMPoint(e.clientX,e.clientY).matrixTransform(chart.getScreenCTM().inverse()).x-5)/610*t.duration)
   r.marks.forEach((m,i)=>el.append(button(location(m)+' · '+m.tag,()=>select(i,false),'unplaced')))
 }
 function select(i,scroll){
   const m=current(),r=m.review,mark=r.marks[i],spot=spots[i],note=$('reviewNote')
   focus=i
   spots.forEach((s,k)=>s.group.classList.toggle('chosen',i===k))
   $('reviewMusic').querySelector('.strikeColumn.chosen')?.classList.remove('chosen')
   spot?.cell.values?.classList.add('chosen')
   send('reviewView',{view:{id:r.id,take:r.take,index:i}})
   note.hidden=!mark
   note.replaceChildren()
   if(!mark)return
   if(!range){cue=mark.from;point(spot?.cell.ms??cue)}
   const label=make('b','',spot?.label||location(mark))
   const close=button('×',()=>select(null,false),'plain')
   close.title='Close note'
   note.className=tone(mark)
   const tools=row(label,...sounds(m,i),close)
   if(i===primary(m)&&m.actions?.some(a=>a.op==='say')){
     const hear=button('Hear lesson',()=>playMessage(m),'clip hearLesson')
     hear.hidden=!state.p.speak
     close.before(hear)
   }
   note.append(tools,make('div','',mark.detail||mark.tag))
   note.scrollTop=0
   if(scroll&&spot){
     const scroll=$('reviewScroll')
     const box=spot.group.getBoundingClientRect(),parent=scroll.getBoundingClientRect()
     const bottom=spot.cell.values?.getBoundingClientRect().bottom??box.bottom
     scroll.scrollTop+=box.top-parent.top-Math.max(3,(scroll.clientHeight-(bottom-box.top))*.3)
     if(box.left<parent.left||box.right>parent.right)scroll.scrollLeft+=box.left-parent.left-(parent.width-box.width)*.5
   }
 }
 function play(m,i,kind,at){
   if(state.record)return
   if(!shown||shown!==m.review.id||i!=null&&i!==focus)open(m,i)
   const r=m.review,t=takeOf(r),mark=r.marks[i]
   const region=mark||range
   const from=region?.from??0,to=region?.to??t.duration
   const phrase=kind==='score'?targets.filter(n=>n[0]>=from&&n[0]<to)
      .map(([ms,k,v,d])=>[ms-from,k,v,Math.min(d,to-ms)]):undefined
   if(kind==='score'&&!phrase.length)return notice('No written notes in this passage.')
   const first=phrase?.[0]?.[0]??t.first??t.notes?.[0]?.[0]??0
   const start=region?from:Math.max(0,first-250)
   cue=null
   send('reviewAudio',{id:m.id,track:kind,from,to,at:at==null||at>=to?start:Math.max(from,at),phrase,loop:!!range&&!mark})
 }
 function jump(ms,kind=track){
   if(state.record)return
   if(kind==='example'&&edit&&ms>=edit.from&&ms<edit.to){
     send('play',{id:edit.id,index:edit.index,offset:ms-edit.from})
     return
   }
   play(current(),null,kind==='score'||kind==='example'?'score':'take',Math.max(0,ms))
 }
 function goTo(m,index){
   if(track)send('stopReview')
   open(m,index)
 }
 function sounds(m,i){
   const b=(label,kind)=>{
     const el=button('',()=>{
       if(i==null&&kind===track){
         send('pauseSound')
         return
       }
       const mark=i??(range?null:focus)
       play(m,mark,kind,i==null?(cue??(track?head:null)):null)
     },'clip '+kind)
     icon(el,'play',label)
     return el
   }
   const buttons=[b(i==null?'Take':'Mine','take')]
   if(m.review.notation&&m.review.anchors.length&&(id!==m.review.id||!shown||targets.length))buttons.push(b('Score','score'))
   return buttons
 }
 function setTrack(kind){
   track=kind
   for(const b of $('reviewListen').children){
     const playing=!!kind&&b.classList.contains(kind)&&!state.paused
     if(playing===b.classList.contains('playing'))continue
     b.classList.toggle('playing',playing)
     icon(b,playing?'pause':'play',b.textContent)
   }
 }
 function clearPlay(){
   if(!track)return
   setTrack(null)
   if(drag||cue!=null)return
   activeCell?.g?.classList.remove('now')
   activeCell=null
   needle?.setAttribute('visibility','hidden')
 }
 function point(at){
   const seek=$('reviewSeek'),begin=Number(seek.min),end=Number(seek.max)
   head=Math.max(begin,Math.min(at,end))
   if(!drag)seek.value=head
   seek.style.setProperty('--played',100*(head-begin)/(end-begin)+'%')
   $('reviewAt').textContent=time(head)
   const c=grid?.cells.findLast(c=>c.ms<=head)
   if(c!==activeCell){
     const lineChanged=activeCell?.t.line!==c?.t.line
     activeCell?.g?.classList.remove('now')
     activeCell=c
     if(c?.g){
       c.g.classList.add('now')
       const scroll=$('reviewScroll'),area=scroll.getBoundingClientRect(),box=c.g.getBoundingClientRect()
       if(lineChanged&&(box.top<area.top||box.bottom>area.bottom))
         scroll.scrollTop+=box.top-area.top-Math.max(4,(area.height-box.height)*.4)
       if(box.left<area.left||box.right>area.right)scroll.scrollLeft+=box.left-area.left-(area.width-box.width)*.5
     }
   }
   if(!needle)return
   needle.setAttribute('visibility',grid&&!c?.g?'hidden':'visible')
   let x=5+610*head/end
   if(c?.g){
     const next=grid.cells[grid.cells.indexOf(c)+1]
     const length=(next?.ms??end)-c.ms
     x=c.x+(c.right-c.x)*Math.min(1,(head-c.ms)/Math.max(1,length))
     needle.setAttribute('y1',c.y);needle.setAttribute('y2',c.bottom)
   }
   needle.setAttribute('x1',x);needle.setAttribute('x2',x)
 }
 function advance(p,ms){
   if(!shown)return false
   const source=p.review??(p.take===current()?.review.take?
      {id:shown,track:p.origin!=null?'example':'take',at:(p.origin??0)+p.from}:null)
   if(source?.id!==shown)return false
   if(drag)return true
   edit=source.edit
   setTrack(source.track)
   point(ms+source.at)
   return true
 }
 function link(m,index){
   const mark=m.review.marks[index]
   if(!mark)return
   const chip=make('div','cue '+tone(mark))
   const go=button(location(mark),()=>goTo(m,index),'moment')
   go.title=mark.tag
   chip.append(go,...sounds(m,index))
   return chip
 }
 function audioChip(m,indices){
   const a=m.actions[indices[0]],take=a.take||a.origin
   const [from,to]=a.range||[a.from,a.to]
   const review=m.review?m:state.s.messages.find(n=>n.reviewId===m.relatedReview)
   const r=review?.review
   const matches=r?.marks.filter(mark=>mark.from<to&&mark.to>from)||[]
   const spot=matches.length===1?matches[0]:matches.find(mark=>mark.from===from&&mark.to===to)
   const chip=make('div','cue')
   const label=spot?location(spot):take?'Take '+take+' · '+(from/1000).toFixed(1)+' s':''
   if(label){
     const go=button(label,()=>{
       if(spot)goTo(review,r.marks.indexOf(spot))
       else selectTake(take,from)
     },'moment')
     chip.append(go)
   }
   for(const index of indices){
     const action=m.actions[index]
     const b=button('',()=>{
       if(spot)open(review,r.marks.indexOf(spot))
       send('play',{id:m.id,index})
     },'clip '+(action.op==='play'?'take':'score'))
     icon(b,'play',action.op==='play'?'Mine':action.field==='dry'?'Pedal off':action.origin?'Target':'Example')
     chip.append(b)
   }
   return chip
 }
 function inText(m,el,speaking){
   const inserts=new Map()
   function add(after,item){
     if(!item)return
     const block=inserts.get(after)||[]
     block.push(item)
     inserts.set(after,block)
   }
   let speech=0,group=[]
   function flush(){
     if(group.length)add(Math.max(1,speech),audioChip(m,group))
     group=[]
   }
   for(const [i,a] of (m.actions||[]).entries()){
     if(a.op==='say'){flush();speech++}
     if(['play','example'].includes(a.op)){
       if(a.op==='play'||!a.origin)flush()
       group.push(i)
       if(a.op==='example')flush()
     }
   }
   flush()
   for(const l of m.links||[]){
     const target=owner(l.id)
     if(target)add(l.after||1,link(target,l.index))
   }
   if(inserts.size){
     const parts=speaking?m.actions.filter(a=>a.op==='say').map(a=>a.text):(m.text||'').split('\n\n')
     el.replaceChildren()
     let i=0
     parts.forEach((text,j)=>{
       if(j&&!inserts.has(j))el.append('\n\n')
       if(speaking){
         while(m.actions[i]?.op!=='say'&&i<m.actions.length)i++
         speechWords(el,m.id,i++,text)
       }else el.append(text)
       el.append(...(inserts.get(j+1)||[]))
     })
     for(const [after,items] of inserts)if(after>parts.length)el.append(...items)
   }
   if(m.review){
     const r=m.review
     const bottom=make('div','reviewLinks')
     bottom.append(button('Review · Take '+r.take,()=>open(m),'on'))
     const index=primary(m),bar=r.marks[index]?.bar
     const isolate=!m.practice&&!r.integrated&&r.notation&&bar
     if(isolate)bottom.append(button('Exercise · Bar '+bar,()=>{
       lessonReady.hidden=true
       exerciseTarget(m,index)()
     },'primary'))
     if(r.drill&&!m.practice){
       const start=button(r.drill.title?'Practise · '+r.drill.title:'Practise',()=>{
         lessonReady.hidden=true
         send('reviewDrill',{id:m.id})
       },isolate?'':'primary')
       start.title=r.drill.play
       bottom.append(start)
     }
     el.append(bottom)
   }
   if(m.reviewError)el.append(make('small','','Score review · '+m.reviewError))
 }
 return {latest,current,reset,open,goTo,show,advance,clearPlay,inText,exerciseFor}
})()
