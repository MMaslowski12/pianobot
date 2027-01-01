'use strict'

// One event per written onset, merging both staves. Times are in score beats.
// The first measure establishes the pulse. Later notes cannot change it.
function liveScore(steps,settings={},saved){
 const timed=settings.timing!==false
 const reference=Math.min(steps.length,Math.max(2,settings.reference||steps.filter(s=>s.measure===steps[0].measure).length))
 const tolerance=settings.tolerance??.15
 const name=k=>['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][k%12]+(Math.floor(k/12)-1)
 const first=steps[0].keys
 const repeatedOpening=first.length>1&&steps.slice(0,reference).every(step=>
   step.keys.length===first.length&&step.keys.every(key=>first.includes(key)))
 const numbers=keys=>keys.map(name).join(' + ')
 let state,holding,repeating
 function reset(){
   state={index:0,attacks:[],partial:[],beatMs:timed&&settings.bpm?60000/settings.bpm:null,errors:[],status:'ready',text:'Play '+numbers(first)+' to begin'}
   holding=new Map()
   repeating=false
 }
 reset()
 if(saved){
   const {attacks,errors,beatMs,status,text}=saved
   state={...state,attacks,errors,beatMs,status,text,index:attacks.length}
   // Earlier versions graded durations even on untimed sheets. Keep pitch errors.
   if(!timed){
     state.beatMs=null
     state.errors=errors.filter(e=>e.delta==null)
     finish()
   }
 }
 function interval(i){
   if(!i)return
   const note=state.attacks[i]
   const actual=note&&note.ms-state.attacks[i-1].ms
   const target=state.beatMs&&(steps[i].beat-steps[i-1].beat)*state.beatMs
   const delta=note&&target?actual-target:undefined
   return {actual,target,delta,miss:Math.abs(delta)>target*tolerance}
 }
 function report(index,text,delta){
   const step=steps[index]
   state.errors.push({index,measure:step.measure,beat:step.position,text,delta})
 }
 function finish(){
   state.partial=[]
   const error=state.errors[0]
   state.status=error?'miss':'pass'
   state.text=error?'Bar '+error.measure+(error.beat?', beat '+error.beat:'')+' · '+error.text:'Correct · Play again when ready'
 }
 function judge(i){
   const curr=steps[i],note=state.attacks[i],beat=state.beatMs
   if(note.spread>beat*tolerance)report(i,'Play '+numbers(curr.keys)+' together',note.spread)
   if(i===0)return
   const {delta,miss}=interval(i)
   if(miss)
     report(i,numbers(curr.keys)+' came '+Math.round(Math.abs(delta))+' ms '+(delta<0?'early':'late'),delta)
 }
 function midi(key,ms,down){
   if(!down){
     const held=holding.get(key)
     if(!held)return
     holding.delete(key)
     // A released, unfinished chord cannot borrow a key from the next
     // repetition. Only the keys of this onset count, even with pedal down.
     if(held.index===state.index&&state.partial.length&&state.status==='playing'&&
        !state.partial.some(p=>holding.has(p.key))){
       if(!state.index)reset()
       else{
         const onset=repeating?reference-1:state.index
         const missing=steps[onset].keys.filter(k=>!state.partial.some(p=>p.key===k))
         report(onset,'Missing '+numbers(missing))
         finish()
       }
       return state
     }
     const played=state.attacks[held.index]
     if(played){
       const duration=ms-held.ms
       played.holds[key]=duration
       if(state.beatMs&&held.beats>1&&duration<held.beats*state.beatMs*(1-tolerance)){
         report(held.index,'Hold '+name(key)+' for '+held.beats+' beats',duration-held.beats*state.beatMs)
       }
     }
     if(state.status==='holding'&&![...holding.values()].some(h=>h.index===steps.length-1&&h.beats>1))finish()
     return state
   }
   if(state.status==='miss'||state.status==='pass'){
     if(!first.includes(key))return
     reset()
   }
   if(state.status==='ready'&&!first.includes(key))return
   if(state.status==='holding')return
   const partial=state.partial
   const i=state.index
   // If the player keeps looping the opening chord, the most recent full
   // set establishes the pulse for the phrase that follows it.
   if(!partial.length)repeating=repeatedOpening&&i===reference&&first.includes(key)&&!steps[i].keys.includes(key)
   const step=steps[repeating?reference-1:i]
   const pending=step.keys.filter(k=>!partial.some(p=>p.key===k))
   if(!pending.includes(key)){
     report(i,'Played '+name(key)+' · expected '+numbers(pending))
     finish()
     return state
   }
   state.status='playing'
   partial.push({key,ms})
   holding.set(key,{ms,index:i,beats:step.holds[step.keys.indexOf(key)]})
   if(partial.length!==step.keys.length){
     state.text='Add '+numbers(pending.filter(n=>n!==key))
     return state
   }
   if(repeating){
     state.attacks.shift()
     state.errors=[]
     state.beatMs=null
     for(const h of holding.values())h.index--
     repeating=false
   }
   state.attacks.push({ms:partial[0].ms,spread:ms-partial[0].ms,holds:{}})
   state.partial=[]
   state.index=state.attacks.length
   if(timed&&!state.beatMs&&state.index===reference&&reference>1){
     const gaps=state.attacks.slice(1).map((a,j)=>(a.ms-state.attacks[j].ms)/(steps[j+1].beat-steps[j].beat)).sort((a,b)=>a-b)
     const mid=(gaps.length-1)/2
     state.beatMs=settings.bpm?60000/settings.bpm:(gaps[Math.floor(mid)]+gaps[Math.ceil(mid)])/2
     for(let j=0;j<reference;j++)judge(j)
   }else if(state.beatMs)judge(state.index-1)
   if(state.index===steps.length){
     if(state.beatMs&&step.holds.some(n=>n>1)){
       state.status='holding'
       state.text='Hold '+numbers(step.keys)+' for '+Math.max(...step.holds)+' beats'
     }else finish()
   }else{
     const next=steps[state.index]
     state.text='Bar '+next.measure+' · '+numbers(next.keys)
   }
   return state
 }
 return {get state(){return state},midi,reference,tolerance,interval}
}
if(typeof module!=='undefined')module.exports=liveScore
