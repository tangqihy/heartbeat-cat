# Heartbeat Cat

把多台设备的应用使用记录放在一个看板里。Windows 和 macOS 支持独立的桌面活动挂件，以及随键鼠活动打拍子、累积能量并解锁装扮的桌面猫咪。Linux、Steam Deck 和 iOS 可以接入使用统计。

## 产品官网和短片

启动服务后访问 [官网](http://127.0.0.1:3000/hello/) 或 [32 秒产品短片](http://127.0.0.1:3000/hello/heartbeat-cat.mp4)。根路径仍是活动看板。官网使用演示数据，敲键互动只在页面内运行。运行 `npm run build --prefix web` 时，会从桌面客户端复制猫咪素材。可单独将 `web/dist/hello/` 的内容发布到静态站点，无需公开看板和 API。

## 快速开始

需要 Node.js 22.12 或以上版本（Docker 方式只需要 Docker Compose）。从仓库根目录运行：

```sh
npm ci --prefix server
npm ci --prefix web
npm run build --prefix web
npm run build --prefix server
cd server
npm start
```

打开 [http://127.0.0.1:3000](http://127.0.0.1:3000)，进入「设备」查看接入方法。这个启动方式监听本机回环地址，数据库保存在 `server/heartbeat.db`。开发时可用 `npm run dev --prefix server` 和 `npm run dev --prefix web` 分别启动 API 和看板。

## 接入设备

- **Windows / macOS**：在 `clients/windows` 运行 `npm ci` 和 `npm run dev`。从托盘或菜单栏打开设置，填入服务器地址和 API Key。详见 [桌面客户端指南](docs/client-windows.md)。
- **Linux / Steam Deck**：在 `clients/linux` 复制 `.env.example` 为 `.env`，给设备设置独立 ID，运行 `npm ci` 和 `npm start`。详见 [Linux 指南](docs/client-linux.md)。
- **iOS**：按 [iOS 快捷指令指南](docs/client-ios.md) 配置应用打开和关闭两条自动化。

桌面端连续送达两次心跳后，活动时长会出现在看板。iOS 通过关闭事件确定时长。应用使用记录按浏览器当地日期统计，多设备同时使用的时长逐台累加。

## 自托管

在仓库根目录生成一个密钥，再启动 Compose。已有 `.env` 时，编辑其中的 `API_KEY` 以保留其他设置。

```sh
test -e .env || (umask 077; echo "API_KEY=$(openssl rand -hex 32)" > .env)
docker compose up -d --build
```

Compose 将 SQLite 存在 `heartbeat-data` 卷中，默认发布到宿主机的 `127.0.0.1:3000`。跨设备访问时，通过内网或 HTTPS 反向代理接入；反向代理需转发 `/ws` 的 WebSocket 握手。看板和客户端使用同一个实例密钥，每个持有密钥的人都可以访问整个实例。适合个人和可信设备使用。

窗口标题在当前桌面和 Linux 客户端中默认关闭。若主动启用截图描述，截图会发给 Anthropic，服务端保存返回的文字描述。键鼠采集保存的是计数。

升级已有实例时，先用 SQLite 的 `.backup` 做备份，保留原数据库路径。启用了 API Key 的实例需要同时更新桌面客户端，确保 WebSocket 和其他 API 使用同一个密钥。

## 文档

- [产品开发待办](docs/roadmap.md)

- [服务端、API 和备份](docs/server.md)
- [Web 看板和日期口径](docs/web.md)
- [GitHub 仓库](https://github.com/tangqihy/heartbeat-cat)
