# 服务端文档

可选的自建服务负责多设备心跳、SQLite 存储、网页看板、好友和排行榜。Windows 独立版通过共享代码在本机处理活动记录。构建目录和运行模式见[桌面版与服务端](desktop-server.md)。

---

## 系统要求

| 项目 | 要求 |
|------|------|
| Node.js | 22.12 或以上 |
| 操作系统 | Linux（推荐 Ubuntu 22.04）、macOS、Windows |
| 磁盘空间 | 数据库约 1 MB / 10 万条 session（可忽略不计） |
| 内存 | 最低 256 MB（单进程） |

---

## 快速开始

```bash
cd server
cp .env.example .env       # 复制配置模板
# 编辑 .env，至少修改 API_KEY
npm install
npm run dev                # 开发模式（自动重载）
```

访问 `http://localhost:3000/health`，返回 `{"ok":true}` 即为启动成功。

---

## 配置说明（.env）

| 变量 | 必填 | 默认值 | 说明 |
|------|:----:|--------|------|
| `API_KEY` | 生产或非回环地址 | — | 所有数据 API 和 WebSocket 共用实例密钥。用 `openssl rand -hex 32` 生成 |
| `PORT` | | `3000` | HTTP 监听端口 |
| `HOST` | | `127.0.0.1` | 监听地址。可在同机使用 HTTPS 代理对外提供服务 |
| `DATABASE_PATH` | | `./heartbeat.db` | SQLite 文件路径，相对于 server/ 目录 |

**.env 示例：**
```dotenv
API_KEY=                         # 填入 openssl rand -hex 32 生成的密钥
PORT=3000
HOST=127.0.0.1
DATABASE_PATH=./heartbeat.db
```

---

## 生产部署

### 方式一：PM2（推荐）

PM2 是 Node.js 的进程管理器，支持开机自启、日志管理、崩溃重启。

```bash
# 1. 构建
npm run build

# 2. 全局安装 PM2
npm install -g pm2

# 3. 启动
pm2 start dist/index.js --name heartbeat-server

# 4. 开机自启
pm2 save
pm2 startup          # 按提示执行输出的命令

# 常用管理命令
pm2 status           # 查看运行状态
pm2 logs heartbeat-server    # 查看日志
pm2 restart heartbeat-server # 重启
pm2 stop heartbeat-server    # 停止
```

### 方式二：systemd

```bash
# 1. 构建
npm run build

# 2. 创建服务文件
sudo nano /etc/systemd/system/heartbeat.service
```

```ini
[Unit]
Description=My Heartbeat Server
After=network.target

[Service]
Type=simple
User=ubuntu
WorkingDirectory=/home/ubuntu/my-heartbeat/server
ExecStart=/usr/bin/node dist/index.js
EnvironmentFile=/home/ubuntu/my-heartbeat/server/.env
Restart=on-failure
RestartSec=10

[Install]
WantedBy=multi-user.target
```

```bash
# 3. 启用并启动
sudo systemctl daemon-reload
sudo systemctl enable --now heartbeat

# 查看状态和日志
sudo systemctl status heartbeat
sudo journalctl -u heartbeat -f
```

---

## 前端集成（一体化部署）

服务端会自动检测并托管 `web/dist`，无需单独的 Web 服务器：

```bash
# 1. 先构建前端
cd web && npm run build && cd ..

# 2. 启动服务端（同时托管 API 和前端）
cd server && npm start
```

浏览器访问 `http://your-vps:3000` 即可看到看板。

---

## Nginx 反向代理 + HTTPS（推荐生产环境）

用 Nginx 做反向代理可以添加 HTTPS 和域名访问。

### 安装证书（Let's Encrypt）

```bash
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d heartbeat.yourdomain.com
```

### Nginx 配置

```nginx
server {
    listen 443 ssl;
    server_name heartbeat.yourdomain.com;

    ssl_certificate     /etc/letsencrypt/live/heartbeat.yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/heartbeat.yourdomain.com/privkey.pem;

    location / {
        proxy_pass         http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header   Host $host;
        proxy_set_header   X-Real-IP $remote_addr;
        proxy_set_header   Upgrade $http_upgrade;
        proxy_set_header   Connection 'upgrade';
    }
}

server {
    listen 80;
    server_name heartbeat.yourdomain.com;
    return 301 https://$host$request_uri;
}
```

```bash
sudo nginx -t && sudo systemctl reload nginx
```

配置完成后，将所有客户端的 `SERVER_URL` 改为 `https://heartbeat.yourdomain.com`。

