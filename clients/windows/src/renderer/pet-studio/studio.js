const el = id => document.getElementById(id)
const engine = PetEngine
const context = el('cat').getContext('2d')
const preview = window.petPreview
const manual = engine.motion()
let model = engine.preset(), mode = 'knead', rate = 5, zoom = 5, running = true
let wasManual = false, direction=1, cursor=0, speed=1
const travelling=()=>Object.hasOwn(Clips.lengths,mode)
const width=()=>travelling()?112:64
const rigs={}, gift=new Image()
function render(ctx,m,pose) {
  const w=width()*2
  if(ctx.canvas.width!==w) ctx.canvas.width=w
  ctx.setTransform(2,0,0,2,0,0)
  ctx.imageSmoothingEnabled=false
  ctx.clearRect(0,0,w/2,64)
  if(pose.ms!==undefined) Clips.paint(ctx,rigs[m.breed],pose,gift)
  else Turnaround.paint(ctx,rigs[m.breed],m,pose)
  Turnaround.tint(ctx,m)
}
function seek(ms) {
  cursor=ms
  el('seek').value=ms
  el('time').textContent=(ms/1000).toFixed(2)+' s'
  show(Math.min(11,Math.floor(ms*12/duration())),Clips.sample(mode,ms,direction))
}
let origin = performance.now(), index = 0, draw, frames = [], petUntil = 0, live = false
const message = text => { el('status').textContent = text }
const selected = id => el(id).getAttribute('aria-pressed') === 'true'
function highlight(id, test) {
  for (const button of el(id).querySelectorAll('button')) button.setAttribute('aria-pressed', String(test(button)))
}
function duration() {
  if(travelling())return Clips.lengths[mode]
  return mode === 'knead' ? 2000 / rate : mode === 'pet' ? 1550 : mode === 'sleep' ? 4900 : 3720
}
function timeline() {
  const clock = engine.motion()
  const d = duration()
  // Include the release of the previous beat to make the strip loop at high rates.
  if (mode === 'knead') for (let i = -10; i < 0; i++) clock.press(i*d/2)
  return Array.from({ length: 12 }, (_, i) => {
    const now = i*d/12
    if(travelling())return Clips.sample(mode,now,direction)
    if (mode === 'knead' && i%6 === 0) clock.press(now)
    const pose = clock.sample(now, model, mode)
    // Match the seam at frame 12, including when the tempo changes.
    const phase = i * Math.PI / 6
    if (mode === 'idle' || mode === 'sleep') {
      pose.y = (mode === 'sleep' ? 2 : 0) + Math.sin(phase)*.85
      pose.chest = Math.sin(phase+.18)*.7
      pose.closed = mode === 'sleep' || i === 7
    } else if (mode === 'knead') {
      // The live driver also holds the eyes open. Loop tail motion independently of the paws.
      pose.tail = 0
    }
    return pose
  })
}
function guide() {
  const c = el('overlay'), size = zoom*64
  c.width = width()*zoom; c.height = size
  el('cat').style.width = c.width + 'px'
  const ctx = c.getContext('2d')
  if (selected('grid')) {
    ctx.fillStyle = '#3b2b3728'
    for (let i=0;i<c.width;i+=zoom) { ctx.fillRect(i,0,1,size);ctx.fillRect(0,i,c.width,1) }
  }
  if (!travelling() && selected('pins')) {
    ctx.fillStyle = '#ab294b'
    ctx.fillRect(0, model.floor * zoom, size, 1)
    for (const x of Turnaround.anchors(model)) {
      ctx.fillStyle = '#1a333d'
      ctx.fillRect(x*zoom-5, model.floor*zoom-5, 11, 11)
      ctx.fillStyle = '#8effd5'
      ctx.fillRect(x*zoom-3, model.floor*zoom-3, 7, 7)
    }
  }
}
function refresh() {
  if (!draw) return
  el('resolution').textContent=width()*2+' × 128 px'
  el('transport').hidden=!travelling()
  el('cat').setAttribute('aria-label',travelling()?'播放或暂停':'抚摸猫咪')
  el('pins').disabled=travelling()
  el('seek').max=duration()-1
  frames = timeline()
  frames.forEach((pose,i) => draw(el('frames').children[i].firstChild.getContext('2d'), model, pose))
  guide()
  if(travelling()) seek(cursor)
  else show(index)
  if (live) preview.send(model)
  el('hint').textContent = travelling()?'拖动时间轴查看动作 · 仅预览，不发放物品':(mode === 'knead' ? rate + ' 次/秒 · ' : '') + '每帧 ' + Math.round(duration()/12) + ' ms · 点击帧暂停'
}
function show(i, pose = frames[i]) {
  if (!draw) return
  el('frames').children[index].classList.remove('current')
  index = i
  el('frames').children[i].classList.add('current')
  el('frame').textContent = String(i+1).padStart(2,'0') + ' / 12'
  draw(context,model,pose)
}
function loop(now) {
  if(travelling()) {
    if(running)seek(Math.max(0,now-origin)*speed%duration())
  } else if (now < petUntil || document.activeElement === el('try')) {
    wasManual = true
    draw(context,model,manual.sample(now,model,mode === 'sleep' ? 'sleep' : 'idle'))
  } else if (running) {
    const i = Math.floor(Math.max(0, now-origin) % duration() / duration() * 12)
    if (index !== i || wasManual) show(i)
    wasManual = false
  }
  requestAnimationFrame(loop)
}
function play(value) {
  running = value
  petUntil = 0
  origin = performance.now() - (travelling()?cursor/speed:index * duration()/12)
  el('pause').textContent = running ? '暂停' : '播放'
  if(travelling())seek(cursor)
  else show(index)
}
function choose(value) {
  mode = value
  cursor=0
  highlight('modes', b => b.dataset.mode === mode)
  refresh()
  show(0)
  play(true)
}
function apply(next) {
  model = engine.validate(next)
  highlight('profiles', b => b.dataset.breed === model.breed)
  for (const key of [...Object.keys(engine.limits),'coat','eyes','pad']) {
    el(key).value = model[key]
    if (el(key+'Value')) el(key+'Value').textContent = (key === 'left' || key === 'right' ? Turnaround.anchors(model)[key==='left'?0:1] : model[key]) + (key === 'recovery' ? ' ms' : ' px')
  }
  refresh()
}
function download(blob,ext) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = model.breed + '-' + mode + '-' + rate + ext
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href),30000)
}
async function start() {
  gift.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(outfitIcon({item_id:'hat-beret',category:'hat'}).replace('<svg ','<svg xmlns="http://www.w3.org/2000/svg" '))
  await gift.decode()
  await Promise.all(['golden','bobtail'].map(async breed=>{
    rigs[breed]=await Turnaround.load(breed)
    const m=engine.preset(breed)
    render(document.querySelector('[data-breed="'+breed+'"] canvas').getContext('2d'),m,engine.motion().sample(0,m))
  }))
  draw=render
  el('seek').oninput=e=>{ const ms=Number(e.target.value);play(false);seek(ms) }
  el('speed').onchange=e=>{ speed=Number(e.target.value);play(running) }
  el('direction').onclick=()=>{
    direction*=-1
    el('direction').textContent=direction>0?'朝右 →':'← 朝左'
    refresh()
  }
  for (let i=0;i<12;i++) {
    const b = document.createElement('button'), c = document.createElement('canvas')
    c.width = c.height = 128
    b.append(c)
    b.title = '第 ' + (i+1) + ' 帧'
    b.onclick = () => { play(false); if(travelling())seek(i*duration()/12);else show(i) }
    el('frames').append(b)
  }
  const labels = { left:'左爪位置', right:'右爪位置', floor:'垫面 Y', depth:'按压深度', recovery:'回弹时间' }
  for (const [key, [min,max]] of Object.entries(engine.limits)) {
    const label = document.createElement('label')
    label.className = 'slider'
    label.innerHTML = labels[key] + '<input type="range" id="'+key+'" min="'+min+'" max="'+max+'"><output id="'+key+'Value"></output>'
    el(['depth','recovery'].includes(key) ? 'motion' : 'anchors').append(label)
    el(key).oninput = e => apply({...model, [key]: Number(e.target.value)})
  }
  for (const key of ['coat','eyes','pad']) el(key).oninput = e => apply({...model,[key]:e.target.value})
  for (const key of ['grid','pins']) el(key).onclick = () => {
    el(key).setAttribute('aria-pressed', String(!selected(key)));guide()
  }
  el('zoom').onchange = e => { zoom=Number(e.target.value);guide() }
  const drafts = {}
  el('profiles').onclick = e => {
    const name = e.target.closest('button')?.dataset.breed
    if (!name) return
    drafts[model.breed] = model
    apply(drafts[name] ?? engine.preset(name))
  }
  el('modes').onclick = e => { if (e.target.dataset.mode) choose(e.target.dataset.mode) }
  el('rates').onclick = e => {
    if (e.target.tagName !== 'BUTTON') return
    rate = Number(e.target.textContent)
    highlight('rates', b => Number(b.textContent) === rate)
    choose('knead')
  }
  el('pause').onclick = () => play(!running)
  el('cat').onclick = () => {
    if(travelling())return play(!running)
    const now = performance.now()
    manual.pet(now)
    petUntil = now + 950
    setTimeout(() => { if (!running && performance.now() >= petUntil) show(index) },970)
  }
  el('cat').onkeydown = e => { if (['Enter',' '].includes(e.key)) { e.preventDefault(); el('cat').click() } }
  el('try').onfocus = () => {
    if (travelling() || mode === 'sleep') choose('knead')
    el('try').textContent = '直接打字 · Esc 结束'
  }
  el('try').onkeydown = e => {
    if (e.key === 'Escape') return el('try').blur()
    if (e.key === 'Tab' || e.ctrlKey || e.metaKey || e.altKey) return
    e.preventDefault()
    if (!e.repeat) manual.press(performance.now())
  }
  el('try').onblur = () => { el('try').textContent = '按这里试打字'; show(index) }
  el('reset').onclick = () => apply(engine.preset(model.breed))
  el('save').onclick = () => download(new Blob([JSON.stringify(model,null,2)],{type:'application/json'}),'.json')
  el('load').onclick = () => el('file').click()
  el('file').onchange = async e => {
    const file = e.target.files[0]
    if (!file) return
    try {
      if (file.size > 8192) throw Error('角色文件过大')
      apply(JSON.parse(await file.text()))
      message('已载入 ' + file.name)
    } catch (err) { message('导入失败 · ' + err.message) }
    e.target.value = ''
  }
  el('export').onclick = () => {
    const sheet = document.createElement('canvas')
    sheet.width = 24*width(); sheet.height = 128
    const ctx = sheet.getContext('2d')
    Array.from(el('frames').children).forEach((b,i) => ctx.drawImage(b.firstChild,i*width()*2,0))
    sheet.toBlob(blob => {
      if (!blob) return message('导出失败')
      download(blob,'.png')
      message('已生成透明 PNG · 12 帧 · '+sheet.width+' × 128 px')
    })
  }
  if (preview) {
    el('live').hidden = false
    el('live').onclick = () => {
      live = !live
      el('live').setAttribute('aria-pressed',String(live))
      el('live').textContent = live ? '结束试演，恢复桌宠' : '在桌宠上试演'
      preview.send(live ? model : null)
      message(live ? '临时替换桌宠外观，关闭工作室即恢复。' : '已结束试演')
    }
  }
  apply(model)
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) play(false)
  message('仅在本机编辑 · 导入 JSON 或调整模板，保存后可再次编辑')
  requestAnimationFrame(loop)
}
start().catch(error => message('加载失败 · ' + error.message))
