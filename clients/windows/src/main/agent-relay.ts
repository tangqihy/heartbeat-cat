// Standalone Node hook. Never send the raw stdin, log it, or decide permissions.
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { createHash } from 'node:crypto'

const finish = () => process.exit(0)
process.on('uncaughtException',finish)
setTimeout(finish,900).unref()
const provider=process.argv[2]
if(provider!=='codex' && provider!=='claude') finish()
const hash=(s:string)=>createHash('sha256').update(s).digest('hex').slice(0,20)
const chunks:Buffer[]=[]
let size=0
process.stdin.on('data',(chunk:Buffer)=>{
  size+=chunk.length
  if(size>8*1024*1024)finish()
  chunks.push(chunk)
})
process.stdin.on('end',()=>{
  const data=JSON.parse(Buffer.concat(chunks).toString())
  if(typeof data.session_id!=='string'||!data.session_id||data.agent_id)return
  const kind=data.hook_event_name
  const permission=kind==='Notification' && (data.notification_type==='permission_prompt' ||
    /^Claude needs your permission\b/i.test(data.message||''))
  const events:Record<string,string>={
    UserPromptSubmit:'start',PermissionRequest:'waiting',PostToolUse:'work',
    PostToolUseFailure:'work',Stop:'done',StopFailure:'failed',Interrupt:'cancelled',SessionEnd:'end'
  }
  const action=permission?'waiting':events[kind]
  if(!action)return
  const {address,token}=JSON.parse(fs.readFileSync(path.join(__dirname,'bridge.json'),'utf8'))
  const socket=net.createConnection(address,()=>{
    socket.end(JSON.stringify({
      token,provider,action,session:hash(data.session_id),
      thread:provider==='codex'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(data.session_id)?data.session_id:undefined,
      turn:typeof data.turn_id==='string'?hash(data.turn_id):'',
      project:path.basename(typeof data.cwd==='string'?data.cwd:'').slice(0,64)
    }))
  })
  socket.on('error',finish)
})
