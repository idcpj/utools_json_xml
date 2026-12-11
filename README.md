# JSON/XML 格式化 · uTools 插件

uTools 插件：自动识别 JSON / XML，美化、压缩、校验、互转，多标签管理。

## 功能

- 自动识别 + 严格校验 —— 粘贴即解析，JSON 与 XML 分别校验；失败时不破坏原文，直接指出「第 X 行，第 Y 列」与原因（尾随逗号、引号缺失、标签未闭合等）
- 美化 / 压缩一键切换 —— 固定 4 空格缩进；默认已是美化态，按钮显示「压缩」，点一下变单行，再点变回美化，不需要两个按钮来回找
- 自动去转义 —— 从日志、curl、聊天窗口里粘进来的转义 JSON（带引号/不带引号、多层转义、XML 实体转义）自动还原后再格式化，用户全程无感知
- JSON ↔ XML 互转 —— 一键互换，结果落成新标签页
- 多标签 —— 相同内容自动去重，最多保留 50 个标签，关闭后自动补空白页；状态通过 uTools.db 持久化
- 代码折叠 + 语法高亮 —— 手写字典式分词器，行号 gutter，折叠大节点
- 搜索 —— `Ctrl+F` 在结果中查找，Enter 循环跳转，命中实时高亮
- 复制 / 下载 —— 一键复制当前结果，或导出为 `.json` / `.xml` 文件
- 状态条 —— 格式徽章、有效标记、节点数、深度、美化前后体积对比

## 使用

在 uTools 主搜索框输入 `json` / `xml` / `格式化`，或直接将 JSON / XML 文本设为「格式化选中内容」。窗口内也支持直接 `Ctrl+V` 粘贴开新标签。

## 开发

```bash
npm install
npm run dev      # Vite 开发服务器
npm run build    # 构建到 dist/（uTools 插件目录）
npm test         # Vitest 单元测试
```

> uTools 加载插件：uTools → 插件管理 → 安装本地插件 → 选择 `dist/` 目录。

## 技术栈

React 19 · TypeScript · Vite · Tailwind CSS v4 · Zustand · fast-xml-parser

## 目录

```
src/
├── App.tsx                  # 根布局 + 全局快捷键/粘贴
├── components/
│   ├── TabBar.tsx           # 标签栏（含状态点）
│   ├── CodePane.tsx         # 代码视图：行号 gutter + 语法高亮
│   ├── BottomBar.tsx        # 操作按钮与状态条
│   └── SearchOverlay.tsx    # Ctrl+F 搜索浮层
├── store/tabs.ts            # Zustand：标签状态 + uTools 持久化
├── lib/
│   ├── formatters.ts         # 识别 / 美化 / 压缩 / 校验 / 互转
│   └── highlight.ts          # 手写语法分词器 + HTML 渲染
└── hooks/useFind.ts         # 大小写不敏感的命中查找
```

设计系统见 `src/index.css` 顶部的设计令牌（「纸与墨」配色）。为 AI 协作者准备的架构与约束说明见 [AGENTS.md](AGENTS.md)。
