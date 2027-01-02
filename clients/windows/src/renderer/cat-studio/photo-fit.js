// Convert the local detector's eye/nose coordinate frame into a shareable draft.
// Scores select artwork by visible features. This is not breed identification.
function fitPhoto(read,points,mirror=0){
  const f=analyse(read,points,mirror)
  const {tone,white,black,iris,breadth}=f
  const sample=(u,v)=>tone(u,v,.095)
  const medianColor=colors=>[0,1,2].map(i=>median(colors.map(c=>c[i])))
  const crown=[-.84,-.6,-.32,0,.32,.6,.84].map(u=>sample(u,-.47))
  const cheeks=[-1,1].map(s=>medianColor([-.14,.15,.39].map(v=>sample(.85*s,v))))
  const coat=medianColor([...crown,...cheeks])
  const warm=c=>c[0]-c[2]
  const patches=[...crown,...cheeks,...[-.52,0,.52].map(u=>sample(u,.27))]
  const chest=medianColor([-.26,0,.26].flatMap(u=>[1.02,1.27,1.48].map(v=>sample(u,v))))
  const neutral=median(patches.map(c=>Math.max(...c)-Math.min(...c)))<16
  const pale=white>168 && black<112
  const uneven=avg([.33,.57,.86].map(u=>Math.abs(lum(sample(-u,-.43))-lum(sample(u,-.43)))))>37
  const orange=warm(coat)>47 && coat[0]-coat[1]>16
  const mask=f.shape==='silk'||(iris==='blue'&&pale&&lum(chest)>129)
  const stripes=crown.slice(1,-1).filter((c,i)=>lum(c)+21<Math.min(lum(crown[i]),lum(crown[i+2]))).length
  // Seven columns across the forehead, brow, eyes, muzzle and chin.
  // Sample either side of the pupils and nose rather than the features.
  const grid=[-.63,-.34,-.07,.27,.58].map((v,row)=>
    [-.91,-.63,-.32,0,.32,.63,.91].map((u,col)=>{
      const y=row===2?([0,3,6].includes(col) ? .025 : -.19):v
      const x=row===4&&!u ? .195 : u
      return medianColor([-.067,0,.067].map(d=>sample(x+d,y)))
    }))
  const furSamples=grid.flat()
  const dark=furSamples.filter(c=>lum(c)<66).length
  const light=furSamples.filter(c=>lum(c)>164).length
  const ginger=furSamples.filter(c=>warm(c)>34&&c[0]>c[1]+13&&lum(c)>72).length
  const mean=lum(coat)
  const bibLight=lum(chest)
  const tux=dark>15&&(light>=3||bibLight>145||grid[4].filter(c=>lum(c)>150).length>=2)
  const calico=!tux&&light>=6&&dark>=4&&(ginger>=2||uneven)
  const paleFur=mean>167&&dark<=2&&!orange&&ginger<6
  const tabby=stripes>0||(!paleFur&&mean>82&&mean<165&&dark<7&&
    avg(crown.map(c=>Math.abs(lum(c)-mean)))>16)
  // Backlighting can turn black fur copper around the ears. Require
  // light pigment across the inner face before classifying it as orange.
  const shadow=mean<94 && bibLight<65 && white<136
  const solidDark=dark>=17||shadow
  const red=(orange||ginger>=7)&&mean>94
  const stripedMask=iris==='blue'&&bibLight>145&&lum(grid[0][3])<96&&
    Math.min(lum(grid[0][0]),lum(grid[0][6]))>96

  let breed
  if(tux||calico)breed=4
  else if(stripedMask)breed=1
  else if(mask&&dark<16&&!paleFur)breed=2
  else if(paleFur||solidDark)breed=3
  else if(red)breed=0
  else if(tabby)breed=1
  else if(neutral||(!orange&&breadth>1.31&&bibLight<125))breed=3
  else if(breadth>1.32&&bibLight>130)breed=5
  else breed=1

  function color(c){
    const l=lum(c)
    if(l>215)return 8
    if(l>166)return warm(c)>21?7:6
    if(l<53)return 4
    if(warm(c)<16)return l>139?6:5
    if(l<99)return 3
    return l<139?2:1
  }
  const p=FaceCode.initial(breed)
  p.fur=tux||solidDark?4:calico||paleFur?8:breed===0?1:color(coat)
  if(breed===1&&!red&&warm(coat)<22)p.fur=mean>112?6:5
  if(stripedMask)p.fur=6
  if(breed===2)p.fur=3
  p.strength=2
  const hasWhite=tux||calico||paleFur||stripedMask||breed===2||(!solidDark&&bibLight>160)
  p.bib=hasWhite?8:solidDark?4:breed===0?7:p.fur
  p.paw=p.bib
  const base=lum(coat)
  const zones=grid.map((row,j)=>row.map((c,i)=>{
    const l=lum(c),middle=Math.abs(i-3)
    if(tux){
      if(l>117||(j>=3&&middle<2&&l>78))return 1
      return 0
    }
    if(calico){
      if(l<86)return 2
      if(warm(c)>30&&l<202)return 3
      return l>145?0:2
    }
    if(breed===2)return (j>=3&&middle<2)||(middle===0&&j>=1&&l>130)?1:0
    if(paleFur||solidDark)return 0
    if(stripedMask){
      if(j>=3&&middle<2||j===2&&middle===0)return 1
      if(j<2&&middle<2&&l<94)return 2
      if(middle>=2&&warm(c)>52&&l>102)return 3
      return 0
    }
    if(l>Math.max(167,base+39)&&warm(c)<42)return 1
    if(j===4&&middle<2&&l>base+11)return 1
    if(uneven&&l<base*.47&&l<69&&j<4)return 2
    return 0
  }))
  // Keep narrow nose blazes, discard a lone sample from a whisker or eye.
  p.zones=zones.map((row,j)=>row.map((n,i)=>{
    if(!n||i===3&&n===1&&j>=2)return n
    return [row[i-1],row[i+1],zones[j-1]?.[i],zones[j+1]?.[i]].includes(n)?n:0
  }).join('')).join('')
  p.iris={blue:4,gold:6,green:3,olive:2}[iris]
  p.nose={ink:5,rose:1,dust:3}[f.nose]
  p.cheeks=breadth>1.35?3:breadth<1.13?1:2
  if(!mirror){
    const [[lx,ly],[rx,ry],[nx,ny]]=points
    const dx=rx-lx,dy=ry-ly
    const rise=((ny-ly)*dx-(nx-lx)*dy)/(dx*dx+dy*dy)
    p.chin=rise<.42?1:rise>.62?3:2
    p.spread=breadth>1.39?1:breadth<1.12?3:2
  }
  if(tux&&f.nose!=='ink')p.nose=1
  if(solidDark&&!tux)p.nose=5
  if(breed===0&&tabby){p.mark=3;p.paint=2}
  return p
}

