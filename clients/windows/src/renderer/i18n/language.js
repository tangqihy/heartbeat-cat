// Only explicit [[namespace.key]] references are rendered. Displayed text is
// never used as a translation key. Native UI and canvas use t() directly.
;(function () {
  const catalog = typeof window === 'undefined' ? require('./messages.js') : window.catMessages
  const locales = { zh: 'zh-CN', en: 'en-US', ja: 'ja-JP', ko: 'ko-KR' }
  const reference = /\[\[([\w.-]+)(?::([^\]]+))?\]\]/g
  function resolve(language) {
    const code = language.toLowerCase().split(/[-_]/)[0]
    return Object.hasOwn(locales, code) ? code : 'zh'
  }
  function format(id, lang, args) {
    const pattern = catalog[lang][id] ?? catalog.zh[id]
    if (!args) return pattern
    return pattern.replace(/\{(\w+)\}/g, (_, name) => {
      const value = String(args[name])
      // Parameters may themselves refer to a localized item or unit.
      return value.startsWith('[[') ? renderText(value, lang) : value
    })
  }
  function renderText(text, lang) {
    return text.replace(reference, (ref, id, data) => {
      if (!Object.hasOwn(catalog.zh, id)) return ref
      if (!data) return format(id, lang)
      let args
      try { args = JSON.parse(decodeURIComponent(data)) } catch { return ref }
      return format(id, lang, args)
    })
  }
  function translate(key, lang, args) {
    return Object.hasOwn(catalog.zh, key) ? format(key, lang, args) : renderText(key, lang)
  }
  // Carry the key and named arguments across re-renders so switching language
  // doesn't require reloading the window or discarding the user's draft.
  function msg(id, args) {
    const params = args ? ':' + encodeURIComponent(JSON.stringify(args)).replaceAll("'", '%27') : ''
    return '[[' + id + params + ']]'
  }
  function entry(group, id, field, fallback) {
    const key = group + '.' + id + '.' + field
    return Object.hasOwn(catalog.zh, key) ? msg(key) : fallback
  }
  const item = value => value && entry('item', value.item_id || value.id, 'name', value.name)
  if (typeof window === 'undefined') {
    module.exports = { translate, resolve, msg, entry, item }
    return
  }

  let lang = resolve(new URL(location.href).searchParams.get('lang') || navigator.language)
  const root = document.documentElement
  const originals = new WeakMap()
  const attributes = ['title', 'aria-label', 'placeholder', 'alt', 'data-tip', 'data-empty', 'aria-valuetext']
  const excluded = 'script,style,textarea,[translate="no"],[contenteditable="true"]'
  function render(node, attr, value) {
    const records = originals.get(node)
    const prior = records?.[attr]
    const source = prior && prior.output === value ? prior.source : value
    if (!source.includes('[[')) return
    const output = renderText(source, lang)
    if (value === output) return
    const entry = records || {}
    entry[attr] = { source, output }
    originals.set(node, entry)
    if (attr) node.setAttribute(attr, output)
    else node.data = output
  }
  function scan(node) {
    if (node.nodeType === 3) {
      if (node.parentElement && !node.parentElement.closest(excluded)) render(node, '', node.data)
      return
    }
    if (node.nodeType !== 1 || node.closest(excluded)) return
    for (const attr of attributes) if (node.hasAttribute(attr)) render(node, attr, node.getAttribute(attr))
    for (const child of node.childNodes) scan(child)
  }
  // Dynamic labels also arrive from IPC and the local catalog. Observe text
  // changes only, leaving all style, animation, SVG and form values alone.
  const observer = new MutationObserver(changes => {
    for (const change of changes) {
      if (change.type === 'childList') {
        for (const child of change.addedNodes) if (child.isConnected) scan(child)
      } else if (change.type === 'attributes') {
        const el = change.target, name = change.attributeName
        if (el.hasAttribute(name) && !el.closest(excluded)) render(el, name, el.getAttribute(name))
      } else scan(change.target)
    }
  })
  function apply(code) {
    observer.disconnect()
    lang = resolve(code)
    root.lang = locales[lang]
    scan(root)
    observer.observe(root, { subtree: true, childList: true, characterData: true, attributeFilter: attributes })
    for (const frame of document.querySelectorAll('iframe')) frame.contentWindow.postMessage({type:'cat-language', lang}, '*')
    window.dispatchEvent(new Event('cat-locale-changed'))
  }
  window.catI18n = { t: (key, args) => translate(key, lang, args), msg, entry, item, get locale() { return root.lang } }
  window.addEventListener('message', e => {
    if (parent !== window && e.source === parent && e.data?.type === 'cat-language') apply(e.data.lang)
  })
  window.onCatLanguage?.(apply)
  apply(lang)
})()
