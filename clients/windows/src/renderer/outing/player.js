const stage = document.querySelector('canvas')
const c = stage.getContext('2d')
const ink = '#362532', cream = '#ffe6bf', gleam = '#fff7cc'
const round = Math.round
function box(x,y,w,h,color) {
  c.fillStyle = color
  c.fillRect(round(x),round(y),w,h)
}
function oval(x,y,rx,ry,color) {
  rx=round(rx); ry=round(ry)
  for(let i=-ry;i<=ry;i++) {
    const span=round(rx*Math.sqrt(1-(i/(ry+.3))**2))
    box(x-span,y+i,2*span+1,1,color)
  }
}
function bead(x,y,r,color) { oval(x,y,r,r,color) }
function star(x,y,r,color) {
  box(x-r,y,2*r+1,1,color);box(x,y-r,1,2*r+1,color)
  if(r>2)box(x-1,y-1,3,3,color)
  box(x,y,1,1,gleam)
}
function heart(x,y) {
  box(x-2,y,2,2,'#ff8091');box(x+1,y,2,2,'#ff8091')
  box(x-1,y+1,3,2,'#ff8091');box(x,y+3,1,1,'#ff8091')
}
const giftNode = document.getElementById('gift')
const note = document.getElementById('note')
let character
function prize(s,home,x,y,scale=1) {
  const unit=home.size/64
  const w=unit*22*scale, h=unit*18*scale
  const left=Math.max(1,Math.min(innerWidth-w-1,s.x+s.dir*x*unit-w/2))
  const top=Math.min(innerHeight-h-1,s.y+y*unit-h/2)
  giftNode.hidden=false
  giftNode.style.width=w+'px'
  giftNode.style.height=h+'px'
  giftNode.style.transform='translate('+round(left)+'px,'+round(top)+'px)'
  giftNode.style.opacity=String(Math.min(1,(1-s.delivered)*5))
  if(s.home) {
    note.hidden=false
    note.style.opacity=giftNode.style.opacity
    const tx=Math.max(3,Math.min(innerWidth-note.offsetWidth-3,home.x-note.offsetWidth/2))
    note.style.transform='translate('+round(tx)+'px,'+round(Math.max(4,home.y-58*unit-33))+'px)'
  }
}
function frame(s,home,route) {
  const mouth = character(s)
  c.setTransform(1,0,0,1,0,0)
  c.clearRect(0,0,272,224)
  const u=route.unit
  stage.style.transform='translate('+round(s.x-68*u)+'px,'+round(s.y-90*u)+'px)'
  c.scale(2,2);c.translate(68,90);c.scale(s.dir,1)
  if(s.anticipation) {
    const y=-55-round(s.tilt*2)
    box(18,y-6,4,9,ink);box(19,y-5,2,7,'#ffcc65');box(18,y+4,4,4,ink);box(19,y+5,2,2,'#ffcc65')
    star(25,y+1,2,'#ffb255')
  } else if(s.home) {
    const t=s.delivered
    c.globalAlpha=Math.min(1,(1-t)*5)
    const slide=Math.min(1,t*6)
    const gx=round(22*slide), gy=round(-22+17*slide)-round(9*Math.abs(Math.sin(t*17))*Math.max(0,1-t*3))
    prize(s,home,gx,gy,1.1)
    heart(0,-56-round(t*10))
    if(t<.45){star(gx-10,gy-7,2,'#fbc95d');star(gx+7,gy-10,2,gleam)}
    c.globalAlpha=1
  } else {
    if(s.walking && s.phase>1) {
      for(let i=0;i<3;i++) {
        const p=(s.phase/6+i/3)%1
        bead(-16-p*16,-2-p*7,p>.6?1:2,'#eedbb5ab')
      }
    }
    if(s.carrying) prize(s,home,mouth.x,mouth.y,.9)
    if(!s.walking && s.ms>=Journey.times.arrive && s.flash===0) {
      star(35-round(s.reach*2),-6+round(2*s.tilt),3,'#ffd979')
      if(s.ms>4500&&s.ms<4900){box(25,-40,2,5,'#87c8dd');box(29,-38,2,3,'#87c8dd')}
    }
    if(s.flash>0 && !s.reverse) {
      const gx=round(29*(1-s.catchUp)+mouth.x*s.catchUp)
      const gy=round(-7-33*Math.sin(Math.PI*s.flash)+(mouth.y+7)*s.catchUp)
      if(s.flash<1)for(let i=0;i<10;i++){
        const angle=i*Math.PI*.2, r=7+s.flash*20
        const x=round(28+r*Math.cos(angle)), y=round(-12+r*.58*Math.sin(angle)-s.flash*10)
        if(s.flash<.36)bead(x,y,round(4-9*s.flash),gleam)
        else star(x,y,s.flash<.7?2:1,i%2?'#ffb952':'#fff7bd')
      }
      prize(s,home,gx,gy,1.1)
    }
  }
}
if (window.trip) window.trip.start(async home => {
  try {
    character=await wardrobeTraveller(home)
    // The same local SVG generator is used by the wardrobe; names remain plain text.
    giftNode.innerHTML=outfitIcon(home.gift)
    note.textContent=catI18n.t(home.preview?'[[outing.outingPreview]]':'[[outing.addedWardrobe]]')+' · '+catI18n.t(catI18n.item(home.gift))
  } catch {
    window.trip.phase('end')
    return
  }
  const route=Journey.route(home,innerWidth,innerHeight)
  stage.width=272;stage.height=224
  stage.style.width = 136 * route.unit + 'px'
  stage.style.height = 112 * route.unit + 'px'
  const start=performance.now()
  let prior=-1, visibleMs=0, presented=false
  function play(now) {
    const ms=now-start
    if(ms>=Journey.times.end)return window.trip.phase('end')
    const pose=Journey.sample(route,ms)
    if(!pose.home && prior<Journey.times.leave && ms>=Journey.times.leave) window.trip.phase('leave')
    if(pose.home && prior<Journey.times.return) window.trip.phase('return')
    frame(pose,home,route)
    // A timestamp jump after a stall must not acknowledge an unseen gift.
    // Count only rendered intervals before the label fades out.
    if(!presented && prior>=Journey.times.return && pose.delivered<=.8) {
      visibleMs+=Math.min(100,ms-prior)
      if(visibleMs>=500) {
        presented=true
        window.trip.phase('presented')
      }
    }
    prior=ms
    requestAnimationFrame(play)
  }
  requestAnimationFrame(play)
})
