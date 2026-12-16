import {app,BrowserWindow,ipcMain,Notification,shell} from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import net from 'node:net'
import {randomUUID} from 'node:crypto'
import {complete,configure,providers,directory,atomic,Provider} from './agent-hooks'
import {listenAPI,threadLink} from './agent-api'
import {Tasks,active,Task,Signal} from './agent-tasks'
import {getConfig} from './config-store'

import {detected,Probes,review,type Review} from './agent-setup'

export function agentHub(cat:()=>BrowserWindow|null){
  const tasks=new Tasks()
  let apiUrl='',linkError=''
  const apiFile=path.join(directory,'api.json')
  // Keep a standalone CLI next to the private connection descriptor. No PATH edits.
  let cliPath=path.join(directory,'heartbeat-cat.cjs')
  try{
    const source=fs.readFileSync(path.join(__dirname,'heartbeat-cat.js'),'utf8')
    if(!fs.existsSync(cliPath)||fs.readFileSync(cliPath,'utf8')!==source)atomic(cliPath,source)
    if(process.platform!=='win32'&&fs.lstatSync(cliPath).isFile())fs.chmodSync(cliPath,0o700)
  }catch{cliPath=''}
  function paused(){
    const pause=getConfig().privacyPause
    return pause==='manual'||!!(pause&&pause>Date.now())
  }
  function receive(signal:Signal){
    const row=tasks.update(signal)
    if(row)publish(row)
  }
  function view(row:Task){
    const {thread,...safe}=row
    return {...safe,ref:threadLink(row)?row.session:undefined}
  }
  async function jump(ref?:string,settings=false){
    const row=typeof ref==='string'?tasks.rows.get('codex:'+ref):undefined
    const url=settings?'codex://settings':row&&threadLink(row)
    if(!url)return open()
    try{
      await shell.openExternal(url)
      linkError=''
    }catch{
      linkError='无法打开 Codex，请检查桌面应用是否已安装'
      open()
    }
    panel?.webContents.send('agents:state',state())
  }
  const ready={codex:false,claude:false}
  const seen=new Set<Provider>()
  let panel:BrowserWindow|null=null
  let online=false
  const issues:Partial<Record<Provider,string>>={}
  const found={codex:false,claude:false}
  const intact={codex:false,claude:false}
  const verified={codex:false,claude:false}
  const probes=new Probes()
  let trust:Review='unknown',busy=false,generation=0
  function inspect(){
    for(const p of providers){
      try{
        found[p]=detected(p)
        ready[p]=configure(p)
        intact[p]=ready[p]&&complete(p)
        if(!intact[p]){verified[p]=false;seen.delete(p)}
        delete issues[p]
      }catch{issues[p]='无法读取配置，请检查文件格式和权限'}
    }
  }
  function state(){
    const rows=Array.from(tasks.rows.values()).map(view)
    return {rows,apiUrl,cliPath,linkError,ready,issues,online,found,intact,verified,trust,busy,seen:[...seen]}
  }
  async function audit(){
    const id=++generation
    if(!intact.codex){trust='unknown';return}
    if(trust==='unknown')trust='checking'
    const status=await review().catch(()=>'unknown' as const)
    if(id===generation){trust=status;panel?.webContents.send('agents:state',state())}
  }
  inspect()
  function publish(row?:Task){
    const rows=state().rows
    const alert=row&&['waiting','done','failed'].includes(row.status)?view(row):undefined
    const waiting=rows.filter(t=>t.status==='waiting')
    const pet=cat()
    pet?.webContents.send('agents:badge',{count:rows.filter(active).length,
      waiting:waiting.length,waitingRef:waiting.length===1?waiting[0].ref:undefined,alert})
    panel?.webContents.send('agents:state',state())
    if(alert&&!pet?.isVisible()&&Notification.isSupported()){
      const title=alert.provider==='codex'?'Codex':alert.provider==='claude'?'Claude Code':alert.provider
      const body=alert.status==='waiting'?'等待授权':alert.status==='done'?'本轮完成':'任务出错'
      const note=new Notification({title,body,silent:true})
      note.on('click',()=>void jump(alert.ref))
      note.show()
    }
  }
  function open(){
    if(panel){panel.show();panel.focus();return}
    const win=new BrowserWindow({title:'AI 任务',width:468,height:676,minWidth:380,minHeight:440,
      backgroundColor:'#fffaed',autoHideMenuBar:true,show:false,
      webPreferences:{contextIsolation:true,sandbox:true,nodeIntegration:false,
        preload:path.join(__dirname,'../preload/agents.js')}})
    panel=win
    win.on('focus',()=>{
      if(!busy){inspect();void audit();win.webContents.send('agents:state',state())}
    })
    win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
    win.webContents.on('will-navigate',e=>e.preventDefault())
    win.once('closed',()=>{panel=null})
    win.once('ready-to-show',()=>win.show())
    void win.loadFile(path.join(app.getAppPath(),'src/renderer/agents/index.html'))
  }
  ipcMain.handle('agents:open',(e,ref?:string)=>{
    if(e.senderFrame&&(e.senderFrame===cat()?.webContents.mainFrame||e.senderFrame===panel?.webContents.mainFrame))return jump(ref)
  })
  ipcMain.handle('agents:settings',e=>{
    if(panel&&e.senderFrame===panel.webContents.mainFrame)return jump(undefined,true)
  })
  const api=listenAPI(receive,paused,info=>{
    apiUrl=''
    if(info){
      try{atomic(apiFile,JSON.stringify(info));apiUrl=info.url}catch{ /* Show unavailable in the panel. */ }
    }
    publish()
  })
  ipcMain.handle('agents:control',async(e,target?:Provider|'all',enable?:boolean)=>{
    if(!panel||e.senderFrame!==panel.webContents.mainFrame)return
    if(!target||busy||typeof enable!=='boolean')return state()
    const batch=target==='all'
    if((batch&&!enable)||(!batch&&!providers.includes(target)))return state()
    busy=true
    try{
      inspect()
      publish()
      for(const p of providers){
        if(batch?!found[p]:target!==p)continue
        try{
          ready[p]=configure(p,enable)
          intact[p]=enable&&complete(p)
          verified[p]=false
          if(!enable){
            seen.delete(p)
            for(const [id,t] of tasks.rows)if(t.provider===p)tasks.rows.delete(id)
          }else if(intact[p]&&online){
            verified[p]=await probes.check(p)
            if(!verified[p])issues[p]='本机连接未通过，请重试'
          }
        }catch(err){
          issues[p]=err instanceof SyntaxError?'配置文件格式异常，已保留原文件':
            (err as NodeJS.ErrnoException).code==='EACCES'?'当前用户没有写入权限，未提权':
            err instanceof Error&&!('code' in err)?err.message:'写入失败，请检查配置文件'
        }
      }
      await audit()
    }finally{busy=false;publish()}
    return state()
  })
  let demoTimers: NodeJS.Timeout[]=[]
  ipcMain.handle('agents:demo',e=>{
    if(e.senderFrame!==panel?.webContents.mainFrame)return
    for(const timer of demoTimers)clearTimeout(timer)
    function demo(provider:Provider,action:string){
      const row=tasks.update({provider,session:provider==='codex'?'demo1':'demo2',turn:'',action,project:'试播 · '+(provider==='codex'?'桌面端':'服务端')})
      publish(row)
    }
    demo('codex','start')
    demo('claude','start')
    demoTimers=[
      setTimeout(()=>demo('claude','waiting'),1800),
      setTimeout(()=>demo('claude','work'),6300),
      setTimeout(()=>demo('codex','done'),6900),
      setTimeout(()=>demo('claude','done'),11500),
      setTimeout(()=>{
        tasks.rows.delete('codex:demo1')
        tasks.rows.delete('claude:demo2')
        publish()
      },16500)
    ]
  })
  const token=randomUUID()
  const file=path.join(directory,'bridge.json')
  const win=process.platform==='win32'
  const folder=win?'':fs.mkdtempSync('/tmp/heartbeat-')
  const address=win?'\\\\.\\pipe\\heartbeat-'+token:path.join(folder,'events.sock')
  const server=net.createServer(socket=>{
    socket.on('error',()=>socket.destroy())
    socket.setTimeout(1200,()=>socket.destroy())
    let text=''
    socket.setEncoding('utf8')
    socket.on('data',part=>{text+=part;if(text.length>2048)socket.destroy()})
    socket.on('end',()=>{
      try{
        const e=JSON.parse(text)
        if(e.token!==token||!providers.includes(e.provider)||!ready[e.provider as Provider]||
          typeof e.session!=='string'||!/^[a-f0-9]{20}$/.test(e.session)||
          typeof e.turn!=='string'||!/^(?:[a-f0-9]{20})?$/.test(e.turn)||
          typeof e.project!=='string'||typeof e.action!=='string')return
        if(probes.accept(e.session))return
        if(paused())return
        seen.add(e.provider)
        receive({...e,thread:threadLink(e)?e.thread:undefined})
      }catch{ /* Ignore malformed or incomplete local messages. */ }
    })
  })
  server.maxConnections=32
  server.on('error',()=>{online=false;publish()})
  server.listen(address,()=>{
    try{atomic(file,JSON.stringify({address,token}));online=true}catch{online=false}
    publish()
  })
  const timer=setInterval(()=>{if(tasks.prune())publish()},15000)
  app.once('before-quit',()=>{
    for(const demoTimer of demoTimers)clearTimeout(demoTimer)
    clearInterval(timer)
    api.close()
    try{fs.unlinkSync(apiFile)}catch{}
    server.close(()=>{if(folder)fs.rmSync(folder,{recursive:true,force:true})})
    try{fs.unlinkSync(file)}catch{}
  })
  return {open,publish}
}
