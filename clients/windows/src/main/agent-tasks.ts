export type Status='running'|'waiting'|'done'|'failed'|'cancelled'|'stale'
export type Signal={provider:string;pendingApproval?:boolean;stepId?:string;thread?:string;name?:string;activity?:string;session:string;turn:string;action:string;project:string}
export type Task=Omit<Signal,'action'>&{status:Status;steps:number;start:number;updated:number}
export const active=(t:Task)=>t.status==='running'||t.status==='waiting'

type BadgeTask=Task&{ref?:string}
const alertable=(t:Task)=>t.status==='waiting'||t.status==='done'||t.status==='failed'||t.status==='cancelled'
const alertKey=(t:Task)=>[t.provider,t.session,t.status].join(':')

// Every publish can invalidate older alerts, even when there is no new alert
// (work resumed, provider disabled, or inactive tasks expired).
export function agentBadge(rows:BadgeTask[],changed?:BadgeTask){
  const current=rows.filter(active)
  const waiting=current.filter(t=>t.status==='waiting')
  const single=current.length===1?{provider:current[0].provider,steps:current[0].steps}:undefined
  const alert=changed&&alertable(changed)&&!(changed.status==='cancelled'&&waiting.length)?{
    key:alertKey(changed),provider:changed.provider,session:changed.session,
    status:changed.status,ref:changed.ref,name:changed.name?.slice(0,10)
  }:undefined
  const motion=changed?.status==='running'?(changed.steps?'work':'start'):undefined
  return {motion,single,count:current.length,waiting:waiting.length,
    waitingRef:waiting.length===1?waiting[0].ref:undefined,
    valid:rows.filter(alertable).map(alertKey),alert}
}

export class Tasks {
  rows=new Map<string,Task>()
  update(e:Signal,now=Date.now()){
    const {provider,session,turn,action}=e
    const key=provider+':'+session
    const old=this.rows.get(key)
    if(old&&turn&&old.turn&&turn!==old.turn&&action!=='start')return
    if(old&&!active(old)&&old.status!=='stale'&&turn&&turn===old.turn)return
    if(action==='end'&&(!old||!active(old)))return
    const states:Record<string,Status>={start:'running',work:'running',step:'running',retry:'running',waiting:'waiting',done:'done',
      failed:'failed',cancelled:'cancelled',end:'cancelled'}
    if(!Object.hasOwn(states,action))return
    const status=e.pendingApproval&&states[action]==='running'?'waiting':states[action]
    const fresh=action==='start'&&(!old||!active(old)||!!turn&&old.turn!==turn)
    if(old&&!active(old)&&!fresh&&old.status!=='stale'&&action!=='waiting')return
    if(action==='step'&&e.stepId&&old?.stepId===e.stepId)return
    const steps=(fresh?0:old?.steps??0)+(action==='step'?1:0)
    const row:Task={provider,session,steps,stepId:e.stepId??(fresh?undefined:old?.stepId),turn:turn||(!fresh&&old?.turn)||'',
      thread:e.thread||old?.thread,name:e.name||old?.name,activity:e.activity||(fresh?undefined:old?.activity),
      project:e.project.replace(/[\x00-\x1f\u202a-\u202e]/g,'').slice(0,64)||old?.project||'[[agents.localProject]]',
      start:fresh?now:old?.start??now,updated:now,status}
    this.rows.set(key,row)
    if(this.rows.size>128){
      // A long-running session can predate all of the completed history.
      const finished=Array.from(this.rows).find(([,task])=>!active(task))
      this.rows.delete(finished?.[0]??this.rows.keys().next().value!)
    }
    if(!fresh&&old?.status===status&&old.steps===steps&&old.activity===row.activity&&old.name===row.name&&old.project===row.project)return
    if(e.pendingApproval&&old?.status==='waiting'&&status==='waiting')return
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
