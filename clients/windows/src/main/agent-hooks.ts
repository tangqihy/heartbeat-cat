import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

export const providers=['codex','claude'] as const
export type Provider=typeof providers[number]
const common=['UserPromptSubmit','PermissionRequest','PostToolUse','Stop']
export const hooks={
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
  if(process.platform==='win32')return path.join(process.env.ProgramFiles||'C:\\Program Files','nodejs','node.exe')
  return ['/usr/local/bin/node','/opt/homebrew/bin/node','/usr/bin/node'].find(f=>fs.existsSync(f))
}
export function command(p:Provider) {
  const node=runner()
  const embedded=!node||!fs.existsSync(node)
  const quote=(v:string)=>{
    if(/[\r\n"'$`%!]/.test(v))throw Error('请检查 Node.js 和用户目录路径')
    return '"'+v+'"'
  }
  if(embedded){
    if(!process.versions.electron)throw Error('未找到运行环境')
    const prefix=process.platform==='win32'?'set "ELECTRON_RUN_AS_NODE=1" && ':'ELECTRON_RUN_AS_NODE=1 '
    return prefix+quote(process.execPath)+' '+quote(script)+' '+p
  }
  return quote(node!)+' '+quote(script)+' '+p
}
export function config(p:Provider){
  return p==='codex'?path.join(process.env.CODEX_HOME||path.join(os.homedir(),'.codex'),'hooks.json')
    :path.join(process.env.CLAUDE_CONFIG_DIR||path.join(os.homedir(),'.claude'),'settings.json')
}
function read(file:string){
  if(!fs.existsSync(file))return ''
  if(!fs.lstatSync(file).isFile())throw Error('配置不是普通文件，请手动检查')
  return fs.readFileSync(file,'utf8')
}
export function configure(p:Provider,enabled?:boolean,file=config(p)){
  const before=read(file)
  const root=JSON.parse(before||'{}')
  const record=(v:unknown)=>v && typeof v==='object'&&!Array.isArray(v)
  if(!record(root)||('hooks' in root&&!record(root.hooks)))throw Error('配置格式异常，未写入')
  if(root.disableAllHooks&&enabled)throw Error('工具已全局禁用 Hooks')
  const cmd=command(p)
  const matches=(g:any)=>Array.isArray(g?.hooks)&&g.hooks.length===1&&g.hooks[0]?.command===cmd
  const groups=root.hooks??={}
  let count=0,changed=false
  for(const name of hooks[p]){
    const list=groups[name]??[]
    if(!Array.isArray(list))throw Error('事件配置格式异常')
    const found=list.some(matches)
    if(found)count++
    if(enabled===undefined||found===enabled)continue
    changed=true
    if(enabled)groups[name]=[...list,{hooks:[{type:'command',command:cmd,timeout:2}]}]
    else {
      groups[name]=list.filter((g:any)=>!matches(g))
      if(!groups[name].length)delete groups[name]
    }
  }
  if(enabled){
    const source=fs.readFileSync(path.join(__dirname,'agent-relay.js'),'utf8')
    if(read(script)!==source)atomic(script,source)
  }
  if(changed){
    if(read(file)!==before)throw Error('配置刚刚发生变化，请重试')
    atomic(file,JSON.stringify(root,null,2)+'\n')
  }
  return enabled??(count>0)
}

export function complete(p:Provider){
  const raw=read(config(p))
  if(!raw)return false
  const cfg=JSON.parse(raw)
  const cmd=command(p)
  return !cfg.disableAllHooks && hooks[p].every(name=>cfg.hooks?.[name]?.some((g:any)=>
    g.hooks?.length===1&&g.hooks[0].command===cmd)) &&
    read(script)===fs.readFileSync(path.join(__dirname,'agent-relay.js'),'utf8')
}
