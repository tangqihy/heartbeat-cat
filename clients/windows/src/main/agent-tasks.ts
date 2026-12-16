export type Status='running'|'waiting'|'done'|'failed'|'cancelled'|'stale'
export type Signal={provider:string;thread?:string;name?:string;activity?:string;session:string;turn:string;action:string;project:string}
export type Task=Omit<Signal,'action'>&{status:Status;start:number;updated:number}
export const active=(t:Task)=>t.status==='running'||t.status==='waiting'
export class Tasks {
  rows=new Map<string,Task>()
  update(e:Signal,now=Date.now()){
    const {provider,session,turn,action}=e
    const key=provider+':'+session
    const old=this.rows.get(key)
    if(old&&turn&&old.turn&&turn!==old.turn&&action!=='start')return
    if(old&&!active(old)&&old.status!=='stale'&&turn&&turn===old.turn)return
    if(action==='end'&&(!old||!active(old)))return
    const states:Record<string,Status>={start:'running',work:'running',waiting:'waiting',done:'done',
      failed:'failed',cancelled:'cancelled',end:'cancelled'}
    if(!Object.hasOwn(states,action))return
    const status=states[action]
    const fresh=action==='start'&&(!old||!active(old)||!!turn&&old.turn!==turn)
    if(old&&!active(old)&&!fresh&&old.status!=='stale'&&action!=='waiting')return
    const row:Task={provider,session,turn:turn||(!fresh&&old?.turn)||'',
      thread:e.thread||old?.thread,name:e.name||old?.name,activity:e.activity||old?.activity,
      project:e.project.replace(/[\x00-\x1f\u202a-\u202e]/g,'').slice(0,64)||old?.project||'本地项目',
      start:fresh?now:old?.start??now,updated:now,status}
    this.rows.set(key,row)
    if(this.rows.size>128)this.rows.delete(this.rows.keys().next().value!)
    if(!fresh&&old?.status===status&&old.activity===row.activity&&old.name===row.name&&old.project===row.project)return
    return row
  }
  prune(now=Date.now()){
    let changed=false
    for(const [key,t] of this.rows){
      if(active(t)&&now-t.updated>3600000){t.status='stale';t.updated=now;changed=true}
      else if(!active(t)&&now-t.updated>600000){this.rows.delete(key);changed=true}
    }
    return changed
  }
}
