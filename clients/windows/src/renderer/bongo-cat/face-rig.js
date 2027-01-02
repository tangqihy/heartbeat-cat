// A design changes the source images used by the official puppet. Scarf
// occlusion, blink windows, rest poses, paw motion and equipment stay native.
const FaceRig = (() => {
  const {breeds,initial,encode}=FaceCode
  const coats=['','#e5a665','#b5734b','#855a46','#49383b','#747484','#bbb4ad','#f5e4c6','#fff8ea','#ce9990','#907d95']
  const eyes=['','#c7dc8e','#97bc5c','#6dae92','#83bfde','#9488b8','#e1b954','#de8737','#99654a']
  const noses=['','#fa9a90','#c26b5b','#a4766f','#684047','#30232f']
  const inner=['','#ffb398','#ec8a89','#c8907e','#98706a','#6d524e']
  // Landmarks are measured on the original 64-unit artwork, before the
  // portrait rig moves the image into the scene.
  const landmarks=[
    [25.4,38.7,27.1,32.1,32.3,[33.1,33.1]],
    [24.4,37.9,27.3,33.9,31.3,[32,34.5]],
    [25.6,38.4,28.6,34.1,32,[31.4,32.6]],
    [25.6,39.4,27.7,32.6,32.4,[31.5,32.4]],
    [24.9,39.3,26.9,32.9,31.8,[31.1,33.1]],
    [25.8,38.7,29.3,34.1,32,[31.4,32.5]]
  ]
  // Inner-ear triangles vary with the breed. Anchor to the source so
  // changing ear height carries the lining and the outer fur together.
  // [tip x, tip y, low corner x, low corner y, inner corner x, inner y]
  const linings=[
    [11.8,9.3,15.3,20.6,20.2,17.8],
    [14.8,8.2,17.5,19.9,23.2,16.7],
    [12,10.5,15.7,21.4,19.7,18.1],
    [12.7,9.5,14.6,20,21.8,17.5],
    [11,8.2,15.1,20.8,20.8,16.6],
    [13.5,9.6,15.2,20.9,21.4,18.8]
  ]
  function lining(index,u,v){
    const [x,y,b,h,m,n]=linings[index]
    const k=Math.min(u,64-u)
    const left=x+(b-x)*(v-y)/(h-y)
    const right=v<n?x+(m-x)*(v-y)/(n-y):m+(b-m)*(v-n)/(h-n)
    return sat((k-left+.5)*1.4)*sat((right-k+.5)*1.4)
  }
  // Each iris sits inside the eyelid with its own hue. The outer edge
  // slopes up towards the ear. Test in source coordinates after warping.
  function irisPixel(index,dx,dy,r,g,b,l){
    if(Math.abs(dx)>2.97 || dy>1.98 || dy< -2.32 || l<47 || l>214)return false
    if(dy>2.2-Math.max(0,dx)*.54 || dy< -2.5+Math.max(0,-dx)*.59)return false
    switch(index){
      case 0: case 1: case 4:return r-g<33 && g-b>14
      case 2:return b-r>22
      case 3:return r-b>54
      case 5:return g-b>36 && r-g<72
    }
  }
  const masks=[
    [],
    ['   ##   ','  ####  ','  ####  ',' ###### ','  ####  ','   ##   '],
    [' ##  ## ','########','########',' ###### ','  ####  ','   ##   '],
    ['  #  #  ',' ##  ## ',' ##  ## ','  ####  ','   ##   ','   ##   '],
    ['    ##    ','   ###    ','   ####   ','    ###   ','    ###   ','   ####   ','  #####   ','  ######  ',' #######  ','  ######  ','   ####   '],
    ['  ###    ',' ######  ','######## ','#########',' ########','  ###### ','  #####  ','   ##    '],
    ['##   ##',' ## ## ','  ###  ','  ###  ','   #   '],
    [' ##  ## ',' ##  ## ','   ##   ','  ####  ',' ###### ','  ####  ']
  ]
  const rgb=h=>h?[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)):null
  const sat=v=>Math.min(1,Math.max(0,v))
  const fall=(x,a,b)=>sat((b-Math.abs(x))/(b-a))
  const hex=v=>'#'+v.map(x=>Math.round(Math.min(255,Math.max(x,0))).toString(16).padStart(2,'0')).join('')
  // Use the template's tonal structure. Near-black strokes and reflected
  // highlights are reserved for line work, even on pale custom coats.
  const data=new Map()
  function source(name){
    if(!data.has(name))data.set(name,(async()=>{
      const im=new Image()
      im.src=spriteURL(name)
      await im.decode()
      const c=document.createElement('canvas')
      const w=c.width=c.height=im.naturalWidth
      const g=c.getContext('2d')
      g.drawImage(im,0,0)
      return {im,w,buffer:g.getImageData(0,0,w,w).data}
    })())
    // Only hold the most recent two breeds' decoded source buffers.
    if(data.size>4)data.delete(data.keys().next().value)
    return data.get(name)
  }
  // Project discrete coat regions into the 64-unit puppet grid. The
  // dominant colour wins near boundaries, keeping edges pixel-sharp.
  function coatRegions(zones,mid,eyeY){
    const cells=new Uint8Array(64*64)
    for(let y=0;y<64;y++)for(let x=0;x<64;x++){
      const gx=sat((x+.5-mid)/30+.5)*6
      const gy=sat((y+.5-eyeY+12.5)/22)*4
      const u=Math.floor(gx),v=Math.floor(gy)
      const counts=[0,0,0,0]
      for(let j=v;j<=Math.min(4,v+1);j++)for(let i=u;i<=Math.min(6,u+1);i++){
        counts[zones[j*7+i]]+=(1-Math.abs(i-gx))*(1-Math.abs(j-gy))
      }
      cells[y*64+x]=counts.indexOf(Math.max(...counts))
    }
    return cells
  }
  function art(src,p,closed){
    const index=p.breed
    const [left,right,ey,ny,mid,rest]=landmarks[index]
    const cx=closed&&index<2?rest[0]:mid
    const cy=closed&&index<2?rest[1]:ny
    const {im,w,buffer}=src
    const isBase=encode({...p,paw:0})===encode(initial(index))
    if(isBase)return im.src
    const c=document.createElement('canvas')
    // Eight samples per virtual cell preserve the fine fur edges on the
    // large portrait sources. Native 256px outlines stay at full precision.
    const side=c.width=c.height=Math.min(512,w),scale=side/64
    const g=c.getContext('2d'),out=g.createImageData(side,side),dst=out.data
    const pigments=[coats[p.fur],coats[p.bib],inner[p.ears],noses[p.nose],eyes[p.iris],eyes[p.other||p.iris],coats[p.paint||(index===4?3:8)]].map(rgb)
    const strength=[.36,.57,.79,.96][p.strength]
    const regions=p.zones&&coatRegions(p.zones,cx,ey)
    const tones=[pigments[0],rgb(coats[8]),rgb(coats[4]),rgb(coats[1])]
    const stamp=masks[p.mark]
    const baseLight=[152,110,156,104,143,99][index]
    for(let j=0;j<side;j++){
      const y=(j+.5)/scale
      const face=fall(y-29,6,16)
      const bibMix=sat((y-40)/6)
      for(let i=0;i<side;i++){
        const x=(i+.5)/scale,a=Math.abs(x-32)
        const ex=x<32?left:right
        const eyeArea=fall(x-ex,4.4,7.1)*fall(y-ey,3.6,6.3)
        const earArea=fall(a-16.7,4.8,10)*sat((22-y)/7)
        // Inverse local deformation anchored to the temples and collar.
        // Keep the bottom keyboard, nose line and hat socket stationary.
        const cheek=(p.cheeks-2)*.84*face*sat((a-9)/10)
        let u=x-Math.sign(x-32)*cheek
        // Maine tufts already reach the top pixel. Raise their base
        // while keeping the tip on the canvas.
        const lift=index===5&&p.height>2 ? .2+.8*sat(y/10):1
        let v=y+(p.height-2)*.98*earArea*lift
        if(eyeArea>0){
          u-=eyeArea*((p.spread-2)*Math.sign(x-32)*.45+(x-ex)*(p.size-2)*.073)
          v-=eyeArea*(y-ey)*(p.size-2)*.081
        }
        v-=fall(x-cx,3,8)*fall(y-cy-2,2,5)*(p.chin-2)*.48
        if(v<0||v>=64||u<0||u>=64)continue
        const offset=(Math.floor(v*w/64)*w+Math.floor(u*w/64))*4
        const alpha=buffer[offset+3]
        if(!alpha)continue
        const r=buffer[offset],green=buffer[offset+1],b=buffer[offset+2]
        const l=.26*r+.6*green+.14*b
        const line=sat((l-32)/33)*sat((254-l)/19)
        const whisker=y>30&&y<40&&a>5&&l>184&&Math.max(r,b,green)-Math.min(r,b,green)<65
        const inEye=Math.abs(u-ex)<3.65&&Math.abs(v-ey)<2.8
        const nose=v>cy-1.12&&v<cy+1.18&&Math.abs(u-cx)<1.85-(v-cy)*.78
        const inEar=p.ears&&v<22&&a>9?lining(index,u,v):0
        let slot=-1,weight=0,anchor=baseLight
        if(!closed&&inEye&&irisPixel(index,(u-ex)*Math.sign(ex-32),v-ey,r,green,b,l)){
          slot=x<32?4:5
          weight=sat((l-43)/36)*.93
          anchor=139
        }else if(nose&&l<183){
          slot=3;weight=sat((l-19)/22)*.94;anchor=index===3?46:112
        }else if(inEar){
          slot=2;anchor=[185,168,162,103,193,173][index]
          weight=sat((l-30)/27)*inEar*(index===3 ? .68 : .83)
        }else if(!whisker){
          const tuft=[0,1,0,-1,1,0,-1,0][Math.floor(v)%8]
          const chest=p.bib&&v>40&&a<Math.round(14-(v-42)*.32)+tuft
          slot=chest?1:0
          if(chest)anchor=[195,184,199,119,218,161][index]
          weight=line*strength*(chest?bibMix:1)
          // Keep existing cream areas, tinted highlights and tiger stripes.
          if(!chest&&l>192)weight*=.5
        }
        if(p.mark&&!nose&&!inEye&&l>47){
          const off=p.mirror?1:-1
          const markX=p.mark===5?32+off*14:p.mark===7?32+off*15:32
          const markY=p.mark===5?34:p.mark===7?21:p.mark===4?22:18
          const mx=Math.floor((p.mirror?markX-x:x-markX)+stamp[0].length/2)
          const my=Math.floor(y-markY+stamp.length/2)
          if(stamp[my]?.[mx]==='#'&&!whisker){
            slot=6;weight=.85*sat((l-41)/42);anchor=.49*l+.51*baseLight
          }
        }
        let target=pigments[slot]
        const start=(j*side+i)*4
        if(regions&&(slot===0||slot===1)&&!inEar){
          const zone=regions[Math.floor(v)*64+Math.floor(u)]
          const onHead=v<41
          const ear=lining(index,u,v)
          const reserved=(!closed&&inEye&&l<64)||nose||l<36
          target=slot===1?pigments[1]:tones[onHead?zone:0]
          if(!reserved&&target){
            const dark=target[0]<100
            const bright=target[0]>225
            const depth=index===1||index===5 ? .52 : .35
            const amount=[.43,.69,.91,.99][p.strength]
            weight=amount*sat((l-32)/24)*(1-ear*.92)
            anchor=baseLight
            if(slot===1)anchor=[195,184,199,119,218,161][index]
            if(bright)anchor+=25
            if(dark)anchor+=8
            const luminance=(l-anchor)*(dark ? .24 : depth)
            for(let k=0;k<3;k++){
              const value=buffer[offset+k]
              dst[start+k]=value+(target[k]+luminance-value)*weight+(p.shade-3)*9*line
            }
            dst[start+3]=alpha
            continue
          }
        }
        const brightness=(p.shade-3)*9*line
        for(let k=0;k<3;k++){
          const value=buffer[offset+k]
          const mapped=target?target[k]+(l-anchor)*.66:value
          dst[start+k]=value+(mapped-value)*weight+brightness
        }
        dst[start+3]=alpha
      }
    }
    g.putImageData(out,0,0)
    return c.toDataURL()
  }
  const pending=new Map()
  function render(p){
    const code=encode(p)
    if(!pending.has(code)){
      const breed=breeds[p.breed],snapshot={...p}
      const op=Promise.all([source(breed),source(breed+'-rest')]).then(([a,b])=>{
        const paw=coats[snapshot.paw]
        return {awake:art(a,snapshot,false),asleep:art(b,snapshot,true),paw,
          shadow:paw?hex(rgb(paw).map(v=>v*.69)):null}
      })
      pending.set(code,op)
      if(pending.size>4)pending.delete(pending.keys().next().value)
    }
    return pending.get(code)
  }
  let active='',generation=0,ready
  const restore=new Map()
  function reset(){
    generation++
    for(const [node,url] of restore)node.setAttribute('href',url)
    restore.clear()
    const stage=document.getElementById('pixelCat')
    stage.style.removeProperty('--paw-fur')
    stage.style.removeProperty('--paw-shade')
    active=''
  }
  function mount(code,showBreed){
    const face=FaceCode.decode(code)
    const next=encode(face)
    if(active===next)return ready
    const id=++generation
    const breed=breeds[face.breed]
    active=next
    ready=render(face).then(async art=>{
      if(id!==generation)return
      for(const [node,url] of restore)node.setAttribute('href',url)
      restore.clear()
      showBreed(breed)
      const stage=document.getElementById('pixelCat')
      const targets=[]
      for(const image of stage.querySelectorAll('image')){
        const url=image.getAttribute('href')
        const asleep=url===spriteURL(breed+'-rest')
        if(!asleep&&url!==spriteURL(breed))continue
        const value=asleep?art.asleep:art.awake
        if(value===url)continue
        restore.set(image,url)
        image.setAttribute('href',value)
        targets.push(image)
      }
      for(const [prop,color] of [['--paw-fur',art.paw],['--paw-shade',art.shadow]]){
        if(color)stage.style.setProperty(prop,color)
        else stage.style.removeProperty(prop)
      }
      await Promise.all(targets.map(image=>image.decode().catch(()=>{})))
      if(id===generation)return art
    })
    return ready
  }
  function spriteURL(name){
    return typeof studioSprites!=='undefined'?studioSprites[name]:'../bongo-cat/sprites/'+name+'.png'
  }
  return {coats,eyes,noses,inner,source,render,mount,reset,spriteURL,get active(){return active}}
})()
