# 猫盐 Heartbeat Cat · Mac 录制交接

请全程使用中文。直接在这台 Mac 上拉取、构建并启动猫盐桌面客户端，准备录制《下班前还有一件事》的真实桌面素材。完成后保持桌宠运行，由我亲自录制。只处理环境依赖和本机授权，不修改项目逻辑。遇到代码问题请记录具体错误和提交号，交回开发机修复。不发布版本，不上传截图、视频或用户数据。

## 取得代码

仓库为 https://github.com/tangqihy/heartbeat-cat.git，目标分支为 `product/heartbeat-cat`。不要使用默认的 main。若已有本地仓库，先检查远端、当前分支、未提交改动和本地独有提交。可以安全快进时使用 `git pull --ff-only origin product/heartbeat-cat`。已有改动、分叉或其他版本在用时，从目标远端另建干净目录，不覆盖原工作区。首次可运行以下命令。

```sh
git clone --branch product/heartbeat-cat --single-branch https://github.com/tangqihy/heartbeat-cat.git heartbeat-cat-mac
cd heartbeat-cat-mac
git status --short --branch
git rev-parse HEAD
```

阅读 [Mac 实录单](../marketing/timelines/mac-shoot-v1.md)、[45 秒剪辑提示词](../marketing/timelines/mac-edit-prompt-v1.txt)、[桌面版构建说明](desktop-server.md) 和 [桌面功能与权限](client-windows.md)。桌面版本以当前分支的 clients/windows/package.json 为准，设置里可核对版本号和构建号。片尾素材有 [透明标志](../marketing/steam/logo-1280x768.png) 和 [六猫横幅](../marketing/assets/banner-1920x640.png)。

## 构建并运行

在仓库根目录使用原生架构的 Node.js 22.12 或以上的 22.x、npm 和 Xcode Command Line Tools。检查 `uname -m`、`node -p process.arch` 和 `xcrun --find clang`。Apple 芯片使用 arm64，Intel 使用 x64。先退出已经打开的猫盐，避免覆盖运行中的应用。

```sh
bash scripts/mac-recording.sh
```

脚本安装锁定的依赖、编译原生键鼠模块和内置看板、构建当前架构的 `猫盐.app`，再检查原生模块与内存数据库的健康接口。检查通过后自动打开应用，可关闭终端。此版本使用本地临时签名，供本机录制，未做对外分发公证。无需另开服务、填写密钥或登录 Steam。

授权后重启或下次继续拍摄时，复用同一个应用，避免重复构建导致系统重新确认权限。只有更新代码时才重新构建。

```sh
bash scripts/mac-recording.sh open
```

- Apple 芯片的应用在 `clients/windows/release/recording/mac-arm64/猫盐.app`，Intel 在 `clients/windows/release/recording/mac/猫盐.app`。
- 本机录制档案在 `~/Library/Application Support/heartbeat-cat-recording`。请保留旧档案，不导入私人统计，不向数据库注入物品。首次运行检查设置中的版本号和「本机存储」。需要打开设置时点击菜单栏图标或按 Command + 逗号。
- 录制档案隔离猫咪和活动数据。AI 任务桥接仍使用当前系统账户的 `~/.heartbeat-cat/agents`，不要同时启动另一份客户端，也不要自动安装插件或修改 Hooks。录前检查任务名称和通知是否适合出镜。照片生成尚未部署，跳过上传镜头。

## 授权原则

| 要拍的内容 | 操作 |
| --- | --- |
| 跨应用打字、鼠标反馈 | 在猫盐设置的「键鼠权限」点击「开启输入监控」，在系统设置的「隐私与安全性 → 输入监控」允许「猫盐」。返回设置确认就绪，必要时完全退出后使用上面的 open 命令。 |
| 桌宠、换装、出游、活动挂件、看板 | 无需开启窗口标题、辅助功能或一日回看。 |
| 任务系统提醒 | 仅在需要时允许猫盐发送通知。专注模式可能隐藏横幅，先检查录屏中是否包含私人信息。 |
| 前台窗口标题 | 默认关闭。确需录制时再勾选，并从提示进入「辅助功能」。没有授权仍可统计应用名称和使用时长。 |
| 一日回看 | 默认关闭。只有本人主动确认后才向系统申请屏幕录制权限。授权并重启后请检查开关，首次拒绝时需要手动重新开启。截图仅保存在本机。 |
| 宣传片实录 | 使用系统录屏或本人选择的录屏软件。按需授权录屏软件，录制桌宠画面无需给猫盐开启一日回看或麦克风。 |

## 录制前验收

1. 确认桌宠可见、可拖动。切到本地文本编辑器测试敲键、停手、复敲和轻点抚摸。若点不动，检查菜单栏的鼠标穿透。无法自行验证的动作单独标记。
2. 打开衣柜，核对六只猫和当前拥有的衣物。保存搭配后查看桌宠，核对外观和动作。打开活动挂件和本机看板，检查专注入口。一日回看仅确认入口和默认关闭状态，未经我主动选择不要开始采集。任务提醒只检查已有接入，缺少真实事件就跳过，不要把试播录成正式画面。
3. 保留真实壁纸。在本机准备一个不含个人信息的纯文本演示文件，两行分别写「- [ ] 摸猫」和「留言给猫：」。左侧放编辑器，右下方放猫，底部留白供 16:9 裁切。布置完成后关闭遮挡画面的调试窗口，保留启动进程。
4. 正式录制由我操作。提醒我按 Shift + Command + 5 录制整个显示器，先试录十秒确认悬浮猫、键声和文字同框。回看窗口有内容保护，录成黑屏就略过，不关闭保护。所有素材只留在本机。
5. 最后简短报告分支、实际提交号、运行版本、通过和未验证的项目、仍需我操作的权限，以及下次启动命令。勿推送改动或发版。
