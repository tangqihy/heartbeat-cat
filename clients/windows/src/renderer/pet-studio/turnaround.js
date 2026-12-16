// Registration in the 1536 x 1024 model sheets. A pivot is the ground projection
// of the chest. All six poses share the same 46-unit standing height.
const Turnaround = (() => {
  const maps = {
    golden: [
      {bounds:[47,352],pivot:210,top:300,floor:732,chin:[[74,462],[104,504],[166,537],[268,537],[322,508],[346,466]],
        eyes:[[148,416,204,451],[242,416,296,451]],ears:[163,267,366],feet:[158,254],split:207,tail:0},
      {bounds:[353,823],pivot:641,top:295,floor:732,chin:[[551,410],[584,486],[638,520],[746,535],[818,493]],tail:431},
      {bounds:[824,1512],pivot:1186,top:298,floor:732,chin:[[1250,419],[1318,485],[1388,521],[1442,524],[1502,478]],
        legs:[[1009,1099,1070],[1280,1381,1342]],knee:659,tail:981}
    ],
    bobtail: [
      {bounds:[81,350],pivot:219,top:289,floor:766,chin:[[91,454],[123,502],[180,530],[263,530],[316,500],[342,463]],
        eyes:[[144,416,201,454],[243,416,298,454]],ears:[165,264,367],feet:[177,266],split:222,tail:0},
      {bounds:[410,824],pivot:639,top:288,floor:766,chin:[[577,415],[600,480],[662,522],[753,531],[818,491]],tail:483},
      {bounds:[930,1510],pivot:1160,top:288,floor:766,chin:[[1242,441],[1326,486],[1392,524],[1455,507],[1500,470]],
        legs:[[948,1048,1005],[1250,1358,1311]],knee:674,tail:1000}
    ]
  }
  const snap = x => Math.round(x*2)/2
  function surface(w,h) {
    const canvas=document.createElement('canvas')
    canvas.width=w;canvas.height=h
    return canvas
  }
  // Remove only paper connected to the edges, preserving light toes and bibs.
  function read(image,b) {
    const [l,r]=b.bounds, w=r-l,h=b.floor-b.top+6
    const sheet=surface(w,h), ctx=sheet.getContext('2d')
    ctx.drawImage(image,-l,3-b.top)
    const data=ctx.getImageData(0,0,w,h), p=data.data
    const queue=new Int32Array(w*h)
    let n=0
    function visit(i) {
      const k=i*4
      if(p[k+3] && (p[k]>242 && p[k+1]>230 && p[k+2]>202 || i/w>h-31 && p[k]>194 && p[k+1]>153)) {
        p[k+3]=0; queue[n++]=i
      }
    }
    for(let x=0;x<w;x++){visit(x);visit(w*(h-1)+x)}
    for(let y=0;y<h;y++){visit(y*w);visit(y*w+w-1)}
    for(let j=0;j<n;j++){
      const i=queue[j]
      visit(i-w);visit(i+w);visit(i-1);visit(i+1)
    }
    // Discard slivers of neighbouring views and disconnected paper flecks.
    const seen=new Uint8Array(w*h)
    n=0
    function mark(i) {
      if(!seen[i]&&p[4*i+3]) {seen[i]=1;queue[n++]=i}
    }
    mark(Math.floor(h*.61)*w+b.pivot-l)
    for(let j=0;j<n;j++){
      const i=queue[j]
      mark(i-w);mark(i+w)
      if(i%w)mark(i-1)
      if(i%w!==w-1)mark(i+1)
    }
    for(let i=0;i<seen.length;i++)if(!seen[i])p[4*i+3]=0
    ctx.putImageData(data,0,0)
    return sheet
  }
  function rig(image,b,index,gold) {
    const sheet=read(image,b)
    const scale=46/(b.floor-b.top)
    const x=v=>snap((v-b.pivot)*scale), y=v=>snap((v-b.floor)*scale)
    // Rasterise once at double logical resolution. Masks overlap at joints.
    function part(mask,closed=false,opposite=false,collar=false) {
      const bitmap=surface(216,104),c=bitmap.getContext('2d')
      c.setTransform(2*scale,0,0,2*scale,112-2*scale*b.pivot,98-2*scale*b.floor)
      c.beginPath()
      mask.forEach(([u,v])=>c.lineTo(u,v))
      c.closePath(); c.clip()
      c.drawImage(sheet,b.bounds[0],b.top-3)
      if(closed) for(const [l,t,r,d] of b.eyes) {
        c.fillStyle=gold?'#dca465':l<220?'#c77c3e':'#997054'
        c.fillRect(l,t,r-l,d-t)
        c.strokeStyle='#352022';c.lineWidth=10
        c.beginPath(); c.moveTo(l,t+10); c.quadraticCurveTo((l+r)/2,d+4,r,t+11); c.stroke()
      }
      c.resetTransform()
      const pixels=c.getImageData(0,0,216,104),p=pixels.data
      for(let i=3;i<p.length;i+=4)p[i]=p[i]<105?0:255
      // Extend real chest fur behind the chin. The sheet has no hidden neck
      // pixels, so borrow the first covered rows in each column, once per rig.
      if(collar) {
        for(let col=0;col<216;col++) {
          const u=(col-112)/(2*scale)+b.pivot
          if(u<b.chin[0][0]+18 || u>b.chin.at(-1)[0]-18)continue
          let row=0
          while(row<104 && !p[(row*216+col)*4+3])row++
          if(row>=98)continue
          const depth=Math.min(8,Math.floor((u-b.chin[0][0]-12)*scale*2),
            Math.floor((b.chin.at(-1)[0]-u-12)*scale*2))
          for(let i=1;i<=depth;i++) {
            const src=((row+4+Math.floor(i/3))*216+col)*4
            p.copyWithin(((row-i)*216+col)*4,src,src+4)
          }
        }
      }
      // The near cheek is grey on the tabby's other side. Keep its dark
      // stripes, eyes and white whiskers when facing screen left.
      if(opposite) for(let i=0;i<p.length;i+=4) {
        const u=(i/4%216-112)/(2*scale)+b.pivot
        const v=(Math.floor(i/864)-98)/(2*scale)+b.floor
        if(v<370||v>504||u>(index===1?708:1410)||p[i]-p[i+1]<40)continue
        const light=p[i+1]
        p[i]=light+29;p[i+1]=light+6;p[i+2]=light-9
      }
      c.putImageData(pixels,0,0)
      return (ctx,dx=0,dy=0)=>ctx.drawImage(bitmap,-56+snap(dx),-49+snap(dy),108,52)
    }
    const [l,r]=b.bounds, f=b.floor+3
    const [a,z,e]=b.ears||[l,r,0]
    const cap=[[l,0],[a,0],[a,e],[l,e]]
    const left=part(cap), right=part([[z,0],[r,0],[r,e],[z,e]])
    const face=[[l,e-15],[a,e-15],[a,0],[z,0],[z,e-15],[r,e-15],...b.chin.slice().reverse()]
    // Limit cheek masks to the head, even where the back reaches behind it.
    if(index) face.splice(0,face.length-b.chin.length,[b.chin[0][0],0],[r,0])
    const open=part(face), shut=b.eyes?part(face,true):open
    const opposite=!gold&&index?part(face,false,true):open
    const head=(ctx,dx,dy,pose)=>{
      if(!index) {
        left(ctx,dx,dy+pose.ears[0]*.5)
        right(ctx,dx,dy+pose.ears[1]*.5)
      }
      ;(pose.closed?shut:pose.dir<0?opposite:open)(ctx,dx,dy)
    }
    const base=b.chin[0][1]+(index?-12:14)
    const bottom=index===2?b.knee+7:index===1?f:f-54
    const tail=index===2&&gold?part([[l,535],[1013,535],[1013,f],[l,f]]):null
    // The tip of the muzzle belongs only to the face. Keeping it in the
    // backing layer leaves a second nose when the cat rocks back to pounce.
    const seam=index ? b.chin.slice(0,-1) : b.chin
    const edge=index ? [seam.at(-1)[0],seam.at(-1)[1]+8] : [r,base]
    const torso=part([[tail?962:l,base],[b.chin[0][0]+5,base],
      ...seam.map(([u,v])=>[u,v-(index?27:12)]),edge,[r,bottom],[tail?989:l,bottom]],false,false,!index)
    const body=(ctx,dx,dy,wag=0)=>{
      if(tail){
        ctx.save()
        ctx.translate(-20,-17+dy)
        ctx.rotate(wag*.12)
        ctx.translate(20,17)
        tail(ctx)
        ctx.restore()
      }
      torso(ctx,dx,dy)
    }
    // The exposed shoulder is visible for a few frames as the head leads.
    // Take the connecting wedge from the profile so its stripes meet
    // the leading cheek before the hips finish rotating.
    const shoulder=index===2 ? part([[b.chin[0][0]-108,455],
      [b.chin[0][0]+8,410],...b.chin.slice(0,-1),[b.chin[2][0],555],
      [b.chin[0][0]-76,535]]) : null
    const paws=b.feet?.map((u,j)=>part([[j?b.split:89,567],[j?331:b.split,567],
      [j?303:b.split,f],[j?b.split:109,f]]))
    const legs=b.legs?.map(([lo,hi,toe],j)=>{
      const k=b.knee
      const tip=gold?(j?1385:1111):(j?1363:1049)
      const ankle=f-39
      const leg=part([[lo,k-46],[hi,k-46],[hi,ankle+10],[lo,ankle+10]])
      const foot=part([[lo,ankle-7],[tip,ankle-7],[tip,f],[lo,f]])
      return {foot,leg,ankle:y(ankle),px:x(toe),py:y(k-36),rear:!j}
    })
    return {body,shoulder,head,paws,legs,footX:b.feet?.map(x)}
  }
  async function load(breed) {
    const image=new Image()
    image.src='../bongo-cat/sprites/'+breed+'-views.png'
    await image.decode()
    const gold=breed==='golden'
    const views=maps[breed].map((b,i)=>rig(image,b,i,gold))
    function standing(ctx,pose,neck,hat,pins) {
      const v=views[0]
      // Anchor the chest at the feet and rotate the entire head assembly
      // (ears, face, glasses and hat) about the neck, above the scarf.
      const pivot=gold ? -21 : -23
      const lean=pose.lean??pose.shoulder
      const sway=(pose.sway||0)+lean*.82
      const lift=pose.chest||0
      const follow=pose.follow??pose.x
      ctx.save()
      ctx.transform(1,0,sway/pivot,1+lift/pivot,0,0)
      v.body(ctx,0,0)
      neck?.()
      ctx.restore()
      ctx.save()
      ctx.translate(follow+(pose.sway||0),pivot+pose.y)
      ctx.rotate(pose.roll||0)
      ctx.translate(0,-pivot)
      v.head(ctx,0,0,pose)
      hat?.()
      ctx.restore()
      v.paws.forEach((paw,j)=>{
        const press=(pose.pressure??pose.feet)[j],px=v.footX[j]
        ctx.save()
        const shift=pins?pins[j]-32-px:0
        // Lock the toe to the cushion. Only the elbow follows the chest.
        ctx.translate(px+shift,press)
        ctx.transform(1,0,shift/16+sway/pivot,1,0,0)
        ctx.scale(1+Math.max(0,press)*.035,1+press/19)
        ctx.translate(-px,0)
        paw(ctx)
        ctx.restore()
      })
    }
    function runner(ctx,s,scarf) {
      const {turn,look,weight=0,offset=0}=s
      ctx.translate(snap(offset),0)
      const body=views[turn],face=views[look]
      const stride=s.walking ? (s.stride??1) : 0
      const rise=-stride*Math.sin(s.phase)**2*1.25
      const lean=s.windup*2+s.sniff*3
      const dx=s.reach*3-s.windup*2
      const dy=rise*.6+lean+s.reach*2+weight
      const pose={ears:[0,0],closed:false,dir:s.dir}
      if(!turn&&!look) {
        // Outer canvas faces down the path; the frontal markings must not flip.
        ctx.save();ctx.scale(s.dir,1)
        standing(ctx,{...pose,x:s.dir*(s.headShift||0),y:weight,shoulder:s.dir*weight,feet:[0,0]},scarf?()=>band(ctx,0,-18):null)
        ctx.restore()
        return
      }
      function legs(far) {
        for(const {foot,leg,ankle,px,py,rear} of body.legs||[]) {
          const a=s.phase+(rear?Math.PI*.78:0)+(far?Math.PI:0)
          // Carry the paw forward in an arc. On the ground it moves back
          // linearly in sprite space to counter the camera displacement.
          const cycle=(a/(2*Math.PI))%1
          const swing=cycle<.5
          const sweep=swing ? -Math.cos(cycle*Math.PI*2) : 3-4*cycle
          const lift=swing ? stride*Math.sin(cycle*Math.PI*2)**2 : 0
          const reach=!rear&&!far?s.reach:0
          ctx.save()
          if(far)ctx.filter=(ctx.filter==='none'?'':ctx.filter+' ')+'brightness(0.74)'
          const step=sweep*stride*(s.stepLength??5)+reach*11+(far?2:0)
          const up=lift*3.5+reach*4
          ctx.save()
          ctx.translate(px+step*.16,py+rise-(far?1:0))
          ctx.transform(1,0,step*.84/(ankle-py),1-(up+rise)/(ankle-py),0,0)
          ctx.translate(-px,-py)
          leg(ctx)
          ctx.restore()
          foot(ctx,step,-up-(far?1:0))
          ctx.restore()
        }
      }
      ctx.save()
      ctx.scale(s.width??1,1)
      legs(true)
      ctx.save()
      if(turn===1&&look===2){
        ctx.beginPath();ctx.rect(-56,gold?-32:-28,112,36);ctx.clip()
      }
      if(!turn&&look){
        ctx.beginPath();ctx.rect(-56,gold?-26:-24,112,36);ctx.clip()
      }
      body.body(ctx,0,rise,stride*Math.sin(s.phase-.65)*.8+(1-stride)*Math.sin(s.ms/390||0)*.45)
      ctx.restore()
      if(!turn) body.paws.forEach((p,j)=>p(ctx,j?weight:0,j?-weight*2:0))
      if(turn===1&&look===2)face.shoulder(ctx,(s.headShift??-13)/(s.width??1),0)
      legs(false)
      ctx.restore()
      const shift=s.headShift??(look===turn?0:look===1?-4:-13)
      if(scarf)band(ctx,[0,4,16][turn],-19+rise)
      face.head(ctx,dx+shift,dy,pose)
    }
    return {standing,runner}
  }
  function band(ctx,x,y) {
    ctx.fillStyle='#502830'; ctx.fillRect(x-12,y-3,24,5)
    ctx.fillStyle='#c95648'; ctx.fillRect(x-11,y-2,22,3)
    ctx.fillStyle='#ffb473';ctx.fillRect(x-9,y-2,16,1)
  }
  function anchors(model) {
    const base=PetEngine.preset(model.breed)
    const inset=model.breed==='golden'?5:4
    return [32-inset+(model.left-base.left)*.5,32+inset+(model.right-base.right)*.5]
  }
  function paint(ctx,character,model,pose,outfit) {
      const [left,right]=anchors(model)
      PetEngine.cushion(ctx,{...model,left,right},pose.feet)
      outfit?.(ctx,'back',pose.lean??pose.shoulder,pose.chest||0)
      ctx.save()
      ctx.translate(32,model.floor+2)
      const layer=(name,x,y)=>{
        ctx.save()
        ctx.translate(-32,-54)
        ctx.filter='none'
        outfit?.(ctx,name,x,y)
        ctx.restore()
      }
      ctx.filter=outfit?.coat || 'none'
      character.standing(ctx,pose,()=>layer('neck',0,31),()=>layer('head',0,-3),[left,right])
      ctx.restore()
      if(pose.heart!==null) {
        ctx.fillStyle='#f47683'
        const y=12-pose.heart
        ctx.fillRect(53,y,3,3); ctx.fillRect(57,y,3,3)
        ctx.fillRect(54,y+2,5,2); ctx.fillRect(55,y+4,3,1); ctx.fillRect(56,y+5,1,1)
      }

  }
  // Only customised Studio palettes require a readback. Preserve ink and bib.
  function tint(ctx,m) {
    const base=PetEngine.preset(m.breed)
    if(m.coat===base.coat && m.eyes===base.eyes)return
    const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16))
    const coat=rgb(m.coat),reference=rgb(base.coat),eyes=rgb(m.eyes)
    const img=ctx.getImageData(0,0,ctx.canvas.width,ctx.canvas.height)
    const p=img.data
    for(let i=0;i<p.length;i+=4){
      const r=p[i],g=p[i+1],b=p[i+2]
      if(!p[i+3])continue
      const row=Math.floor(i/4/img.width)/img.height
      const iris=row>.28&&row<.49&&g>64&&g>b&&r<g+17
      if(iris && m.eyes!==base.eyes)p.set(eyes,i)
      else if(!iris&&r>76&&r-b>40&&g<195&&g>b)
        for(let j=0;j<3;j++)p[i+j]+=(coat[j]-reference[j])*Math.min(1,(r-76)/90)
    }
    ctx.putImageData(img,0,0)
  }
  return {load,paint,tint,anchors}
})()
