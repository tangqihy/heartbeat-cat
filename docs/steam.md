# Heartbeat Cat · Steam Windows x64

当前版本为 0.2.6 本机预览。仓库未配置正式 App ID 和 Depot ID，未登录合作伙伴后台或上传内容。普通 Windows 安装版继续走原有构建流程。Steam 版使用单独的免安装目录。

## 从仓库根目录构建

```powershell
npm.cmd ci --prefix desktop
npm.cmd ci --prefix clients/windows
npm.cmd ci --prefix web
npm.cmd run steam --prefix desktop
```

没有 App ID 时，设置页会显示「本机访客」。正式联调时，把平台分配的两个数字分别设为当前 PowerShell 进程的环境变量 `HEARTBEAT_STEAM_APP_ID` 和 `HEARTBEAT_STEAM_DEPOT_ID`，重新运行最后一行。打包脚本不会登录、上传或发布。

| 构建产物 | 用途 |
| --- | --- |
| `clients/windows/release/steam/win-unpacked/` | Windows x64 Depot 内容根目录，启动文件为 `My Heartbeat.exe`，保留完整目录 |
| `clients/windows/release/steam/achievements.csv` | 28 项成就的后台录入对照表，含 API Name、中文标题、说明和内部 ID |
| `clients/windows/release/steam/preview.vdf` | SteamPipe 预览脚本，未配置 ID 时保留占位符 |

预览脚本开启 `Preview`，仅用于生成清单和日志，未设置自动发布分支。SteamPipe 只映射 `win-unpacked`，不要上传上一级目录、预览压缩包、开发用 `steam_appid.txt` 或用户档案。参考 [Valve 构建与上传说明](https://partner.steamgames.com/doc/sdk/uploading)。

## 身份和启动

仅 Steam 版携带 `steamworks.js` 及其 Windows x64 动态库。主进程在加载配置和 SQLite 之前选择档案，按启动环境、SDK 返回的 App ID 和用户标识核对账号。未绑定 App ID、直接启动、SDK 初始化失败或无有效用户标识时，使用访客档案，采集和桌宠继续运行。普通安装版、访客、各个账号的进度分别保存，不自动合并。切换 Steam 账号前请先在托盘中退出桌宠。

- 账号本地档案位于 `%APPDATA%\HeartbeatCat\Profiles\<SteamID64>\`。
- 访客档案位于 `%APPDATA%\HeartbeatCat\Profiles\guest\`。
- 主进程中的账号显示名仅在设置页显示。游戏数据库使用本地设备和用户标识。
- Windows 上从 0.2.13 起，Steam 版与独立版在选择账号存档前共用单实例锁，避免重复采集和争用 AI 任务接口。两个版本均需升级。切换版本前，请从托盘退出当前版本。

## Steam Auto-Cloud

在 Steamworks 的云设置中先为开发者启用测试，设置每用户文件数与容量配额。仅添加下面这一条自动云规则。参考 [Valve 的根目录、用户变量和测试流程](https://partner.steamgames.com/doc/features/cloud)。

| 字段 | 值 |
| --- | --- |
| Root | `WinAppDataRoaming` |
| Subdirectory | `HeartbeatCat/Steam/{64BitSteamID}` |
| Pattern | `progress.json` |
| OS | Windows |
| Recursive | 关闭 |
| 建议配额 | 每用户 1 MiB，至少 1 个文件 |

不要使用通配符同步整个用户目录。客户端原子写入选定字段，Steam 在会话开始和结束时负责文件同步。设置页显示的是客户端检测到的启用状态，上传是否成功以 Steam 客户端为准。关闭云存档时账号仍可解锁成就。

| 范围 | 内容 |
| --- | --- |
| 同步 | 内置猫种、短围巾、窗口位置与比例、挂件紧凑和置顶状态、每日目标、等级、技能、衣柜数量、穿戴、已解锁成就 |
| 留在本机 | 数据库、应用使用记录、窗口标题、键鼠统计、交互分钟、一日回看截图和视频、任务细节、专注时间线、成就时间、未满级的经验进度、能量与代币、密钥和自定义图片 |

Steam 选定的新快照会恢复物品数量和穿戴，避免把合成消耗的物品重复加回。已取得成就合并，等级不降级。活动记录仍属于原设备。库存和穿戴在单个 SQLite 事务中恢复。发现未知版本、无效物品或穿戴不匹配时保留原文件，本次停止云写入。出现 Steam 文件冲突时，应先确认保留的版本。

## 成就

按生成的 CSV 配置 Steamworks 成就，并为每项配置解锁和锁定图标。API Name 以文件为准。23 项对应现有单机成就，另外 5 项对应首次完整专注、连续三天完整专注、首次完成任务、首次获得物品和首次开箱。连续专注按本机自然日计算，未达成前的逐日记录不跨设备同步。手动提前结束不计入完整专注。成就提交由数据库变更触发，隐藏桌宠仍可处理。提交失败会重试，重启后根据本地解锁记录核对。参考 [Valve 成就说明](https://partner.steamgames.com/doc/features/achievements)。

## 验收与发布前事项

已在 Windows x64 加载打包后的 Steam 和输入原生模块。使用隔离 Electron 档案验证访客启动、衣柜和看板。模拟 Steam 接口验证了跨设备恢复、成就补交、损坏存档回滚、初始化失败和关闭云同步。测试没有连接真实账号。

正式发布前仍需完成以下事项。

1. 绑定真实 App ID 和 Windows Depot ID。设置启动程序、成就、图标和云规则。
2. 按 [Steamworks SDK 初始化说明](https://partner.steamgames.com/doc/sdk/api) 从 Steam 测试分支启动。用两个账号检查隔离，在两台电脑之间验证换装、成就、云冲突和离线恢复。
3. 在无开发环境的 Windows x64 电脑复测普通权限全局输入、休眠、退出和卸载。按实际发布计划确认版本号、签名和商店素材。
4. 在商店说明和隐私说明中核对下方文案。此处是产品行为摘要，未代替正式隐私政策。

## 商店隐私说明草稿

猫盐使用普通桌面权限监听键鼠活动，为桌宠动画和本机统计提供反馈。统计按键和点击次数，不录入按键内容。应用名称与使用时长保存在本机，窗口标题记录和一日回看默认关闭。可以在设置中暂停采集。

启用 Steam 云存档时，仅同步选定的外观、布局、目标和解锁进度。活动明细、截图、密钥和自定义猫图不进入 Steam 云存档。[一日回看](client-windows.md#一日回看)仅在本机处理，不上传截图。从照片制作猫咪时，玩家确认上传后，猫盐服务器调用 OpenAI 生成形象。服务不可用时不在本机生成。直接导入透明 PNG 不上传。构建前配置 [HEARTBEAT_PET_SERVICE_ORIGIN](server.md#桌宠照片生成)。
