// All public musical times are in clip milliseconds. The journal uses host microseconds.
export function unpack(events, duration) {
  const notes=[],controls=[],held=new Map(),pedals=new Set(),ringing=new Map()
  for (const {ms,bytes:[s,k,v]} of events){
    const c=s&15,op=s>>4,id=c*128+k
    if(op===9&&v){
      const note={ms,key:k,v,c,release:null,end:duration}
      notes.push(note)
      const a=held.get(id)||[];a.push(note);held.set(id,a)
    } else if(op===8||op===9){
      const n=held.get(id)?.shift()
      if(n){n.release=ms;n.rv=v;if(pedals.has(c)){const a=ringing.get(c)||[];a.push(n);ringing.set(c,a)}else n.end=ms}
    } else if(op===11){
      controls.push({ms,c,k,v})
      if(k===64){
        if(v>=64)pedals.add(c)
        else{pedals.delete(c);for(const n of ringing.get(c)||[])n.end=ms;ringing.delete(c)}
      }
    }
  }
  return {notes,controls}
}
export function midi(events){
  // 1000 ticks per quarter, 60 BPM. Original unrounded times stay in events.json.
  let last=0
  const data=[0,255,81,3,15,66,64]
  for(const {ms,bytes} of events){
    if(bytes[0]<128||bytes[0]>=240)continue
    const t=Math.max(last,Math.round(ms))
    let d=t-last;const variable=[d&127]
    while((d>>=7)>0)variable.unshift(128|(d&127))
    data.push(...variable,...bytes);last=t
  }
  data.push(0,255,47,0)
  const head=Buffer.from('4d546864000000060000000103e84d54726b00000000','hex')
  head.writeUInt32BE(data.length,18)
  return Buffer.concat([head,Buffer.from(data)])
}
export function edit(notes,from,to,field,values=[],line=[]){
  const subset=notes.filter(n=>n.ms>=from&&n.ms<to)
  if(!subset.length)throw Error('No attacks in this excerpt')
  if(!['ms','v','original','dry'].includes(field))throw Error('Unknown demonstration')
  if((field==='ms'||field==='v')&&values.length!==subset.length)throw Error('Each attack needs one value')
  return subset.map((n,i)=>{
    const start=field==='ms'?values[i]:n.ms-from,v=field==='v'?values[i]:n.v
    if(!Number.isFinite(start)||start<0||start>120000||!Number.isInteger(v)||v<1||v>127)throw Error('Invalid note change')
    if(field==='dry'){
      const end=Math.min(to,n.release??n.end)-from
      return {...n,ms:start,release:n.release===null?null:end,end}
    }
    // In a connected voice the release follows the next attack, even
    // when another hand plays in between. Keep the pedal lift fixed.
    const pos=field==='ms'?line.indexOf(i):-1
    if(pos>=0&&pos+1<line.length&&n.release!==null){
      const next=line[pos+1],release=values[next]-(subset[next].ms-n.release)
      return {...n,ms:start,release,end:n.end===n.release?release:Math.max(release,n.end-from)}
    }
    return {...n,ms:start,v,release:n.release===null?null:start+n.release-n.ms,end:start+n.end-n.ms}
  })
}
export function noteEvents(notes){
  return notes.flatMap(n=>[{ms:n.ms,bytes:[144|(n.c||0),n.key,n.v]},{ms:n.release??n.end,bytes:[128|(n.c||0),n.key,n.rv||0]}]).sort((a,b)=>a.ms-b.ms)
}
export class Boundary {
  down=new Map();pedal=new Set();lastRelease=null
  feed({us,bytes:[s,k,v]}){
    const ch=s&15,id=ch*128+k,op=s>>4
    if(op===9&&v){this.down.set(id,(this.down.get(id)||0)+1);this.lastRelease=null;return true}
    if(op===8||op===9){
      if(this.down.get(id)>1)this.down.set(id,this.down.get(id)-1)
      else this.down.delete(id)
      if(!this.down.size)this.lastRelease=us
    }
    if(op===11&&k===64){if(v>=64)this.pedal.add(ch);else this.pedal.delete(ch)}
    return false
  }
}
