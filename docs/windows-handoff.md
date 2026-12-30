# Heartbeat Cat · Windows 开发交接

2026-12-30 核对。开发分支为 `product/heartbeat-cat`，交接前的代码提交为 `1321633`。后续在该分支最新提交上继续。macOS 上一次试用为本机开发签名的 beta.14，版本号由打包命令传入。Windows 安装包和实机采集仍待验证。

## 新机器启动

准备 Git、Node.js 22 LTS（至少 22.12，x64）和 npm。在已登录桌面的 Windows PowerShell 中运行。以下各段都从仓库根目录开始，首次克隆除外。

```powershell
git clone --branch product/heartbeat-cat https://github.com/tangqihy/heartbeat-cat.git
Set-Location heartbeat-cat
git status -sb
git log -3 --oneline
node -v
node -p "process.arch"
npm.cmd ci --prefix server
npm.cmd ci --prefix clients/windows
```

已有仓库时先检查本地改动。工作区干净后执行 `git fetch origin`、`git switch product/heartbeat-cat` 和 `git pull --ff-only`。保留未提交的工作。依赖在 Windows 本地安装，尤其是 Electron、SQLite 和 uiohook-napi。

终端一启动本机服务。仅用于回环地址开发时可留空 API_KEY。已有配置时先核对 HOST、PORT、DATABASE_PATH，避免误写已有数据库。

```powershell
if (!(Test-Path server/.env)) { Copy-Item server/.env.example server/.env }
npm.cmd run dev --prefix server
```

终端二检查服务并启动桌宠。

```powershell
Invoke-RestMethod http://127.0.0.1:3000/health
npm.cmd run dev --prefix clients/windows
```

确认 health 返回 ok。托盘设置中填写 `http://127.0.0.1:3000`，密钥与 server/.env 一致，保留 Windows 新设备 ID。新服务默认使用本机空库。Git 不会同步 Mac 的记录、装扮、授权、设置或本机钩子。需要旧记录时先备份，再通过数据管理恢复到单独的测试库。不要把密钥、数据库、截图、照片或个人配置放进 Git。

可选的网页看板在第三个终端依次运行 `npm.cmd ci --prefix web` 和 `npm.cmd run dev --prefix web`，打开 Vite 打印的地址。仅调动画时可以直接从桌面设置的高级设置开启开发者模式，进入 Pet Studio。

## 开发顺序和验收

先稳定现有体验，暂停新功能。此前 macOS 客户端跑过 36 项自动化测试。以下 Windows 项目待实测，记录系统版本、缩放、复现步骤和结果。

1. 先跑基线测试，启动开发版。分别选金渐层和短尾狸花，检查普通与围巾造型。待机后慢打、连打、打字中抚摸、连点、停手。检查下巴与肩颈、围巾与前爪、异常眨眼和回弹。用测试档案触发开发者模式的立即出游，留意真实掉落可能写入衣柜。双向检查转身、脚底滑动、尾巴、叼回物品与入柜一致性。当前转身由正面、45°、侧面三张原画分层拼接，视角交界处仍可能跳变。
2. 在普通权限下跨记事本、浏览器和编辑器打字、点击，确认桌宠即时响应和服务端心跳。对照纯前台停留、同一分钟多次输入、切换应用、锁屏恢复、离线重启补传。核对日视图和周报，前台停留与有输入的分钟分开统计。
3. 退出开发版，安装下方构建的 NSIS 包，重复上述关键步骤。验证 100%、150% 缩放和多屏边缘，确认右键、隐藏 UI、衣柜、重启设置。采集异常先查采集与同步诊断、uiohook-napi 解包和 resources/get-foreground.ps1。
4. 本地 API 和 watch 先用示例命令验证。Codex 与 Claude Code 的本机接入由用户在面板启用，保留原有 hooks，信任由用户确认。验证两个并行会话、等待授权、完成、取消和点击返回。Codex 设置跳转后仍需选择 Hooks。Windows 的协议处理程序和系统通知需单独实测。

```powershell
npm.cmd test --prefix clients/windows
npm.cmd test --prefix server
npm.cmd run dist --prefix clients/windows -- --win nsis --x64 --publish never
Get-ChildItem clients/windows/release -Filter *.exe
```

客户端运行时在另一个终端验证 CLI。

```powershell
node "$HOME/.heartbeat-cat/agents/heartbeat-cat.cjs" status
node "$HOME/.heartbeat-cat/agents/heartbeat-cat.cjs" watch --name "五秒测试" -- node -e "setTimeout(()=>{},5000)"
```

## 修改入口

- 桌宠以 `clients/windows/src/` 为根。动作采样在 `renderer/pet-studio/engine.js`，分层、遮挡和步态在 `renderer/pet-studio/turnaround.js`。出游时间线在 `renderer/outing/journey.js`，桌宠接入在 `renderer/bongo-cat/pet-trial.js`。修改后同时核对 Studio 和桌面实际效果。
- 输入与离线队列在 `main/input.ts`、`main/heartbeat-loop.ts`、`main/heartbeat-queue.ts`。掉落结算在 `server/src/services/outing.ts`。
- [桌面配置](client-windows.md) · [Pet Studio](pet-studio.md) · [接入协议](agent-api.md) · [钩子](agent-hooks.md) · [待办](roadmap.md) · [给 Windows Codex 的提示词](windows-prompt.md)
