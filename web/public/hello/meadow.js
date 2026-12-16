// Whole-pixel landscape. Seeded detail keeps the view stable between resizes.
function meadow(canvas) {
  const c = canvas.getContext('2d')
  const w = canvas.width = 480, h = canvas.height = 240
  let seed = 3905
  const rand = n => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296*n|0
  function rect(x,y,a,b,color) { c.fillStyle=color; c.fillRect(Math.floor(x),Math.floor(y),a,b) }
  function oval(x,y,a,b,color) {
    for(let i=-b;i<=b;i++) {
      const dx = Math.round(Math.sqrt(1-i*i/b/b)*a)
      rect(x-dx,y+i,dx*2+1,1,color)
    }
  }
  const sky = c.createLinearGradient(0,0,0,178)
  sky.addColorStop(0,'#8cd5f4'); sky.addColorStop(.66,'#d7f3f5'); sky.addColorStop(1,'#fff4cf')
  rect(0,0,w,h,sky)
  function cloud(x,y,s) {
    const parts = [[0,0,27,3],[19,-3,14,6],[11,-9,10,10],[-1,-6,10,7],[-14,-2,7,4]]
    for (const [offset,color] of [[3,'#dfedf2'],[0,'#fffdf0']]) {
      for(const [a,b,u,v] of parts) oval(x+a*s,y+(b+offset)*s,Math.round(u*s),Math.max(1,Math.round(v*s)),color)
      rect(x-38*s,y+offset*s,Math.round(80*s),Math.ceil(s),color)
    }
  }
  cloud(-9,94,1.5);cloud(170,39,.56);cloud(260,78,1.1);cloud(433,70,2.2);cloud(354,29,.48);cloud(193,137,.75);cloud(20,151,1.5)
  for(const [y,color,scale] of [[158,'#a2d4d4',15],[171,'#79b9b7',11],[181,'#599c95',7]]){
    let drift=0
    for(let x=0;x<w;x++){
      drift=drift*.89+(rand(3)-1)*.73
      const z=y+scale*Math.sin(x/40+y)+Math.cos(x/15)*5+drift
      rect(x,z,1,57,color)
      if(scale===7 && rand(4)===0) rect(x,z-rand(4),1,5,color)
    }
  }
  rect(0,187,w,53,'#72c4c5')
  for(let i=0;i<260;i++) rect(rand(w),187+rand(28),rand(13)+1,1,['#a9e3d7','#d1f3dd','#63b6bd'][rand(3)])
  function pine(x,y,s){
    rect(x-1,y-s,2,s,'#3e7364')
    for(let j=0;j<3;j++)for(let i=0;i<s*.56;i++){
      const d=Math.floor(i*.44)
      rect(x-d,y-s+i+j*s*.18,2*d+1,1,['#397e6f','#39836b','#2f7261'][j])
      rect(x-d,y-s+i+j*s*.18,d,1,'#529c72')
    }
  }
  for(let i=0;i<60;i++) pine(i<30?rand(70)-10:425+rand(65),198,rand(32)+13)
  const bank=x=>202+10*Math.sin(x/72-1)+5*Math.sin(x/30)
  for(let x=0;x<w;x++){
    const y=bank(x)+rand(3)
    rect(x,y,1,64,'#a9cf61'); rect(x,y+6+rand(6),1,50,'#77b75f')
    rect(x,y+14+rand(6),1,47,'#539957')
    if(rand(2))rect(x,y-rand(4),1,5,'#92bf56')
  }
  for(let i=0;i<2050;i++){
    const x=rand(w),y=bank(x)+rand(42)
    rect(x,y,1+rand(4),1,['#448756','#c8d85c','#9ccc5b','#66ad52'][rand(4)])
    if(rand(13)===0){
      const f=['#fff4d3','#f89e72','#ffcf48','#fefae5'][rand(4)]
      rect(x,y,1,6,'#3b8559');rect(x-1,y,3,1,f);rect(x,y-1,1,3,f);rect(x,y,1,1,'#f99c49')
    }
  }
  // Branches framing the two upper corners.
  for(const [x,y,r] of [[0,8,22],[0,30,13],[23,1,15],[479,24,25],[454,6,22],[425,-3,15],[477,50,10]]){
    for(let i=0;i<50;i++){
      const u=x+rand(2*r)-r,v=y+rand(2*r)-r
      if((u-x)**2+(v-y)**2>r*r)continue
      const a=3+rand(7)
      oval(u,v,a,a,'#33816a'); oval(u-1,v-3,a,a-1,'#56a567'); oval(u-2,v-5,a-1,a-3,'#8ac75c')
      rect(u-2,v-6,3,2,'#bed865')
    }
  }
}
meadow(document.querySelector('#meadow'))
