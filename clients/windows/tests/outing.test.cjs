const locale = require('../src/renderer/i18n/language.js')
const catI18n = { ...locale, t: (key, args) => locale.translate(key, 'zh', args) }
const { test } = require('node:test')
const assert = require('node:assert/strict')
const {route,sample,times} = require('../src/renderer/outing/journey.js')
const fs = require('node:fs')
const vm = require('node:vm')
const { EventEmitter } = require('node:events')

test('outings use the wardrobe sprite and equipped layers in both directions', async () => {
  for (const breed of ['golden', 'bobtail']) {
    const mount = { dataset: {}, style: {} }
    const outfit = [{ slot:'scarf', item_id:'scarf-rainbow' }, { slot:'hat', item_id:'hat-crown' }]
    let drawn, sprite
    const transforms = {}
    const document = { getElementById(id) {
      if (id === 'catWrapper') return mount
      return {
        querySelector(selector) { sprite = selector; return { decode: async () => {} } },
        setAttribute(key, value) { transforms[id] = value },
      }
    }}
    const traveller = vm.runInNewContext(
      fs.readFileSync(require.resolve('../src/renderer/outing/traveller.js'),'utf8')+'\nwardrobeTraveller',
      { document, setPixelAppearance(id) { mount.dataset.appearance=id }, drawPixelOutfit(items) { drawn = items } }
    )
    const home = { x:120, y:300, size:192, breed, outfit, scarf:true }
    const draw = await traveller(home)
    const path = route(home,1280,800)
    assert.equal(sprite, 'image.' + breed + '-body.pixel-awake')
    assert.equal(drawn, outfit)
    assert.deepEqual(mount.dataset, { appearance:breed, scarf:'true' })
    draw(sample(path,0))
    assert.equal(mount.hidden,true)
    for (const time of [2350,8000]) {
      const mouth = draw(sample(path,time))
      assert.equal(mount.hidden,false)
      assert.ok(Number.isFinite(mouth.x) && Number.isFinite(mouth.y))
      assert.ok(transforms.pixelPosture && transforms.pixelPawLeft && transforms.pixelPawRight)
      assert.ok(!Object.values(transforms).join('').includes('NaN'))
    }
    draw(sample(path,times.return))
    assert.equal(mount.hidden,true)
  }
})

test('opposite corners and exact home anchor across zoom levels', () => {
  for (const size of [96,125,154,192,240]) {
    for (const x of [150,680,1240]) {
      const home = {x,y:250,size}
      const path = route(home,1440,900)
      const corner = sample(path,times.arrive)
      assert.equal(path.dir,x>720?-1:1)
      assert.ok(Math.abs(corner.x-(path.dir>0?1440:0))<size)
      assert.ok(corner.y>870 && corner.y<900)
      for(let t=0;t<times.end;t+=16) {
        const frame=sample(path,t)
        assert.ok(frame.x>=0 && frame.x<=1440 && frame.y>=0 && frame.y<900)
      }
      const back=sample(path,times.return)
      assert.equal(back.x,home.x)
      assert.equal(back.y,home.y)
      assert.equal(back.home,true)
    }
  }
})
test('two pounces before reveal, carried only on return', () => {
  const path=route({x:1100,y:450,size:154},1280,800)
  assert.ok(sample(path,4430).reach>.99)
  assert.ok(sample(path,5345).reach>.99)
  assert.equal(sample(path,5550).flash,0)
  assert.ok(sample(path,5800).flash>0)
  assert.equal(sample(path,6000).carrying,false)
  assert.equal(sample(path,8000).carrying,true)
  assert.equal(sample(path,10000).carrying,false)
})
async function playback(breed) {
    let play, startup
    const nodes = {gift:{style:{}},note:{style:{},offsetWidth:126}}
    const gift = {id:'receipt',item_id:'acc-flower',category:'accessory',name:'小花'}
    const events=[]
    const ctx = new Proxy({},{get:()=>()=>{}})
    const canvas = {width:136,height:112,style:{},getContext:()=>ctx}
    vm.runInNewContext(fs.readFileSync(require.resolve('../src/renderer/outing/player.js'),'utf8'),{
      catI18n,window:{trip:{start:cb=>startup=cb({gift,x:870,y:560,size:192,breed,scarf:true}),phase:value=>events.push(value)}},
      wardrobeTraveller:async()=>()=>({x:0,y:-16}),outfitIcon:item=>item.item_id,
      document:{getElementById:id=>nodes[id],querySelector:()=>canvas},performance:{now:()=>0},innerWidth:1280,innerHeight:800,
      Journey:require('../src/renderer/outing/journey.js'),requestAnimationFrame:cb=>{play=cb}
    })
    await startup
    assert.equal(nodes.gift.innerHTML,'acc-flower')
    assert.equal(nodes.note.textContent,'已收入衣柜 · 小花')
    assert.equal(canvas.style.width,'408px')
    return {events,play,nodes}
}

