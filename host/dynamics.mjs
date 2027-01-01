// Isolated exercise tool. The host's liveScore handles the keyboard and timing,
// Ultra supplies the markings and grade criteria for the approved score.
export function dynamicsView({levels,accentOnset,levelGap,accentGap}){
 const config={levels,accent:accentOnset-1,levelGap,accentGap}
 return `<style>
 body{margin:0;color:#24372f;font:14px system-ui;background:#fffef9}
 main{box-sizing:border-box;height:100dvh;padding:18px 10px 8px;display:grid;grid-template-rows:minmax(0,1fr) auto auto;gap:8px}
 #grades{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:6px}
 #grades div{border-radius:9px;padding:8px 3px;background:#eeeee7;text-align:center}
 #grades b{display:block;font:italic bold 21px Georgia}
 #grades .ok{color:#08684b;background:#e0f1e9}#grades .miss{color:#a2361d;background:#fde7dd}
 #feedback{color:#215c4d;font-weight:600;text-align:center}#score{overflow:auto;display:flex;align-items:safe center}
 #staff svg{display:block}
 </style><main><div id="score"></div><div id="grades"></div><div id="feedback"></div></main>
 <script>
 const settings=${JSON.stringify(config).replaceAll('<','\\u003c')}
 ;(${render.toString()})(settings)
 </script>`
}
function render({levels,accent,levelGap,accentGap}){
 const average=group=>group.reduce((a,b)=>a+b,0)/group.length
 let attacks=[],finished=false
 window.renderExercise=({state,steps,sheet,bytes})=>{
  if(!state||!steps.length)return
  document.querySelector('#score').innerHTML=sheet
  if(bytes&&(bytes[0]&240)===144&&bytes[2]>0){
   const n=state.index-(state.partial.length?0:1)
   if(state.status==='playing'&&n===0&&state.partial.length<=1){attacks=[];finished=false}
   if(state.status==='playing'||state.status==='holding'||state.status==='pass'&&!finished){
    ;(attacks[n]??=[]).push(bytes[2])
   }
  }
  const velocity=attacks.map(average)
  const values=steps.map((s,i)=>({d:levels[s.measure-steps[0].measure],i,value:velocity[i]}))
  const baseline=d=>average(values.filter(n=>n.d===d&&n.i!==accent).map(n=>n.value))

  const order=['ppp','pp','p','mp','mf','f','ff','fff'].filter(d=>levels.includes(d))
  const grades=order.map((d,i)=>{
   const value=baseline(d)
   const ok=(!i||value-baseline(order[i-1])>=levelGap)&&(i===order.length-1||baseline(order[i+1])-value>=levelGap)
   return [d,value,ok]
  })
  if(accent>=0){
   const gap=velocity[accent]-baseline(values[accent].d)
   grades.push(['>',gap,gap>=accentGap])
  }
  const complete=state.attacks.length===steps.length&&state.status==='pass'
  const pass=complete&&grades.every(g=>g[2])
  const text=complete?(pass?'Correct · Play again when ready':'Try again · '+grades.filter(g=>!g[2]).map(g=>g[0]).join('  ')):state.text
  document.querySelector('#feedback').textContent=text
  document.querySelector('#grades').innerHTML=grades.map(([symbol,v,ok])=>
    '<div class="'+(complete?(ok?'ok':'miss'):'')+'"><b>'+symbol+'</b>'+(Number.isFinite(v)?(symbol==='>'&&v>0?'+':'')+Math.round(v):'–')+(complete?(ok?' ✓':' ×'):'')+'</div>').join('')
  if(!finished&&(complete||state.status==='miss')){
    finished=true
    window.piano.result({status:pass?'pass':'miss',text,grades:complete?grades:[]})
  }
 }
}
