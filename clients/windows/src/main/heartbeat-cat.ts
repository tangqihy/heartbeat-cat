#!/usr/bin/env node
// Standalone CLI. No Electron or third-party imports.
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'

const usage=`heartbeat-cat status
heartbeat-cat agent start|running|waiting|done|failed|cancelled --id ID [--provider NAME] [--session ID] [--name TITLE] [--project DIR] [--activity TEXT]
heartbeat-cat watch [--name TITLE] [--project DIR] [--provider NAME] -- COMMAND [ARG ...]`
const config=path.join(os.homedir(),'.heartbeat-cat','agents','api.json')
async function request(event?:object){
  if(!fs.existsSync(config))throw Error('[[agents.startHeartbeatCatFirst]]')
  const {url,token}=JSON.parse(fs.readFileSync(config,'utf8'))
  if(!/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(url)||!/^[a-f0-9]{64}$/.test(token))throw Error('[[agents.invalidLocalConnection]]')
  return new Promise<string>((resolve,reject)=>{
    const req=http.request(url+(event?'/v1/agent/events':'/v1/health'),{
      method:event?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'}
    },res=>{
      let data=''
      res.setEncoding('utf8')
      res.on('data',chunk=>data+=chunk)
      res.on('error',reject)
      res.on('end',()=>res.statusCode&&res.statusCode<300?resolve(data):reject(Error(data)))
    })
    req.setTimeout(1000,()=>req.destroy(Error('[[agents.connectionTimedOut]]')))
    req.on('error',reject)
    req.end(event?JSON.stringify(event):undefined)
  })
}
async function main([cmd,...args]:string[]){
  if(!cmd||['help','-h','--help'].includes(cmd))return console.log(usage)
  if(cmd==='status')return console.log(await request())
  const watching=cmd==='watch'
  const status=watching?'running':args.shift()
  if(!watching&&(cmd!=='agent'||!status||!['start','running','waiting','done','failed','cancelled'].includes(status)))throw Error(usage)
  const opts:Record<string,string>={}
  while(args.length&&args[0]!=='--'){
    const key=args.shift()!,value=args.shift()
    if(!['--name','--project','--provider','--session','--id','--activity'].includes(key)||!value||value==='--')throw Error(usage)
    opts[key.slice(2)]=value
  }
  if(watching?(args.shift()!=='--'||!args.length):(!opts.id||args.length))throw Error(usage)
  const taskId=opts.id||randomUUID()
  const event={provider:opts.provider||'cli',sessionId:opts.session,taskId,
    project:opts.project||((watching||status==='start')?path.basename(process.cwd()).slice(0,64):undefined),
    name:opts.name||(watching?path.basename(args[0]).slice(0,64):undefined),activity:opts.activity}
  if(!watching)return console.log(await request({...event,status:status==='start'?'running':status}))

  // Keep the wrapped command usable when the desktop is closed. Never transmit argv.
  let warned=false
  const report=async(status:string)=>{
    try{await request({...event,status})}catch{
      if(!warned)console.error('[[cli.deliveryFailed]]')
      warned=true
    }
  }
  const started=report('running')
  const child=spawn(args[0],args.slice(1),{shell:false,stdio:'inherit'})
  const signals:NodeJS.Signals[]=['SIGINT','SIGTERM','SIGHUP']
  const forward=(sig:NodeJS.Signals)=>{if(child.pid&&!child.killed)child.kill(sig)}
  for(const sig of signals)process.on(sig,forward)
  const timer=setInterval(()=>void report('running'),60000)
  let error:NodeJS.ErrnoException|undefined
  child.on('error',e=>{error=e;console.error(e.message)})
  child.once('close',async(code,sig)=>{
    clearInterval(timer)
    for(const s of signals)process.off(s,forward)
    await started
    await report(sig?'cancelled':code===0?'done':'failed')
    process.exitCode=error?(error.code==='ENOENT'?127:126):sig?128+os.constants.signals[sig]:code??1
  })
}
main(process.argv.slice(2)).catch(e=>{console.error('heartbeat-cat: '+e.message);process.exitCode=1})