---

仓库的 `server-v*` 标签触发服务端镜像构建与部署，`v*` 标签仅触发客户端发布。若配置了自动部署，`DEPLOY_KNOWN_HOSTS` 需保存经确认的服务器 SSH 主机密钥，`API_KEY` 使用 `openssl rand -hex 32` 生成的值。自动部署的容器同样通过服务器回环地址接入反向代理。

## API 参考

所有时间戳均为 **Unix 秒级时间戳**。除 `/health` 和页面资源外，启用密钥的实例需要对 API 和 WebSocket 握手发送 `Authorization: Bearer <API_KEY>`。

### POST /api/heartbeat

上报心跳数据。所有客户端通过此接口报告当前前台应用。

**请求头：**
```
Authorization: Bearer <API_KEY>
Content-Type: application/json
```

**请求体：**
```jsonc
{
  "device_id":   "work-pc",          // 必填，设备唯一标识
  "device_name": "Work PC",          // 必填，显示名称
  "device_type": "windows",          // 可选：windows | linux | ios | unknown
  "app_name":    "Google Chrome",    // 必填，当前前台应用名称
  "app_title":   "GitHub - Chrome",  // 可选，窗口标题
  "timestamp":   1796817605,         // 可选，缺省取服务器时间
  "interval_start": 1796817590,      // 可选，桌面端显式前台区间起点，timestamp 为区间终点
  "segment_id":  "observation-id",    // 桌面端观察区间，空闲、暂停或重启后换新
  "input_date":  "2026-12-09",        // 桌面端采集所在地的自然日，补传时使用采集日
  "interaction_minutes": [1796817600], // 可选：发生过键鼠输入的分钟起始 Unix 秒，值须为 60 的倍数
  "input_events": {                  // 可选，本次间隔内的输入计数
    "keyboard": 42,
    "mouse": 8
  },
  "ai_context": {                    // 可选，AI 生成的画面描述
    "activity_type": "work",
    "description": "Writing TypeScript in VS Code",
    "details": "Implementing the heartbeat Windows client",
    "apps_visible": ["VS Code", "Terminal"],
    "is_idle": false
  }
}
```

同时发送 `timestamp` 和 `segment_id` 的桌面心跳会收到 `{"ok":true,"result":"accepted"}`。`duplicate` 表示该心跳已接收，`erased` 表示记录属于已删除的范围，`stale` 表示时间戳落后于已登记的心跳，或同一秒已有另一条记录。后三种结果均不会重复增加活动、键鼠或奖励。离线补传的每日资源统计使用 `input_date`，旧客户端未提供该字段时按采样时间的服务器本地日期统计。

iOS 快捷指令可发送 `event: "open"` 或 `event: "close"`。iOS 和未提供区间标识的客户端继续收到 `{"ok":true}`。

新版桌面端会先检查 `/health` 的 `heartbeat_receipts` 能力，再发送带稳定 `sample_id` 的心跳。服务端在同一个事务里入账并保存回执，成功响应会回传 `sample_id`。即使后续心跳已经入账，重试已处理的记录仍会返回 `duplicate`。被删除的区间优先返回 `erased`。

提供 `interval_start` 时，`app_name` 对应整个 `[interval_start, timestamp)` 前台区间。端点使用 Unix 秒，区间最多 30 秒，并且不能跨入已删除的历史范围。新客户端和服务端应一起升级。日视图及周报都按浏览器提供的本地日界线切分前台区间，并分别统计结束了的交互分钟。

---

`interaction_minutes` 只传去重后的 UTC 分钟起点，最多 6 项，每项须在采样所属分钟及此前 5 分钟之内。具备分钟采集能力的客户端可用空数组上报无输入，旧客户端省略此字段。SQLite 每台设备每分钟只保留是否发生过输入。日视图响应的 `interaction_minutes` 为整数或 `null`，周报响应的 `interaction.current` 和 `interaction.previous` 为星期一到星期日各 7 项。两种响应都只统计已结束的分钟；`null` 表示这个时段未收到分钟级记录。

### GET /api/devices

获取所有已注册设备列表，按最后心跳时间倒序。

**响应示例：**
```json
[
  { "id": "work-pc", "name": "Work PC", "type": "windows", "last_seen": 1700000000 },
  { "id": "iphone",  "name": "iPhone",  "type": "ios",     "last_seen": 1699999000 }
]
```

---

### GET /api/usage/summary

获取时间范围内各应用的总使用时长。

**查询参数：**

