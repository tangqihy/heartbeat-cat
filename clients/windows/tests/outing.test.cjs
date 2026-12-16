const { test } = require('node:test')
const assert = require('node:assert/strict')
const {route,sample,times} = require('../src/renderer/outing/journey.js')
const fs = require('node:fs')
const vm = require('node:vm')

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
test('renderer handles skipped frames and sends lifecycle events once for each cat', async () => {
  for (const breed of ['bobtail','golden']) {
    let play, startup
    const nodes = {gift:{style:{}},note:{style:{},offsetWidth:126}}
    const gift = {id:'receipt',item_id:'acc-flower',category:'accessory',name:'小花'}
    const events=[]
    const ctx = new Proxy({},{get:()=>()=>{}})
    const canvas = {width:136,height:112,style:{},getContext:()=>ctx}
    vm.runInNewContext(fs.readFileSync(require.resolve('../src/renderer/outing/player.js'),'utf8'),{
      window:{trip:{start:cb=>startup=cb({gift,x:870,y:560,size:192,breed,scarf:true}),phase:value=>events.push(value)}},
      Turnaround:{load: async()=>({runner(){}})},outfitIcon:item=>item.item_id,
      document:{getElementById:id=>nodes[id],querySelector:()=>canvas},performance:{now:()=>0},innerWidth:1280,innerHeight:800,
      Journey:require('../src/renderer/outing/journey.js'),requestAnimationFrame:cb=>{play=cb}
    })
    await startup
    assert.equal(nodes.gift.innerHTML,'acc-flower')
    assert.equal(nodes.note.textContent,'已收入衣柜 · 小花')
    for(const time of [0,700,900,2300,4500,5500,5900,6900,8000,10400,12200]) play(time)
    assert.deepEqual(events,['leave','return','end'])
    assert.equal(canvas.style.width,'408px')
  }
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
