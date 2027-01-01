const api=window.replay
const $=id=>document.getElementById(id)
const time=ms=>new Date(ms).toLocaleTimeString('zh-CN',{hour12:false})
const ctx=$('frame').getContext('2d',{alpha:false})
let settings, day, entries=[], cursor=0, first=0, last=0, generation=0
let playing=false, exporting=false, cancelled=false
const result=msg=>{ $('result').textContent=msg }
const fps=()=>Number($('speed').value)

function status(info){
  settings=info.settings
  $('notice').textContent=info.message
  $('toggle').classList.toggle('on',settings.enabled)
  $('toggle').textContent=settings.enabled?'停止记录':'开启记录'
  $('toggle').disabled=false
  $('badge').textContent=settings.enabled?'● 已开启':'仅本机'
  if(!entries.length){
    $('emptyTitle').textContent=settings.enabled?'等待第一帧':'今天还没有记录'
    $('emptyBody').textContent=settings.enabled?'切换到其他应用，约 '+settings.interval+' 秒后记录一帧。':'选好屏幕，开启记录，回到其他应用开始工作。'
  }
}
function displays(info){
  const select=$('display')
  const wanted=select.value||info.settings.display
  select.replaceChildren(...info.displays.map(d=>new Option(d.label,d.id)))
  if(wanted){
    if(!info.displays.some(d=>d.id===wanted))select.add(new Option('原屏幕未连接',wanted))
    select.value=wanted
  }
}
async function configure(enabled){
  const keep=Number($('keep').value)
  if(keep<settings.keep&&!confirm('仅保留最近 '+keep+' 天的记录，较早的截图会立即删除。继续吗？'))return
  const next={enabled,interval:Number($('interval').value),keep,display:$('display').value,exclude:$('exclude').value}
  const info=await api.configure(next)
  status(info)
  $('apply').disabled=true
  result(enabled?'已保存。请切换到要记录的应用。':'已保存，当前不会截图。')
  await refresh(day)
}
$('toggle').onclick=async()=>{
  if(settings.enabled){
    status(await api.configure({...settings,enabled:false}))
    result('已停止，已有记录仍按保留天数清理。')
  }else{
    if(!confirm('允许猫盐定时截取所选屏幕的全部可见内容？\n可能包含私人信息。截图仅在本机保存，重启后继续，随时可停止。'))return
    await configure(true)
  }
}
$('apply').onclick=()=>configure(settings.enabled)
for(const id of ['interval','keep','exclude','display'])$(id).oninput=()=>{ $('apply').disabled=false }

async function refresh(wanted){
  const info=await api.info()
  const days=[...info.dates]
  if(!days.includes(info.today))days.unshift(info.today)
  $('day').replaceChildren(...days.map(d=>new Option(d===info.today?'今天 · '+d:d,d)))
  $('day').value=days.includes(wanted)?wanted:info.today
  status(info)
  await chooseDay(info.dates.includes($('day').value))
}
async function chooseDay(exists=true){
  stop()
  const ticket=++generation
  day=$('day').value
  const list=exists?await api.day(day):[]
  if(ticket!==generation)return
  entries=list
  first=cursor=0
  last=Math.max(0,entries.length-1)
  $('count').textContent=entries.length+' 帧'
  $('scrub').max=last
  $('empty').hidden=entries.length>0
  if(!entries.length){
    ctx.clearRect(0,0,1600,900)
    status({settings,message:$('notice').textContent})
    $('time').textContent='--:--:--'
    $('app').textContent=$('index').textContent=''
  }
  controls()
  if(entries.length)await seek(0)
}
function controls(){
  const disabled=!entries.length||exporting
  for(const id of ['markIn','markOut','play','scrub','back','forward','speed','reset','delete'])$(id).disabled=disabled
  $('save').disabled=!entries.length
  $('day').disabled=exporting
  $('range').textContent=!entries.length?'没有可导出的画面':time(entries[first].time)+' — '+time(entries[last].time)
  $('duration').textContent=entries.length?(last-first+1)+' 帧 · 预计 '+((last-first+1)/fps()).toFixed(1)+' 秒 · 1600 × 900':''
}
async function image(item){
  const bytes=await api.image(day,item.id)
  return createImageBitmap(new Blob([bytes],{type:'image/jpeg'}))
}
function draw(c,img){
  const scale=Math.min(1600/img.width,900/img.height)
  const w=Math.round(img.width*scale),h=Math.round(img.height*scale)
  c.fillStyle='#202838';c.fillRect(0,0,1600,900)
  c.drawImage(img,(1600-w)>>1,(900-h)>>1,w,h)
  img.close()
}
async function seek(n){
  const ticket=++generation
  cursor=Math.max(0,Math.min(entries.length-1,n))
  const item=entries[cursor]
  if(!item)return
  $('scrub').value=cursor
  $('time').textContent=time(item.time)
  $('app').textContent=item.app
  $('index').textContent=(cursor+1)+' / '+entries.length
  try{
    const img=await image(item)
    if(ticket!==generation){img.close();return}
    draw(ctx,img)
  }catch{
    if(ticket===generation){ctx.clearRect(0,0,1600,900);stop();result('无法读取这一帧，请切换画面或日期。')}
  }
}
let playTimer
function stop(){
  playing=false
  clearTimeout(playTimer)
  $('play').textContent='播放'
}
function step(n){stop();void seek(n)}
$('back').onclick=()=>step(cursor-1)
$('forward').onclick=()=>step(cursor+1)
$('scrub').oninput=()=>step(Number($('scrub').value))
$('speed').onchange=controls
$('play').onclick=async()=>{
  if(playing){stop();return}
  playing=true
  $('play').textContent='暂停'
  async function next(n){
    const started=performance.now()
    await seek(n)
    if(!playing)return
    if(cursor>=last){stop();return}
    playTimer=setTimeout(()=>next(cursor+1),Math.max(0,1000/fps()-performance.now()+started))
  }
  await next(cursor>=last||cursor<first?first:cursor)
}
$('markIn').onclick=()=>{stop();first=cursor;last=Math.max(last,first);controls()}
$('markOut').onclick=()=>{stop();last=cursor;first=Math.min(first,last);controls()}
$('reset').onclick=()=>{first=0;last=entries.length-1;controls()}
$('day').onchange=()=>{result('');return refresh($('day').value)}
$('delete').onclick=async()=>{
  stop()
  if(await api.remove(day)){result('已删除当天截图。');await refresh()}
}
$('reveal').onclick=()=>api.reveal()
document.onkeydown=e=>{
  if(/INPUT|BUTTON|TEXTAREA|SELECT/.test(e.target.tagName)||exporting||!entries.length)return
  if(e.key==='ArrowLeft')step(cursor-1)
  if(e.key==='ArrowRight')step(cursor+1)
  if(e.key===' '){e.preventDefault();$('play').click()}
}