| 参数 | 必填 | 说明 |
|------|:----:|------|
| `start` | ✅ | 起始 Unix 时间戳（秒） |
| `end` | ✅ | 结束 Unix 时间戳（秒） |
| `user_id` | | 仅查询指定猫咪档案关联的设备 |
| `device_id` | | 指定设备；省略或填 `all` 表示全部设备 |

**响应示例：**
```json
[
  { "app_name": "Google Chrome", "total_duration": 11700, "total_keyboard": 3200, "total_mouse": 840 },
  { "app_name": "VS Code",       "total_duration": 7200,  "total_keyboard": 8100, "total_mouse": 120 }
]
```

---

### GET /api/usage/timeline

返回与范围相交的会话，并裁剪到查询起止时刻。跨边界会话的键鼠次数按时长分摊。

**查询参数：** 同 `/api/usage/summary`

**响应示例：**
```json
[
  {
    "device_id": "work-pc",
    "app_name": "VS Code",
    "app_title": "session.ts - my-heartbeat",
    "start_time": 1700010000,
    "end_time":   1700017200,
    "duration":   7200,
    "keyboard_events": 8100,
    "mouse_events": 120
  }
]
```

---

### GET /api/usage/day-report

需要 `start` 和 `end`（Unix 秒，最长 26 小时），可传入 `device_id` 筛选设备和 `usage_mode` 切换统计口径。响应的 `summary` 排除锁屏，`timeline` 保留裁剪到查询范围的原始设备会话。

`usage_mode` 默认为 `device_sum`（逐设备累计）。`deduplicated` 表示将重叠秒数计到最近开始的前台会话，同一秒开始时按设备 ID 排序。输入次数在两种模式下均按设备相加。周报对比接口也支持这两个值，对两段统计区间采用同一口径。

### GET /api/usage/weekly

获取一周内按天分组的应用使用统计。

**查询参数：**

| 参数 | 必填 | 说明 |
|------|:----:|------|
| `week_start` | ✅ | 周一 00:00:00 的 Unix 时间戳（秒，由前端按本地时区计算） |
| `day_bounds` | | 逗号分隔的 8 个本地日界线，从周一到次周周一，首个值等于 `week_start`。省略时按 24 小时切分 |
| `device_id` | | 指定设备；省略或填 `all` 表示全部设备 |

**响应示例：**
```json
[
  { "day_index": 0, "app_name": "Chrome",  "total_duration": 11700, "total_keyboard": 3200, "total_mouse": 840 },
  { "day_index": 0, "app_name": "VS Code", "total_duration": 7200,  "total_keyboard": 8100, "total_mouse": 120 },
  { "day_index": 1, "app_name": "Chrome",  "total_duration": 9000,  "total_keyboard": 2800, "total_mouse": 600 }
]
```

`day_index` 从 0 开始，0 = 周一，6 = 周日。

### GET /api/usage/weekly-comparison

同时查询所选周及前一周。传入 `day_bounds` 和 `previous_day_bounds`，每个值为逗号分隔的 8 个本地日界线，同一实例的浏览器可按自己的时区生成。前一周的最后一个日界线必须等于所选周的首个日界线。

`until` 和 `previous_until` 是各自统计的右开截止时间，均使用 Unix 秒。未结束的本周与前一周的相同星期和本地时刻对比。可用 `device_id` 同时筛选两段。响应包含 `current`、`previous`、`applications` 和 `categories`。

### PUT /api/app-categories/override

发送 `{"app_name":"Figma","category":"office"}` 保存手动分类。分类值为 `GET /api/app-categories` 中的分类键、表示手动未分类的 `null`，或恢复自动分类的 `"auto"`。同名应用的所有设备共用设置。周报对历史记录重新归组，之后采集的事件会按新分类计算资源，已发放的资源不回算。

---

## 数据库管理

数据库是一个 SQLite 文件，默认位于 `server/heartbeat.db`。

### 网页数据管理

在看板打开「数据管理」，可以下载服务器 JSON 备份，再选择备份文件恢复。备份包括设备、活动记录、截图描述、猫咪档案、装扮、成就和应用分类。桌面本机的设置、专注记录、待补传队列、像素母版，以及服务器环境配置中的密钥需要另行保管。

恢复会用备份替换服务器数据，支持当前备份格式的 64 MiB 以内文件。建议恢复前暂停采集并下载当前备份。较大的数据库可使用下文的 SQLite 备份方式。

