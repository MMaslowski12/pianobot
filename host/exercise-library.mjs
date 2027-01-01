import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {atomic} from './store.mjs'

const dir=path.join(import.meta.dirname,'exercises')
const bundled=JSON.parse(fs.readFileSync(path.join(dir,'library.json')))
const entries=store=>[...bundled,...(store.get('exerciseLibrary')||[])]
const file=(store,entry)=>bundled.includes(entry)?path.join(dir,entry.id+'.html'):store.file('exercises',entry.id+'.html')

// The teacher sees the capabilities. Only the chosen document needs loading.
export function library(store){
 return entries(store).map(e=>({id:e.id,description:e.description,settings:e.settings,sourceFile:file(store,e)}))
}
export function loadExercise(store,id){
 const entry=entries(store).find(e=>e.id===id)
 if(!entry)throw Error('The selected exercise is not in the library.')
 return {notation:entry.notation,exercisePlan:{...entry.settings,html:fs.readFileSync(file(store,entry),'utf8')}}
}
export function saveExercise(store,exercise,description){
 const {html,...settings}=exercise.exercisePlan
 const notation=exercise.notation||''
 const id=createHash('sha256').update(JSON.stringify([html,notation,settings])).digest('hex').slice(0,20)
 const saved=store.get('exerciseLibrary')||[]
 if(saved.some(e=>e.id===id))return
 const entry={id,description,notation,settings}
 atomic(file(store,entry),html)
 store.put('exerciseLibrary',[...saved,entry])
}
