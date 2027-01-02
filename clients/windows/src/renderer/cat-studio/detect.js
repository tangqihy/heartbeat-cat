// Integer-window Haar detector. Each level is evaluated at 24 px and
// converted back to source coordinates before merging overlapping votes.
function findFace(source) {
  const votes = []
  const c=document.createElement('canvas'), ctx=c.getContext('2d',{willReadFrequently:true})
  for(let scale=24/Math.min(source.width,source.height);scale*Math.max(source.width,source.height)<328;scale*=1.105){
    const w=c.width=Math.round(source.width*scale),h=c.height=Math.round(source.height*scale),stride=w+1
    ctx.imageSmoothingQuality='high'
    ctx.drawImage(source,0,0,w,h)
    const pixels=ctx.getImageData(0,0,w,h).data
    const grey=new Uint8Array(w*h), hist=new Uint32Array(256)
    for(let i=0;i<grey.length;i++){
      grey[i]=(pixels[4*i]*77+pixels[4*i+1]*150+pixels[4*i+2]*29)>>8
      hist[grey[i]]++
    }
    for(let i=1;i<256;i++)hist[i]+=hist[i-1]
    const sum=new Float64Array(stride*(h+1)), square=new Float64Array(sum.length)
    for(let y=0;y<h;y++){
      let s=0,q=0
      for(let x=0;x<w;x++){
        const p=(y+1)*stride+x+1,v=hist[grey[y*w+x]]*255/grey.length
        sum[p]=sum[p-stride]+(s+=v)
        square[p]=square[p-stride]+(q+=v*v)
      }
    }
    const box=(a,i,dx,dy)=>a[i]+a[i+dx+dy]-a[i+dx]-a[i+dy]
    for(let y=0;y<=h-24;y++) next:for(let x=0;x<=w-24;x++){
      const p=x+y*stride
      const mean=box(sum,p+stride+1,22,22*stride)
      const norm=Math.sqrt(Math.max(0,484*box(square,p+stride+1,22,22*stride)-mean*mean))
      if(norm<484*6)continue
      for(let i=0;i<catCascade.length;i++){
        const stage=catCascade[i],trees=stage[1]
        let score=0
        for(let j=0;j<trees.length;j++){
          const t=trees[j],r=t[3]
          let v=0
          for(let k=0;k<r.length;k+=5)
            v+=box(sum,p+r[k]+r[k+1]*stride,r[k+2],r[k+3]*stride)*r[k+4]
          score+=v<t[0]*norm?t[1]:t[2]
        }
        if(score<stage[0])continue next
      }
      votes.push([(x+12)/scale,(y+12)/scale,24/scale])
    }
  }
  let best=[]
  for(const [x,y,w] of votes){
    const near=votes.filter(([a,b,s])=>Math.hypot(x-a,y-b)<.16*w && Math.abs(w-s)<.32*w)
    if(near.length>best.length)best=near
  }
  if(!best.length)return null
  const [x,y,w]=[0,1,2].map(i=>best.reduce((n,p)=>n+p[i],0)/best.length)
  return {x,y,w,votes:best.length}
}
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(x,hi))
const lum=([r,g,b])=>.26*r+.59*g+.15*b
const avg=values=>values.reduce((s,v)=>s+v,0)/values.length
function median(values) {
  values.sort((a,b)=>a-b)
  return values[values.length>>1]
}
function sampleImage(canvas){
  const {width:w,height:h}=canvas,buffer=canvas.getContext('2d').getImageData(0,0,w,h).data
  return (x,y,r=0)=>{
    const channels=[[],[],[]]
    for(const [dx,dy] of [[0,0],[1,0],[-1,0],[0,1],[0,-1],[-.7,.7],[.7,.7],[-.7,-.7],[.7,-.7]]){
      const i=4*(clamp(Math.round(y+dy*r),0,h-1)*w+clamp(Math.round(x+dx*r),0,w-1))
      for(let k=0;k<3;k++)channels[k].push(buffer[i+k])
      if(r===0)break
    }
    return channels.map(median)
  }
}

