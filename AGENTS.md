# AGENTS.md

给在这个仓库工作的 AI 协作者的快速上手文档。先读这个，再读代码。

## 这是什么

一个 **uTools 插件**（不是普通 Web 应用）：识别粘贴进来的 JSON / XML，做美化、压缩、校验、搜索、复制/下载。界面是一个单窗口：标签栏 → 代码区 → 底部操作栏。运行时环境在 uTools 的内嵌浏览器里，`window.utools` 对象可能不存在（纯浏览器调试时），所有 uTools API 调用都必须用可选链并带降级。

## 命令

```bash
npm run dev      # Vite 开发服务器（纯浏览器打开，无 uTools API）
npm run build    # 产出 dist/，即最终插件包（base: "./"，相对路径！）
npm test         # Vitest，无 e2e
npx tsc --noEmit # 类型检查（vite build 不含这一步，改完 TS 必须单独跑）
```

UI 改动没有浏览器测试可用时，用 headless Chrome 截图自查：
`chrome.exe --headless=new --window-size=860,560 --screenshot=out.png http://localhost:5199/`

## 架构数据流

```
粘贴/uTools 进入
  └─ src/main.tsx  window.utools.onPluginEnter → store.newTab()
  └─ src/App.tsx   全局 paste / Ctrl+F 监听（搜索框聚焦时不拦截粘贴）
       ↓
src/store/tabs.ts（Zustand）
  newTab: 去重(同 input) → 填充空标签 → 否则新建（上限 50）
  持久化: window.utools.db.put → 失败降级 localStorage（key: json-xml-formatter-state）
       ↓
src/lib/formatters.ts
  detect(json→xml→unknown) → format(4 空格缩进) / minify / validate
  XML 用 fast-xml-parser，但必须先用 XMLValidator 严格校验标签闭合
       ↓
src/components/CodePane.tsx
  渲染 displayText：error ? 原文 : output
       ↓
src/lib/highlight.ts
  手写正则/状态机分词 → renderToHtml(tokens, marks)
```

## 关键不变量（改之前务必先想清楚）

1. **高亮分词器的字符不变量**：`tokenize*` 输出的 token 按序拼接必须逐字符还原原文。空白符只能输出 `{type:"text"}` token，绝不能跳过或压缩——因为 `renderToHtml` 的 `marks` 偏移基于原文本位置，跳过任何字符都会导致搜索高亮错位。相关测试：`highlight.test.ts`。
2. **缩进固定 4 空格**（`store/tabs.ts` 的 `INDENT = 4`），没有用户配置，不要抽象成可选项。
3. **错误时显示原文**：`activeTab.error` 存在时，CodePane 显示 `input` 而非 `output`，BottomBar 整条换成错误条、隐藏所有操作按钮。
4. **状态栏业务字段不得删减**：语言徽章、有效标记、节点数、深度、体积对比——这些是需求的硬性部分。
5. **`base: "./"`**：uTools 通过 file:// 加载，绝对路径会白屏。不要改回 `/`。
6. **构建目标**：`es2019` + 老浏览器版本（`vite.config.ts`），不要引入需要新运行时 API 的依赖而不留 polyfill。

## 设计系统（「纸与墨」）

令牌定义在 `src/index.css` 顶部 `@theme` 块：
- 主背景 `paper #F4F3EF`（60%）、卡片 `surface #FFFFFF`（30%）、强调色 `accent #35654D` 苔绿（10%）、危险色 `danger #A23B2E`
- 语义化色名直接当 Tailwind 类用：`bg-paper`、`text-ink-2`、`border-line`、`bg-accent-soft` 等
- 禁止：蓝紫渐变、霓虹发光、大阴影卡片堆砌——这套克制配色是刻意的设计决策

## 上架前自查（硬性流程）

uTools 官方规定：插件提交市场审核前，必须通过 uTools-Labs 的自查。**任何提交/上架动作之前都要跑一遍，不可跳过。**

- 本机已安装：直接调用 Skill `utools-plugin-selfcheck`，检查目标为 `dist/`（构建产物，不是源码根目录）
- 未安装时先安装：`npx skills add uTools-Labs/utools-plugin-selfcheck`，然后再调用
- 该 skill 只读、静态审查（不启动插件、不执行代码），输出「必须整改 / 建议整改」报告
- **存在「必须整改」项 → 改完重新自查，全部清零后才可提交**；「建议整改」由开发者判断是否处理
- 报告红线要点（防止你在自查前就埋下坑）：不得未告知外传数据、不得仿冒品牌名/Logo、不得持续监听剪贴板（用户主动触发读一次是允许的）、商店描述与实际行为必须一致

## 测试与验证习惯

- 改完任何逻辑先 `npm test`（78 个测试），再 `npx tsc --noEmit`，最后 `npm run build`
- 视觉验证：dev server + headless Chrome 截图，至少看三个状态：**空状态 / 正常 JSON / 语法错误**
- uTools 专属路径（`utools.db` 持久化、主搜索框 `over` 功能进入）浏览器测不到，提交前需告知用户在真实 uTools 里验证
