// The Studio camera tracks the character. Distance comes from a fixed display
// so identical samples are exported irrespective of editor window size.
const Clips = (() => {
  const path=Journey.route({x:172,y:760,size:192},1440,820)
  const lengths={turn:720,walk:550,catch:3190,trip:Journey.times.end}
  function sample(mode,time,direction) {
    const ms=mode==='turn'?Journey.times.leave+time:
      mode==='walk'?2000:mode==='catch'?Journey.times.arrive+time:time
    const s=Journey.sample(path,ms)
    if(mode==='walk') { s.phase=time/lengths.walk*Math.PI*2; s.stepLength=5.5 }
    s.dir*=direction
    return s
  }
  function paint(ctx,rig,s,gift) {
    ctx.save()
    ctx.translate(56,55)
    ctx.scale(s.dir,1)
    ctx.save()
    rig.runner(ctx,s,false)
    ctx.restore()
    if (s.flash>0) {
      const slide=Math.min(1,s.delivered*6)
      const x=s.home?22*slide:29*(1-s.catchUp)+s.mouth*s.catchUp
      const y=s.home?-22+17*slide:-7-33*Math.sin(Math.PI*s.flash)-15*s.catchUp
      ctx.globalAlpha=Math.min(1,(1-s.delivered)*5)
      ctx.translate(Math.round(x),Math.round(y))
      ctx.scale(s.dir,1)
      ctx.drawImage(gift,-11,-7,22,14)
    } else if (s.ms>=Journey.times.arrive || s.anticipation) {
      ctx.fillStyle='#ee9933'
      const x=s.anticipation?19:35,y=s.anticipation?-49:-7
      ctx.fillRect(x-3,y,7,1);ctx.fillRect(x,y-3,1,7)
    }
    ctx.restore()
  }
  return {lengths,sample,paint}
})()
