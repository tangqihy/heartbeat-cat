const assert = require('node:assert/strict')
const { test } = require('node:test')

test('Mac grants input, titles and capture separately and starts the input hook only once', async t => {
  const platform = Object.getOwnPropertyDescriptor(process, 'platform')
  Object.defineProperty(process, 'platform', { ...platform, value: 'darwin' })
  t.after(() => Object.defineProperty(process, 'platform', platform))

  let inputMonitoring = false
  let screen = 'denied'
  let hookReady = false
  let starts = 0
  const requests = []
  const pages = []
  const mocks = {
    electron: {
      systemPreferences: {
        getMediaAccessStatus: type => { assert.equal(type, 'screen'); return screen },
        isTrustedAccessibilityClient: prompt => { if (prompt) requests.push('title'); return false },
      },
      shell: { openExternal: async url => { pages.push(url) } },
    },
    koffi: {
      load: () => ({
        func: name => () => {
          if (name === 'CGRequestListenEventAccess') requests.push('input-monitoring')
          if (name === 'CGRequestScreenCaptureAccess') requests.push('screen')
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

  const { refreshInputHook, openInputPermission, openTitlePermission, screenAllowed, requestScreenAccess } = require('../dist/main/input-permissions')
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
  assert.equal(screenAllowed(), false)
  assert.deepEqual(requests, ['input-monitoring'])
  openTitlePermission()
  assert.equal(await requestScreenAccess(), false)
  assert.match(pages[1], /Privacy_ScreenCapture$/)
  screen = 'granted'
  assert.equal(await requestScreenAccess(), true)
  assert.deepEqual(requests, ['input-monitoring', 'title', 'screen'])
  screen = 'denied'
  assert.equal(screenAllowed(), false)
})
