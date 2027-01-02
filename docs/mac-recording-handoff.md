# 猫盐 Heartbeat Cat · Mac 录制交接

请全程使用中文。直接在这台 Mac 上拉取、构建并启动猫盐桌面客户端，准备录制《下班前还有一件事》的真实桌面素材。完成后保持桌宠运行，由我亲自录制。先解决阻碍启动和录制的问题，暂不新增功能，不发布版本，不上传截图、视频或用户数据。

## 取得代码

仓库为 https://github.com/tangqihy/heartbeat-cat.git，目标分支为 `product/heartbeat-cat`。不要使用默认的 main。若已有本地仓库，先检查远端、当前分支、未提交改动和本地独有提交。可以安全快进时使用 `git pull --ff-only origin product/heartbeat-cat`。已有改动、分叉或其他版本在用时，从目标远端另建干净目录，不覆盖原工作区。首次可运行以下命令。

```sh
git clone --branch product/heartbeat-cat --single-branch https://github.com/tangqihy/heartbeat-cat.git heartbeat-cat-mac
cd heartbeat-cat-mac
git status --short --branch
git rev-parse HEAD
```

阅读 [Mac 实录单](../marketing/timelines/mac-shoot-v1.md)、[45 秒剪辑提示词](../marketing/timelines/mac-edit-prompt-v1.txt)、[桌面版构建说明](desktop-server.md) 和 [桌面功能与权限](client-windows.md)。桌面版本以当前分支的 clients/windows/package.json 为准，设置里应能看到开发版、版本号和构建号。片尾素材有 [透明标志](../marketing/steam/logo-1280x768.png) 和 [六猫横幅](../marketing/assets/banner-1920x640.png)。

## 构建并运行

在仓库根目录使用与 Mac 原生架构一致的 Node.js 22.12 或以上的 22.x、npm 和 Xcode Command Line Tools。确认 `uname -m`、`node -p process.arch`、`xcode-select -p`、`xcrun --find clang`。Apple 芯片优先使用 arm64。缺依赖就安装或修复，遇到系统授权界面时告诉我具体要点哪里。

```sh
unset HEARTBEAT_PET_SERVICE_ORIGIN ELECTRON_RUN_AS_NODE
npm ci --prefix desktop
npm ci --prefix web
npm ci --prefix clients/windows
node -e 'console.log(require("./clients/windows/node_modules/electron"))'
npm run bundle --prefix desktop
npm test --prefix clients/windows
file clients/windows/dist/native/heartbeat-input.node
npm run start --prefix clients/windows -- --local-desktop
```

请在可持续运行的终端会话启动最后一条命令，保留日志在本机。若测试提前失败，先排查并补跑 `npm run build --prefix clients/windows`，确认构建通过再启动。平时可直接用 `npm run dev --prefix desktop` 重新构建并运行。两种方式选其一，不要同时开两个客户端。

- `clients/windows` 是 Windows 和 macOS 共用的 Electron 客户端。Mac 编译会调用 clang 生成原生键鼠模块。仓库根目录没有统一的 npm 安装入口。
- 录制使用 `--local-desktop`。看板和 SQLite 服务内置运行，不需要另开服务器、填写 API Key 或登录 Steam。不要单独执行不带这个参数的客户端启动命令，也不要运行 Windows 的 dist 命令。
- 开发档案位于 `~/Library/Application Support/heartbeat-cat-local-dev`。若已有档案，先检查存储模式，避免启动旧的自建模式或展示私人数据。不要清空用户原有档案、改写个人工具的 Hooks 或向数据库注入物品。使用空白档案时只展示实际拥有的装扮。服务端照片生成尚未部署，跳过上传镜头。
- 日志应显示「本机存储」。如果只有菜单栏图标，在菜单栏选择显示桌宠。第一次启动可能先显示设置。权限请从猫盐设置的「键鼠权限」检查，按 macOS 提示在「隐私与安全性 → 输入监控」授权实际启动的应用，必要时完全退出本次开发版后原命令重启。麦克风与录屏权限在用户准备录制时按需处理。

## 录制前验收

1. 确认桌宠可见、可拖动。切到本地文本编辑器测试敲键、停手、复敲和轻点抚摸。若点不动，检查菜单栏的鼠标穿透。无法自行验证的动作单独标记。
2. 打开衣柜，核对六只猫和当前拥有的衣物。保存搭配后查看桌宠，核对外观和动作。打开活动挂件和本机看板，检查专注入口。一日回看仅确认入口和默认关闭状态，未经我主动选择不要开始采集。任务提醒只检查已有接入，缺少真实事件就跳过，不要把试播录成正式画面。
3. 保留真实壁纸。在本机准备一个不含个人信息的纯文本演示文件，两行分别写「- [ ] 摸猫」和「留言给猫：」。左侧放编辑器，右下方放猫，底部留白供 16:9 裁切。布置完成后关闭遮挡画面的调试窗口，保留启动进程。
4. 正式录制由我操作。提醒我按 Shift + Command + 5 录制整个显示器，先试录十秒确认悬浮猫、键声和文字同框。回看窗口有内容保护，录成黑屏就略过，不关闭保护。所有素材只留在本机。
5. 最后简短报告分支、实际提交号、运行版本、通过和未验证的项目、仍需我操作的权限，以及下次启动命令。遇到问题先排查修复，勿推送新改动或发版。
