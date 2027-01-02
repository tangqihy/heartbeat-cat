const el=id=>document.getElementById(id)
const names={codex:'Codex',cursor:'Cursor',claude:'Claude Code',deepseek:'DeepSeek Harness'}
const labels={running:'[[pet.running]]',waiting:'[[pet.approvalNeeded]]',done:'[[pet.turnComplete]]',cancelled:'[[pet.stopped]]',failed:'[[pet.error]]',stale:'[[agents.unknown]]'}
const order=['waiting','running','failed','done','cancelled','stale']
const make=(tag,text='',cls='')=>Object.assign(document.createElement(tag),{textContent:text,className:cls})
function line(title,detail,extra,ref){
  const row=make(ref?'button':'div','','row'), label=make('div','','label')
  const heading = make('strong',title)
  heading.translate = false
  label.append(heading,make('small',detail))
  row.append(label,extra)
  if(ref){
    row.title='[[agents.openCodexSession]]'
    row.onclick=()=>window.agents.jump(ref)
    row.append(make('span','↗'))
  }
  return row
}
let rows=[], elapsedTimer
function elapsed(start,end){
  const seconds=Math.max(0,Math.floor((end-start)/1000))
  return Math.floor(seconds/60)+' '+catI18n.t('widget.min')+' '+String(seconds%60).padStart(2,'0')+' '+catI18n.t('widget.sec')
}
function list(){
  clearInterval(elapsedTimer)
  const clocks=[]
  const scroll=el('tasks').scrollTop
  el('tasks').replaceChildren(...rows.map(t=>{
    const active=t.status==='running'||t.status==='waiting'
    const detail=[t.name&&t.project,t.status==='running'&&t.activity,t.steps&&catI18n.msg('agents.stepCount',{count:t.steps})].filter(Boolean).join(' · ')
    const row=line((names[t.provider]||t.provider)+' · '+(t.session.startsWith('demo')?catI18n.t('pet.demo'):t.session.slice(0,5))+'  /  '+catI18n.t(t.name||t.project),
      detail?detail+' · ':'',make('span',labels[t.status],'status '+t.status),t.ref)
    const clock=document.createTextNode(elapsed(t.start,active?Date.now():t.updated))
    row.querySelector('small').append(clock)
    if(active)clocks.push({clock,start:t.start})
    return row
  }))
  el('tasks').scrollTop=scroll
  if(clocks.length)elapsedTimer=setInterval(()=>{
    const now=Date.now()
    for(const {clock,start} of clocks)clock.data=elapsed(start,now)
  },1000)
}
function render(s){
  rows=s.rows.sort((a,b)=>order.indexOf(a.status)-order.indexOf(b.status)||b.updated-a.updated)
  list()
  el('summary').textContent=['running','waiting','done'].map(key=>rows.filter(t=>t.status===key).length+' '+labels[key]).join(' · ')
  el('notify').checked=s.notifications
  el('network').textContent=s.online?'[[agents.listeningLocally]]':'[[agents.notListening]]'
  const tools=Object.keys(names).filter(key=>key!=='deepseek'||s.harnessSupported)
  const keys=tools.filter(key=>s.found[key])
  const installed=keys.length>0&&keys.every(key=>s.intact[key])
  el('setup').textContent=s.busy?'[[settings.checking]]':installed?'[[agents.recheck]]':'[[agents.setUpAll]]'
  el('setup').disabled=s.busy||!s.online
  el('review').hidden=!s.intact.codex||s.trust!=='review'
  el('help').textContent=!keys.length?'[[agents.noToolsFoundRecheckAfterInstalling]]':
    !installed?'[[agents.setUpDetectedToolsWithoutLosing]]':
    s.intact.cursor&&!s.seen.includes('cursor')?'[[agents.sendMessageInNewCursorChat]]':
    s.intact.claude&&!s.seen.includes('claude')?'[[agents.claudeCodeLoadsSettingsInNew]]':''
  el('harnessHelp').textContent=!keys.includes('deepseek')?'':!s.intact.deepseek?'[[agents.quitDeepseekHarnessBeforeInstallingLocal]]':!s.seen.includes('deepseek')?'[[agents.reopenDeepseekHarnessSendMessageVerify]]':'[[agents.quitDeepseekHarnessBeforeRemovingPlugin]]'
  el('cli').textContent=s.cliPath?'node "'+s.cliPath+'" status':'[[agents.cliUnavailable]]'
  el('api').textContent=s.apiUrl||'[[agents.localApiNotStarted]]'
  el('error').textContent=s.linkError||Object.entries(s.issues).map(([p,msg])=>names[p]+' · '+msg).join(' · ')
  el('result').textContent=!s.busy&&installed&&s.online&&keys.every(key=>s.verified[key])?'[[agents.localCheckPassed]]':''
  function status(key){
    if(!s.ready[key])return s.found[key]?'[[agents.detected]]':'[[agents.notFound]]'
    if(!s.intact[key])return '[[agents.incompleteRepairAvailable]]'
    if(key==='deepseek')return s.seen.includes(key)?'[[agents.eventReceived]]':'[[agents.installedAwaitingEvent]]'
    if(key==='codex'){
      if(s.trust==='checking')return '[[agents.checkingTrust]]'
      if(s.trust==='review')return '[[agents.trustRequired]]'
      if(s.trust==='disabled')return '[[agents.disabledInCodex]]'
      if(s.trust==='unknown'&&!s.seen.includes(key))return '[[agents.configuredTrustUnknown]]'
    }
    if(s.seen.includes(key))return '[[agents.eventReceived]]'
    return (key==='codex'?'[[agents.trusted]]':'[[agents.configured]]')+' [[agents.awaitingEvent]]'
  }
  el('tools').replaceChildren(...tools.map(key=>{
    const title=names[key]
    const on=s.ready[key]
    const text=key==='deepseek'?(on?'[[agents.uninstall]]':'[[agents.install]]'):(on?'[[agents.disconnect]]':'[[agents.enable]]')
    const btn=make('button',text,on?'':'enable')
    btn.disabled=s.busy||(key==='deepseek'&&!s.found[key])
    btn.onclick=()=>run(()=>window.agents.change(key,!on))
    const item=line(title,status(key),btn)
    if(key==='codex'&&!el('review').hidden)item.querySelector('small').className='waiting'
    if(key==='codex'&&on){
      const jump=make('button',s.trust==='review'?'[[agents.authorize]]':'[[agents.settings]]')
      jump.id='codexSettings'
      jump.onclick=()=>window.agents.settings()
      item.insertBefore(jump,btn)
    }
    return item
  }))
}
async function run(action){
  el('setup').disabled=true
  try{render(await action())}
  catch{el('error').textContent='[[agents.connectFailed]]';el('setup').disabled=false}
}
el('notify').onchange=()=>window.agents.notifications(el('notify').checked)
el('setup').onclick=()=>run(()=>window.agents.setup())
window.agents.listen(render)
window.agents.state().then(render)
window.addEventListener('cat-locale-changed',list)

el('demo').onclick=()=>window.agents.demo()
