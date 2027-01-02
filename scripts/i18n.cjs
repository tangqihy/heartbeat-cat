// Run from any workspace. No translation service or client dependencies required.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const root = path.resolve(__dirname, '..')
const languages = ['en', 'ja', 'ko']
const read = file => fs.readFileSync(path.join(root, file), 'utf8')
const json = file => JSON.parse(read(file))
const zh = json('locales/zh-CN.json')
const keys = Object.keys(zh)
const fingerprint = text => createHash('sha256').update(text).digest('hex').slice(0, 16)
const slots = text => [...text.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join(',')
const fileFor = code => 'locales/' + code + '.json'
const target = 'clients/windows/src/renderer/i18n/messages.js'
const write = (file, text) => {
  const dest = path.join(root, file)
  if (!fs.existsSync(dest) || read(file) !== text) fs.writeFileSync(dest, text)
}
function validate(id, text) {
  if (typeof text !== 'string' || !text.trim() || text.includes('[[')) throw Error('无效文案 ' + id)
  if (slots(text) !== slots(zh[id])) throw Error('占位符不一致 ' + id)
}
function checkSource() {
  for (const id of keys) {
    if (!/^[a-z][\w-]*(\.[\w-]+)+$/.test(id)) throw Error('无效标识 ' + id)
    validate(id, zh[id])
  }
  const errors = []
  // All resources use flat IDs. JSON.parse alone would silently drop duplicate IDs.
  for (const file of ['locales/zh-CN.json', ...languages.map(fileFor)]) {
    const seen = new Set()
    for (const [, id] of read(file).matchAll(/"([\w-]+(?:\.[\w-]+)+)"\s*:/g)) {
      if (seen.has(id)) errors.push(file + ' 重复标识 ' + id)
      seen.add(id)
    }
  }
  for (const directory of ['clients/windows/src', 'web/src']) {
    for (const name of fs.readdirSync(path.join(root, directory), { recursive: true })) {
      const file = directory + '/' + name.replaceAll('\\', '/')
      if (!/\.(?:[cm]?[jt]s|css|vue|html)$/.test(file) || file === target) continue
      const source = read(file).replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\//g, v => v.replace(/[^\n]/g, ' '))
      for (const [index,line] of source.split(/\r?\n/).entries()) {
        if (/^\s*\/\//.test(line)) continue
        const at = file + ':' + (index + 1)
        const code = line.replace(/\s+\/\/.*$/, '')
        const prose = /[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(code)
        const plainLabel = /<(?:button|option|h[1-6]|label|summary|legend)\b[^>]*>\s*([A-Za-z][A-Za-z \-!.?]*)</i.exec(code)
        const literal = plainLabel && !['API Key','Pet Studio'].includes(plainLabel[1].trim())
        const assignment = /(?:\.textContent\s*=|\b(?:label|message|title)\s*:|\b(?:aria-label|placeholder)=)\s*["'][A-Za-z]+(?: [A-Za-z]+)+[.!?…]?["']/.test(code)
        if ((prose || literal || assignment) && !line.includes('i18n-data')) errors.push(at + ' 请在中文主表定义文案')
        for (const m of code.matchAll(/\[\[([\w.-]+\.[\w.-]+)\]\]|\b(?:t|msg)\(\s*['"]([\w.-]+\.[\w.-]+)['"]\s*[,)]/g)) {
          const id = m[1] || m[2]
          if (!Object.hasOwn(zh,id)) errors.push(at + ' 缺少中文 ' + id)
        }
      }
    }
  }
  if (errors.length) throw Error(errors.join('\n'))
}

// The service and older clients still consume literal Chinese in their data
// files. Project only display fields by stable ID. Never change gameplay data.
function checkGameData(sync) {
  const files = {
    'item-catalog': ['item'], achievements: ['achievement'], 'quest-templates': ['quest'],
    'box-cycle': ['box', 'box_types'], 'app-categories': ['category','categories'],
    'catalyst-config': ['catalyst','catalysts'], 'skill-tree': ['branch','branches']
  }
  for (const [name, [group, prop]] of Object.entries(files)) {
    const file = 'shared/data/' + name + '.json'
    const data = json(file)
    const fields = []
    function visit(kind, records) {
      for (const [index, row] of Object.entries(records)) {
        for (const field of Object.keys(row)) {
          if (field === 'skills') visit('skill', row.skills)
          if (!['name','description','resource_name'].includes(field)) continue
          const id = [kind,row.id || index,field].join('.')
          if (!zh[id]) throw Error(file + ' 缺少中文 ' + id)
          fields.push([field, zh[id]])
          row[field] = zh[id]
        }
      }
    }
    visit(group, prop ? data[prop] : data)
    // Preserve the compact layout of existing data files.
    const input = read(file)
    const projected = input.replace(/("(name|description|resource_name)"\s*:\s*)"(?:\\.|[^"\\])*"/g, (_, prefix, field) => {
      const [next, value] = fields.shift()
      if (field !== next) throw Error(file + ' 字段顺序不匹配')
      return prefix + JSON.stringify(value)
    })
    if (JSON.stringify(JSON.parse(projected)) !== JSON.stringify(data)) throw Error(file + ' 数据结构不一致')
    if (input !== projected && !sync) throw Error(file + ' 中文有更新，请运行 node scripts/i18n.cjs sync-data')
    if (sync) write(file, projected)
  }
}

function compile(mode) {
  checkSource()
  checkGameData(mode === 'sync-data')
  const result = { zh }
  for (const lang of languages) {
    const translations = json(fileFor(lang))
    const active = result[lang] = {}
    const pending = []
    for (const id of keys) {
      const row = translations[id]
      if (row?.source === fingerprint(zh[id])) {
        validate(id, row.text)
        active[id] = row.text
      } else {
        pending.push({ id, source: fingerprint(zh[id]), zh: zh[id], previous: row?.text, text: '' })
      }
    }
    console.log(lang, '中文', keys.length, '可用', Object.keys(active).length, '待翻译', pending.length)
    if (mode === 'status') console.log(pending.map(row => row.id).join(' '))
    if (mode === 'export') {
      fs.mkdirSync(path.join(root, 'build/i18n'), { recursive: true })
      const file = 'build/i18n/' + lang + '.json'
      if (fs.existsSync(path.join(root, file)) && json(file).rows.some(row => row.text)) throw Error('请先保存已填写的翻译 ' + file)
      write(file, JSON.stringify({ lang, rows: pending }, null, 2) + '\n')
    }
  }
  if (mode === 'build' || mode === 'sync-data' || mode === 'import') {
    write(target, '// Generated by scripts/i18n.cjs. Edit locales/zh-CN.json.\n;(function () {\n  const data = ' +
      JSON.stringify(result).replaceAll('<', '\\u003c') +
      '\n  if (typeof window === "undefined") module.exports = data\n  else window.catMessages = data\n})()\n')
  }
}

function importBatch(file) {
  const { lang, rows } = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (!languages.includes(lang)) throw Error('不支持的目标语言')
  const dictionary = json(fileFor(lang))
  for (const { id, source, zh: original, text } of rows) {
    if (!text) continue
    if (!Object.hasOwn(zh,id) || original !== zh[id] || source !== fingerprint(zh[id])) throw Error('中文已更新，请重新导出 ' + id)
    validate(id, text)
    dictionary[id] = { source, text }
  }
  const lines = keys.filter(id => dictionary[id]).map(id => '  ' + JSON.stringify(id) + ': ' + JSON.stringify(dictionary[id]))
  write(fileFor(lang), '{\n' + lines.join(',\n') + '\n}\n')
}

const [, , command = 'build', file] = process.argv
if (!['build', 'check', 'status', 'sync-data', 'export', 'import'].includes(command)) throw Error('未知命令 ' + command)
if (command === 'import') importBatch(file)
compile(command)
