# AI 任务与接入
[自研工具、HTTP API 和 heartbeat-cat watch 接入示例](agent-api.md)

右键猫咪或托盘图标，打开「AI 任务与接入」，点「一键接入」。自动检测本机工具，合并回调，检查本地连接。再次点击「一键复检」可补齐缺失回调。普通设置不请求管理员权限。Codex 的信任审核由用户在原工具内完成，切回面板自动刷新。自检仅验证本地脚本和桌宠之间的通信，面板收到真实回调后才显示「已收到任务事件」。

点击「试播动作」可预览 Codex、Cursor、Claude Code 和 DeepSeek Harness 的本机示例，约 22 秒后清除。试播不会调用 AI 或发送系统通知。真实事件需要启用对应的 Hooks 或 Harness 插件。

## 任务进度和提醒

桌宠显示单个工具的执行步数或多个并行任务数。点击提醒可打开面板，带有效跳转信息的 Codex 提醒会打开对应会话。面板按会话分行显示最近动作、已完成的工具调用次数和耗时。步数以收到的回调计数，总工作量未知。Cursor 最近一次工具失败时显示继续处理，只有整轮报错才发失败通知。

| 事件 | 桌宠动作 |
| --- | --- |
| 开始 | 抬头抬爪，出现蓝色箭头 |
| 执行工具 | 前爪交替敲键，出现省略号 |
| 等待授权 | 举起右爪，出现黄色问号 |
| 本轮完成 | 双爪跃起，出现星光和绿色对勾 |
| 任务出错 | 左右摇头，出现红色叹号 |
| 用户取消 | 垂爪闭眼，出现紫色停止标记 |

「任务完成或出错时发送系统通知」默认开启。关闭后保留桌宠提示，隐藏桌宠时仍可收到等待授权通知。系统通知使用静音模式，受系统通知和专注模式设置影响。休息和出游期间不插入任务动作。系统设置减少动态效果时只显示静态提示。

## 各工具接入

- Cursor 本机 Agent 使用 `~/.cursor/hooks.json` 的版本 1 配置。开启后在 Cursor 新对话中发起任务，确认桌宠面板显示「已收到任务事件」。使用 `beforeSubmitPrompt`、`postToolUse`、`postToolUseFailure` 和 `stop`，按会话和轮次区分，完成、取消、出错分别处理。没有把工具调用推断成授权请求。此接入不覆盖远端云代理。[Cursor Hooks 文档](https://cursor.com/docs/agent/hooks)


- [Codex Hooks](https://developers.openai.com/codex/hooks/) 用户配置位于 CODEX_HOME 下的 hooks.json，默认 ~/.codex/hooks.json。运行 /hooks 审核指向 heartbeat-agent.cjs 的命令，或在支持的桌面版 Hooks 设置中审核。请新开一个会话验证。
- [Claude Code](https://code.claude.com/docs/en/hooks) 使用 CLAUDE_CONFIG_DIR 下的 settings.json，默认 ~/.claude/settings.json。重开会话，检查 /hooks。老版本依赖英文权限通知，可能延迟或缺少授权提醒。
- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/core-guidelines/backend.md) 支持 Windows 和 macOS 桌面版的 desktop 配置。Mac 版使用 /Applications 或 ~/Applications 下 DeepSeek Harness.app 自带的命令行工具。首次运行 Harness 后完全退出，在任务面板点击「安装插件」或「一键接入」。桌宠通过桌面版自带的 dsh plugin 命令挂载 ~/.heartbeat-cat/agents/dsh-heartbeat-cat。重新打开 Harness 后发起一轮任务，面板收到回调才确认连接。移除前也请完全退出 Harness。若插件在 Harness 内被禁用，请在其插件管理中重新启用。
- Harness 插件监听 session/event，忽略子代理和已有历史。turn/start 开始计时，tool/result 对成功的工具调用计步，approval/asked 和 approval/decided 管理等待状态。turn/end 只有 completed 算完成，aborted 算取消，异常终止提示出错。插件只向本机发送散列标识、目录末级名和状态，不传对话、工具参数或输出。
- 其余三种工具优先使用系统 Node.js，缺少时使用桌宠自带的 Electron 运行环境。移除接入只移除本应用写入的事件组。卸载桌宠前建议先移除已开启的接入。
- 只有用户提交、执行工具、请求权限和结束等事件触发更新。按工具和会话各显示一行，子任务不单独计数。Stop 代表本轮停止，不验证工作结果。若其他 Hooks 让工具继续运行，停止提示可能先于实际结束。一小时没有事件标记状态未知。系统休眠、客户端退出或隐私暂停期间可能错过事件。
- 本地 Node.js 脚本在内存解析工具传入的 JSON，向本机套接字发送工具类别、工作目录末级名称、散列标识与事件类型。Codex 本地跳转另传经校验的会话 UUID，只供主进程在内存中定位会话。脚本不写入原始输入。Cursor 提交前回调按协议返回继续提交，工具权限仍由原应用决定。任务面板不保存历史到磁盘，不上传服务端。配置与本机通信信息位于 ~/.heartbeat-cat/agents。项目目录名会显示在本机任务面板。
