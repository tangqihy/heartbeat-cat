# Heartbeat Cat 本地接入 v1

桌宠运行时，自研 Agent、Harness、构建脚本都可以向本地任务面板发送事件。右键猫咪 → AI 任务与接入 → 本地 API 与命令行，查看本次启动分配的地址和脚本路径。无需账号，也无需配置 Codex、Cursor、Claude Code 或 DeepSeek Harness。

## 用命令行跟踪工作

桌面端启动会在用户目录生成独立脚本。需要 Node.js 18 或以上。可直接执行 `node ~/.heartbeat-cat/agents/heartbeat-cat.cjs status`。在 macOS / Linux 上，如果尚未安装短命令，可在已加入 PATH 的用户目录创建软链接。

```sh
mkdir -p ~/.local/bin
ln -s "$HOME/.heartbeat-cat/agents/heartbeat-cat.cjs" ~/.local/bin/heartbeat-cat
export PATH="$HOME/.local/bin:$PATH"
heartbeat-cat status
heartbeat-cat watch --name "构建" -- npm run build
heartbeat-cat watch --name "提醒演示" -- node -e "setTimeout(()=>{}, 5000)"
```

Windows PowerShell 可使用 `node "$HOME/.heartbeat-cat/agents/heartbeat-cat.cjs" status`。watch 由 Node 直接启动可执行文件，保留终端输入输出，不向桌宠发命令参数、日志或环境变量。需要管道、重定向或 Windows 批处理时，显式调用对应的 shell。只运行可信命令。

- watch 每次默认生成独立 ID，每分钟刷新活动。退出码 0 表示完成，非零为失败，信号中断为取消。保留子进程退出码，信号按 128 加信号编号返回。找不到命令返回 127，其他启动错误返回 126。
- 桌宠不可用时，watch 输出一次提示，仍运行原命令。单独发送事件或查询状态失败则返回非零。事件不离线补传。
- watch 默认使用可执行文件名和当前目录末级名称。可传 --name、--project、--provider、--session、--id、--activity，均放在双横线之前。建议使用不含敏感信息的别名。

自研 Harness 可以在已有生命周期回调里依次执行以下命令。每次新任务应分配新的 ID。

```sh
heartbeat-cat agent start   --provider lab --id run-42 --name "代码评审"
heartbeat-cat agent waiting --provider lab --id run-42 --activity "等待授权"
heartbeat-cat agent running --provider lab --id run-42 --activity "执行检查"
heartbeat-cat agent done    --provider lab --id run-42 --activity "检查完成"
```

也可用 failed 或 cancelled 结束。start 等价于首次 running。授权决定留在原工具中。

## HTTP 接口

桌宠只监听 127.0.0.1。启动时生成随机端口和独立 Bearer 凭证，写入 `~/.heartbeat-cat/agents/api.json` 的 url 和 token 字段。重启后重新读取。不要打印、共享、提交这个文件，或把凭证放进 URL。请从本机进程调用，服务拒绝带 Origin 的浏览器请求。连接信息与原生 Hooks 的套接字凭证分开。

- GET /v1/health 返回 version 和 paused。
- POST /v1/agent/events 接收 application/json。两个接口都要求 Authorization 请求头，值为 Bearer、空格和 token。返回 202 表示事件已接收，ref 是散列任务标识。重复提交未必产生新的提醒。

可直接运行以下 Python 3 示例，只使用标准库。

```python
import json, pathlib, time, urllib.request, uuid

task = uuid.uuid4().hex
def emit(status, activity):
    config = pathlib.Path.home() / ".heartbeat-cat/agents/api.json"
    api = json.loads(config.read_text(encoding="utf-8"))
    body = dict(provider="my-harness", sessionId="dev", taskId=task,
                project="example", name="代码评审", status=status, activity=activity)
    req = urllib.request.Request(api["url"] + "/v1/agent/events",
        data=json.dumps(body).encode(), headers={
            "Content-Type": "application/json", "Authorization": "Bearer " + api["token"]})
    with urllib.request.urlopen(req, timeout=2) as response:
        return json.load(response)["ref"]

emit("running", "开始评审")
time.sleep(2)
emit("waiting", "等待人工确认")
time.sleep(5)
emit("running", "继续评审")
time.sleep(2)
emit("done", "评审结束")
```

| 字段 | 约束 |
| --- | --- |
| provider | 必填。小写字母开头，后续允许小写字母、数字、点、下划线、短横线，总长不超过 32。首次上报自动按名称显示，无需另行注册。保留 codex、cursor、claude、claude-code、deepseek、constructor、prototype |
| sessionId | 可选。最多 128 个字符。同一任务各次上报须保持一致 |
| taskId | 必填。1 至 128 个字符。同一会话可并行多个 taskId |
| status | 必填。running、waiting、done、failed、cancelled |
| project、name、activity | 可选。各不超过 64 个字符，分别为项目名、任务名、当前活动。省略时沿用之前的值 |

所有字段都是字符串。只接受表内字段，拒绝控制字符、提示词字段和自定义跳转地址。请求体最多 8192 字节。错误码包括 400 格式错误、401 鉴权失败或来源不符、404 路径或方法错误、409 隐私暂停、413 请求过大、415 内容类型错误、429 超出每秒 100 次事件上限。

按 provider、sessionId 和 taskId 组合隔离任务。终态在保留期内去重，长任务可定期发送 running。1 小时无更新标为状态未知，终态保留 10 分钟，最多 128 条，退出清空。仅把任务展示所需的短标签传给桌宠，不发送聊天正文。

## Codex 跳转

首次接入请点「前往授权」，在打开的 Codex 设置里选择 Hooks，审核 heartbeat-agent.cjs，切回任务面板自动复查。已通过审核时按钮为「打开设置」。桌宠不会替你确认信任。

新事件携带有效的本地会话 UUID 时，点击猫咪提醒、系统通知或带箭头的任务可打开对应会话。UUID 只在本机原生通道和主进程内存中使用。多任务汇总、试播及无法定位会话的提醒打开任务面板。旧事件不会补全。需要本机有能处理 codex:// 的桌面应用。

[Codex 官方跳转文档](https://developers.openai.com/codex/app/commands/) · [原生 Hook 接入](agent-hooks.md)
