import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createHash} from 'node:crypto'

// Read the installed sources in place. Only a requested edit needs a writable
// copy, and it always rebuilds the bundle the student actually opened.
export function pianoProject(resources=path.dirname(import.meta.dirname)){
 const binary=path.resolve(resources,'../MacOS/Piano')
 if(!fs.existsSync(binary))return
 const target=path.resolve(resources,'../..')
 const digest=(root,dir)=>{
   const hash=createHash('sha256'),folder=path.join(root,dir)
   for(const file of fs.readdirSync(folder,{recursive:true,withFileTypes:true})){
     if(file.isFile())hash.update(file.parentPath).update(file.name).update(fs.readFileSync(path.join(file.parentPath,file.name)))
   }
   return hash.digest('hex')
 }
 const snapshot=()=>{
   const root=fs.mkdtempSync(path.join(os.tmpdir(),'Piano-edit-'))
   fs.cpSync(resources,root,{recursive:true,mode:fs.constants.COPYFILE_FICLONE})
   fs.mkdirSync(path.join(root,'.build'))
   fs.copyFileSync(binary,path.join(root,'.build','Piano'))
   const hashes=Object.fromEntries(['ui','host','native'].map(dir=>[dir,digest(root,dir)]))
   return {root,hashes,release:()=>fs.rmSync(root,{recursive:true,force:true})}
 }
 return {root:resources,snapshot,async publish({root,hashes}){
   const changed=Object.keys(hashes).filter(k=>hashes[k]!==digest(root,k))
   if(!changed.length)return
   // The running process can still have the previous bundle as its cwd.
   await promisify(execFile)(path.join(root,'build.sh'),[target,root+'.app'],{cwd:root})
   return changed
 }}
}
