const locale = require('../src/renderer/i18n/language.js')
const catI18n = { ...locale, t: (key, args) => locale.translate(key, 'zh', args) }
const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const {Tasks,agentBadge}=require('../dist/main/agent-tasks')
const script=fs.readFileSync(path.join(__dirname,'../src/renderer/bongo-cat/agent-badge.js'),'utf8')

function setup(preview=false){
  const tasks=new Tasks()
  const badge={dataset:{}},timers=new Set(),opened=[],motions=[]
  const petWrapper={dataset:{},hasAttribute:key=>key==='data-away'&&petWrapper.away}
  let receive
  vm.runInNewContext(script,{
    document:{getElementById:()=>badge},
    catI18n,
    window:{addEventListener(){},heartbeatAPI:{onAgentBadge:cb=>{receive=cb},openAgents:ref=>opened.push(ref)}},
    petWrapper,isPixelCat:()=>true,animateAgentEvent:kind=>motions.push(kind),
    petTrial:{pet:()=>preview&&motions.push('pet'),click:()=>preview&&motions.push('click')},
    setTimeout(fn){const t={fn};timers.add(t);return t},
    clearTimeout(t){timers.delete(t)}
  })
  const view=row=>({...row,ref:row.provider==='codex'?row.session:undefined})
  function publish(row){
    const state=agentBadge([...tasks.rows.values()].map(view),row&&view(row))
    receive(state)
    return state
  }
  function send(provider,session,action,turn='1',activity='private activity'){
    return publish(tasks.update({provider,session,action,turn,activity,project:'private project',thread:'private thread'},0))
  }
  function tick(){
    assert.equal(timers.size,1)
    const [timer]=timers
    timers.delete(timer)
    timer.fn()
  }
  return {badge,tasks,send,publish,tick,timers,opened,motions,petWrapper}
}

test('resuming one approval immediately switches the badge and click target to the other provider',()=>{
  const {send,badge,opened,tick,timers}=setup()
  const state=send('codex','abcd','waiting')
  assert.doesNotMatch(JSON.stringify(state),/private|project|activity|thread|turn/)
  send('claude','abcd','waiting')
  badge.onclick()
  assert.deepEqual(opened,['abcd'])
  send('codex','abcd','work')
  assert.equal(badge.textContent,'Claude Code · abcd 等待授权')
  badge.onclick()
  assert.deepEqual(opened,['abcd',undefined])
  tick()
  assert.equal(badge.textContent,'1 待授权 · 1 运行')
  assert.equal(timers.size,0)
})

test('queued approvals and completed turns disappear on cancellation, restart and provider removal',()=>{
  const {send,badge,tasks,publish,tick,timers,motions}=setup()
  send('codex','1111','waiting')
  send('codex','2222','waiting')
  send('codex','3333','done')
  send('claude','4444','failed')
  send('codex','2222','cancelled')
  send('codex','3333','start','2')
  tasks.rows.delete('claude:4444')
  publish()
  tick()
  assert.equal(badge.textContent,'1 待授权 · 1 运行')
  assert.deepEqual(motions,['waiting'])
  assert.equal(timers.size,0)
  assert.equal(tasks.prune(3600001),true)
  publish()
  assert.equal(badge.hidden,true)
})

test('approval order is stable across metadata updates and takes priority over completion notices',()=>{
  const {send,badge,opened,motions,timers,tick}=setup(true)
  send('claude','1111','waiting')
  const [original]=timers
  send('claude','1111','waiting','1','changed')
  assert.ok(timers.has(original))
  send('codex','2222','done')
  send('codex','3333','waiting')
  send('codex','4444','waiting')
  send('claude','1111','done')
  assert.equal(badge.textContent,'Codex · 3333 等待授权')
  tick()
  assert.equal(badge.textContent,'Codex · 4444 等待授权')
  send('codex','3333','work')
  tick()
  assert.equal(badge.textContent,'Codex · 2222 本轮完成')
  tick()
  assert.equal(badge.textContent,'Claude Code · 1111 本轮完成')
  tick()
  badge.onclick()
  assert.deepEqual(opened,['4444'])
  assert.deepEqual(motions,['click','click','click','pet','pet'])
})

test('the wardrobe cat distinguishes waiting and completion but stays still during rest or outings',()=>{
  const {send,badge,petWrapper,motions,tick}=setup()
  send('claude','aaaa','waiting')
  send('claude','aaaa','done')
  assert.deepEqual(motions,['waiting','done'])
  petWrapper.dataset.rest='true'
  send('codex','bbbb','waiting')
  tick()
  assert.equal(badge.dataset.kind,'waiting')
  petWrapper.dataset.rest='false'
  petWrapper.away=true
  send('codex','bbbb','failed')
  assert.equal(badge.dataset.kind,'failed')
  assert.deepEqual(motions,['waiting','done'])
  tick()
  assert.equal(badge.hidden,true)
})
