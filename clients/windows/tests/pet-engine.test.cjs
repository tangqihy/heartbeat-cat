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
  const canvas = { getContext(){return {}},remove(){this.isConnected=false} }
  const trial = vm.runInNewContext(fs.readFileSync(require.resolve('../src/renderer/bongo-cat/pet-trial.js'),'utf8')+'\npetTrial', {
    window: {heartbeatAPI:{onStudioPreview(cb){ listener = cb }}},
    document:{getElementById(){return mount},createElement(){return canvas}},
    matchMedia(){return {matches:false}}, PetEngine:{...engine,load:()=>skin},
    performance, setTimeout,clearTimeout,console
  })
  const json = JSON.stringify(engine.preset())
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
