'use strict'

// Attack indices identify the same MIDI note in the recording, edit and drill.
// A group may contain both hands, whose keys can arrive in either order.
function practicePlan(lesson){
 const {rows,groups,start,count,line,notes,tolerance}=lesson
 const [mine,target]=rows.map(row=>row.bars)
 let cursor=0
 const phrase=groups.map(size=>Array.from({length:size},()=>cursor++))
 const shift=i=>mine[i][0]-target[i][0]
 const mostMoved=ids=>ids.reduce((a,b)=>Math.abs(shift(b))>Math.abs(shift(a))?b:a)
 const requested=mostMoved(phrase[lesson.focus])
 // Older lessons could point at the end of the long gap after a rushed note.
 const focusNote=Math.abs(shift(requested))>tolerance?requested:mostMoved(phrase.flat())
 const focus=phrase.findIndex(g=>g.includes(focusNote))
 const voice=[notes,line].find(ids=>Array.isArray(ids)&&ids.includes(focusNote)&&
   ids.every(i=>target[i])&&phrase.slice(0,focus).some(g=>g.some(i=>ids.includes(i))))
 const first=Math.max(0,Math.min(start,focus-1))
 const drill=voice?phrase.map(g=>g.filter(i=>voice.includes(i))).filter(g=>g.length):
   phrase.slice(first,Math.max(start+count,focus+2))
 const anchor=drill[drill.findIndex(ids=>ids.includes(focusNote))-1]?.[0]
 const reference=ids=>ids.includes(focusNote)?focusNote:ids.includes(anchor)?anchor:ids[0]
 const time=(ids,row)=>row[reference(ids)][0]
 const delta=shift(focusNote)
 const originalError=anchor!=null?delta-shift(anchor):undefined
 function check(played,whole=false){
   const sequence=whole?phrase:drill
   const actual=[],steps=[]
   let offset=0,pitchError,timingError
   for(const ids of sequence){
     const part=played.slice(offset,offset+ids.length)
     offset+=ids.length
     const step={ids,ms:time(ids,target),complete:part.length===ids.length}
     steps.push(step)
     for(const i of ids){
       const j=part.findIndex(n=>n.key===target[i][1])
       if(j>=0)actual[i]=part.splice(j,1)[0]
     }
     if(part.length){
       step.wrong=true
       pitchError??={key:ids.find(i=>!actual[i]),played:part[0].key}
     }
   }
   // Estimate speed from unchanged anchors. In a three-note drill the first
   // and last attacks define the scale, leaving the middle note to be tested.
   const anchors=steps.filter(step=>step.complete&&!step.wrong&&!step.ids.includes(focusNote))
   const base=anchors[0],last=anchors.at(-1)
   const span=step=>actual[reference(step.ids)].ms
   const scale=base&&last.ms>base.ms&&span(last)>span(base)?(span(last)-span(base))/(last.ms-base.ms):1
   const allowed=tolerance*scale
   for(const [j,step] of steps.entries()){
     if(!step.complete||step.wrong)continue
     step.at=actual[reference(step.ids)].ms
     const prev=steps[j-1]
     if(prev?.at!=null){
       step.gap=step.at-prev.at
       step.error=step.gap-(step.ms-prev.ms)*scale
       if(Math.abs(step.error)>allowed)timingError??={group:j,delta:step.error}
     }
     for(const i of step.ids){
       const skew=(actual[i].ms-step.at)-(target[i][0]-step.ms)*scale
       if(Math.abs(skew)>allowed)timingError??={together:j}
     }
   }
   // Keep the lead-in even if the player compensates by moving the bass.
   const error=actual[focusNote]&&actual[anchor]?
     actual[focusNote].ms-actual[anchor].ms-(target[focusNote][0]-target[anchor][0])*scale:undefined
   const missed=error!=null&&(Math.abs(error)>allowed||originalError!==0&&Math.abs(error)>=Math.abs(originalError)*scale)
   const complete=played.length===offset
   return {steps,scale,allowed,complete,pitchError,timingError,error,missed,ok:complete&&error!=null&&!pitchError&&!timingError&&!missed}
 }
 return {phrase,drill,focus,focusNote,anchor,delta,originalError,time,check}
}
if(typeof module!=='undefined')module.exports=practicePlan
