import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { atomic, directory } from './agent-hooks'

const run = promisify(execFile)
const name = 'dsh-heartbeat-cat'
const plugin = path.join(directory, name)
const profile = path.join(process.env.DSH_HOME || path.join(os.homedir(), '.dsh'), 'profiles', 'desktop')
const manifest = path.join(profile, 'package.json')
const files = () => ({
  'index.mjs': fs.readFileSync(path.join(__dirname, 'dsh-plugin.mjs'), 'utf8'),
  'package.json': JSON.stringify({
    name, version: require('../../package.json').version, type: 'module', main: './index.mjs',
    description: '猫盐 · 本机任务进度与完成提醒', dsh: { bundle: { patch: './cordis.patch.yml' } }
  }, null, 2) + '\n',
  'cordis.patch.yml': '- insert:\n    - id: heartbeat-cat\n      name: dsh-heartbeat-cat\n'
})

export function inspectHarness() {
  const found = fs.existsSync(manifest)
  const config = found ? JSON.parse(fs.readFileSync(manifest, 'utf8')) : {}
  const source = config.dependencies?.[name]
  if (source && (!source.startsWith('link:') || path.resolve(profile, source.slice(5)) !== plugin))
    throw Error('同名插件来自其他位置，请在 Harness 中检查')
  const ready = !!source
  const folder = path.join(profile, 'node_modules', name)
  const intact = ready && config.dsh?.profile?.bundles?.includes(name) && fs.existsSync(folder) &&
    Object.entries(files()).every(([file, content]) => {
      const target = path.join(folder, file)
      return fs.existsSync(target) && fs.readFileSync(target, 'utf8') === content
    })
  return { found, ready, intact: !!intact }
}

// Use Harness's profile manager to reconcile its bundle list, dependencies and lockfile.
async function desktopCli() {
  const system = path.join(process.env.SystemRoot!, 'System32')
  const key = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\1bf39983-50d0-5fe0-9ef4-cece76f67c5e'
  const { stdout } = await run(path.join(system, 'WindowsPowerShell/v1.0/powershell.exe'), [
    '-NoProfile', '-NonInteractive', '-Command',
    "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-ItemPropertyValue -LiteralPath '" + key + "' -Name InstallLocation"
  ], { windowsHide: true })
  const root = stdout.trim()
  if (!path.isAbsolute(root)) throw Error('未找到 DeepSeek Harness 安装目录')
  return {
    exe: path.join(root, 'DeepSeek Harness.exe'),
    cli: path.join(root, 'resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js')
  }
}

export async function configureHarness(enable: boolean) {
  const state = inspectHarness()
  if (!state.found) throw Error('请先运行一次 DeepSeek Harness 桌面版')
  if (enable ? state.intact : !state.ready) return state
  if (enable) {
    for (const [file, content] of Object.entries(files())) atomic(path.join(plugin, file), content)
  }
  const { exe, cli } = await desktopCli().catch(() => { throw Error('找不到 Harness 桌面版，请检查安装位置') })
  const args = enable ? ['add', 'link:' + plugin] : ['remove', name]
  try {
    await run(exe, ['--expose-internals', cli, 'plugin', '--profile', 'desktop', ...args], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, cwd: profile, windowsHide: true
    })
  } catch {
    throw Error('请完全退出 Harness 后重试，并检查插件管理器是否可用')
  }
  const result = inspectHarness()
  if (enable ? !result.intact : result.ready) throw Error('请在 Harness 插件管理中检查猫盐插件的启用状态')
  return result
}
