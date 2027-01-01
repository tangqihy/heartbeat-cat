const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {spawn}=require('node:child_process')
const {createHash,randomUUID}=require('node:crypto')
const {listenAPI,normalize,threadLink}=require('../dist/main/agent-api')
const {Tasks}=require('../dist/main/agent-tasks')
const event={provider:'build',taskId:'x',status:'running'}
test('Codex links require a validated native session ID, never a portable URL',()=>{
 const thread=randomUUID()
 const session=createHash('sha256').update(thread).digest('hex').slice(0,20)
 const ok={thread,session,provider:'codex'}
 assert.equal(threadLink(ok),'codex://threads/'+thread)
 for(const patch of [{thread:'file:///tmp/'},{thread:randomUUID()},{provider:'external'}])
   assert.equal(threadLink({...ok,...patch}),undefined)
 for(const patch of [{thread},{deepLink:'https://example.org'},{provider:'codex'},{provider:'claude'},{provider:'deepseek'},{status:'unknown'},{name:'x\ny'}])
   assert.equal(normalize({...event,...patch}),null)
})
test('concurrent tasks, name retention, terminal retries and session isolation',()=>{
 const t=new Tasks()
 const send=fields=>t.update(normalize({...event,...fields}))
 send({name:'check'})
 send({taskId:'y'})
 send({sessionId:'other'})
 assert.equal(t.rows.size,3)
 assert.equal(send({status:'waiting'}).name,'check')
 assert.equal(send({status:'running'}).status,'running')
 assert.equal(send({status:'done'}).status,'done')
 assert.equal(send({status:'done'}),undefined)
 assert.equal(send({status:'running'}),undefined)
})
async function fixture(t){
 const packets=[]
 let paused=false,info
 const server=listenAPI(p=>packets.push(p),()=>paused,v=>info=v)
 await new Promise(resolve=>server.once('listening',resolve))
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cat-api-'))
 const config=path.join(dir,'.heartbeat-cat','agents')
 fs.mkdirSync(config,{recursive:true})
 fs.writeFileSync(path.join(config,'api.json'),JSON.stringify(info))
 t.after(()=>{server.close();fs.rmSync(dir,{recursive:true,force:true})})
 function cli(args){
   const p=spawn(process.execPath,['dist/main/heartbeat-cat.js',...args],
     {env:{...process.env,HOME:dir,USERPROFILE:dir}})
   let stdout='',stderr=''
   p.stdout.on('data',c=>stdout+=c);p.stderr.on('data',c=>stderr+=c)
   const result=new Promise(resolve=>p.on('close',code=>resolve({code,stdout,stderr})))
   return {p,result}
 }
 return {info,cli,packets,pause:()=>paused=true,disable:()=>fs.unlinkSync(path.join(config,'api.json'))}
}
test('local API requires bearer auth, rejects origins, oversized and paused events',async t=>{
 const {info,packets,pause}=await fixture(t)
 const post=async(headers={},value=event)=>(await fetch(info.url+'/v1/agent/events',{method:'POST',
  headers:{'Content-Type':'application/json',Authorization:'Bearer '+info.token,...headers},body:JSON.stringify(value)})).status
 assert.equal(await post({Authorization:'Bearer x'}),401)
 assert.equal(await post({Origin:'null'}),401)
 assert.equal(await post({},'x'.repeat(8300)),413)
 assert.equal(await post({},{...event,prompt:'no'}),400)
 assert.equal(await post(),202)
 pause()
 assert.equal(await post(),409)
 assert.equal(packets.length,1)
})
test('CLI and watch preserve argv and exit code without sending arguments, even offline',async t=>{
 const {cli,packets,disable}=await fixture(t)
 assert.equal((await cli(['agent','start','--id','123']).result).code,0)
 assert.equal((await cli(['agent','waiting','--id','123']).result).code,0)
 assert.equal((await cli(['agent','done','--id','123']).result).code,0)
 const run=()=>cli(['watch','--',process.execPath,'-e','console.log(process.argv[1]);process.exitCode=17','private arg']).result
 const r=await run()
 assert.equal(r.code,17)
 assert.equal(r.stdout,'private arg\n')
 assert.ok(!JSON.stringify(packets).includes('private arg'))
 assert.deepEqual(packets.map(p=>p.action),['work','waiting','done','work','failed'])
 assert.equal((await cli(['watch','--',process.execPath,'-e','0']).result).code,0)
 assert.equal(packets.at(-1).action,'done')
 assert.equal((await cli(['watch','--','heartbeat-missing-bin-192024']).result).code,127)
 disable()
 assert.equal((await run()).code,17)
})
test('watch forwards termination and sends cancellation',{skip:process.platform==='win32',timeout:5000},async t=>{
 const {cli,packets}=await fixture(t)
 const {p,result}=cli(['watch','--',process.execPath,'-e','console.log("ready");setTimeout(()=>{},3000)'])
 await new Promise(resolve=>p.stdout.once('data',resolve))
 p.kill('SIGTERM')
 assert.equal((await result).code,143)
 assert.equal(packets.at(-1).action,'cancelled')
})
