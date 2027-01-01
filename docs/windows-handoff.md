# Heartbeat Cat · Windows 开发交接

开发分支为 `product/heartbeat-cat`。Windows 试用版基于 `cae0cb3`，macOS 上一次试用为本机开发签名的 beta.14，版本号由打包命令传入。

## AI 任务提醒候选包

Windows 安装器 SHA-256 为 `8F79CB17662FF4996004622404CCEAF4C7A0F4DDEDF67F85CFB05B99C100B982`，逐项核对 334 个文件。Steam 访客版 `Heartbeat-Cat-Steam-Agents-0.2.0-win-x64.zip` 共 338 个文件，SHA-256 为 `9188C8E1691CFFFF647D7B71B63573F95589C4AB23641D9D6D61928316E7E980`。两个包均未签名。

用隔离目录向实际回调脚本发送模拟事件。验证了 Windows PowerShell 命令、无外部 Node.js 的 Electron 回退、Codex 与 Cursor 并行、步数去重、六种动作、通知开关及移除接入时保留第三方回调。系统通知在测试中拦截并计数。尚未核验真实工具会话、系统通知中心和点击跳转。接入步骤见 [AI 任务与接入](agent-hooks.md)。

## Steam 预览版

构建入口、账号隔离、云规则和待实测项见 [Steam 接入与验收](steam.md)。0.2.0 x64 访客预览 ZIP 共 338 个文件，SHA-256 为 `0F3FFB12A24B628ECAC06FE0F778BC3104AFD0E08AFE29B58CDD416BB21D6272`。普通安装版使用原目录。

## Windows 独立试用版

全新安装后从开始菜单打开 **My Heartbeat**。本机模式使用 Electron 工作线程和内置 SQLite，存档仍在用户数据目录的 `heartbeat.db`。应用内打开「今日看板」，本地数据接口无需监听 3000 端口。已有自建服务配置、设备标识和离线队列保持不变。AI 任务接口仍使用单独的本机回环端口。详见[项目拆分与发布](desktop-server.md)。