// Find a dark pupil and chromatic iris in each half of an upright Haar box.
// Retain the estimated pose when the eye contrast is low.
function locate(src,read){
  const face=findFace(src)
  const sure=face && face.votes>=3 && face.w>=.28*Math.min(src.width,src.height)
  const {x,y,w}=sure?face:{x:src.width*.5,y:src.height*.46,w:.63*Math.min(src.width,src.height)}
  const points=[]
  if(sure)for(const side of [-1,1]){
    let best=-Infinity,eye
    for(let u=-9;u<=9;u++)for(let v=-10;v<=10;v++){
      const a=x+w*(side*.218+u*.01),b=y+w*(-.058+v*.01)
      let color=0,light=0
      const pupil=lum(read(a,b,.013*w))
      for(let angle=0;angle<8;angle++){
        const t=angle*Math.PI/4
        const rgb=read(a+w*.046*Math.cos(t),b+w*.036*Math.sin(t),w*.008)
        color+=Math.max(...rgb)-Math.min(...rgb)
        light+=lum(rgb)
      }
      const score=.15*color+.07*light-pupil*.65-1.17*u*u-.44*v*v
      if(score>best){best=score;eye=[a,b]}
    }
    let sx=0,sy=0,total=0
    for(let i=-8;i<=8;i++)for(let j=-7;j<=7;j++){
      const x0=eye[0]+w*.012*i,y0=eye[1]+w*.012*j
      const [r,g,b]=read(x0,y0)
      const weight=Math.max(0,Math.max(b-r-8,Math.min(r-b,g-b)*1.55-16))**1.65*Math.exp(-(i*i+j*j)/52)
      sx+=x0*weight;sy+=y0*weight;total+=weight
    }
    if(total>900)eye=[.22*eye[0]+.78*sx/total,.15*eye[1]+.85*sy/total]
    // Blue irises often sit above the dark lash line in a tilted face.
    let blue=0,bx=0,by=0
    for(let i=-7;i<=7;i++)for(let j=-11;j<=9;j++){
      const px=x+w*(side*.218+i*.01),py=y+w*(j*.01-.058)
      const [r,g,b]=read(px,py)
      if(r>127||b-r<32||b-g<11||b<63)continue
      const weight=(b-r)**2
      bx+=px*weight;by+=py*weight;blue+=weight
    }
    if(blue>39000)eye=[bx/blue,by/blue]
    points.push(eye)
  }
  else points.push([x-w*.21,y-.06*w],[x+w*.21,y-.06*w])
  const [[lx,ly],[rx,ry]]=points
  const cx=(lx+rx)/2,cy=(ly+ry)/2
  let nose=[cx-(ry-ly)*.5,cy+(rx-lx)*.5],best=-Infinity
  if(sure)for(let u=-8;u<=8;u++)for(let v=-12;v<=9;v++){
    const a=cx-(ry-ly)*.5+u*w*.01,b=cy+(rx-lx)*.5+v*w*.01
    const rgb=read(a,b,.021*w),light=lum(rgb)
    const margin=avg([-1,1].map(sign=>lum(read(a+sign*.065*w,b,.03*w))))
    const warmth=Math.max(0,rgb[0]-Math.max(rgb[1],rgb[2]))
    const score=.65*(margin-light)+1.45*warmth-1.05*u*u-.23*v*v
    if(score>best){best=score;nose=[a,b]}
  }
  return {face,points:[...points,nose],auto:!!sure}
}

// Normalised coordinates: eye centres at (-.5,0),(.5,0), nose at (0,.52).
function analyse(read,points,mirror=0){
  const [[lx,ly],[rx,ry],[nx,ny]]=points
  const dx=rx-lx,dy=ry-ly,cx=(lx+rx)/2,cy=(ly+ry)/2
  const d=Math.max(1,Math.hypot(dx,dy))
  const rise=clamp(((ny-cy)*dx-(nx-cx)*dy)/(d*d),.24,.78)
  const yaw=clamp(((nx-cx)*dx+(ny-cy)*dy)/(d*d),-.25,.25)
  function uv(u,v){
    if(mirror) u=Math.abs(u)*mirror
    const a=u+yaw*clamp(v/.52,0,1)
    const b=v<0?v:v*rise/.52
    return [cx+a*dx-b*dy,cy+a*dy+b*dx]
  }
  const pick=(x,y,r=.047)=>read(...uv(x,y),d*r)
  function iris(){
    const candidates=[]
    for(let side of [-1,1])for(let y=-4;y<=4;y++)for(let x=-6;x<=6;x++){
      const rgb=pick(.5*side+x*.024,y*.025,.012)
      const [r,g,b]=rgb
      const weight=Math.max(...rgb)-Math.min(...rgb)
      if(lum(rgb)>32&&lum(rgb)<225)candidates.push({weight,rgb})
    }
    const top=candidates.sort((a,b)=>b.weight-a.weight).slice(0,30)
    if(!top.length)return 'olive'
    const [r,g,b]=[0,1,2].map(i=>avg(top.map(c=>c.rgb[i])))
    return b>r+10?'blue':g>=r+3?'green':r>g+21?'gold':'olive'
  }
  // Probe for the strongest fur / background transition along six cheek rays.
  function cheek(side,v){
    let edge=1.24,max=0
    for(let u=.96;u<1.64;u+=.04){
      const a=pick((u-.055)*side,v),b=pick((u+.055)*side,v)
      const contrast=Math.hypot(...a.map((n,i)=>n-b[i]))-180*Math.abs(u-1.24)
      if(contrast>max){edge=u;max=contrast}
    }
    return edge
  }
  const sides=[-1,1].map(s=>median([-.18,.03,.23].map(v=>cheek(s,v))))
  const breadth=avg(sides)
  const colors=[]
  for(let y=-8;y<=7;y++)for(let x=-11;x<=11;x++){
    if(Math.abs(y)<2&&Math.abs(Math.abs(x)-5)<3)continue
    colors.push(pick(x*.094,y*.09))
  }
  const lights=colors.map(lum).sort((a,b)=>a-b)
  const white=lights[Math.floor(lights.length*.94)]
  const black=lights[Math.floor(lights.length*.06)]
  // Compensate mild room colour casts using the brightest nearly neutral fur.
  const whites=colors.filter(p=>lum(p)>=white-8&&Math.max(...p)-Math.min(...p)<58)
  const cast=[0,1,2].map(i=>white>149&&whites.length?avg(whites.map(c=>c[i]-lum(c))):0)
  const tone=(u,v,r)=>pick(u,v,r).map((a,i)=>clamp(a-cast[i]*.82,0,255))
  const nose=read(nx,ny,d*.058)
  const bib=lum(tone(0,1.34,.17))
  const ears=[-1,1].map(s=>lum(tone(s*.96,-.74,.11)))
  const chin=lum(tone(0,.75,.12))
  const pale=white>157&&black<110
  const mask=pale&&lum(tone(0,-.22))>150&&ears.every(t=>t<122)&&bib>130
  const shape=mask?'silk':breadth>1.305?'round':'classic'
  return {tone,white,black,bib,chin,ears,iris:iris(),sides,breadth,shape,uv,
    nose:lum(nose)<82 && nose[0]-nose[1]<22?'ink':nose[0]-nose[1]>48?'rose':'dust'}
}