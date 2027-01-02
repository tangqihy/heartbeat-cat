# 猫盐的中文文案与翻译流程

## 迭代时只维护中文

[locales/zh-CN.json](../locales/zh-CN.json) 管理 Electron 桌面客户端、Vue 看板和游戏内容的中文。主进程托盘、原生对话框、提醒、错误提示、截图权限说明、画布文字、工具提示和无障碍标签都遵循同一规则。

1. 查找含义和使用场景一致的现有标识。需要新增时使用模块名和语义明确的英文标识，例如 `wardrobe.saveLook`。改措辞时保留标识。两个位置将来可能独立变化时分别建项。
2. 用完整的中文句子定义变量的位置，例如 `"wardrobe.unsavedCount": "有 {count} 处变化待保存"`。将数字、应用名或时间作为参数传入。保留用户输入和系统返回的名称。
3. 代码按标识引用。界面会为缺译或中文版本不同的条目显示当前中文。开发新功能时无需改动外语文件。
4. 在仓库根目录运行 `node scripts/i18n.cjs check`。桌面和看板的构建也会执行检查。直接使用开发网页或编辑主表后，可运行 `node scripts/i18n.cjs build` 重新生成资源并刷新页面。

| 使用场景 | 写法 |
| --- | --- |
| HTML 和 Vue 的静态文本 | `<button>[[wardrobe.saveLook]]</button>` |
| 可访问性和提示 | `aria-label="[[wardrobe.changeCat]]"` |
| 桌面动态显示 | `node.textContent = catI18n.msg('wardrobe.unsavedCount', { count })` |
| Vue 动态显示 | 从 `web/src/locale.ts` 引入 `msg`，使用 `{{ msg('wardrobe.unsavedCount', { count }) }}` |
| 原生菜单、对话框和通知 | 从 `main/language.ts` 引入 `t`，用 `t('replay.confirmDelete', { date })` |
| Canvas、复制和导出 | 在输出时调用 `catI18n.t('studio.importInStudio')` 或 Vue 的 `t` |
| 游戏物品 | 桌面使用 `catI18n.item(item)`，其他数据用 `entry('achievement', ach.id, 'name', ach.name)` |

`msg` 保留标识和参数以便运行中切换语言。不要将其结果直接用于持久化、协议、剪贴板或文件名。动态用户内容作为文本处理。显示文件路径、昵称等外部文本的独立元素可以使用 `translate="no"`。识别外部应用进程名等确需原文的代码可以在同一行标注 `// i18n-data` 并说明用途。

## 游戏内容

物品、成就、任务、技能、宝箱、催化剂和应用分类按内容 ID 管理，例如 `item.hat-crown.name`。中文主表修改后，运行以下命令同步 API 和旧版客户端使用的展示字段。

```sh
node scripts/i18n.cjs sync-data
```

新增物品时照常定义玩法字段、ID 和分类，在相应数据记录中保留展示字段。同步脚本只改写 `name`、`description`、`resource_name`。提交主表和同步后的数据文件。提交前检查会发现字段与主表不一致的情况。

## 中文定稿后翻译

从仓库根目录执行。各语言独立导入，可以分批完成。

```sh
node scripts/i18n.cjs status
node scripts/i18n.cjs export
```

导出会为英语、日语、韩语分别生成 `build/i18n/en.json`、`ja.json`、`ko.json`，只包含缺译和中文已变更的条目。请将批次复制到独立目录保存，仅填写每行的 `text`。保留 `id`、`source`、`zh`，参考 `previous` 了解旧译文。命名参数可调换位置，但名称和数量必须保留。留空条目继续使用中文。

```sh
node scripts/i18n.cjs import build/i18n/en.json
node scripts/i18n.cjs status
```

导入会校验该批次的中文和版本指纹。若中文又有修改，先保存已完成的工作，再按最新主表重新导出。每个条目单独判断是否过期。只有匹配当前中文版本的译文才会进入构建。旧译文留在语言资源中供对照。

提交 `locales/` 下的源文件。运行时使用的 `clients/windows/src/renderer/i18n/messages.js` 和翻译批次均为本地生成文件。整个流程不调用在线翻译服务。

## 验收

- 查看中文、英语、日语、韩语下的按钮、提示、单位、确认词和长文本布局。
- 编辑中的猫咪或试穿中的搭配在切换语言后应保留。
- 修改一条中文后检查其他条目仍显示对应语言，旧版本翻译不能直接覆盖新中文。
- 构建检查覆盖界面源码中的中文、常见外语字面量、静态标识和译文参数。运行时数据组合及文案含义仍需在实窗中核对。
