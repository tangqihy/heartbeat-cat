# Windows 和 macOS 桌面客户端

桌面端提供应用使用记录、键鼠输入计数和 Bongo Cat 悬浮窗。仓库中的目录保留为 `clients/windows`，Windows 和 macOS 共用这个 Electron 应用。

## 从源码启动

安装 Node.js 22.12 或更高版本，然后在仓库根目录运行：

```sh
npm ci --prefix clients/windows
npm run dev --prefix clients/windows
```

首次打开托盘或菜单栏里的「设置」，填入运行看板时使用的服务器地址和 API Key。每台新设备会生成独立的设备 ID。已接入的设备保留原 ID 即可继续使用已有记录和猫咪档案。Windows 客户端需要在已登录的桌面会话中运行；macOS 需要按系统提示授予辅助功能、输入监控以及查询前台应用所需的自动化权限。

打开看板的「设备」确认最近心跳。连续收到两次有效心跳后可以查看应用时长。修改服务器地址或设备 ID 会重新连接并加载对应设备的猫咪档案。

## 数据采集

输入钩子统计键鼠次数。默认仅上报前台应用名称，设置中可单独开启窗口标题。启用 AI 截图描述后，客户端会把选定的截图发送给 Anthropic，服务端保存返回的描述。锁屏期间会跳过截图。

## 本机打包

```sh
npm run dist --prefix clients/windows
```

产物写入 `clients/windows/release`。跨平台原生模块、代码签名和 macOS 公证需要在目标发行环境中验证。
