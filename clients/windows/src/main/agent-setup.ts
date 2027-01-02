import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {createHash,randomUUID} from 'node:crypto'
import {command,config,hooks,Provider,runner,script} from './agent-hooks'

// GUI processes don't inherit the interactive shell PATH. Only use absolute
// installation locations, never a binary in the current project.
export function installed(p:Provider) {
  const home=os.homedir()
  const mac='/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex'
  const locations=[
    ...(p==='cursor'&&process.platform==='win32'?[path.join(process.env.LOCALAPPDATA||home,'Programs','cursor','Cursor.exe')]:[]),
    ...(p==='cursor'&&process.platform==='darwin'?['/Applications/Cursor.app/Contents/MacOS/Cursor']:[]),
    ...(p==='codex'&&process.platform==='darwin'?[mac,'/Applications/Codex.app/Contents/Resources/codex']:[]),
    ...[path.join(home,'.local/bin'),'/opt/homebrew/bin','/usr/local/bin','/usr/bin',
      ...(process.env.PATH||'').split(path.delimiter)].filter(d=>path.isAbsolute(d))
      .map(d=>path.join(d,p+(process.platform==='win32'?'.exe':'')))
  ]
  return locations.find(file=>{
    try{fs.accessSync(file,fs.constants.X_OK);return fs.statSync(file).isFile()}catch{return false}
  })
}
// npm installs .cmd shims on Windows. Detect them without running a shell.
export const detected=(p:Provider)=>!!installed(p)||fs.existsSync(config(p))||
  (process.platform==='win32' && (process.env.PATH||'').split(path.delimiter)
    .some(d=>path.isAbsolute(d)&&fs.existsSync(path.join(d,p+'.cmd'))))||
  fs.existsSync(path.join(path.dirname(config(p)),p==='codex'?'config.toml':'projects'))

export type Review='unknown'|'checking'|'review'|'trusted'|'disabled'
export function classify(entry:any,cmd:string):Review {
  if(!Array.isArray(entry?.hooks)||entry.errors?.length)return 'unknown'
  const own=entry.hooks.filter((h:any)=>h.command===cmd)
  if(own.some((h:any)=>!h.enabled))return 'disabled'
  if(own.some((h:any)=>['untrusted','modified'].includes(h.trustStatus)))return 'review'
  return hooks.codex.every(name=>own.some((h:any)=>h.eventName===name[0].toLowerCase()+name.slice(1)
    && ['trusted','managed'].includes(h.trustStatus)))?'trusted':'unknown'
}
// No prompts, threads or trust writes. Ask the installed Codex for its own verdict.
export async function review():Promise<Review>{
  const bin=installed('codex')
  if(!bin)return 'unknown'
  const cmd=command('codex',JSON.parse(fs.readFileSync(config('codex'),'utf8')).hooks)
  return new Promise<Review>(resolve=>{
    const child=spawn(bin,['app-server'],{cwd:os.homedir(),windowsHide:true,stdio:['pipe','pipe','ignore']})
    const timer=setTimeout(()=>finish('unknown'),4500)
    let done=false
    function finish(result:Review){
      if(done)return
      done=true
      clearTimeout(timer)
      child.kill()
      resolve(result)
    }
    const send=(id:number,method:string,params:unknown)=>child.stdin.write(JSON.stringify({id,method,params})+'\n')
    child.on('error',()=>finish('unknown'))
    child.on('close',()=>finish('unknown'))
    child.stdin.on('error',()=>finish('unknown'))
    createInterface({input:child.stdout}).on('line',line=>{
      try{
        const msg=JSON.parse(line)
        if(msg.id===1)send(2,'hooks/list',{cwds:[os.homedir()]})
        if(msg.id===2)finish(classify(msg.result?.data?.[0],cmd))
      }catch{finish('unknown')}
    })
    send(1,'initialize',{clientInfo:{name:'heartbeat_cat',title:'Heartbeat Cat',version:'1'},capabilities:{experimentalApi:true}}) // i18n-data: protocol client identity
  }).catch(()=>'unknown' as const)
}

// Execute just our relay with an isolated challenge, never a user's other hooks.
export class Probes {
  private pending=new Map<string,()=>void>()
  accept(id:string){
    const match=this.pending.get(id)
    match?.()
    return !!match
  }
  check(p:Provider){
    const session=randomUUID()
    const id=createHash('sha256').update(session).digest('hex').slice(0,20)
    const node=runner()
    return new Promise<boolean>(resolve=>{
      const child=spawn(node&&fs.existsSync(node)?node:process.execPath,[script,p],{
        cwd:os.homedir(),windowsHide:true,stdio:['pipe','ignore','ignore'],
        env:{...process.env,ELECTRON_RUN_AS_NODE:'1'}
      })
      const timer=setTimeout(()=>finish(false),2300)
      const finish=(ok:boolean)=>{
        if(!this.pending.delete(id))return
        clearTimeout(timer)
        if(!ok)child.kill()
        resolve(ok)
      }
      this.pending.set(id,()=>finish(true))
      child.on('error',()=>finish(false))
      child.stdin.on('error',()=>finish(false))
      child.stdin.end(JSON.stringify(p==='cursor'
        ?{conversation_id:session,hook_event_name:'postToolUse',workspace_roots:['heartbeat-check']}
        :{session_id:session,hook_event_name:'PostToolUse',cwd:'heartbeat-check'}))
    }).catch(()=>false)
  }
}
