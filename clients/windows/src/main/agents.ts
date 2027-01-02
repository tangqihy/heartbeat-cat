import { language, t } from './language'
import {app,BrowserWindow,ipcMain,Notification,shell} from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import net from 'node:net'
import {randomUUID} from 'node:crypto'
import {complete,configure,providers as hookProviders,directory,atomic} from './agent-hooks'
import {listenAPI,threadLink} from './agent-api'
import {Tasks,agentBadge,Task,Signal} from './agent-tasks'
import {getConfig,saveConfig} from './config-store'
import {detected,Probes,review,type Review} from './agent-setup'
import {inspectHarness,configureHarness} from './dsh-setup'

const harnessSupported = process.platform === 'win32' || process.platform === 'darwin'
const providers = [...hookProviders, 'deepseek'] as const
type Provider = typeof providers[number]
const flags = ():Record<Provider,boolean> => ({codex:false,cursor:false,claude:false,deepseek:false})

export function agentHub(cat:()=>BrowserWindow|null){
  const tasks=new Tasks()
  const names={codex:'Codex',cursor:'Cursor',claude:'Claude Code',deepseek:'DeepSeek Harness'}
  let apiUrl='',linkError=''
  const apiFile=path.join(directory,'api.json')
  let apiToken: string | undefined
  function removeEndpoint(file:string, token:string | undefined){
    if(!token)return
    try{
      if(JSON.parse(fs.readFileSync(file,'utf8')).token===token)fs.unlinkSync(file)
    }catch{ /* A different process may already have removed its connection. */ }
  }
  // Keep a standalone CLI next to the private connection descriptor. No PATH edits.
  let cliPath=path.join(directory,'heartbeat-cat.cjs')
  try{
    const source=fs.readFileSync(path.join(__dirname,'heartbeat-cat.js'),'utf8').replace(/'\[\[([\w.-]+)\]\]'/g, (_, id) => JSON.stringify(t(id)))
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
    const {thread,stepId,...safe}=row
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
      linkError='[[agents.codexNotInstalled]]'
      open()
    }
    panel?.webContents.send('agents:state',state())
  }
  const ready=flags()
  const seen=new Set<Provider>()
  let panel:BrowserWindow|null=null
  let online=false
  const issues:Partial<Record<Provider,string>>={}
  const found=flags()
  const intact=flags()
  const verified=flags()
  const probes=new Probes()
  let trust:Review='unknown',busy=false,generation=0
  function inspect(){
    for(const p of providers){
      try{
        if(p==='deepseek'){
          if(!harnessSupported)continue
          const harness=inspectHarness()
          found[p]=harness.found
          ready[p]=harness.ready
          intact[p]=harness.intact
        }else{
          found[p]=detected(p)
          ready[p]=configure(p)
          intact[p]=ready[p]&&complete(p)
        }
        if(!intact[p]){verified[p]=false;seen.delete(p)}
        delete issues[p]
      }catch(err){
        ready[p]=intact[p]=verified[p]=false
        seen.delete(p)
        issues[p]=err instanceof Error&&!(err instanceof SyntaxError)&&!('code' in err)?err.message:'[[agents.checkFileFormatPermissions]]'
      }
    }
  }
  function state(){
    const rows=Array.from(tasks.rows.values()).map(view)
    return {rows,harnessSupported,notifications:getConfig().agentNotifications!==false,apiUrl,cliPath,linkError,ready,issues,online,found,intact,verified,trust,busy,seen:[...seen]}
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
    const snapshot=state()
    const badge=agentBadge(snapshot.rows,row&&view(row))
    const {alert}=badge
    const pet=cat()
    pet?.webContents.send('agents:badge',badge)
    panel?.webContents.send('agents:state',snapshot)
    const notify=alert?.status==='waiting' ? !pet?.isVisible() : snapshot.notifications && alert?.status!=='cancelled'
    if(alert&&notify&&!alert.session.startsWith('demo')&&Notification.isSupported()){
      const title=(names[alert.provider as Provider]||alert.provider)+' · '+alert.session.slice(0,5)
      const body=alert.status==='waiting'?'[[pet.approvalNeeded]]':alert.status==='done'?'[[pet.turnComplete]]':'[[agents.taskFailed]]'
      const note=new Notification({title,body:t(body),silent:true})
      note.on('click',()=>void jump(alert.ref))
      note.show()
    }
  }
  function open(){
    if(panel){panel.show();panel.focus();return}
    const win=new BrowserWindow({title: t('agents.title'),width:468,height:676,minWidth:380,minHeight:440,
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
    void win.loadFile(path.join(app.getAppPath(),'src/renderer/agents/index.html'), { query: { lang: language() } })
  }
  ipcMain.handle('agents:open',(e,ref?:string)=>{
    if(e.senderFrame&&(e.senderFrame===cat()?.webContents.mainFrame||e.senderFrame===panel?.webContents.mainFrame))return jump(ref)
  })
  ipcMain.handle('agents:notifications',(e,enabled)=>{
    if(panel&&e.senderFrame===panel.webContents.mainFrame&&typeof enabled==='boolean'){
      saveConfig({agentNotifications:enabled})
      publish()
    }
  })
  ipcMain.handle('agents:settings',e=>{
    if(panel&&e.senderFrame===panel.webContents.mainFrame)return jump(undefined,true)
  })
  const api=listenAPI(receive,paused,info=>{
    apiUrl=''
    if(info){
      try{atomic(apiFile,JSON.stringify(info));apiUrl=info.url;apiToken=info.token}catch{ /* Show unavailable in the panel. */ }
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
        if(p==='deepseek'&&!harnessSupported)continue
        try{
          if(p==='deepseek'){
            const harness=await configureHarness(enable)
            ready[p]=harness.ready
            intact[p]=harness.intact
          }else{
            ready[p]=configure(p,enable)
            intact[p]=enable&&complete(p)
            verified[p]=false
          }
          if(!enable){
            seen.delete(p)
            for(const [id,t] of tasks.rows)if(t.provider===p)tasks.rows.delete(id)
          }else if(p!=='deepseek'&&intact[p]&&online){
            verified[p]=await probes.check(p)
            if(!verified[p])issues[p]='[[agents.localCheckFailedRetry]]'
          }
        }catch(err){
          issues[p]=err instanceof SyntaxError?'[[agents.invalidFormatOriginalKept]]':
            (err as NodeJS.ErrnoException).code==='EACCES'?'[[agents.noWriteAccessNoElevation]]':
            err instanceof Error&&!('code' in err)?err.message:'[[agents.writeFailedCheckSettings]]'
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
    const session=(p:Provider)=>'demo-'+p
    for(const p of providers)tasks.rows.delete(p+':'+session(p))
    function demo(provider:Provider,action:string,activity?:string){
      const row=tasks.update({provider,session:session(provider),turn:'',action,activity,project:'[[agents.notificationDemo]]'})
      publish(row)
    }
    demo('codex','start','[[agents.analyzingTask]]')
    demoTimers=[
      setTimeout(()=>demo('cursor','start','[[agents.analyzingTask]]'),1300),
      setTimeout(()=>demo('cursor','step','[[agents.editingFiles]]'),2350),
      setTimeout(()=>demo('codex','waiting'),3400),
      setTimeout(()=>demo('codex','step','[[agents.runningCommand]]'),5900),
      setTimeout(()=>demo('cursor','done'),7200),
      setTimeout(()=>demo('codex','failed'),11600),
      setTimeout(()=>demo('deepseek','start','[[agents.analyzingTask]]'),12400),
      setTimeout(()=>demo('deepseek','step','[[agents.usingTool]]'),13700),
      setTimeout(()=>demo('deepseek','done'),14800),
      setTimeout(()=>demo('claude','start','[[agents.analyzingTask]]'),15900),
      setTimeout(()=>demo('claude','cancelled'),17300),
      setTimeout(()=>{
        for(const p of providers)tasks.rows.delete(p+':'+session(p))
        publish()
      },21700)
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
        if(e.provider==='deepseek')verified.deepseek=true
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
    removeEndpoint(apiFile,apiToken)
    server.close(()=>{if(folder)fs.rmSync(folder,{recursive:true,force:true})})
    removeEndpoint(file,token)
  })
  return {open,publish}
}
