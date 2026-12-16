;(()=>{
  const badge=document.getElementById('agentBadge')
  const names={codex:'Codex',claude:'Claude Code'}
  const labels={waiting:'等待授权',done:'本轮完成',failed:'出错'}
  let latest,notice,timer
  const queue=[]
  function update(){
    const {count,waiting}=latest
    badge.title=(notice?notice.ref:latest.waitingRef)?'打开 Codex 会话':'查看 AI 任务'
    badge.hidden=!notice&&!count
    badge.dataset.kind=notice?.status||(waiting?'waiting':'running')
    badge.textContent=notice?(names[notice.provider]||notice.name?.slice(0,10)||notice.provider.slice(0,10))+' · '+(notice.session.startsWith('demo')?'试播':notice.session.slice(0,4))+' '+labels[notice.status]:
      waiting?waiting+' 待授权 · '+(count-waiting)+' 运行':'AI '+count
  }
  function next(){
    notice=queue.shift()
    update()
    if(!notice)return
    if(notice.status==='done')petTrial.pet()
    else petTrial.click()
    timer=setTimeout(next,4200)
  }
  window.heartbeatAPI.onAgentBadge(s=>{
    latest=s
    if(s.alert){
      const same=t=>t.provider===s.alert.provider&&t.session===s.alert.session
      const i=queue.findIndex(same)
      if(i>=0)queue.splice(i,1)
      if(s.alert.status==='waiting')queue.unshift(s.alert)
      else queue.push(s.alert)
      if(!notice||same(notice)){clearTimeout(timer);next();return}
    }
    if(!s.waiting&&notice?.status==='waiting'){clearTimeout(timer);next();return}
    update()
  })
  badge.onclick=()=>window.heartbeatAPI.openAgents(notice?notice.ref:latest.waitingRef)
})()
