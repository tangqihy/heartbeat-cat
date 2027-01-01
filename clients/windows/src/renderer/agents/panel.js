const el=id=>document.getElementById(id)
const names={codex:'Codex',cursor:'Cursor',claude:'Claude Code',deepseek:'DeepSeek Harness'}
const labels={running:'运行中',waiting:'等待授权',done:'本轮完成',cancelled:'已停止',failed:'出错',stale:'状态未知'}
const order=['waiting','running','failed','done','cancelled','stale']
const make=(tag,text='',cls='')=>Object.assign(document.createElement(tag),{textContent:text,className:cls})
function line(title,detail,extra,ref){
  const row=make(ref?'button':'div','','row'), label=make('div','','label')
  label.append(make('strong',title),make('small',detail))
  row.append(label,extra)
  if(ref){
    row.title='打开对应 Codex 会话'
    row.onclick=()=>window.agents.jump(ref)
    row.append(make('span','↗'))
  }
  return row
}
let rows=[]
function list(){
  const scroll=el('tasks').scrollTop
  el('tasks').replaceChildren(...rows.map(t=>{
    const end=order.indexOf(t.status)<2?Date.now():t.updated
    const seconds=Math.max(0,Math.floor((end-t.start)/1000))
    const duration=Math.floor(seconds/60)+' 分 '+String(seconds%60).padStart(2,'0')+' 秒'
    return line((names[t.provider]||t.provider)+' · '+(t.session.startsWith('demo')?'试播':t.session.slice(0,5))+'  /  '+(t.name||t.project),
      [t.name&&t.project,t.status==='running'&&t.activity,t.steps&&('已执行 '+t.steps+' 步'),duration].filter(Boolean).join(' · '),make('span',labels[t.status],'status '+t.status),t.ref)
  }))
  el('tasks').scrollTop=scroll
}
function render(s){
  rows=s.rows.sort((a,b)=>order.indexOf(a.status)-order.indexOf(b.status)||b.updated-a.updated)
  list()
  el('summary').textContent=['running','waiting','done'].map(key=>rows.filter(t=>t.status===key).length+' '+labels[key]).join(' · ')
  el('notify').checked=s.notifications
  el('network').textContent=s.online?'本机监听中':'监听未启动'
  const tools=Object.keys(names).filter(key=>key!=='deepseek'||s.harnessSupported)
  const keys=tools.filter(key=>s.found[key])
  const installed=keys.length>0&&keys.every(key=>s.intact[key])
  el('setup').textContent=s.busy?'正在检查…':installed?'一键复检':'一键接入'
  el('setup').disabled=s.busy||!s.online
  el('review').hidden=!s.intact.codex||s.trust!=='review'
  el('help').textContent=!keys.length?'未检测到工具。安装后可重新检查。':
    !installed?'自动配置检测到的工具，保留现有设置。':
    s.intact.cursor&&!s.seen.includes('cursor')?'在 Cursor 的新对话中发送一条消息，确认接入。':
    s.intact.claude&&!s.seen.includes('claude')?'Claude Code 会在新会话中加载配置。':''
  el('harnessHelp').textContent=!keys.includes('deepseek')?'':!s.intact.deepseek?'一键接入将安装本地插件，请先完全退出 DeepSeek Harness。':!s.seen.includes('deepseek')?'重新打开 DeepSeek Harness，发送一条消息确认接入。':'移除插件前，请先完全退出 DeepSeek Harness。'
  el('cli').textContent=s.cliPath?'node "'+s.cliPath+'" status':'命令行文件不可用'
  el('api').textContent=s.apiUrl||'本地 API 未启动'
  el('error').textContent=s.linkError||Object.entries(s.issues).map(([p,msg])=>names[p]+' · '+msg).join(' · ')
  el('result').textContent=!s.busy&&installed&&s.online&&keys.every(key=>s.verified[key])?'本地连接自检通过':''
  function status(key){
    if(!s.ready[key])return s.found[key]?'已检测到':'未检测到'
    if(!s.intact[key])return '配置不完整 · 可一键修复'
    if(key==='deepseek')return s.seen.includes(key)?'已收到任务事件':'插件已安装 · 等待首次事件'
    if(key==='codex'){
      if(s.trust==='checking')return '正在检查信任状态…'
      if(s.trust==='review')return '待确认信任'
      if(s.trust==='disabled')return '已在 Codex 中禁用'
      if(s.trust==='unknown'&&!s.seen.includes(key))return '已配置 · 暂无法确认信任状态'
    }
    if(s.seen.includes(key))return '已收到任务事件'
    return (key==='codex'?'已信任':'已配置')+' · 等待首次事件'
  }
  el('tools').replaceChildren(...tools.map(key=>{
    const title=names[key]
    const on=s.ready[key]
    const text=key==='deepseek'?(on?'移除插件':'安装插件'):(on?'移除接入':'开启')
    const btn=make('button',text,on?'':'enable')
    btn.disabled=s.busy||(key==='deepseek'&&!s.found[key])
    btn.onclick=()=>run(()=>window.agents.change(key,!on))
    const item=line(title,status(key),btn)
    if(key==='codex'&&!el('review').hidden)item.querySelector('small').className='waiting'
    if(key==='codex'&&on){
      const jump=make('button',s.trust==='review'?'前往授权':'打开设置')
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
  catch{el('error').textContent='连接失败，请重试';el('setup').disabled=false}
}
el('notify').onchange=()=>window.agents.notifications(el('notify').checked)
el('setup').onclick=()=>run(()=>window.agents.setup())
window.agents.listen(render)
window.agents.state().then(render)
setInterval(()=>{if(!el('tasks').contains(document.activeElement)&&!el('tasks').matches(':hover'))list()},1000)

el('demo').onclick=()=>window.agents.demo()
