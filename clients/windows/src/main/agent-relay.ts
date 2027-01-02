// Standalone hook. Reduce the provider payload before crossing the local pipe.
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { createHash } from 'node:crypto'

const finish = () => process.exit(0)
process.on('uncaughtException',finish)
setTimeout(finish,900).unref()
const provider=process.argv[2]
const cursor=provider==='cursor'
if(!cursor && provider!=='codex' && provider!=='claude') finish()
const hash=(s:string)=>createHash('sha256').update(s).digest('hex').slice(0,20)
const chunks:Buffer[]=[]
let size=0
process.stdin.on('data',(chunk:Buffer)=>{
  size+=chunk.length
  if(size>8*1024*1024)finish()
  chunks.push(chunk)
})

// Never forward tool inputs, paths, shell commands or assistant messages.
function toolLabel(name:string) {
  if(/shell|bash|terminal|exec_command|powershell/i.test(name))return '[[agents.runningCommand]]'
  if(/patch|edit|write|replace/i.test(name))return '[[agents.editingFiles]]'
  if(/read|glob|grep|list|search|find/i.test(name))return '[[agents.researching]]'
  return '[[agents.usingTool]]'
}
process.stdin.on('end',()=>{
  const data=JSON.parse(Buffer.concat(chunks).toString().replace(/^\uFEFF/,''))
  const kind=data.hook_event_name
  if(cursor) process.stdout.write(kind==='beforeSubmitPrompt'?'{"continue":true}\n':'{}\n')
  if(provider==='codex'&&kind==='Stop')process.stdout.write('{}\n')
  const session=cursor?data.conversation_id:data.session_id
  const turn=cursor?data.generation_id:data.turn_id
  if(typeof session!=='string'||!session||data.agent_id||data.parent_conversation_id)return
  const permission=kind==='Notification' && (data.notification_type==='permission_prompt' ||
    /^Claude needs your permission\b/i.test(data.message||''))
  const events:Record<string,string>=cursor?{
    beforeSubmitPrompt:'start',postToolUse:'step',postToolUseFailure:'retry',
    stop:data.status==='completed'?'done':data.status==='error'?'failed':data.status==='aborted'?'cancelled':'',
  }:{
    UserPromptSubmit:'start',PermissionRequest:'waiting',PostToolUse:'step',
    PostToolUseFailure:'retry',Stop:'done',StopFailure:'failed',Interrupt:'cancelled',SessionEnd:'end'
  }
  const action=permission?'waiting':events[kind]
  if(!action)return
  const activity=action==='step'?toolLabel(data.tool_name||''):action==='retry'?'[[agents.toolFailedContinuing]]':
    action==='start'?'[[agents.analyzingTask]]':undefined
  const cwd=cursor?data.workspace_roots?.[0]??data.cwd:data.cwd
  const {address,token}=JSON.parse(fs.readFileSync(path.join(__dirname,'bridge.json'),'utf8'))
  const socket=net.createConnection(address,()=>{
    socket.end(JSON.stringify({
      token,provider,action,activity,session:hash(session),
      thread:provider==='codex'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(session)?session:undefined,
      turn:typeof turn==='string'&&turn?hash(turn):'',
      stepId:action==='step'&&typeof data.tool_use_id==='string'?hash(data.tool_use_id):undefined,
      project:path.basename(typeof cwd==='string'?cwd:'').slice(0,64)
    }))
  })
  socket.on('error',finish)
})
