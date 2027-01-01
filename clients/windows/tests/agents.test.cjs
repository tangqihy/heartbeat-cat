const {test}=require('node:test')
const assert=require('node:assert/strict')
const {Tasks}=require('../dist/main/agent-tasks')
const {execFileSync,spawn}=require('node:child_process')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net')
const signal={provider:'codex',session:'a',turn:'1',project:'cat',action:'start'}
test('Windows resolves non-default Node installs and preserves existing bundled hooks', {skip:process.platform!=='win32'},t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cat-runner-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 execFileSync(process.execPath,['-e',`
   const assert=require('node:assert/strict'),path=require('node:path')
   const {runner,command}=require('./dist/main/agent-hooks')
   assert.equal(runner(),process.execPath)
   Object.defineProperty(process.versions,'electron',{value:'test'})
   process.env.PATH='.;relative'
   assert.equal(runner(),undefined)
   const bundled=command('codex')
   process.env.PATH=path.dirname(process.execPath)
   assert.equal(runner(),process.execPath)
   assert.ok(command('codex').startsWith('"'+process.execPath+'" '))
   assert.equal(command('codex',{Stop:[{hooks:[{command:bundled}]}]}),bundled)
 `],{env:{...process.env,ProgramFiles:dir,USERPROFILE:dir}})
})
test('parallel sessions, same id across providers, approval and completed turn deduplication',()=>{
  const t=new Tasks()
  const fire=(action,patch)=>t.update({...signal,action,...patch})
  fire('start');fire('start',{session:'b'});fire('start',{provider:'claude'})
  assert.equal(t.rows.size,3)
  assert.equal(fire('waiting').status,'waiting')
  assert.equal(fire('waiting'),undefined)
  assert.equal(fire('work').status,'running')
  assert.equal(fire('done').status,'done')
  assert.equal(fire('done'),undefined)
  assert.equal(fire('start'),undefined)
  assert.equal(fire('start',{turn:'2'}).status,'running')
  assert.equal(fire('done'),undefined)
  assert.equal(fire('cancelled',{turn:'2'}).status,'cancelled')
  assert.equal(t.rows.get('claude:a').status,'running')
})
test('unknown or abandoned task is never reported as finished',()=>{
 const t=new Tasks()
 t.update(signal,0); t.prune(3600001)
 assert.equal(t.rows.get('codex:a').status,'stale')
 t.prune(4300000)
 assert.equal(t.rows.size,0)
 assert.equal(t.update({...signal,action:'end'}),undefined)
})
test('isolated hook setup preserves existing hooks and can be reversed',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cat-hooks-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const file=path.join(dir,'settings.json')
 const original={other:42,hooks:{Stop:[{hooks:[{type:'command',command:'example'}]}]}}
 fs.writeFileSync(file,JSON.stringify(original))
 const set=enable=>execFileSync(process.execPath,['-e',`require('./dist/main/agent-hooks').configure('claude',${enable},process.argv[1])`,file],
  {env:{...process.env,HOME:dir,USERPROFILE:dir},stdio:'pipe'})
 set(true);set(true)
 assert.equal(JSON.parse(fs.readFileSync(file)).hooks.Stop.length,2)
 set(false)
 assert.deepEqual(JSON.parse(fs.readFileSync(file)),original)
 fs.writeFileSync(file,'bad json')
 assert.throws(()=>set(true))
 assert.equal(fs.readFileSync(file,'utf8'),'bad json')
})
test('hook relay sends only minimal metadata and no permission response',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cat-relay-'))
 const address=process.platform==='win32'?'\\\\.\\pipe\\cat-test-'+process.pid:path.join(dir,'sock')
 const packets=[]
 const server=net.createServer(s=>{let data='';s.on('data',d=>data+=d);s.on('end',()=>packets.push(JSON.parse(data)))})
 await new Promise(resolve=>server.listen(address,resolve))
 t.after(()=>{server.close();fs.rmSync(dir,{recursive:true,force:true})})
 fs.writeFileSync(path.join(dir,'bridge.json'),JSON.stringify({address,token:'test'}))
 const script=path.join(dir,'relay.cjs')
 fs.copyFileSync('./dist/main/agent-relay.js',script)
 for(const [provider,hook_event_name] of [['codex','UserPromptSubmit'],['claude','Notification'],['codex','Stop'],['claude','SubagentStop']]){
   const child=spawn(process.execPath,[script,provider])
   let out=''
   child.stdout.on('data',d=>out+=d)
   child.stdin.end(JSON.stringify({session_id:'secret',prompt:'secret',last_assistant_message:'secret',cwd:path.join('secret','cat'),hook_event_name,message:'Claude needs your permission to use secret'}))
   assert.equal(await new Promise(r=>child.on('close',r)),0)
   assert.equal(out,hook_event_name==='Stop'?'{}\n':'')
 }
 assert.deepEqual(packets.map(p=>p.action),['start','waiting','done'])
 assert.ok(!JSON.stringify(packets).includes('secret'))
})
test('Codex review only reports trust for our complete set of enabled hooks',()=>{
 const {classify}=require('../dist/main/agent-setup')
 const hooks=require('../dist/main/agent-hooks').hooks.codex.map(name=>({
   eventName:name[0].toLowerCase()+name.slice(1),enabled:true,command:'cat',trustStatus:'trusted'
 }))
 assert.equal(classify({hooks},'cat'),'trusted')
 assert.equal(classify({hooks:hooks.slice(1)},'cat'),'unknown')
 assert.equal(classify({hooks},'other'),'unknown')
 hooks[0].trustStatus='modified'
 assert.equal(classify({hooks},'cat'),'review')
 hooks[0].enabled=false
 assert.equal(classify({hooks},'cat'),'disabled')
})
test('setup repairs missing events without rewriting a healthy setup',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cat-check-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 execFileSync(process.execPath,['-e',`
 const fs=require('fs'),assert=require('node:assert/strict')
 const {configure,complete,config,script}=require('./dist/main/agent-hooks')
 for(const p of ['codex','cursor','claude']){
   configure(p,true)
   const file=config(p)
   const stamps=()=>[file,script].map(f=>fs.statSync(f).ino)
   const before=stamps()
   configure(p,true)
   assert.deepEqual(stamps(),before)
   const c=JSON.parse(fs.readFileSync(file))
   delete c.hooks[p==='cursor'?'stop':'Stop']
   fs.writeFileSync(file,JSON.stringify(c))
   assert.equal(complete(p),false)
   configure(p,true)
   assert.equal(complete(p),true)
 }
 `],{env:{...process.env,HOME:dir,USERPROFILE:dir,CODEX_HOME:path.join(dir,'.codex'),CLAUDE_CONFIG_DIR:path.join(dir,'.claude')}})
})