async function exportMovie(){
  const rate=fps()
  const config={codec:'avc1.42002a',width:1600,height:900,framerate:rate,bitrate:10000000,
    latencyMode:'realtime',avc:{format:'avc'}}
  if(!(await VideoEncoder.isConfigSupported(config)).supported)throw Error('此电脑当前无法使用 H.264 编码器')
  const canvas=new OffscreenCanvas(1600,900)
  const c=canvas.getContext('2d',{alpha:false})
  let failure
  let writes=Promise.resolve(), written=0
  const encoder=new VideoEncoder({
    output(chunk,meta){
      const data=new Uint8Array(chunk.byteLength)
      chunk.copyTo(data)
      writes=writes.then(()=>api.chunk(data,chunk.type,chunk.timestamp,chunk.duration,meta))
        .then(()=>{written++}).catch(e=>{failure=e})
    },
    error(e){failure=e},
  })
  const list=entries.slice(first,last+1)
  const stamp=i=>Math.round(i*1000000/rate)
  let active=false
  try{
    encoder.configure(config)
    await api.start(day,rate)
    active=true
    for(let i=0;i<list.length&&!cancelled;i++){
      if(failure)throw failure
      draw(c,await image(list[i]))
      const frame=new VideoFrame(canvas,{timestamp:stamp(i),duration:stamp(i+1)-stamp(i)})
      try{encoder.encode(frame,{keyFrame:i%(rate*2)===0})}finally{frame.close()}
      if(i%12===11||encoder.encodeQueueSize>8){await encoder.flush();await writes}
      result('在本机合成视频　'+(i+1)+' / '+list.length)
    }
    await encoder.flush()
    await writes
    if(failure)throw failure
    if(cancelled){result('已取消导出。');return}
    if(written!==list.length)throw Error('部分画面没有写入')
    const path=await api.finish(true)
    active=false
    $('reveal').hidden=false
    result('已导出 '+path)
  }finally{
    if(encoder.state!=='closed')encoder.close()
    await writes
    if(active)await api.finish(false)
  }
}
$('save').onclick=async()=>{
  if(exporting){cancelled=true;return}
  stop()
  exporting=true
  cancelled=false
  $('save').textContent='取消导出'
  controls()
  try{await exportMovie()}
  catch(e){result('导出失败。'+e.message)}
  finally{exporting=false;$('save').textContent='导出 MP4';controls()}
}
api.changed((info,updated)=>{
  status(info)
  displays(info)
  if(updated&&!exporting&&!playing&&day===info.today&&!entries.length)void refresh(day)
})
window.addEventListener('focus',async()=>{
  if(!settings||exporting||playing)return
  const info=await api.info()
  displays(info)
  if(day===info.today&&info.dates.includes(day)){
    const latest=await api.day(day)
    if(latest.length!==entries.length)await refresh(day)
  }
})
window.addEventListener('unhandledrejection',()=>result('本机读写失败，请检查剩余空间或重新打开一日回看。'))
async function init(){
  const info=await api.info()
  displays(info)
  for(const id of ['interval','keep','exclude'])$(id).value=info.settings[id]
  await refresh(info.dates[0])
}
void init()
