;(()=>{
  const badge=document.getElementById('agentBadge')
  const names={codex:'Codex',cursor:'Cursor',claude:'Claude Code',deepseek:'DeepSeek'}
  const labels={waiting:'[[pet.approvalNeeded]]',done:'[[pet.turnComplete]]',failed:'[[pet.error]]',cancelled:'[[pet.stopped]]'}
  let latest,notice,timer
  let queue=[]
  function update(){
    const {count,waiting,single}=latest
    const running=single?(names[single.provider]||'AI')+' · '+(single.steps?catI18n.t('agents.stepCount', { count: single.steps }):'[[pet.running]]'):catI18n.t('agents.runningCount', { count })
    badge.title=(notice?notice.ref:latest.waitingRef)?'[[pet.openCodexSession]]':'[[pet.viewAiTasks]]'
    badge.hidden=!notice&&!count
    badge.dataset.kind=notice?.status||(waiting?'waiting':'running')
    badge.textContent=notice?(names[notice.provider]||notice.name?.slice(0,10)||notice.provider.slice(0,10))+' · '+(notice.session.startsWith('demo')?catI18n.t('pet.demo'):notice.session.slice(0,5))+' '+catI18n.t(labels[notice.status]):
      waiting?catI18n.t('agents.waitingCount', { waiting, running: count-waiting }):running
  }
  window.addEventListener('cat-locale-changed',()=>{ if(latest)update() })
  function next(){
    notice=queue.shift()
    update()
    if(!notice)return
    timer=setTimeout(next,notice.status==='cancelled'?1800:4200)
    if(petWrapper.hasAttribute('data-away')||petWrapper.dataset.rest==='true')return
    const preview=notice.status==='done'?petTrial.pet():petTrial.click()
    if(!preview)animateAgentEvent(notice.status)
  }
  window.heartbeatAPI.onAgentBadge(s=>{
    latest=s
    const valid=new Set(s.valid)
    queue=queue.filter(t=>valid.has(t.key))
    if(notice&&!valid.has(notice.key)){
      clearTimeout(timer)
      notice=undefined
    }
    const alert=s.alert
    if(alert&&valid.has(alert.key)){
      const i=queue.findIndex(t=>t.key===alert.key)
      if(notice?.key===alert.key)notice=alert
      else if(i>=0)queue[i]=alert
      else if(alert.status==='waiting'){
        const end=queue.findIndex(t=>t.status!=='waiting')
        queue.splice(end<0?queue.length:end,0,alert)
      }else queue.push(alert)
    }
    if(!notice){
      next()
      if(!notice&&s.motion&&!s.waiting)animateAgentEvent(s.motion)
      return
    }
    update()
  })
  badge.onclick=()=>window.heartbeatAPI.openAgents(notice?notice.ref:latest.waitingRef)
})()
