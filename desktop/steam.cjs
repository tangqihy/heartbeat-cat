// Build a SteamPipe content directory without NSIS, publishing or signing in.
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const appId = Number(process.env.HEARTBEAT_STEAM_APP_ID || 0)
if (!Number.isSafeInteger(appId) || appId < 0 || appId > 0xffffffff) throw Error('Invalid Steam App ID')
const depotId = Number(process.env.HEARTBEAT_STEAM_DEPOT_ID || 0)
if (!Number.isSafeInteger(depotId) || depotId < 0 || depotId > 0xffffffff) throw Error('Invalid Steam Depot ID')
const base = path.resolve(__dirname, '../clients/windows/release/steam')
const depot = path.join(base, 'win-unpacked')
const steam = path.join(depot, 'resources/steam')
const binding = path.dirname(require.resolve('steamworks.js'))
const extra = [
  ['first-focus', '专心片刻', '完整完成一次专注计时'],
  ['focus-3', '连日相伴', '连续三天每天完整完成一次专注计时'],
  ['first-quest', '初次委托', '完成第一个日常或每周任务'],
  ['first-item', '第一件收藏', '获得第一件衣柜物品'],
  ['first-box', '开箱时刻', '打开第一个宝箱'],
].map(([id, name, description]) => ({ id, name, description }))
const achievements = require('../shared/data/achievements.json')
  .filter(a => a.category !== 'social').concat(extra)
  .map(({ id, name, description }) => ({ id, api: 'ACH_' + id.replaceAll('-', '_').toUpperCase(), name, description }))
if (new Set(achievements.map(a => a.api)).size !== achievements.length) throw Error('Duplicate achievement')

execFileSync(process.execPath, [
  process.env.npm_execpath, 'run', 'dist', '--prefix', '../clients/windows', '--',
  '--win', 'dir', '--x64', '--publish', 'never', '--config.directories.output=release/steam',
  ...process.argv.slice(2),
], { cwd: __dirname, stdio: 'inherit', windowsHide: true })

fs.mkdirSync(path.join(steam, 'dist/win64'), { recursive: true })
for (const file of ['index.js', 'LICENSE', 'dist/win64/steamworksjs.win32-x64-msvc.node', 'dist/win64/steam_api64.dll']) {
  fs.copyFileSync(path.join(binding, file), path.join(steam, file))
}
fs.writeFileSync(path.join(steam, 'app.json'), JSON.stringify({ appId, achievements }))
const rows = [['API Name', '显示名称', '说明', '内部 ID'], ...achievements.map(a => [a.api, a.name, a.description, a.id])]
const csv = rows.map(row => row.map(value => '"' + value.replaceAll('"', '""') + '"').join(',')).join('\r\n')
fs.writeFileSync(path.join(base, 'achievements.csv'), '\uFEFF' + csv)
const preview = `"AppBuild"
{
  "AppID" "${appId || 'APP_ID'}"
  "Desc" "Heartbeat Cat Windows x64"
  "Preview" "1"
  "ContentRoot" "win-unpacked"
  "BuildOutput" "steam-output"
  "Depots"
  {
    "${depotId || 'DEPOT_ID'}"
    {
      "FileMapping"
      {
        "LocalPath" "*"
        "DepotPath" "."
        "Recursive" "1"
      }
      "FileExclusion" "steam_appid.txt"
    }
  }
}
`
fs.writeFileSync(path.join(base, 'preview.vdf'), preview)
console.log('Windows x64:', depot)
console.log(appId ? 'App ID ' + appId : '本机预览，未配置 App ID，不连接 Steam。')
