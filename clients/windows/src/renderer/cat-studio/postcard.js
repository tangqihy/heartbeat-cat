// The postcard uses the current stage's own keyboard, paws and head.
// Export only a settled awake pose, regardless of the active preview.
async function postcard(p,breedName){
  const code=FaceCode.encode(p)
  const canvas=document.createElement('canvas')
  canvas.width=768;canvas.height=688
  const g=canvas.getContext('2d')
  g.imageSmoothingEnabled=false
  const $=id=>document.getElementById(id)
  async function stamp(svg,x,y,w,h){
    svg.setAttribute('width',w)
    svg.setAttribute('height',h)
    const im=new Image()
    const blob=new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'})
    im.src=URL.createObjectURL(blob)
    try{await im.decode();g.drawImage(im,x,y)}
    finally{URL.revokeObjectURL(im.src)}
  }
  function block(x,y,w,h,color){
    g.fillStyle=color
    g.fillRect(x,y,w,h)
  }
  const ink='#302b3d'
  block(0,0,768,688,ink)
  block(8,8,752,672,'#ffefcf')
  block(16,16,736,496,ink)
  const back=$('back').cloneNode(true)
  const theme=getComputedStyle($('scene'))
  for(const node of back.querySelectorAll('[fill^="var"]')){
    node.setAttribute('fill',theme.getPropertyValue(node.getAttribute('fill').slice(4,-1)))
  }
  await stamp(back,24,24,720,480)
  const stage=$('pixelCat').cloneNode(true)
  const breed=FaceCode.breeds[p.breed]
  const awake=stage.querySelector('image.'+breed+'-body.pixel-awake')
  const art=await FaceRig.render(p)
  if(art.awake.startsWith('data:'))awake.setAttribute('href',art.awake)
  else{
    const {im,w}=await FaceRig.source(breed)
    const c=document.createElement('canvas')
    c.width=c.height=w
    c.getContext('2d').drawImage(im,0,0)
    awake.setAttribute('href',c.toDataURL())
  }
  for(const image of stage.querySelectorAll('image'))if(image!==awake)image.remove()
  for(const node of stage.querySelectorAll('.pixel-key-light,.pixel-scarf,.pixel-goal-stars,#pixelBlink,#pixelBlush,#pixelDoze,#pixelPatch,#pixelPlant'))node.remove()
  if(!portraitCats[breed])stage.querySelector('#portraitGlints').remove()
  const css=getComputedStyle($('pixelCat'))
  const paw=stage.querySelector('.pixel-paw-shape')
  paw.setAttribute('fill',css.getPropertyValue('--paw-fur').trim())
  paw.setAttribute('stroke','#2d241f')
  stage.querySelector('.pixel-paw-toes').setAttribute('fill',css.getPropertyValue('--paw-shade').trim())
  stage.style.imageRendering='pixelated'
  await stamp(stage,160,40,448,448)
  g.fillStyle=ink
  g.font='bold 28px "Microsoft YaHei","PingFang SC",sans-serif'
  g.fillText(catI18n.t('app.name')+'    /    '+catI18n.t(breedName),40,563)
  g.fillStyle='#8c604a'
  g.font='22px "Microsoft YaHei","PingFang SC",sans-serif'
  g.textAlign='right'
  g.fillText(catI18n.t('studio.importInStudio'),727,562)
  block(36,586,696,74,'#ecdbb8')
  g.fillStyle=ink
  g.textAlign='center'
  g.font='bold '+(code.length>24?28:48)+'px Consolas,Menlo,monospace'
  g.fillText(code,384,code.length>24?632:638,660)
  return canvas.toDataURL()
}
