const assert = require('node:assert/strict')
const { test } = require('node:test')

test('requests only input monitoring and starts the hook once after approval', async t => {
  const platform = Object.getOwnPropertyDescriptor(process, 'platform')
  Object.defineProperty(process, 'platform', { ...platform, value: 'darwin' })
  t.after(() => Object.defineProperty(process, 'platform', platform))

  let inputMonitoring = false
  let hookReady = false
  let starts = 0
  const requests = []
  const pages = []
  const mocks = {
    electron: {
      shell: { openExternal: async url => { pages.push(url) } },
    },
    koffi: {
      load: () => ({
        func: name => () => {
          if (name === 'CGRequestListenEventAccess') requests.push('input-monitoring')
          return inputMonitoring
        },
      }),
    },
    '../dist/main/input': {
      isInputHookReady: () => hookReady,
      stopInputHook: () => { hookReady = false },
      startInputHook: async () => {
        starts++
        await Promise.resolve()
        hookReady = true
      },
    },
  }

  for (const [name, exports] of Object.entries(mocks)) {
    const filename = require.resolve(name)
    require.cache[filename] = { exports }
    t.after(() => { delete require.cache[filename] })
  }

  const { refreshInputHook, openInputPermission } = require('../dist/main/input-permissions')
  assert.deepEqual(await refreshInputHook(), { mac: { inputMonitoring: false }, ready: false })
  assert.deepEqual(requests, [])
  assert.equal(starts, 0)

  await openInputPermission()
  assert.deepEqual(requests, ['input-monitoring'])
  assert.match(pages[0], /\?Privacy_ListenEvent$/)
  assert.equal(starts, 0)

  inputMonitoring = true
  const results = await Promise.all([refreshInputHook(), refreshInputHook()])
  assert.ok(results.every(result => result.ready))
  assert.equal(starts, 1)
})
