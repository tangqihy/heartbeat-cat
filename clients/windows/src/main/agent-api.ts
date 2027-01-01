import http from 'node:http'
import {createHash,randomBytes} from 'node:crypto'
import type {Signal} from './agent-tasks'

const hash=(s:string)=>createHash('sha256').update(s).digest('hex').slice(0,20)
const actions={running:'work',waiting:'waiting',done:'done',failed:'failed',cancelled:'cancelled'}
const fields=new Set(['provider','sessionId','taskId','project','name','activity','status'])
const valid=(s:unknown,max:number):s is string=>typeof s==='string'&&!!s.trim()&&s.length<=max&&!/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(s)

// External clients cannot forge trusted native providers or supply a launch URL.
export function normalize(body:any):Signal|null {
  if(!body||typeof body!=='object'||Object.keys(body).some(k=>!fields.has(k)))return null
  const {provider,sessionId='',taskId,status,project='',name='',activity=''}=body
  if(typeof provider!=='string'||!/^[a-z][a-z0-9._-]{0,31}$/.test(provider)||
    ['codex','cursor','claude','claude-code','deepseek','constructor','prototype'].includes(provider)||
    typeof status!=='string'||!Object.hasOwn(actions,status)||!valid(taskId,128)||
    (sessionId!==''&&!valid(sessionId,128))||[project,name,activity].some(s=>s!==''&&!valid(s,64)))return null
  return {provider,session:hash(JSON.stringify([sessionId,taskId])),turn:hash(taskId),
    project,name,activity,action:actions[status as keyof typeof actions]}
}
export function threadLink(row:Pick<Signal,'provider'|'session'|'thread'>){
  const id=row.thread
  if(row.provider==='codex'&&typeof id==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)&&hash(id)===row.session)
    return 'codex://threads/'+id
}
export function listenAPI(receive:(signal:Signal)=>void,paused:()=>boolean,
  report:(info:{url:string;token:string}|null)=>void) {
  const token=randomBytes(32).toString('hex')
  let host='',windowStart=0,count=0
  const server=http.createServer({maxHeaderSize:4096,requestTimeout:5000},(req,res)=>{
    const send=(code:number,data:object)=>{
      res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store','Connection':'close'})
      res.end(JSON.stringify(data))
    }
    const reject=(code:number,error:string)=>send(code,{error})
    if(!host||req.headers.host!==host||req.headers.origin!==undefined||req.headers.authorization!=='Bearer '+token)
      return reject(401,'unauthorized')
    if(req.url==='/v1/health'&&req.method==='GET')return send(200,{version:1,paused:paused()})
    if(req.url!=='/v1/agent/events'||req.method!=='POST')return reject(404,'unknown_endpoint')
    if(paused())return reject(409,'paused')
    if(Date.now()-windowStart>=1000){windowStart=Date.now();count=0}
    if(++count>100)return reject(429,'rate_limited')
    if(req.headers['content-type']?.split(';')[0].trim()!=='application/json')return reject(415,'json_required')
    const parts:Buffer[]=[]
    let bytes=0
    req.on('data',(chunk:Buffer)=>{
      bytes+=chunk.length
      if(bytes<=8192)parts.push(chunk)
      else if(!res.writableEnded)reject(413,'too_large')
    })
    req.on('end',()=>{
      if(res.writableEnded)return
      let event
      try{event=normalize(JSON.parse(Buffer.concat(parts).toString()))}catch{}
      if(!event)return reject(400,'invalid_event')
      if(paused())return reject(409,'paused')
      receive(event)
      send(202,{accepted:true,ref:event.session})
    })
  })
  server.maxConnections=32
  server.setTimeout(5000)
  server.on('error',()=>report(null))
  server.listen(0,'127.0.0.1',()=>{
    const address=server.address()
    if(!address||typeof address==='string')return report(null)
    host='127.0.0.1:'+address.port
    report({url:'http://'+host,token})
  })
  return server
}