test('the gift is acknowledged once after the cat returns and the label has been shown', async () => {
  for (const breed of ['bobtail','golden']) {
    const {events,play,nodes}=await playback(breed)
    for(const time of [0,700,900,2300,4500,5500,5900,6900,8000,9800,9900,10000,10100,10200]) play(time)
    assert.equal(nodes.note.hidden,false)
    assert.deepEqual(events,['leave','return'])
    for(const time of [10300,10400,10500,11000,12200]) play(time)
    assert.deepEqual(events,['leave','return','presented','end'])
  }
})

test('a stalled renderer cannot acknowledge a skipped or briefly visible gift', async () => {
  for (const frames of [[0,12000],[900,12000],[900,9800,11000,12000],[900,11300,11400,11500,11600,12000]]) {
    const {events,play}=await playback('golden')
    for(const time of frames) play(time)
    assert.equal(events.at(-1),'end')
    assert.equal(events.includes('presented'),false)
  }
})

test('interrupting the trip restores the desktop and rejects late or duplicate presentation events', () => {
  const screen = Object.assign(new EventEmitter(), { getDisplayMatching: () => ({workArea:{}}) })
  let stage, shown=0
  const away=[]
  class Window extends EventEmitter {
    constructor(){
      super()
      stage=this
      this.webContents=Object.assign(new EventEmitter(), {
        ipc:new EventEmitter(), mainFrame:{}, isDestroyed:()=>false, getZoomFactor:()=>1,
        send(channel, value){ if(channel==='outing:away') away.push(value) },
      })
    }
    isVisible(){ return true }
    isDestroyed(){ return !!this.closed }
    destroy(){ this.closed=true; this.emit('closed') }
    setIgnoreMouseEvents(){}
    setAlwaysOnTop(){}
    showInactive(){}
    getBounds(){ return {x:0,y:0} }
    getContentBounds(){ return this.getBounds() }
    async loadFile(){ this.webContents.emit('did-finish-load') }
  }
  const cat=new Window()
  const outing={}
  const modules={
    electron:{screen,BrowserWindow:Window},
    './config-store':{getConfig:()=>({catAppearance:'golden'}),isBuiltinCat:require('../dist/main/config-store').isBuiltinCat},
    './language':{language:()=>'en'},
    './energy-push':{currentOutfit:()=>[]},
    'node:path':require('node:path'),
  }
  vm.runInNewContext(fs.readFileSync(require.resolve('../dist/main/outing'),'utf8'),{
    __dirname, exports:outing, require:key=>modules[key], setTimeout:()=>0, clearTimeout(){},
  })
  function begin(){
    outing.startOuting(cat,{gift:{id:'test'},presented:()=>shown++})
    cat.webContents.ipc.emit('outing:anchor',{senderFrame:cat.webContents.mainFrame},{x:120,y:90,size:192})
    const {ipc,mainFrame}=stage.webContents
    return phase=>ipc.emit('outing:phase',{senderFrame:mainFrame},phase)
  }
  const first=begin()
  first('leave')
  outing.stopOuting()
  assert.deepEqual(away,[true,false])
  assert.equal(outing.outingBusy(),false)
  const second=begin()
  first('return')
  first('presented')
  second('presented')
  second('leave')
  second('return')
  assert.equal(shown,0)
  assert.equal(away.at(-1),false)
  second('presented')
  second('presented')
  second('end')
  assert.equal(shown,1)
  assert.equal(outing.outingBusy(),false)
  assert.equal(screen.listenerCount('display-removed'),0)
})

test('head leads body before stride, then folds back to a front view on both handoffs',()=>{
  for(const x of [160,1220]){
    const path=route({x,y:550,size:192},1440,900)
    const at=ms=>sample(path,ms)
    for(const [start,sign] of [[times.leave,1],[times.pickup,-1],[times.pickup,1],[times.return,-1]]){
      const poses=[0,135,270,405,510].map(delta=>at(start+delta*sign))
      assert.deepEqual(poses.map(s=>[s.look,s.turn]),[[0,0],[1,0],[1,1],[2,1],[2,2]])
      assert.ok(poses.every(s=>!s.walking&&Number.isFinite(s.mouth)))
      assert.equal(poses[0].mouth,0)
    }
    for(let t=0;t<times.end;t+=10){
      const frame=at(t)
      if(frame.walking)assert.equal(frame.turn,2)
    }
  }
})

test('step envelope comes to rest at both turns and never jumps into a stride',()=>{
  const path=route({x:172,y:760,size:192},1440,820)
  for (const time of [times.leave+620,times.arrive,times.pickup+600,times.return-600]){
    assert.equal(sample(path,time).stride,0)
    for(const dt of [-1,1]){
      const pose=sample(path,time+dt)
      assert.ok(pose.stride<.001)
      assert.ok(pose.stepLength<=7.5)
    }
  }
  for(let t=0;t<times.end;t+=16){
    const pose=sample(path,t)
    assert.ok(pose.width>=.8 && pose.width<=1.05)
    if(!pose.walking)assert.equal(pose.stride,0)
  }
})