function photoImporter(onDraft,report){
  const $=id=>document.getElementById(id)
  const dialog=$('sampleDialog'),sample=$('sample'),crop=$('crop')
  let current,adjusting,points,profile,ticket=0
  function finish(photo,positions,mirror){
    const draft=fitPhoto(photo.read,positions,mirror)
    current={...photo,positions,mirror}
    const [[lx,ly],[rx,ry]]=positions
    const d=Math.hypot(rx-lx,ry-ly)
    const cx=mirror>0?rx:mirror<0?lx:(lx+rx)/2
    const cy=(ly+ry)/2
    const w=crop.width=540,h=crop.height=810
    const k=Math.max(w/(d*3.15),w/photo.src.width,h/photo.src.height)
    const x=clamp(w/2-k*cx,w-k*photo.src.width,0)
    const y=clamp(h*.48-k*cy,h-k*photo.src.height,0)
    crop.getContext('2d').drawImage(photo.src,x,y,k*photo.src.width,k*photo.src.height)
    onDraft(draft,mirror)
  }
  function draw(){
    const {src}=adjusting
    const g=sample.getContext('2d')
    g.drawImage(src,0,0)
    const radius=Math.max(src.width,src.height)/54
    for(const [i,[x,y]] of points.entries()){
      g.beginPath();g.arc(x,y,radius,0,Math.PI*2)
      g.strokeStyle='#302b3d';g.lineWidth=radius*.62;g.stroke()
      g.strokeStyle=i===(profile?1:2)?'#ff9761':'#fffc96';g.lineWidth=radius*.29;g.stroke()
    }
    const done=points.length===(profile?2:3)
    $('match').disabled=!done
    $('instruction').textContent=done?'[[studio.applyOrAdjustPointsAgain]]':profile?
      ['[[studio.clickVisibleEyeOtherSideWill]]','[[studio.nowClickNose]]'][points.length]:
      ['[[studio.clickEyeOnLeftIfOnly]]','[[studio.clickEyeOnRight]]','[[studio.finallyClickNose]]'][points.length]
  }
  function mode(side,initial=[]){
    profile=side;points=initial
    $('front').setAttribute('aria-pressed',!side)
    $('side').setAttribute('aria-pressed',side)
    draw()
  }
  function calibrate(photo){
    adjusting=photo
    sample.width=photo.src.width;sample.height=photo.src.height
    dialog.showModal()
    const {positions=[],mirror}=photo
    mode(!!mirror,mirror?[positions[mirror>0?1:0],positions[2]]:positions.slice())
  }
  $('correct').onclick=()=>calibrate(current)
  $('front').onclick=()=>mode(false)
  $('side').onclick=()=>mode(true)
  $('again').onclick=()=>mode(profile)
  $('cancelSample').onclick=()=>dialog.close()
  dialog.onclose=()=>{adjusting=null;sample.width=0}
  sample.onclick=e=>{
    const r=sample.getBoundingClientRect()
    const x=(e.clientX-r.left)*sample.width/r.width,y=(e.clientY-r.top)*sample.height/r.height
    if(!$('match').disabled)points=[]
    if(points.length===1){
      const min=Math.min(sample.width,sample.height)*.045
      if(profile?Math.abs(x-points[0][0])<min:x-points[0][0]<min){
        $('instruction').textContent=profile?'[[studio.markNoseFartherFromEyes]]':'[[studio.markOtherEyeOnRight]]'
        return
      }
    }
    points.push([x,y]);draw()
  }
  $('match').onclick=()=>{
    if(profile){
      const [[x,y],[nx,ny]]=points
      const mirror=x>nx?1:-1,d=Math.abs(x-nx)
      finish(adjusting,[[nx-d,y],[nx+d,y],[nx,ny]],mirror)
    }else finish(adjusting,points,0)
    dialog.close()
  }
  async function load(file){
    if(!file||document.querySelector('dialog[open]'))return
    const id=++ticket
    const im=new Image()
    im.src=URL.createObjectURL(file)
    report('[[studio.matchingOnDevice]]')
    try{
      await im.decode()
      if(id!==ticket)return
      const src=document.createElement('canvas')
      const k=704/Math.max(im.naturalWidth,im.naturalHeight)
      src.width=Math.round(im.naturalWidth*k);src.height=Math.round(im.naturalHeight*k)
      src.getContext('2d').drawImage(im,0,0,src.width,src.height)
      const read=sampleImage(src),loc=locate(src,read)
      if(loc.auto)finish({src,read},loc.points,0)
      else{
        report('[[studio.eyesNotFoundMarkFaceManually]]')
        calibrate({src,read})
      }
    }catch(error){
      if(id===ticket)report('[[studio.invalidPhoto]]')
      console.error(error)
    }finally{URL.revokeObjectURL(im.src)}
  }
  $('photo').onchange=e=>{
    const file=e.target.files[0]
    e.target.value=''
    return load(file)
  }
  $('upload').onclick=$('replace').onclick=()=>$('photo').click()
  document.ondragover=e=>{
    e.preventDefault()
    if(e.dataTransfer.types.includes('Files')&&!document.querySelector('dialog[open]'))document.body.classList.add('dragging')
  }
  document.ondragleave=e=>{if(!e.relatedTarget)document.body.classList.remove('dragging')}
  document.ondrop=e=>{
    e.preventDefault();document.body.classList.remove('dragging')
    return load(e.dataTransfer.files[0])
  }
  document.onpaste=e=>{if(e.clipboardData.files.length)void load(e.clipboardData.files[0])}
  return ()=>{ticket++;current=null;crop.width=0}
}
