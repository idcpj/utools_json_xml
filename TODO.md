# TODO

按对下载量 / 口碑的 ROI 排序。每条标注预估成本与依赖。

## P0 · 商店入口（曝光本体）

- [ ] **更换商店主图/副图** —— 主图截格式化后的代码视图（语法高亮 + 状态栏徽章），副图截搜索/互转动效。`logo.png` 目前是占位图，列表页点击率直接受此影响。成本：0.5 天（设计侧）
- [x] **（已完成）关键词矩阵** —— `public/plugin.json` cmds 已从 4 个扩到 22 个文本命令（覆盖：美化/压缩/校验/转换/转义/查看器/英文 pretty print），保留 over 选中文本。后续每加一个新功能，把它的自然语言搜词一并塞进 cmds

## P1 · 差异化功能（赚评分与口碑）

- [x] **（已完成）JSON ↔ XML 互转** —— 复用现有 parser/builder（`src/lib/formatters.ts` 新增 `convert`），BottomBar 加「转 XML / 转 JSON」按钮，转换结果落成新标签。补 cmds：`json转xml`、`xml转json`、`json xml 互转`。已过 `npm test` / `tsc` / `build` + 三态截图
- [x] **（已完成）JSON 去转义 / 反转义** —— 粘贴或进入时自动识别并递归去转义（支持带引号/不带引号、多层转义、XML 实体转义），用户无感知直接格式化。已补 cmds：`json反转义`、`反转义`

## 明确不做（避免稀释纯粹性）

- JSONPath / jq 查询（学习成本高，违背「粘进来就看清」）
- 暗黑模式（纸与墨浅色面板本身就是差异化）
- AI 接入（违背格式化工具的纯粹定位）

## 验证清单（每条功能上线前）

- `npm test` + `npx tsc --noEmit` + `npm run build` 三件套
- headless Chrome 截图三态：空 / 正常 JSON / 语法错误
- 真实 uTools 里验证 `utools.db` 持久化 + over 功能进入（浏览器测不到）
- 新功能的自然语言搜词同步进 `plugin.json` cmds
- **提交审核前**：调用 Skill `utools-plugin-selfcheck` 检查 `dist/`（未安装先 `npx skills add uTools-Labs/utools-plugin-selfcheck`），「必须整改」项清零才可上架。详见 AGENTS.md「上架前自查」