桌宠底部显示本次启动的键鼠次数，日统计在活动挂件和看板里。右键可以缩放猫咪、暂停采集、打开衣柜或退出。拖动结束后才保存位置。输入采集不保存键入的内容，窗口标题和[一日回看](client-windows.md#一日回看)默认关闭。回看截图不外发，手动导出的视频未加密。

## 拆分后验收（2026-12-31）

- Windows x64 候选安装器 SHA-256 为 `DC6555F3D752BEF0368B9659A9BD5EF336D59CF7BB54905E6D2A0BE55A63F502`，未签名。解包核对 334 个文件，未覆盖当前使用中的安装版。
- 桌面自动化通过 61 项，跳过 1 项 Unix 信号测试。服务端使用两种 SQLite 适配器各通过 94 项。开发入口与构建产物均在临时端口和内存库验证。
- 隔离 Electron 档案加载打包后的资源，读取 42 个物品，重复提交后仍只有 40 次按键和 3 次点击。应用内看板成功导出并恢复测试备份。旧版创建的临时数据库保留用户 ID 和 108 次按键、8 次点击，重放旧记录返回 duplicate。两只猫在穿戴和卸下时，桌宠、挂件分别对比背包，8 组均相差 0 像素。

- 另在隔离档案加载打包后的主进程和衣柜，停用真实采集和任务接入，验证本机模式不显示好友码、社交技能或成就，每日分配三个单机任务。中断数据库工作线程后请求未转发至网络，约 10 秒后自动恢复，档案 ID 保持一致。

## 拆分前验收记录（2026-12-31）

- Windows 11 x64 10.0.26300，显示器缩放分别为 150% 和 100%。Node.js 22.15.0、Electron 45.6.1。Windows x64 NSIS 安装成功，本机测试包未签名。
- 自动化测试中桌面端 39 项通过，Windows 跳过 1 项 Unix 信号转发测试。原服务和内置 SQLite 各通过同一套 93 项用例。
- 隔离档案中，离线输入 5 次后在首轮心跳前退出。重启接入对应测试服务，队列从 1 降至 0。再次提交同一条记录收到 duplicate，库中只保留 1 份回执和 5 次按键。另测得随机掉落复古键盘，入柜 1 件，完成展示确认，保存搭配成功。
- 安装版中用试衣间切换金渐层、短尾狸花和短围巾。对齐位置、背景、缩放并冻结待机动作后，对比两侧 288 × 288 截图。短尾狸花两组完全一致，金渐层两组均只有一个像素相差一个色阶。出游预览核对了品种、围巾、离开和返回。任务面板试播与 CLI watch 通过，未改写个人 Hooks。
- 仍需验证手动跨应用长时间输入、跨屏拖动和边缘缩放、真实锁屏与休眠、全天离线与跨日，以及用户授权后的 Codex / Claude Code 实际会话跳转与系统通知。

### 候选包复验

2026-12-31 已安装并启动 x64 试用包，安装器 SHA-256 为 `10A1801B1B54F6C80A57CCB4FAF628F074E52894B9C2029927D9919B4BB3670C`。安装器内容、安装后的 353 个文件分别与 `win-unpacked` 比对通过。服务健康检查、看板和任务接口可用。后续同名候选包可能包含更新，以哈希区分。

从安装目录读取应用代码，在独立 Electron 环境冻结动作、统一背景，金渐层和短尾狸花分别试穿王冠、彩虹围巾和钢琴键盘。每只猫的桌面和背包 192 × 192 画面逐像素相同。此项不覆盖 Windows 实际透明窗口的合成效果。内容高度 561 像素时，保存按钮下缘位于 533 像素，试衣间猫咪保持原尺寸。

当前安装版保持运行，安装包副本保留在 `clients/windows/release/verified-10a1801b/`，后续构建单独输出到 `clients/windows/release/candidate/`。合并衣柜重复用例后，桌面端 61 项通过，1 项跳过。原服务和内置 SQLite 各通过 94 项测试。

新版试衣间安装包另存于 `clients/windows/release/verified-c5b8399c/`，SHA-256 为 `C5B8399C75CD01F45BAE94A0716BFCDC6FE19BD2348E811C4BD7215E93E1892B`。安装器的 353 个文件比对通过，未覆盖运行中的客户端。普通模式悬停显示底部状态栏，穿透模式保留状态栏。试衣间默认日间配色，可切换夜间。品种、短围巾和物品统一保存，试穿草稿只在衣柜内显示。

从候选包加载桌宠和衣柜，以隔离档案和模拟库存验证礼物试戴、服务端拒绝保存后保留草稿、重试同步、卸下颈饰后改用短围巾。944 × 700 和 662 × 551 窗口的保存栏均可见。两种品种、穿戴及卸下状态的 8 组等尺寸像素对比均为零差异。未用真实个人照片、外部生成服务或个人物品做验证。

候选包 `E4B0C908` 的 353 个文件比对通过，已将安装包另存到 `clients/windows/release/verified-e4b0c908/`。Windows 前台读取失败时保存查询开始之前的完整秒数，排除慢查询耗时。前台恢复时，下一次一秒轮询可重新开始计数。发现 LockApp 或 LogonUI 时立即停止计数和本地动作，不能仅因之后读不到窗口就判定已解锁。

隔离测试模拟 Windows 锁屏进程先于系统锁屏事件出现。使用候选包的内置服务和内存数据库，设备在锁屏期间注册成功，跨午夜的两条记录仍留在本机。恢复编辑器前台后收到两份回执，重复提交未增加日统计。未操作真实锁屏或切换用户。

在仓库根目录运行 `node clients/windows/scripts/verify-pixel-parity.cjs` 可检查已编译的工作区。检查本地候选包时，在命令最后加上 `clients/windows/release/candidate/win-unpacked/resources/app.asar`。脚本使用临时档案和离屏窗口，冻结动画并将画面统一到 192 × 192。分别对比金渐层、短尾狸花穿戴和卸下搭配时的桌宠、挂件与背包，任何像素差异都会使检查失败。脚本也检查切换品种和卸下装备是否实际改变画面。Windows 发布流程在安装前对打包内容执行同一检查。此项不覆盖真实屏幕缩放或透明窗口合成。

本机工作区和候选包 `E4B0C908` 各 8 组像素对比均为零差异。另在临时副本给桌宠单独加上灰度滤镜，检查发现 22,097 个像素不同并按预期返回失败。未运行远程发布流程。

出游返回时立即恢复桌宠。礼物提示在淡出前累计渲染约半秒，再确认已展示。跳帧跨过提示、锁屏、休眠、暂停采集或中途更换搭配时，尚未确认的礼物可在恢复后重播。物品在服务端首次结算时已经入柜，重播不会重复发放。

候选包 `6D105704` 的 353 个文件比对通过。用隔离的 Electron 离屏窗口完整播放两只猫的出游，核对王冠、彩虹围巾和礼物名，均按离开、返回、确认展示、结束的顺序各发送一次事件。单元测试覆盖跳帧、主动中止和迟到回执，内置 SQLite 的两项随机礼物与重放测试通过。未实际锁屏或休眠。

多任务提醒按工具、会话和状态核对当前与排队中的消息。任务恢复、取消、切换轮次或移除时撤下失效提示，仍待授权的任务按到达顺序优先显示。桌宠提醒不接收项目名、活动描述、轮次和原始会话 UUID。两只猫沿用背包像素动作点头，休息和出游期间只显示提示。

候选包 `0AFD0A30` 的 353 个文件比对通过。用隔离的 Electron 窗口模拟 Codex 与 Claude Code 同时等待授权，验证两个品种的提示切换、点击目标和取消后隐藏，并复测 32 组带提醒的双屏布局。未启用个人 Hooks，点击在本地测试中拦截，未实际跳转到 Codex。

在候选包中，跨屏拖动结束时按鼠标落点选屏，屏幕移除或工作区改变时重新限制窗口边界。小屏自动缩小，回到大屏恢复用户所选倍率。任务提示放在猫咪上方，展开资源栏也不遮住帽子。使用隐藏的透明窗口在 150% 横屏和 100% 竖屏间切换，覆盖 8 档缩放、两种显示模式、普通与模拟等待授权两种状态。64 组窗口与控件边界检查通过。实际鼠标跨屏拖动、物理拔屏和透明窗口最终合成仍需手动验证。

候选包 `0DE6B326` 的 353 个文件比对通过。客户端在用户数据目录的 `outfit-preview.json` 只保存最近一套已确认的像素搭配，内容为档案标识的散列、部位和物品 ID。切换设备、用户或服务时重新核对，内置服务仅更换端口不影响匹配。预览不含库存、SVG 或试穿草稿。离线时不能保存搭配，重连后以服务端档案为准。

在隔离档案中退出 Electron，再用独立进程模拟离线冷启动。金渐层和短尾狸花在桌宠、试衣间和活动挂件均恢复王冠、彩虹围巾和钢琴键盘。冻结动作并对齐背景后，桌宠与试衣间 192 × 192 画面两组逐像素相同。卸下后各窗口同步清空，重启不再显示旧衣服。此验证覆盖候选包的渲染和缓存代码，未重启当前安装版。

两只猫共用试衣间敲键动作。逐帧采样确认三个窗口的爪子都按整数像素移动，按下时键灯亮起，快速连击缩短抬爪，鼠标点击时点头眨眼。向候选包隔离窗口发送模拟输入消息，确认桌宠和挂件左右交替、休息时暂停动作、结束休息后首键恢复，未计数的输入不增加桌面数字。此项不涉及真实按键或个人配置。

隔离回环服务测试覆盖保存普通设置后继续收发 WebSocket 消息、未计数输入不外发、设备改名后重连一次。测试中模拟了输入和窗口，未替换运行中的安装版。

用空白内存库延迟设备注册，验证跨午夜两条离线记录在绑定前留在本机，绑定后收到两份回执。前一天累计键盘 5 次，后一天累计键盘 4 次、鼠标 1 次。重放第一条返回 duplicate，日统计未增加。关闭内置服务时等待 WebSocket 断开回调完成再关闭 SQLite，工作线程正常退出。另用模拟锁屏和切换设备测试验证旧记录留在对应队列，未向新服务补传。

## 新机器启动开发版

准备 Git、Node.js 22 LTS（至少 22.12，x64）和 npm。在已登录桌面的 Windows PowerShell 中运行。以下各段都从仓库根目录开始，首次克隆除外。

```powershell
git clone --branch product/heartbeat-cat https://github.com/tangqihy/heartbeat-cat.git
Set-Location heartbeat-cat
git status -sb
git log -3 --oneline
node -v
node -p "process.arch"
npm.cmd ci --prefix desktop
npm.cmd ci --prefix clients/windows
npm.cmd ci --prefix web
```

已有仓库时先检查本地改动。工作区干净后执行 `git fetch origin`、`git switch product/heartbeat-cat` 和 `git pull --ff-only`。保留未提交的工作。依赖在 Windows 本地安装，尤其是 Electron、SQLite 和 uiohook-napi。

独立版开发使用单独的用户数据目录，运行 `npm.cmd run dev --prefix desktop` 即可。以下两段仅供自建模式联调。

终端一启动自建服务。仅用于回环地址开发时可留空 API_KEY。已有配置时先核对 HOST、PORT、DATABASE_PATH，避免误写已有数据库。

```powershell
npm.cmd ci --prefix server
if (!(Test-Path server/.env)) { Copy-Item server/.env.example server/.env }
npm.cmd run dev --prefix server
```

终端二检查服务并启动桌宠。

```powershell
Invoke-RestMethod http://127.0.0.1:3000/health
npm.cmd run dev --prefix clients/windows
```

确认 health 返回 ok。托盘设置中填写 `http://127.0.0.1:3000`，密钥与 server/.env 一致，保留 Windows 新设备 ID。新服务默认使用本机空库。Git 不会同步 Mac 的记录、装扮、授权、设置或本机钩子。需要旧记录时先备份，再通过数据管理恢复到单独的测试库。不要把密钥、数据库、截图、照片或个人配置放进 Git。

开发时可以在第三个终端运行 `npm.cmd run dev --prefix web`，打开 Vite 打印的地址。安装包构建会一并编译看板和本机工作线程，依赖目录为 `desktop`、`clients/windows` 和 `web`。仅调动画时可以直接从桌面设置的高级设置开启开发者模式，进入 Pet Studio。

## 开发顺序和验收

先稳定现有体验，暂停新功能。此前 macOS 客户端跑过 36 项自动化测试。以下 Windows 项目待实测，记录系统版本、缩放、复现步骤和结果。

1. 先跑基线测试，启动开发版。分别选金渐层和短尾狸花，检查普通、短围巾、彩虹围巾和极光围巾造型。待机后慢打、连打、打字中抚摸、连点、停手。检查下巴与肩颈、围巾与前爪、异常眨眼和回弹。用测试档案触发开发者模式的立即出游，留意真实掉落可能写入衣柜。双向检查转身、脚底滑动、叼回物品与入柜一致性。出游沿用背包正面像素猫，通过重心和前爪表现方向，键盘留在原地。
2. 在普通权限下跨记事本、浏览器和编辑器打字、点击，确认桌宠即时响应和服务端心跳。对照纯前台停留、同一分钟多次输入、切换应用、锁屏恢复、离线重启补传。核对日视图和周报，前台停留与有输入的分钟分开统计。
3. 退出开发版，安装下方构建的 NSIS 包，重复上述关键步骤。验证 100%、150% 缩放和多屏边缘，确认右键、隐藏 UI、衣柜、重启设置。采集异常先查采集与同步诊断、uiohook-napi 解包和 resources/get-foreground.ps1。
4. 本地 API 和 watch 先用示例命令验证。Codex、Cursor 与 Claude Code 的本机接入由用户在面板启用，保留原有 hooks，信任由用户确认。验证两个并行会话、等待授权、完成、取消和点击返回。Codex 设置跳转后仍需选择 Hooks。Windows 的协议处理程序和系统通知需单独实测。

```powershell
npm.cmd test --prefix clients/windows
npm.cmd ci --prefix server
npm.cmd test --prefix server
$env:HEARTBEAT_DESKTOP_TEST='1'
try { npm.cmd test --prefix server } finally { Remove-Item Env:HEARTBEAT_DESKTOP_TEST }
npm.cmd run dist --prefix desktop
Get-ChildItem clients/windows/release -Filter *.exe
./clients/windows/scripts/verify-windows-release.ps1 -ReleaseDir ./clients/windows/release -VerifyOnly
```

运行中的试用版可用 `-VerifyOnly` 检查新包。脚本用支持 NSIS 的完整 7-Zip 解开外层和内层 x64 压缩包，对照同目录的 `win-unpacked` 逐文件核对 SHA-256，包括单独存放的媒体。候选包改用 `-ReleaseDir ./clients/windows/release/candidate`。省略 `-VerifyOnly` 将实际运行安装器，只在隔离的验收环境使用。

客户端运行时在另一个终端验证 CLI。

```powershell
node "$HOME/.heartbeat-cat/agents/heartbeat-cat.cjs" status
node "$HOME/.heartbeat-cat/agents/heartbeat-cat.cjs" watch --name "五秒测试" -- node -e "setTimeout(()=>{},5000)"
```

## 修改入口

- 桌宠以 `clients/windows/src/` 为根。**以背包试衣间的像素猫为视觉基准**。桌面、挂件、衣柜和出游共用 `renderer/bongo-cat/pixel-stage.js`、`pixel-cat.css` 和 `pixel-outfit.js`。出游时间线在 `renderer/outing/journey.js`，动作在 `traveller.js`。仅用户主动试演时由 `renderer/bongo-cat/pet-trial.js` 临时覆盖。普通外观切换不能触发 Studio 立绘。
- 输入与离线队列在 `main/input.ts`、`main/heartbeat-loop.ts`、`main/heartbeat-queue.ts`。掉落结算在 `shared/src/services/outing.ts`。
- [桌面配置](client-windows.md) · [Pet Studio](pet-studio.md) · [接入协议](agent-api.md) · [钩子](agent-hooks.md) · [待办](roadmap.md) · [给 Windows Codex 的提示词](windows-prompt.md)
