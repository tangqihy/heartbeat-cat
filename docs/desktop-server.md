# 桌面版与服务端

Heartbeat Cat 保留一个仓库。Windows 独立版和自建服务分别安装依赖、构建和发布。二者共用数据格式与规则，不会自动互传数据。

| 目录 | 职责 |
| --- | --- |
| `desktop/` | 独立版构建入口、SQLite 适配、工作线程和事件转发 |
| `clients/windows/` | Windows 与 macOS 共用的 Electron 外壳、窗口、输入采集、AI 任务与像素渲染 |
| `shared/src/` | 数据库结构、记录回执、统计、物品、出游、成就、备份与两端共用的请求处理 |
| `shared/data/` | 道具、图标、成就、分类与成长配置 |
| `server/` | HTTP 服务、鉴权、WebSocket、好友、多人互动和排行榜 |
| `web/` | 看板前端。自建服务另提供官网和演示视频 |

## Windows 独立版

在仓库根目录运行以下命令。构建时无需安装 `server/` 的依赖。

```powershell
npm.cmd ci --prefix desktop
npm.cmd ci --prefix clients/windows
npm.cmd ci --prefix web
npm.cmd run dev --prefix desktop
```

独立开发档案位于 `%APPDATA%\heartbeat-cat-local-dev`。正式安装包仍用之前的 Electron 用户数据目录，数据库为 `heartbeat.db`。已配置自建地址的旧档案按原模式启动。独立版沿用本机队列标识 `local:desktop`，旧配置中保留的地址不会收到本机记录。两个模式之间只通过用户明确选择的备份恢复转移记录，恢复会覆盖目标库。

主进程把请求交给工作线程，通过 Fastify 的 `inject` 调用共享处理逻辑。数据接口不监听端口，工作线程无法接收请求时，采集记录留在本机队列。成就和升级事件通过线程消息传回桌宠。内置看板在隔离窗口中使用 `heartbeat://dashboard/`，由当前应用提供页面和数据。独立版隐藏好友、排行榜、社交技能和社交成就。每日任务会跳过好友互动，并保留已有社交记录。

Codex 和 Claude Code 的[本机任务接口](agent-api.md)仍使用独立的回环端口和令牌。[一日回看](client-windows.md#一日回看)完全在本机运行。另有独立的照片生成功能，仅在选择并确认上传猫咪照片后调用生成服务。

## 照片生成本地联调

在仓库根目录安装 server 和 clients/windows 依赖，确保未设置 HEARTBEAT_PET_SERVICE_ORIGIN，运行以下命令。

```powershell
npm.cmd run build --prefix clients/windows
node scripts/check-photo-local.cjs
```

脚本在回环地址启动临时服务，用独立 Electron 档案读取仓库示例照片，走客户端的图片转换与 HTTP 上传。服务端使用内存数据库和固定的三花猫双表情，核对两次图片编辑请求及第二次提交的 429 提示，完成后关闭进程。无需填写密钥。此检查不验证真实模型效果，正式包未配置服务地址时仅允许导入透明 PNG。

## 自建服务

在仓库根目录运行以下命令。只用 API 时可省略 Web 两步。服务端不需要 Electron 或桌面运行时依赖。

```powershell
npm.cmd ci --prefix server
npm.cmd ci --prefix web
npm.cmd run build --prefix web
npm.cmd run build --prefix server
npm.cmd start --prefix server
```

默认地址为 `http://127.0.0.1:3000`。在另一个终端运行 `npm.cmd run dev --prefix clients/windows` 测试自建模式。保留现有服务的数据库和 API 密钥。部署时使用仓库根目录的 Dockerfile，手工部署需同时提供 `server/dist`、服务端生产依赖和相邻的 `shared/data`。托管看板时还需 `web/dist`。

## 构建与发布

- 在 Windows 运行 `npm.cmd run dist --prefix desktop`，生成 `clients/windows/release/` 下的 x64 NSIS 包和解包目录。此命令不会发布版本。
- `v*` 标签只触发客户端发布。`server-v*` 标签触发服务端镜像构建和已有的部署流程。桌面版本更新无需部署服务端。
- 共用规则改动需用两个 SQLite 适配器验证。命令与验收结果见 [Windows 交接](windows-handoff.md)。
