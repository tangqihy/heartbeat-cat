import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

export const providers=['codex','cursor','claude'] as const
export type Provider=typeof providers[number]
const common=['UserPromptSubmit','PermissionRequest','PostToolUse','Stop']
export const hooks={
  cursor:['beforeSubmitPrompt','postToolUse','postToolUseFailure','stop'],
  codex:[...common,'Interrupt','SessionEnd'],
  claude:[...common,'Notification','PostToolUseFailure','StopFailure','SessionEnd']
}
export const directory=path.join(os.homedir(),'.heartbeat-cat','agents')
export const script=path.join(directory,'heartbeat-agent.cjs')
export function atomic(file:string,data:string) {
  fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700})
  const tmp=file+'.'+randomUUID()
  try {
    fs.writeFileSync(tmp,data,{mode:0o600,flag:'wx'})
    fs.renameSync(tmp,file)
  } finally {fs.rmSync(tmp,{force:true})}
}
export function runner() {
  if(process.platform==='win32'){
    if(!process.versions.electron)return process.execPath
    const defaults=path.join(process.env.ProgramFiles||'C:\\Program Files','nodejs')
    const dirs=[defaults,...(process.env.PATH||'').split(path.delimiter)]
    for(const dir of dirs){
      if(!path.isAbsolute(dir)||path.resolve(dir).toLowerCase()===process.cwd().toLowerCase())continue
      const exe=path.join(dir,'node.exe')
      try{if(fs.statSync(exe).isFile())return exe}catch{ /* unavailable PATH entry */ }
    }
    return undefined
  }
  return ['/usr/local/bin/node','/opt/homebrew/bin/node','/usr/bin/node'].find(f=>fs.existsSync(f))
}
export function command(p:Provider,groups?:Record<string,any>) {
  const node=runner()
  const embedded=!node||!fs.existsSync(node)
  const quote=(v:string)=>{
    if(/[\r\n"'$`%!]/.test(v))throw Error('[[agents.checkNodeJsHomeFolder]]')
    return '"'+v+'"'
  }
  if(p==='cursor' && process.platform==='win32'){
    // Cursor pipes JSON into a PowerShell command, not a cmd.exe command.
    const invoke=(exe:string)=>'& '+quote(exe)+' '+quote(script)+' cursor'
    const bundled='& { $env:ELECTRON_RUN_AS_NODE="1"; $input | '+invoke(process.execPath)+' }'
    if(embedded || hooks.cursor.some(name=>groups?.[name]?.some((g:any)=>g.command===bundled)))return bundled
    return invoke(node!)
  }
  if(embedded || process.platform==='win32' && process.versions.electron){
    if(!process.versions.electron)throw Error('[[agents.runtimeNotFound]]')
    const prefix=process.platform==='win32'?'set "ELECTRON_RUN_AS_NODE=1" && ':'ELECTRON_RUN_AS_NODE=1 '
    const bundled=prefix+quote(process.execPath)+' '+quote(script)+' '+p
    // Keep the original command (and its trust decision) when Node becomes available.
    if(embedded || hooks[p].some(name=>Array.isArray(groups?.[name]) &&
      groups[name].some((g:any)=>g?.hooks?.length===1 && g.hooks[0]?.command===bundled)))return bundled
  }
  return quote(node!)+' '+quote(script)+' '+p
}
export function config(p:Provider){
  if(p==='cursor')return path.join(os.homedir(),'.cursor','hooks.json')
  return p==='codex'?path.join(process.env.CODEX_HOME||path.join(os.homedir(),'.codex'),'hooks.json')
    :path.join(process.env.CLAUDE_CONFIG_DIR||path.join(os.homedir(),'.claude'),'settings.json')
}
function read(file:string){
  if(!fs.existsSync(file))return ''
  if(!fs.lstatSync(file).isFile())throw Error('[[agents.checkConfigurationFileType]]')
  return fs.readFileSync(file,'utf8')
}
function matches(p:Provider,cmd:string,g:any) {
  return p==='cursor'?g?.command===cmd:Array.isArray(g?.hooks)&&g.hooks.length===1&&g.hooks[0]?.command===cmd
}
export function configure(p:Provider,enabled?:boolean,file=config(p)){
  const before=read(file)
  const root=JSON.parse(before||'{}')
  const record=(v:unknown)=>v && typeof v==='object'&&!Array.isArray(v)
  if(!record(root)||('hooks' in root&&!record(root.hooks)))throw Error('[[agents.invalidFormatNoChangesMade]]')
  if(root.disableAllHooks&&enabled)throw Error('[[agents.hooksDisabledGlobally]]')
  const addVersion=p==='cursor'&&enabled&&root.version===undefined
  if(p==='cursor' && enabled){
    if(root.version!==undefined&&root.version!==1)throw Error('[[agents.unsupportedCursorHooksVersion]]')
    root.version=1
  }
  const cmd=command(p,root.hooks)
  const own=(g:any)=>matches(p,cmd,g)
  const entry={type:'command',command:cmd,timeout:2}
  const groups=root.hooks??={}
  let count=0,changed=false
  for(const name of hooks[p]){
    const list=groups[name]??[]
    if(!Array.isArray(list))throw Error('[[agents.invalidEventSettings]]')
    const found=list.some(own)
    if(found)count++
    if(enabled===undefined||found===enabled)continue
    changed=true
    if(enabled)groups[name]=[...list,p==='cursor'?{command:cmd,timeout:2}:{hooks:[entry]}]
    else {
      groups[name]=list.filter((g:any)=>!own(g))
      if(!groups[name].length)delete groups[name]
    }
  }
  if(enabled){
    const source=fs.readFileSync(path.join(__dirname,'agent-relay.js'),'utf8')
    if(read(script)!==source)atomic(script,source)
  }
  if(changed||addVersion){
    if(read(file)!==before)throw Error('[[agents.settingsChangedRetry]]')
    atomic(file,JSON.stringify(root,null,2)+'\n')
  }
  return enabled??(count>0)
}

export function complete(p:Provider){
  const raw=read(config(p))
  if(!raw)return false
  const cfg=JSON.parse(raw)
  const cmd=command(p,cfg.hooks)
  return !cfg.disableAllHooks && (p!=='cursor'||cfg.version===1) &&
    hooks[p].every(name=>cfg.hooks?.[name]?.some((g:any)=>matches(p,cmd,g))) &&
    read(script)===fs.readFileSync(path.join(__dirname,'agent-relay.js'),'utf8')
}
