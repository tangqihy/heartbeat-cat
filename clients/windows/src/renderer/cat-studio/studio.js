const studio = (()=>{
  const $=id=>document.getElementById(id)
  const {encode,decode,initial,breeds}=FaceCode
  const names=['[[cat.golden]]','[[cat.bobtail]]','[[cat.ragdoll]]','[[cat.british]]','[[studio.luna]]','[[cat.maine]]']
  const tints=['[[studio.originalColor]]','[[studio.honey]]','[[studio.chestnut]]','[[studio.cocoa]]','[[studio.ebony]]','[[studio.slate]]','[[studio.mist]]','[[studio.milkTea]]','[[studio.ivory]]','[[studio.apricot]]','[[studio.taro]]']
  const eyeNames=['[[studio.originalColor]]','[[studio.sprout]]','[[studio.moss]]','[[studio.teal]]','[[studio.lake]]','[[studio.lilac]]','[[studio.amber]]','[[studio.tangerine]]','[[studio.caramel]]']
  const tones=['[[studio.originalColor]]','[[studio.cherry]]','[[studio.brick]]','[[studio.rose]]','[[studio.brown]]','[[studio.ink]]']
  const earNames=['[[studio.originalColor]]','[[studio.peach]]','[[studio.pink]]','[[studio.cinnamon]]','[[studio.tan]]','[[studio.smoke]]']
  const marks=['[[studio.none]]','[[studio.diamond]]','[[studio.heart]]','[[studio.tabby]]','[[studio.blaze]]','[[studio.spots]]','[[studio.peaks]]','[[studio.paw]]']
  const edit=new URL(location.href).searchParams.get('edit')
  const embedded=!!edit&&parent!==window
  const back=[],forward=[]
  let face=embedded?decode(edit):initial(2)
  let tab='coat',compared=false,pending,pose='idle',draft
  const baseline=()=>draft||initial(face.breed)
  const editing=()=>document.body.classList.remove('starting')
  if(embedded&&new URL(location.href).searchParams.has('resume'))editing()
  $('skip').onclick=()=>{editing();show()}
  const tell=s=>{$('status').textContent=s}
  function show(){
    const next=compared?baseline():face
    pending=setPixelAppearance('studio',encode(next))
    $('label').textContent=names[face.breed]+'　·　'+(compared?'[[studio.comparing]]':encode(face)===encode(baseline())?(draft?'[[studio.photoDraft]]':'[[studio.original]]'):'[[studio.myDesign]]')
    $('undo').disabled=!back.length
    $('redo').disabled=!forward.length
    $('reset').disabled=encode(face)===encode(baseline())
    for(const [i,b] of [...$('models').children].entries())b.setAttribute('aria-pressed',i===face.breed)
  }
  function change(next,message='[[studio.saveCodeKeepEditingLaterOnly]]'){
    if(encode(next)===encode(face))return
    back.push(face)
    if(back.length>60)back.shift()
    forward.length=0
    face=next
    show();paint();tell(message)
  }
  function step(from,to){
    if(!from.length)return
    to.push(face);face=from.pop();paint();show()
  }
  function make(tag,cls,text){
    const node=document.createElement(tag)
    if(cls)node.className=cls
    if(text)node.textContent=text
    return node
  }
  for(const [i,name] of names.entries()){
    const button=make('button'),img=new Image()
    img.src=FaceRig.spriteURL(breeds[i])
    img.alt=''
    button.append(img,make('span','',name))
    button.onclick=()=>change({...face,breed:i},'[[studio.newBaseSameColorsFeatures]]')
    $('models').append(button)
  }
  const examples=['MY1-0KE1G-26J61-WGY9','MY1-5BG30-1MAS2-4GDH','MY1-8V0A6-1MK81-WG3C',
    'MY1-EK01M-22JD1-MGRH','MY1-G3022-8PJMN-WG4G','MY1-MBEH0-18VG1-WGPD']
  $('example').onclick=()=>change(decode(examples[face.breed]),'[[studio.exampleAppliedUndoGoBack]]')
  function group(title,desc){
    const box=make('div'),head=make('div','title',title)
    head.append(make('span','',desc))
    box.append(head);$('fields').append(box)
    return box
  }
  function swatches(key,title,colors,labels){
    const row=make('div','chips')
    for(const [i,c] of colors.entries()){
      const el=make('button','chip'+(!i?' first':''))
      if(c)el.style.setProperty('--color',c)
      el.title=labels[i]
      el.setAttribute('aria-label',title+' · '+labels[i])
      el.setAttribute('aria-pressed',face[key]===i)
      el.onclick=()=>change({...face,[key]:i})
      row.append(el)
    }
    group(title,labels[face[key]]).append(row)
  }
  function slider(key,title,max,desc){
    const box=group(title,desc[face[key]])
    const field=make('input'),row=make('div','tune')
    field.setAttribute('aria-label',title)
    field.type='range';field.min=0;field.max=max;field.value=face[key];field.step=1
    function nudge(dir){
      const b=make('button','',dir>0?'＋':'−')
      b.disabled=face[key]+dir<0||face[key]+dir>max
      b.setAttribute('aria-label',title+(dir>0?'[[studio.increase]]':'[[studio.decrease]]'))
      b.onclick=()=>change({...face,[key]:face[key]+dir})
      return b
    }
    field.oninput=()=>{
      const value=Number(field.value)
      box.querySelector('span').textContent=desc[value]
      pending=setPixelAppearance('studio',encode({...face,[key]:value}))
    }
    field.onchange=()=>{
      const value=Number(field.value)
      if(value===face[key])show()
      else change({...face,[key]:value})
      $('fields').querySelector('[aria-label="'+title+'"]')?.focus({preventScroll:true})
    }
    row.append(nudge(-1),field,nudge(1));box.append(row)
  }
  function options(key,title,choices){
    const row=make('div',choices.length>2?'patterns':'segments')
    for(const [i,label] of choices.entries()){
      const button=make('button','',label)
      button.setAttribute('aria-pressed',i===face[key])
      button.onclick=()=>change({...face,[key]:i})
      row.append(button)
    }
    group(title,choices[face[key]]).append(row)
  }
  function paint(){
    for(const el of $('tabs').children)el.setAttribute('aria-pressed',el.dataset.tab===tab)
    $('fields').replaceChildren()
    if(tab==='coat'){
      swatches('fur','[[studio.coat]]',FaceRig.coats,tints)
      swatches('bib','[[studio.chest]]',FaceRig.coats,tints)
      swatches('paw','[[studio.paws]]',FaceRig.coats,tints)
      slider('shade','[[studio.light]]',6,['[[studio.darkerThree]]','[[studio.darkerTwo]]','[[studio.darkerOne]]','[[studio.default]]','[[studio.brighterOne]]','[[studio.brighterTwo]]','[[studio.brighterThree]]'])
    }
    if(tab==='face'){
      swatches('iris','[[studio.eyes]]',FaceRig.eyes,eyeNames)
      swatches('other','[[studio.rightEye]]',FaceRig.eyes,['[[studio.matchBoth]]',...eyeNames.slice(1)])
      swatches('nose','[[studio.nose]]',FaceRig.noses,tones)
      swatches('ears','[[studio.innerEars]]',FaceRig.inner,earNames)
    }
    if(tab==='shape'){
      slider('cheeks','[[studio.cheeks]]',4,['[[studio.narrow]]','[[studio.slim]]','[[studio.base]]','[[studio.soft]]','[[studio.round]]'])
      slider('height','[[studio.earHeight]]',4,['[[studio.low]]','[[studio.lower]]','[[studio.base]]','[[studio.higher]]','[[studio.high]]'])
      slider('size','[[studio.eyeSize]]',4,['[[studio.tiny]]','[[studio.small]]','[[studio.base]]','[[studio.large]]','[[studio.big]]'])
      slider('spread','[[studio.eyeGap]]',4,['[[studio.close]]','[[studio.closer]]','[[studio.base]]','[[studio.wider]]','[[studio.wide]]'])
      slider('chin','[[studio.muzzle]]',4,['[[studio.high]]','[[studio.higher]]','[[studio.base]]','[[studio.lower]]','[[studio.low]]'])
    }
    if(tab==='marks'){
      options('mark','[[studio.marks]]',marks)
      swatches('paint','[[studio.markColor]]',FaceRig.coats,['[[studio.auto]]',...tints.slice(1)])
      options('mirror','[[studio.direction]]',['[[studio.normal]]','[[studio.flip]]'])
      slider('strength','[[studio.coatIntensity]]',3,['[[studio.pale]]','[[studio.lightTint]]','[[studio.standard]]','[[studio.rich]]'])
    }
  }
  for(const button of $('tabs').children)button.onclick=()=>{tab=button.dataset.tab;paint()}
  function setPose(next){
    pose=next
    for(const button of $('poses').children)button.setAttribute('aria-pressed',button.dataset.pose===pose)
    previewPixelPose(pose,()=>!document.hidden)
  }
  for(const button of $('poses').children)button.onclick=()=>setPose(button.dataset.pose)
  $('catWrapper').onclick=()=>{setPose('idle');animatePixelPet()}
  $('zoom').onclick=()=>{
    const small=$('catWrapper').classList.toggle('mini')
    $('zoom').textContent=small?'[[studio.zoom]]':'[[studio.actualSize]]'
  }
  $('light').onclick=()=>{
    const lights=['evening','night','plain'],scene=$('scene')
    scene.dataset.light=lights[(lights.indexOf(scene.dataset.light)+1)%lights.length]
  }
  $('undo').onclick=()=>step(back,forward)
  $('redo').onclick=()=>step(forward,back)
  $('reset').onclick=()=>change(baseline(),draft?'[[studio.photoDraftRestored]]':'[[studio.baseRestored]]')
  const compare=$('compare')
  function original(on){
    if(compared===on)return
    compared=on;show()
    compare.setAttribute('aria-pressed',on)
  }
  compare.onpointerdown=e=>{compare.setPointerCapture(e.pointerId);original(true)}
  compare.onlostpointercapture=()=>original(false)
  compare.onkeydown=e=>{if(e.key===' '||e.key==='Enter')original(true)}
  compare.onkeyup=compare.onblur=()=>original(false)
  function openModal(title,images=false){
    $('heading').textContent=title
    $('images').hidden=!images
    $('codeArea').hidden=images
    $('modal').showModal()
  }
  async function copy(){
    const code=encode(face)
    try{
      await navigator.clipboard.writeText(code)
      tell('[[studio.copied]] '+code)
      $('modal').close()
    }catch{
      if(!$('modal').open)codes(false)
      $('code').select()
      if(document.execCommand('copy'))$('message').textContent='[[studio.codeCopied]]'
      else $('message').textContent='[[studio.codeSelectedPressCtrlCOr]]'
    }
  }
  function codes(read){
    openModal(read?'[[studio.importCode]]':'[[studio.shareCat]]')
    $('card').hidden=true
    if(!read){
      const snapshot=face
      pending.then(()=>postcard(snapshot,names[snapshot.breed])).then(url=>{
        if(snapshot!==face||$('code').readOnly===false)return
        $('card').download=encode(snapshot)+'.png'
        $('card').href=$('cardPic').src=url
        $('card').hidden=false
      }).catch(()=>{$('message').textContent='[[studio.cardUnavailableYouCanStillCopy]]'})
    }
    $('code').readOnly=!read
    $('code').value=read?'':encode(face)
    $('code').placeholder='MY1-… / MY2-…'
    $('code').focus();$('code').select()
    $('message').textContent=read?'[[studio.pasteMy1OrMy2CodeYou]]':'[[studio.friendsCanImportCodeInStudio]]'
    $('confirm').textContent=read?'[[studio.restore]]':'[[studio.copyCode]]'
    $('confirm').onclick=read?()=>{
      try{
        const next=decode($('code').value)
        editing()
        change(next,'[[studio.restoredEditOrShareCat]]')
        $('modal').close()
      }catch(e){$('message').textContent=e.message}
    }:copy
  }
  $('code').onkeydown=e=>{if(e.key==='Enter')$('confirm').click()}
  $('read').onclick=()=>codes(true)
  $('share').onclick=()=>codes(false)
  $('close').onclick=()=>$('modal').close()
  $('leave').hidden=!embedded
  $('leave').onclick=()=>parent.postMessage({type:'studio-close'},'*')
  if(embedded)$('wear').textContent='[[studio.tryOn]]'
  $('wear').onclick=embedded?()=>parent.postMessage({type:'studio-wear',code:encode(face)},'*'):copy
  $('export').onclick=async()=>{
    const p=face,art=await FaceRig.render(p)
    const spec=portraitCats[breeds[p.breed]]
    const frames=await Promise.all([art.awake,art.asleep].map(async url=>{
      const im=new Image()
      im.src=url;await im.decode();return im
    }))
    const pair=$('pair')
    pair.replaceChildren()
    for(const [k,title] of ['[[studio.eyesOpen]]','[[studio.eyesShut]]'].entries()){
      const c=make('canvas')
      c.width=c.height=256
      const g=c.getContext('2d')
      g.scale(4,4);g.imageSmoothingEnabled=false
      if(!spec)g.drawImage(frames[k],0,0,64,64)
      else{
        const long=p.breed===5
        g.beginPath();g.rect(0,0,64,57);g.clip()
        g.drawImage(frames[0],0,long?1:-1,64,long?61:64)
        if(k){
          g.beginPath()
          for(const x of [18,33])g.rect(x,spec.eyes-5,12,9)
          g.clip();g.drawImage(frames[1],0,long?1:-1,64,long?61:64)
        }else{
          const [x,y,z]=spec.glint
          g.fillStyle='#fffbe9';g.fillRect(x,y,1,1);g.fillRect(z,y,1,1)
        }
      }
      const a=make('a','',title+' PNG'),img=new Image()
      img.src=a.href=c.toDataURL()
      a.download=encode(p)+'-'+catI18n.t(title)+'.png'
      a.prepend(img);pair.append(a)
    }
    openModal('[[studio.saveSprites]]',true)
  }
  function reference(seed){
    draft=seed
    document.body.classList.toggle('withPhoto',!!seed)
    $('reference').hidden=$('forget').hidden=!seed
    $('example').hidden=!!seed
    $('editTitle').textContent=seed?'[[studio.fineTune]]':'[[studio.pickBase]]'
    $('compare').textContent=seed?'[[studio.holdForDraft]]':'[[studio.holdCompare]]'
    $('reset').textContent=seed?'[[studio.resetDraft]]':'[[wardrobe.reset]]'
    $('replace').textContent=seed?'[[studio.replace]]':'[[studio.sampleColors]]'
  }
  const release=photoImporter((seed,mirror)=>{
    editing()
    reference(seed)
    tab='coat'
    setPose('idle')
    delete $('catWrapper').dataset.waking
    face=seed
    back.length=forward.length=0
    show();paint()
    tell(mirror?'[[studio.mirroredProfileAdjustByHandOr]]':catI18n.msg('studio.baseUsed', { breed: names[seed.breed] }))
  },message=>{
    if(document.body.classList.contains('starting'))$('sourceHint').textContent=message
    else tell(message)
  })
  $('forget').onclick=()=>{
    release();reference(null);show()
    tell('[[studio.photoRemovedDesignKept]]')
  }
  show();paint()
  return {get face(){return {...face}},get ready(){return pending},change,setPose}
})()
