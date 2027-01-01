const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const engine = require('../src/renderer/pet-studio/engine.js')

test('imports only known template parameters, bounded coordinates and hex colors', () => {
  for (const breed of ['golden','bobtail']) {
    const model = engine.preset(breed)
    assert.deepEqual(engine.validate({...model, ignored: 'x'}), model)
    for (const [key,[min,max]] of Object.entries(engine.limits)) {
      for (const value of [min-1, max+1, min+.5, '1', null]) {
        assert.throws(() => engine.validate({...model, [key]:value}))
      }
    }
    for (const patch of [{version:2},{breed:'custom'},{eyes:'#444'},{coat:'url(x)'},{pad:0}]) {
      assert.throws(() => engine.validate({...model,...patch}))
    }
  }
})
test('presses are immediate, independent and have no trailing queue after a burst', () => {
  for (const model of [engine.preset(), engine.preset('bobtail')]) {
    const clock = engine.motion()
    for (let i=0;i<1000;i++) {
      clock.press(i*10)
      const {feet} = clock.sample(i*10,model)
      assert.equal(feet[i%2],model.depth)
      assert.ok(feet.every(px => Number.isInteger(px) && px >= -2 && px <= model.depth))
    }
    assert.deepEqual(clock.sample(9990+model.recovery,model).feet,[0,0])
    assert.equal(clock.sample(11000,model).active,false)
  }
})
test('rest and reduced motion suppress tapping, strokes expire without waking the cat', () => {
  const model = engine.preset(), clock = engine.motion()
  clock.press(0)
  clock.pet(0)
  assert.deepEqual(clock.sample(0,model,'idle',true).feet,[0,0])
  assert.deepEqual(clock.sample(0,model,'sleep').feet,[0,0])
  assert.equal(clock.sample(0,model,'sleep').heart,0)
  assert.equal(clock.sample(1000,model,'sleep').closed,true)
  assert.equal(clock.sample(1000,model,'sleep').heart,null)
})
test('closing a preview restores fallback, including while textures are loading', async () => {
  let listener, resolve, drawn = 0
  const skin = new Promise(r => { resolve = r })
  const mount = { dataset:{}, append(c){ c.isConnected = true } }
  const canvas = { getContext(){return {scale(){}}},remove(){this.isConnected=false} }
  const trial = vm.runInNewContext(fs.readFileSync(require.resolve('../src/renderer/bongo-cat/pet-trial.js'),'utf8')+'\npetTrial', {
    window: {heartbeatAPI:{onOutingAway(){},onStudioPreview(cb){ listener = cb }}},
    document:{getElementById(){return mount},createElement(){return canvas}},
    matchMedia(){return {matches:false}}, Turnaround:{load:async()=>null}, PetEngine:{...engine,load:()=>skin},
    performance, setTimeout,clearTimeout,console
  })
  const json = JSON.stringify(engine.preset())
    assert.equal(canvas.isConnected, undefined)
    assert.equal(trial.press(),false)
    assert.equal(trial.click(),false)
    assert.equal(trial.pet(),false)
  const pending = listener(json)
  await listener(null)
  resolve(()=>{drawn++})
  await pending
  assert.equal(drawn,0)
  assert.equal(trial.press(),false)
  await listener(json)
  assert.equal(mount.dataset.trial,'true')
  assert.equal(trial.press(),true)
  assert.equal(trial.pet(),true)
  await listener(null)
  assert.equal(canvas.isConnected,false)
  assert.equal(mount.dataset.trial,undefined)
  assert.equal(trial.pet(),false)
})

test('typing never cycles eyelids at any preview cadence or across the old speed threshold', () => {
  for (const breed of ['golden','bobtail']) {
    for (const rate of [1,3,5,8,12,16]) {
      const model = engine.preset(breed)
      const clock = engine.motion()
      let next = 0
      for (let t=0; t<16000; t+=10) {
        if (t>=next) { clock.press(t); next+=1000/rate }
        assert.equal(clock.sample(t,model,'knead').closed,false)
        if (rate>1) assert.equal(clock.sample(t,model).closed,false)
      }
    }
    const clock = engine.motion(), model = engine.preset(breed)
    for (let i=0; i<120; i++) {
      const t = 200*i
      clock.press(t)
      for (const offset of [0,50,130,190]) assert.equal(clock.sample(t+offset,model).closed,false)
    }
    assert.equal(clock.sample(25000,model,'sleep').closed,true)
    clock.pet(25001)
    assert.equal(clock.sample(25100,model).closed,true)
  }
})

test('shoulders transfer weight before head, toes release and rapid alternation damps sway', () => {
  for (const breed of ['golden','bobtail']) {
    const model = engine.preset(breed), clock = engine.motion()
    clock.press(0)
    assert.equal(clock.sample(0,model).feet[0],model.depth)
    assert.equal(clock.sample(90,model).shoulder,-1)
    assert.ok(clock.sample(90,model).x === 0)
    assert.equal(clock.sample(130,model).x,-1)
    assert.ok(clock.sample(model.recovery*.68,model).feet[0]<0)
    assert.deepEqual(clock.sample(400,model).feet,[0,0])
    clock.press(500)
    assert.equal(clock.sample(630,model).x,1)
    for (let i=0;i<100;i++) {
      const t=1500+i*62.5
      clock.press(t)
      if (i>10) for (const offset of [0,15,30,45,60]) {
        assert.ok(clock.sample(t+offset,model).x===0)
      }
    }
    assert.equal(clock.sample(9000,model).active,false)
  }
})

test('petting rolls around a steady chin, tolerates repeated clicks and settles', () => {
  for (const breed of ['golden','bobtail']) {
    const cat = engine.preset(breed)
    const clock = engine.motion()
    clock.pet(0)
    let last = 0
    for (let t=0;t<=880;t+=8) {
      if (t===280) clock.pet(t)
      const pose = clock.sample(t,cat)
      assert.ok(Math.abs(pose.roll-last)<.009)
      assert.ok(Math.abs(pose.sway)<=.85)
      assert.equal(pose.x,0)
      assert.deepEqual(pose.feet,[0,0])
      if (t===280) assert.ok(pose.roll>.1)
      if (t===632) assert.ok(pose.roll<-.07)
      last = pose.roll
    }
    assert.equal(last,0)
    assert.equal(clock.sample(880,cat).heart,null)
    assert.equal(clock.sample(280,cat,'sleep').roll,0)
    assert.equal(clock.sample(280,cat,'idle',true).roll,0)
  }
})

test('breathing leads the chin and rapid presses settle without moving the resting paws',()=>{
  for(const breed of ['golden','bobtail']){
    const model=engine.preset(breed), clock=engine.motion()
    const rest=clock.sample(0,model)
    assert.ok(rest.chest>0 && rest.y===0)
    for(let t=0;t<600;t+=60)clock.press(t)
    clock.pet(600)
    for(let t=600;t<1600;t+=8){
      const pose=clock.sample(t,model)
      assert.ok(Math.abs(pose.lean)<=1 && Math.abs(pose.follow)<=1)
      assert.ok(Math.abs(pose.chest)<1.2)
      if(t>800)assert.deepEqual(pose.pressure,[0,0])
    }
    assert.equal(clock.sample(1600,model).chest,engine.motion().sample(1600,model).chest)
  }
})
