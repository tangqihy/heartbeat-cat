// Sprite space is in whole pixels with the origin on the ground under the cat.
const Journey = (() => {
  const clamp = n => Math.min(1,Math.max(0,n))
  const mix = (a,b,t) => a+(b-a)*t
  const ease = t => t*t*(3-2*t)
  const arc = t => Math.sin(Math.PI*clamp(t))
  function route(home,w,h) {
    const unit = home.size/64
    const dir = home.x>w/2 ? -1 : 1
    const edge = dir===1 ? w : 0
    const corner = {x:edge-dir*43*unit,y:h-6*unit}
    // Descend near the home edge before traversing the bottom of this display.
    const drop = Math.max(0,corner.y-home.y)
    const run = Math.abs(corner.x-home.x)
    const distance = run+drop
    const split = Math.min(.65,drop/Math.max(1,distance))
    function at(progress) {
      const p = clamp(progress)
      const vertical = split ? clamp(p/split) : 1
      const lateral = clamp((p-split)/(1-split))
      return {
        x:mix(home.x,corner.x,lateral)+dir*unit*(6*arc(vertical)),
        y:mix(home.y,corner.y,vertical),
      }
    }
    return {dir,unit,corner,at,distance}
  }
  const times = {leave:850,arrive:3730,reveal:5580,pickup:6920,return:9750,end:11700}
  function sample(route,ms) {
    const t = (start,end) => clamp((ms-start)/(end-start))
    const out = t(times.leave+620,times.arrive)
    const back = t(times.pickup+600,times.return-600)
    const home = ms>=times.return
    const walking = out>0 && out<1 || back>0 && back<1
    const reverse = ms>=times.pickup
    const dir = reverse ? -route.dir : route.dir
    const travel = reverse ? back : out
    // Short acceleration ramps keep cadence steady through the middle of the run.
    const ramp = .14
    const distance = (travel<ramp ? travel**2/(2*ramp) :
      travel>1-ramp ? 1-ramp-(1-travel)**2/(2*ramp) : travel-ramp/2)/(1-ramp)
    const progress = reverse ? 1-distance : distance
    const here = route.at(progress)
    const windup = arc(t(3840,4260)) + arc(t(4680,5130))
    const miss = arc(t(4210,4650)), hit = arc(t(5080,5610))
    const bounce = arc(t(5540,5920))
    const reach = Math.max(miss,hit)
    const anticipation = ms < times.leave
    const flash = t(times.reveal,times.reveal+810)
    const catchUp = t(6230,6870)
    // The head leads the chest on departure. At the corner both pass
    // through the same front pose before reversing direction.
    const turnTime = Math.min(ms-times.leave, times.return-ms, Math.abs(ms-times.pickup))
    const look = turnTime<90 ? 0 : turnTime<350 ? 1 : 2
    const turn = turnTime<205 ? 0 : turnTime<470 ? 1 : 2
    // Land the leading paw under the head, then bring the hips around it.
    const pivot = ease(clamp((turnTime-350)/250))
    const offset = turn===2 ? -11*(1-pivot) : turn===1 ? -2*tSpan(205,470) : 0
    const headShift = look===0 ? 2*tSpan(0,90) :
      look===1 ? -6+9*tSpan(90,350) : turn===1 ? -13+6*tSpan(350,470) : 0
    const width = turn===0 ? 1-.08*tSpan(90,205) :
      turn===1 ? .82+.22*tSpan(205,470) : .81+.19*tSpan(470,630)
    function tSpan(a,b) { return ease(clamp((turnTime-a)/(b-a))) }
    const weight = arc((turnTime-40)/310)
    const mouth = [0,13,32][look]+headShift+offset
    const stride = walking ? ease(clamp(Math.min(travel,1-travel)/.09)) : 0
    const cycles = Math.max(1,Math.min(reverse?8:11,Math.round(route.distance/route.unit/27)))
    const stepLength = Math.min(7.5,route.distance/route.unit/cycles/4)
    const phase = Math.PI*2*distance*cycles
    return {
      ms,dir,turn,look,width,stepLength,offset,headShift,weight,mouth,stride,home,walking,anticipation,reverse,phase,windup,reach,flash,catchUp,
      x:here.x+route.unit*dir*(reach*9-windup*3-bounce*4),
      y:here.y-route.unit*(bounce*5+hit*4),
      carrying: reverse && !home, delivered:t(times.return,times.end),
      sniff:arc(t(6410,6920)), tilt:Math.sin(ms/135),
    }
  }
  return {route,sample,times}
})()
if (typeof module !== 'undefined') module.exports = Journey