删除可以按单台设备的现有历史，或按浏览器时区的完整日期范围清除所有设备的活动。设备登记、装扮、成就和已获得的奖励保留。跨界的活动保留范围外的停留秒数，当时的标题及键鼠次数汇总无法准确拆分，因此从拆分后的记录中清除。按日期同时清理相同日历日期的每日输入和资源统计。按设备时，多台设备共用档案的旧每日汇总缺少设备归属，因此保留这类汇总。正在采集的设备仍可继续产生新记录，已删除范围内的迟到心跳会被忽略。

### 备份

数据库使用 WAL。通过 SQLite 在线备份命令获取一致快照：

```sh
sqlite3 server/heartbeat.db ".backup server/heartbeat_$(date +%Y%m%d).db"
```

建议配置 cron 定时备份：
```bash
# 每天凌晨 3 点备份，保留 30 天
0 3 * * * sqlite3 /path/to/heartbeat.db ".backup /path/to/backups/heartbeat_$(date +\%Y\%m\%d).db" && find /path/to/backups -name "*.db" -mtime +30 -delete
```

### 查看数据

```bash
sqlite3 server/heartbeat.db

# 查看所有设备
SELECT * FROM devices;

# 查看今天的 session
SELECT device_id, app_name, datetime(start_time, 'unixepoch', 'localtime'),
       duration/60 as minutes
FROM sessions
WHERE start_time >= strftime('%s', 'now', 'start of day')
ORDER BY start_time;

# 按应用统计总时长（小时）
SELECT app_name, SUM(duration)/3600.0 as hours
FROM sessions
GROUP BY app_name
ORDER BY hours DESC;
```

### 重置数据

```bash
# 删除所有 session 数据（保留设备注册信息）
sqlite3 server/heartbeat.db "DELETE FROM sessions; DELETE FROM heartbeat_snapshots;"

# 完全重置（删除数据库文件，重启后自动重建）
rm server/heartbeat.db
```

---

## 常见问题

**Q: 启动报错 `Cannot find module 'better-sqlite3'`**
A: 运行 `npm install`，或在 Linux 上执行 `npm install --build-from-source`

**Q: 收到心跳但数据库没有数据**
A: 服务端每次收到心跳都更新 SQLite。首个心跳时长为零，已有第二次有效心跳或收到 iOS 关闭事件后，时长会显示在看板。桌面端间隔超过 30 秒会另开会话，离线时间不会计入。

**Q: 端口 3000 已被占用**
A: 修改 `.env` 中的 `PORT`，同时更新所有客户端的 `SERVER_URL`。

**Q: 如何查看实时日志**
A: PM2: `pm2 logs heartbeat-server` | systemd: `journalctl -u heartbeat -f` | 直接运行: 控制台输出即为日志

**Q: 客户端收到 401 错误**
A: 检查客户端 `API_KEY` 是否与服务端 `.env` 中一致，注意大小写。

## 桌宠照片生成

Windows 独立版和 Steam 版在构建时读取 HEARTBEAT_PET_SERVICE_ORIGIN，只允许 HTTPS 源地址。发布工作流使用同名仓库变量。未设置时发行包关闭照片上传。开发版默认访问本机 3000 端口。玩家无需提供服务凭据。

服务器配置 API_KEY 和 HEARTBEAT_PET_IMAGE_API_KEY，默认使用 gpt-image-2.6-sunburst，可用 HEARTBEAT_PET_IMAGE_MODEL 切换模型。部署工作流读取主机 ~/heartbeat-cat/pet-images.env 中的图片服务变量。模板存放在 server/assets/golden.png。服务器固定两次编辑的顺序、提示词和模板，只接收照片，不将照片或结果写入数据库。第一张参考图只约束像素风格与构图，第二张是用户照片，须保留左右花色、鼻梁、下巴、眼色及毛长，并排除吊牌等饰品。第二次只生成闭眼姿态。在线形象以独立图片保存，不编码为捏脸形象码。

HEARTBEAT_PET_DESKTOP_DAILY_LIMIT 默认为 0。设为正整数会开放匿名 POST /api/desktop/pet-images，任何人均可消耗这一共享额度。按 UTC 日期在 SQLite 中计数，每次尝试预扣 1 次，含最多两次模型调用，失败不返还。额度不代表 Steam 购买验证。正式运营前根据需要在入口增加身份校验和限流。已有 /api/pet-images 始终需要服务端 API_KEY，不使用桌面共享额度。

反向代理建议单独为 /api/desktop/pet-images 设置 client_max_body_size 14m、proxy_read_timeout 380s，关闭请求体日志和缓存。
