# Paseo Desktop IDE 前端样式定稿交接单（供编码实现）

> **适用目标**：`code-paseo-ide`（注入宿主：Paseo Desktop `@getpaseo/desktop` v0.21.5，`paseo://app`）  
> **状态**：**已拍板定稿（Final Spec）** — 本文档为编码实现的唯一视觉与交互事实来源（Single Source of Truth），不包含任何废弃讨论项。  
> **视觉对照基准**：[paseo-ide-preview.html](file:///E:/材料/工作空间/项目/code-paseo-ide/docs/paseo-ide-preview.html)

---

## 1. 页面与组件结构（方案 A 定稿）

### 1.1 四段一体化拓扑与表面色彩二元律

桌面窗口采用 **「左侧通顶 Paseo 原生导航 + 右侧统一 `surface0` 主工作台」** 架构。全界面严守唯一底色二元律：
- **唯一次级灰底**：最左侧 Paseo 原生侧边栏（自顶到底通高）保持 `--colors-surface-sidebar`（Light `#f4f4f5` / Dark `#141716`）；
- **其余全主底色**：主工作区 `36px` 顶栏、IDE 文件树栏、底部 Git History 抽屉、中间多标签编辑栏（含 Tab 条、路径操作条、代码/文档画布、底部状态微栏）、右侧 Paseo 对话主区，**100% 统一使用 `--colors-surface0`**（Light `#ffffff` / Dark `#181B1A`）；
- **栏间区隔**：废除 Codex 版的 `8px` 灰缝与 `10px` 卡片圆角，各栏位直接贴合，仅以笔直贯通的 **`1px solid var(--colors-border)`** 分割线切分，无阴影。

```text
+---------------+---------------------------------------------------------------------------------------+
| Paseo 导航顶栏 | [📁] [IDE ▾]  |  workspace-name  [branch]        ...拖拽区 (36px)...  [_]  [□]  [×]   |
| (36px,        |  surface0, 底边 1px solid var(--colors-border)                          (右留 138px)  |
| surfaceSidebar+-------------------+------------------------------------+------------------------------+
|  通顶到底)     |  IDE 文件树栏      |      中间多标签预览 / 编辑栏         |      右侧 Paseo 对话主区       |
|               |  240~280px 可折叠  |      flex: 1 (无标签时自动收回)     |      360~460px (可拖拽)        |
|  Workspaces   |  - 36px 抬头       |  - 36px 多标签条                   |  - 36px 对话抬头               |
|  / Agents     |  - 面包屑 + 筛选框  |  - 30px 单行路径与操作条           |  - 对话流（文件引用点击直跳）   |
|               |  - 虚拟滚动文件树  |  - 代码/Markdown/Office/PDF/Diff   |  - 消息输入框                  |
|               |  - 底部 30px Git   |  - 24px 底部状态微栏               |                                |
|               |    抽屉(默认收起)  |                                    |                                |
+---------------+-------------------+------------------------------------+------------------------------+
                 ^ 1px border        ^ 1px border                         ^ 1px border
```

### 1.2 DOM / Shadow DOM 挂载拓扑

1. **宿主根样式注入（Light DOM `<head>`）**：
   - 注入 `<style data-code-paseo-shell-layout="v1">` 管理宿主 Flex 工作区容器排布、拖拽分割线变量及窗口无拖拽安全规则。
   - **禁止**覆盖 Paseo `:root.<theme>` 注入的 `--colors-*` 变量，仅读取透传。
2. **自定义元素边界（Shadow DOM 隔离）**：
   - `<code-paseo-explorer>`（继承原 `CodeCodexElement`）：插入 Paseo 主工作区内容行最左侧（紧邻 Paseo 原生左侧导航栏之后），宽 `clamp(200px, var(--code-paseo-explorer-width, 256px), 420px)`，`border-right: 1px solid var(--colors-border)`；
   - `<code-paseo-main-preview data-editor-column>`：紧邻 `<code-paseo-explorer>` 右侧，位于 Paseo 对话主区之前，宽 `clamp(280px, var(--code-paseo-editor-width, 52%), 72%)`，`border-right: 1px solid var(--colors-border)`；
   - **Shadow DOM 变量穿透**：Paseo Unistyles 定义在 `:root.<unistylesName>` 的 `--colors-*` 与 `--paseo-ui-font` 天然穿透 Shadow DOM，无需在 JS 中手工拷贝每个色值。
3. **无标签时中栏自动收回逻辑**：
   - 当打开的文件标签列表 `openTabs.length === 0` 时：`<code-paseo-main-preview>` 设置 `hidden`（`display: none !important`），右侧 Paseo 对话主区自动 `flex: 1 1 auto` 占满文件树右侧的全部剩余宽度；
   - 在文件树单击/双击打开文件，或在对话流点击任意文件路径引用时，自动移除 `hidden` 展开中栏并聚焦目标标签。
4. **开启 IDE 文件树时自动折叠 Paseo 原生右侧抽屉**：
   - 监听 IDE 文件树展开状态；当「自动折叠 Paseo 原生右侧抽屉」偏好开启（默认 `true`）且 IDE 文件树可见时，检测 Paseo 原生右侧 `file-explorer`（trailing pane）是否处于展开态，若展开则触发折叠，杜绝左右双文件树并存；
   - 用户手动收起 IDE 文件树时不再强行干预原生面板；可在 `IDE ▾` 聚合菜单中随时开关该联动。

### 1.3 `36px` 顶栏极简双控件与拖拽避让规范

- **对齐基准**：严格对齐 Paseo `DESKTOP_WINDOW_CONTROLS_HEIGHT = HEADER_INNER_HEIGHT = 36px`。
- **挂载位置**：主工作区 `36px` 顶栏最左侧（距左侧导航栏右边界 `padding-left: 8px`），控件组总宽约 `86px`，右侧紧接 `1px × 14px` `var(--colors-border)` 竖向分隔线（左右各留 `5px` 间距），随后为 Paseo 原生 Workspace 标题。
- **控件 1 — 文件树显隐切换按钮**：
  - `width: 26px; height: 26px; border-radius: 6px;`，内含 `15px × 15px` 线性文件夹/侧栏树 SVG（`stroke-width: 1.5`）；
  - 属性：`data-window-no-drag`、`aria-pressed="true|false"`、`title="显示/隐藏文件树 (Ctrl+B)"`。
- **控件 2 — 聚合 `IDE ▾` 菜单触发按钮**：
  - `height: 26px; padding: 0 7px; gap: 4px; border-radius: 6px; font-size: 12px; font-weight: 500;`，内部组成：`13px` 四宫格图标 + `IDE` 文案 + `10px` 向下 Chevron；
  - 属性：`data-window-no-drag`、`aria-expanded="true|false"`、`aria-haspopup="menu"`。
- **聚合 `IDE ▾` 下拉菜单内容与尺寸**：
  - 锚定于触发按钮正下方 `4px` 处，`width: 224px; padding: 4px; border-radius: 8px; background: var(--colors-popover); border: 1px solid var(--colors-border-accent); box-shadow: var(--shadow-lg); z-index: 2147483000;`，容器强制标记 `data-window-no-drag`；
  - 菜单项高度 `28px; padding: 0 8px; border-radius: 6px; font-size: 12px;`；
  - 分组顺序：
    1. `Preview Market`（右侧微标 `插件`） / `展开/收起 Git History`（展开态右侧显 `✓`） / `本机盘符浏览模式`；
    2. `1px solid var(--colors-border)` 分隔线（`margin: 4px 6px`）；
    3. `自动折叠原生右侧抽屉`（默认右侧显 `✓`） / `界面语言`；
    4. `1px solid var(--colors-border)` 分隔线；
    5. `运行诊断信息` / `重启 Paseo IDE`。
- **Windows `custom-windows` 安全区铁律**：
  - 所有注入到顶栏的控件、容器及弹层必须声明 `data-window-no-drag` 与 `-webkit-app-region: no-drag`；
  - 顶栏顶部保留 `4px` 原生缩放边，注入元素不得覆盖上沿 `0~4px` 区域；
  - 顶栏最右侧保留 **`≥ 150px`** 绝对禁区（`3 × 46px = 138px` 最小化/最大化/关闭按钮 + `12px` 留白），禁止向右侧窗口控制区追加任何 IDE 按钮。

---

## 2. 配色 Token 映射表（直连 Paseo `--colors-*`）

### 2.1 主题极性检测规则（兼容全部 8 套内置 + 插件主题）

- **禁止**仅判断 `.dark` 类名（Paseo 的 6 套暗色变体在 `<html>` 上挂的是 `.darkZinc`、`.darkMidnight`、`.darkClaude`、`.darkGhostty`、`.darkNikus`、`.darkPureBlack`，不会同时挂 `.dark`）。
- 极性判定规则：
  - 亮色：`html` 含 `.light` 或 `.pluginLight`，或未显式指定主题且 `matchMedia('(prefers-color-scheme: light)')` 为真；
  - 暗色：其余所有主题（`.dark`、`.dark*`、`.pluginDark`），兜底通过读取 `getComputedStyle(document.documentElement).getPropertyValue('--colors-surface0')` 计算相对亮度 `< 0.5` 判定。
- 宿主在 `<code-paseo-explorer>` 与 `<code-paseo-main-preview>` 上同步写入 `data-theme="light" | "dark"`，仅供极少数无法靠 `--colors-*` 自动覆盖的兜底规则（如文字强调绿 `--cle-signal-text` 与浮层阴影 `--cle-shadow-lg`）使用。

### 2.2 完整 Token 映射与精确兜底值

> 注意 Paseo Unistyles 实测变量命名规律：数字前**不加**连字符（如 `--colors-surface0`，而非 `--colors-surface-0`）。

| IDE 内部变量 | CSS 定义（优先直连 Paseo 变量） | Light 兜底值 | Dark 兜底值 | 对比度 / 用途说明 |
| :--- | :--- | :--- | :--- | :--- |
| `--cle-paper` | `var(--colors-surface0, #ffffff)` | `#ffffff` | `#181B1A` | 文件树、编辑器、Git 抽屉、主顶栏统一主底色 |
| `--cle-paper-raised` | `var(--colors-popover, var(--colors-surface2, #ffffff))` | `#ffffff` | `#272A29` | 聚合菜单、右键菜单、Market 弹窗底色 |
| `--cle-subtle` | `var(--colors-surface1, #fafafa)` | `#fafafa` | `#1E2120` | 面包屑槽、搜索输入框静息底、Segmented 轨道、徽章槽 |
| `--cle-input` | `var(--colors-surface1, #fafafa)` | `#fafafa` | `#1E2120` | 文本输入框静息底（聚焦态切换 `--cle-paper`） |
| `--cle-ink` | `var(--colors-foreground, #1a1a1e)` | `#1a1a1e` | `#fafafa` | 主文字、文件名、标题（Light 17.4:1 / Dark 16.5:1） |
| `--cle-muted` | `var(--colors-foreground-muted, #71717a)` | `#71717a` | `#A1A5A4` | 次级文字、路径、非激活标签、图标默认态（≥ 4.8:1 AA） |
| `--cle-placeholder` | `var(--colors-foreground-extra-muted, #a1a1aa)` | `#a1a1aa` | `#717574` | 占位符、行号、快捷键提示、弱化图标 |
| `--cle-rule` | `var(--colors-border, rgba(26,26,30,0.063))` | `rgba(26, 26, 30, 0.063)` | `rgba(250, 250, 250, 0.055)` | **全界面所有栏间分割线、顶栏底线、标签分割线（1px）** |
| `--cle-rule-strong` | `var(--colors-border-accent, rgba(26,26,30,0.09))` | `rgba(26, 26, 30, 0.09)` | `rgba(250, 250, 250, 0.085)` | 浮层外轮廓、弹窗按钮描边、卡片悬停描边 |
| `--cle-rule-focus` | `var(--colors-border-focus, rgba(26,26,30,0.18))` | `rgba(26, 26, 30, 0.18)` | `rgba(250, 250, 250, 0.14)` | 树形参考线悬停提亮 |
| `--cle-hover` | `var(--colors-surface-hover, #f3f3f3)` | `#f3f3f3` | `#222423` | 文件树行、标签、顶栏按钮、菜单项统一悬停底（页面级 1.11 阶） |
| `--cle-selected` | `var(--colors-surface-selected, #e9e9e9)` | `#e9e9e9` | `#2b2d2c` | 文件树选中行、顶栏按钮激活态（页面级 1.21~1.245 阶） |
| `--cle-indent` | `var(--colors-tree-guide, rgba(26,26,30,0.188))` | `rgba(26, 26, 30, 0.188)` | `rgba(250, 250, 250, 0.109)` | 文件树缩进竖线（在 `surface0` 上实测对比度 亮 1.45 / 暗 1.33） |
| `--cle-signal` / `--cle-focus` | `var(--colors-ring, var(--colors-accent, #20744A))` | `#20744A` | `#20744A` | **核心品牌色（森林绿）**：焦点环、激活标签 `2px` 底线、选中树行 `2px` 左标、主确认按钮 |
| `--cle-signal-fg` | `var(--colors-accent-foreground, #ffffff)` | `#ffffff` | `#ffffff` | 主按钮前景文字（`darkZinc`/`darkNikus` 下自动随 Paseo 反色为深字） |
| `--cle-signal-text` | Light: `var(--colors-accent, #20744A)`<br>Dark: `var(--colors-accent-bright, #7ccba0)` | `#20744A` (5.6:1 AA) | `#7ccba0` (9.4:1 AAA) | 强调文字、激活图标、对话文件引用链接、选中勾选 `✓` |
| `--cle-added` | `var(--colors-status-success, #3e704a)` | `#3e704a` | `#6cb17b` | 文件树 Git 新增文件名与徽标文字 |
| `--cle-added-tint` | `var(--colors-status-success-tint, #3e704a1f)` | `#3e704a1f` | `#6cb17b29` | 文件树 `A` 徽标与插件「已启用」徽标柔底 |
| `--cle-modified` | `var(--colors-status-warning, #7b5d39)` | `#7b5d39` | `#c09664` | 文件树 Git 修改文件名与徽标文字 |
| `--cle-modified-tint` | `var(--colors-status-warning-tint, #7b5d391f)` | `#7b5d391f` | `#c0966429` | 文件树 `M` 徽标柔底 |
| `--cle-deleted` | `var(--colors-status-danger, #9d433b)` | `#9d433b` | `#d8847b` | 文件树 Git 删除（配删除线）、错误态描边与文字 |
| `--cle-deleted-tint` | `var(--colors-status-danger-tint, #9d433b1f)` | `#9d433b1f` | `#d8847b29` | 文件树 `D` 徽标与错误态容器柔底 |
| `--cle-renamed` | `var(--colors-status-merged, #7347af)` | `#7347af` | `#a890d5` | Git 重命名 / 合并分支节点 |
| `--cle-diff-add` | `var(--colors-diff-addition, #15803d)` | `#15803d` | `#4ade80` | 编辑器磁盘变更新增行左侧 `2.5px` 竖条 + `10%` 行底 |
| `--cle-diff-mod` | `var(--colors-status-warning, #7b5d39)` | `#7b5d39` | `#c09664` | 编辑器磁盘变更修改行左侧 `2.5px` 竖条 + `10%` 行底 |
| `--cle-diff-del` | `var(--colors-diff-deletion, #b91c1c)` | `#b91c1c` | `#ef4444` | 编辑器磁盘变更删除锚点 `2.5px` 竖条 + `10%` 行底 |
| `--cle-main-bg` / `-bar` / `-active` | `var(--colors-surface0, #ffffff)` | `#ffffff` | `#181B1A` | 中间编辑栏 Tab 条、路径条、画布、底栏全部同底 |
| `--cle-main-line` | `var(--colors-border, rgba(26,26,30,0.063))` | `rgba(26, 26, 30, 0.063)` | `rgba(250, 250, 250, 0.055)` | 编辑栏内部分割线 |
| `--cle-syntax-*` | 逐一映射 `var(--colors-syntax-*, ...)` | Paseo Module 426 Light 组 | Paseo Module 426 Dark 组 | `keyword`/`comment`/`string`/`number`/`function`/`class`/`type`/`tag`/`attribute`/`property`/`variable`/`operator`/`punctuation` |
| `--cle-shadow-lg` | Light / Dark 静态阶梯 | `0 8px 24px rgba(0,0,0,0.08), 0 2px 6px rgba(0,0,0,0.04)` | `0 12px 28px rgba(0,0,0,0.44)` | 仅用于浮层（Popover / Market / 右键菜单） |

### 2.3 滚动条统一样式（全 Shadow DOM 复用 Paseo 原生规范）

彻底移除所有 `::-webkit-scrollbar-button` 复古上下三角箭头，统一采用透明轨道 + 胶囊滑块：
```css
*::-webkit-scrollbar { width: 8px; height: 8px; background: transparent; }
*::-webkit-scrollbar-track, *::-webkit-scrollbar-corner { background: transparent; }
*::-webkit-scrollbar-thumb {
  border: 2px solid transparent;
  border-radius: 999px;
  background: color-mix(in srgb, var(--cle-placeholder) 65%, transparent);
  background-clip: content-box;
}
*::-webkit-scrollbar-thumb:hover {
  background: var(--cle-muted);
  background-clip: content-box;
}
```

---

## 3. 字体、字号层级、间距、圆角与组件尺寸

### 3.1 字体与字号阶梯

- **UI 字体**：`var(--paseo-ui-font, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif)`
- **等宽字体**：`SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace`
- **字号层级**：
  - 面板抬头 / 文件树文件名 / 对话标题：`12.5px`（抬头 `font-weight: 600`，树行默认 `400` / 选中 `500`）
  - 多标签名 / 顶栏 `IDE` 按钮 / 菜单项 / 筛选框：`12px`
  - 代码编辑器正文与行号：`12px / 22px`（等宽，`font-variant-numeric: tabular-nums`）
  - 面包屑 / 路径操作条 / Git 抽屉提交行 / 插件描述：`11.5px`
  - 编辑器状态微栏 / 操作小按钮（`Diff` / `保存`）/ 变更统计：`11px`
  - Git 状态胶囊（`M`/`A`/`D`）/ 插件扩展名标签 / 状态徽标：`10px`

### 3.2 圆角与图标规范

- **圆角**：主栏位与标签槽 `0px`（直边贴合 `1px` 分割线）；徽章与滚动条 `999px`；按钮 / 树行 / 输入框 / 菜单项 / 面包屑槽 `6px`；次级小按钮与面包屑段 `4px~5px`；插件卡片 / 下拉菜单 / Segmented 轨道 `8px`；Preview Market 弹窗 `12px`。
- **图标**：统一线性描边 `stroke-width: 1.5; fill: none; stroke-linecap: round; stroke-linejoin: round;`，常规 `15px`、紧凑按钮/树行 `13px~14px`。文件类型图标保留低饱和桌面色板（蓝/金/绿/橙/紫/青），不高饱和刺眼。

### 3.3 关键区域精确几何规范

1. **水平齐平基准线（`36px`）**：
   - 主工作区顶栏、文件树 `.masthead`、编辑器 `.tab-strip`、右侧对话抬头统一 **`height: 36px`**，底边共用同一水平位的 `1px solid var(--cle-rule)`。
2. **文件树区域**：
   - 顶部控件区（`.explorer-top-controls`）：`padding: 8px 8px 4px; gap: 6px;`，面包屑条与筛选框均 `height: 26px; border-radius: 6px; background: var(--cle-subtle); border: 1px solid var(--cle-rule);`。
   - 树形行（`TREE_ROW_HEIGHT = 26`）：`height: 26px; padding: 0 7px 0 calc(6px + var(--depth) * 14px); border-radius: 6px;`，左右外边距 `6px`。每层缩进 `14px`，沿每级绘制 `1px` `var(--cle-indent)` 竖向引导线。
3. **中间编辑栏顶部「文件路径与操作条」（`30px` 单行强制不折行）**：
   - 容器：`height: 30px; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 10px; overflow: hidden; background: var(--cle-paper); border-bottom: 1px solid var(--cle-rule);`
   - 左侧相对路径：`flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`，完整路径必须写入 `title` 属性支持悬停查看。
   - 右侧操作组：`display: flex; align-items: center; gap: 6px; flex: 0 0 auto; white-space: nowrap;`
     - 变更统计（`+14` / `-2`）：`flex-shrink: 0; white-space: nowrap; font-variant-numeric: tabular-nums;`
     - 精简按钮文案：**`Diff`**（`title="切换磁盘变更 Diff 对比"`）与 **`保存`**（`title="保存文件 (Ctrl+S)"`，快捷键严禁写入按钮正文）；均设 `height: 22px; padding: 0 8px; flex: 0 0 auto; white-space: nowrap; border-radius: 5px; font-size: 11px;`；`保存` 为森林绿实底主按钮（`--cle-signal` + `--cle-signal-fg`）。
4. **中间编辑栏底部状态微栏**：`height: 24px; padding: 0 12px; background: var(--cle-paper); border-top: 1px solid var(--cle-rule); font-size: 11px; color: var(--cle-placeholder);`。
5. **文件树底部 Git History 抽屉（Tools 插件三态规范）**：
   - 归属 **Preview Market → Tools（工具插件）**。
   - **状态 1（未启用插件或当前非 Git 仓库）**：`hidden`（`display: none`，占 `0px`，文件树占满 100% 高度）。
   - **状态 2（已启用且为 Git 仓库 — 默认初始态）**：`data-collapsed="true"`，**默认收起为单行 `30px` 标题栏**（`height: 30px; background: var(--cle-paper); border-top: 1px solid var(--cle-rule);`），仅展示分支图标 + 当前分支名（单行省略）+ 向上展开箭头（`rotate(180deg)`），不挤压文件树可视区域。
   - **状态 3（点击展开态）**：`data-collapsed="false"`，默认高约 `164px`（支持上沿 `ns-resize` 拖拽调高，范围 `100px ~ 55%`），展示提交列表与分支节点；再次点击标题栏折叠回 `30px`。
6. **Preview Market 弹窗与插件卡片**：
   - 浮层：`width: min(348px, calc(100vw - 24px)); border-radius: 12px; background: var(--cle-paper-raised); border: 1px solid var(--cle-rule-strong); box-shadow: var(--cle-shadow-lg);`
   - 分类分段控件（Segmented Control）：三等分 **「预览 Preview / 外观 Appearance / 工具 Tools」**，轨道 `background: var(--cle-subtle); border: 1px solid var(--cle-rule); border-radius: 8px; padding: 2px;`，激活滑块使用 `var(--colors-surface-segment-thumb, var(--cle-paper))` + `1px solid var(--colors-border-segment-thumb, var(--cle-rule))`。
   - 插件卡片：`padding: 10px; border-radius: 8px; background: var(--cle-paper); border: 1px solid var(--cle-rule);`，图标框 `36×36px; border-radius: 8px;`（未启用 `var(--cle-subtle)` + `var(--cle-muted)`；启用态 `color-mix(in srgb, var(--cle-signal) 12%, var(--cle-paper))` + `var(--cle-signal-text)`）；「启用」按钮统一森林绿实底（`--cle-signal` + `--cle-signal-fg`），「停用」按钮为透明描边（`1px solid var(--cle-rule-strong)` + `--cle-muted`）。

---

## 4. 全状态交互与响应式规范

### 4.1 交互态清单

| 状态 | 精确视觉表现与动效 |
| :--- | :--- |
| **悬停（Hover）** | 文件树行、标签、图标按钮、菜单项、Git 标题栏与提交行统一 `background: var(--cle-hover)`，文字/图标提亮至 `var(--cle-ink)`，`transition: background 110ms ease, color 110ms ease`；悬停文件树行时同级参考线提亮至 `var(--cle-rule-focus)`。 |
| **选中（Selected）** | 文件树选中行：`background: var(--cle-selected); font-weight: 500;` + 左侧 `2px` 森林绿圆角指示条（`::before { left: 0; top: 5px; bottom: 5px; width: 2px; border-radius: 2px; background: var(--cle-signal); }`）。 |
| **激活（Active Tab / Toggle）** | 编辑器激活标签：`background: var(--cle-paper); color: var(--cle-ink); font-weight: 500;` + 底部 `2px` 森林绿实线（`::after { left: 0; right: 0; bottom: 0; height: 2px; background: var(--cle-signal); }`）；脏标为 `6px` 圆点（`var(--cle-signal-text)`），悬停替换为 `18×18px` 关闭按钮 `×`。顶栏文件树开关激活态：`background: var(--cle-selected); color: var(--cle-signal-text);`。 |
| **键盘聚焦环（Focus-visible）** | 对齐 Paseo `index.html`：所有按钮与可交互项 `:focus-visible { outline: 2px solid var(--cle-focus); outline-offset: -2px; }`；输入框聚焦 `background: var(--cle-paper); border-color: var(--cle-focus);`。鼠标点击不显示默认丑陋黑框。 |
| **对话引用点击跳转反馈** | 点击 Paseo 对话区文件路径（含 `:line:col` / `#L10-L20`）时，自动展开中栏（若已收回）并平滑滚动至目标行，目标行播放 `1.2s ease-out` 森林绿柔光脉冲（`0%`: `color-mix(in srgb, var(--cle-signal) 22%, transparent)` → `100%`: `transparent`）。 |
| **栏间拖拽分割线** | 覆盖在 `1px` 分割线上的 `6px` 透明热区（`cursor: col-resize`）；悬停/拖拽时中间显现 `2px` `var(--cle-signal)` 指示线，拖拽期间禁用文本选中，松手持久化栏宽。 |
| **空态（Empty）** | 居中线性图标（`28px / stroke-width: 1.25 / var(--cle-placeholder)`）+ 单行简明文案（`12px / var(--cle-muted)`）+ 幽灵描边按钮（`height: 26px; border: 1px solid var(--cle-rule-strong); border-radius: 6px;`），禁止插画与大色块。 |
| **加载态（Loading）** | 文件树或编辑区顶部 `2px` 森林绿呼吸细线（`var(--cle-signal)`）+ `var(--cle-subtle)` 柔和骨架条；避免阻塞式遮罩弹窗。 |
| **错误 / 不兼容 / 冲突提示** | `background: var(--cle-deleted-tint); border: 1px solid var(--cle-deleted); color: var(--cle-deleted); border-radius: 6px; padding: 8px 10px; font-size: 12px;`，附带明确「重试」或「查看诊断」次级按钮。 |

### 4.2 响应式与窄窗退化规则

- **常规桌面宽（`≥ 1280px`）**：四段并行展示（Paseo 侧栏 `~212px` + 文件树 `256px` + 编辑器 `flex: 1.3` 最小 `280px` + 对话 `~390px`）。
- **中等宽度（`960px ~ 1279px`）**：文件树允许压缩至最小 `200px`，对话区最小 `300px`，编辑栏最小 `280px`；路径操作条按第 3.3 节单行省略规则保持绝对不折行。
- **窄窗口退化（`< 960px` 或主工作区宽度不足以同时容纳三栏）**：
  - 优先自动收起文件树为按需展开态（可通过顶栏文件树图标呼出，或切换 `data-placement="drawer"` 浮层覆盖展示，`box-shadow: var(--cle-shadow-lg)`），确保编辑栏与对话区可读；
  - 若 RNW 宿主容器未能命中内嵌挂载点，自动降级为 `data-placement="drawer"` 悬浮抽屉，不中断核心功能。

---

## 5. 相对现有 `packages/explorer-ui/` 的逐项改动清单

### 5.1 必须清除的 Codex 旧视觉遗产（全局核查项）

1. **移除复古箭头滚动条**：删除 `--cle-scroll-arrow-up/down/faded-*` SVG Data URI 与全部 `::-webkit-scrollbar-button` 规则。
2. **移除 Codex 亮蓝与紫底硬编码色**：全面清除 `#2e82d2`、`#69aaf5`、`#4889d9`、`#e5f0fe`（Market 蓝底按钮）、`#f1eef8`（Market 紫底下载按钮）、`#1f1f1f`、`#1d1d1c`、`#f6f9fc`、`#181b1f` 等硬编码色值，统一接入 Paseo `--colors-*` 与森林绿 `#20744A`。
3. **移除灰缝卡片布局**：删除 `--code-codex-pane-gap: 8px`、`--code-codex-pane-radius: 10px`、`--code-codex-workspace-bg` 灰底缝隙，改为 `0px` 间隙 + `1px solid var(--colors-border)` 直边拼接。
4. **移除 `46px/44px/42px` 顶栏高度**：统一收敛为 `36px` 对齐 Paseo `custom-windows`。

### 5.2 样式与宿主文件逐项改造表

| 文件路径 | 精确改造内容 |
| :--- | :--- |
| `packages/explorer-ui/src/components/styles/tokens.ts` | 将 `TREE_ROW_HEIGHT` 从 `28` 修改为 **`26`**。 |
| `packages/explorer-ui/src/components/styles/tokens-and-host.ts` | 1. 重写 `:host` 全部 `--cle-*` 映射，按第 2.2 节直连 Paseo `--colors-*`（`--cle-paper` 映射 `--colors-surface0`，`--cle-hover`/`--cle-selected` 映射页面级 `--colors-surface-hover`/`--colors-surface-selected`，`--cle-indent` 映射 `--colors-tree-guide`，`--cle-focus`/`--cle-signal` 映射 `--colors-ring`/`--colors-accent`）<br>2. 新增 `--cle-signal-fg`、`--cle-signal-text`、`--cle-*-tint`、`--cle-shadow-lg`<br>3. 删除 4 个 `--cle-scroll-arrow-*` 变量<br>4. 扩展暗色选择器兜底：用 `:host([data-theme="dark"])` 与 `:host-context(:is(.dark, .darkZinc, .darkMidnight, .darkClaude, .darkGhostty, .darkNikus, .darkPureBlack, .pluginDark))` 替代旧 `.electron-dark` 写法。 |
| `packages/explorer-ui/src/components/styles/shell.ts` | 1. `.frame`：`border-radius: 0; background: var(--cle-paper);`<br>2. `.masthead`：`height: 36px; border-bottom: 1px solid var(--cle-rule); background: var(--cle-paper);`，图标按钮改为 `24×24px; border-radius: 6px; stroke-width: 1.5;`<br>3. `.disk-address`：高度 `26px`，`background: var(--cle-subtle); border: 1px solid var(--cle-rule); border-radius: 6px;`<br>4. `.file-filter`：高度 `26px`，`border-radius: 6px; background: var(--cle-input); border: 1px solid var(--cle-rule);`，聚焦切 `background: var(--cle-paper); border-color: var(--cle-focus);`<br>5. `.pane-divider.resize-handle`：改为居中叠在 `1px` 分割线上的 `6px` 透明热区（不再偏移 `-8px`）。 |
| `packages/explorer-ui/src/components/styles/tree.ts` | 1. 删除全部 `::-webkit-scrollbar-button` 箭头规则，替换为第 2.3 节 Paseo 胶囊滚动条<br>2. `.tree-row`：左右间距 `6px`，缩进步长 `14px`，圆角 `6px`，字号 `12.5px`；悬停统一 `var(--cle-hover)`，选中统一 `var(--cle-selected)` + `::before` 左侧 `2px` 森林绿指示条<br>3. `.tree-row::before`（参考线）与选中左标分层实现（避免伪元素冲突：可用子元素或 `background-image` 绘参考线、`::before` 绘选中绿标）<br>4. `.badge`：移除白字实心圆球，改为柔底语义胶囊（`--cle-added-tint`/`--cle-modified-tint`/`--cle-deleted-tint` + 对应文字色，`border-radius: 4px`）。 |
| `packages/explorer-ui/src/components/styles/main-preview.ts` | 1. `:host([data-editor-column])`：`border-radius: 0; border-right: 1px solid var(--cle-main-line); background: var(--cle-main-bg);`，删除 `editor-divider` `-8px` 偏移<br>2. `--cle-main-bg` / `--cle-main-bar` / `--cle-main-active` 全部统一映射 `var(--colors-surface0, ...)`；所有 `--cle-syntax-*` 映射 `var(--colors-syntax-*, ...)`<br>3. `.surface` / `.tab-strip` / `.preview-tab`：高度统一 **`36px`**，`.tab-strip` 底边 `1px solid var(--cle-main-line)`；激活标签 `::after` 改为贴底全宽 `2px` 森林绿实线 `var(--cle-signal)`（替代旧 `currentColor` + `left/right: 9px`）<br>4. 路径与操作次级条（`.preview-meta-bar`）：严格落地第 3.3 节 **`30px` 单行强制不折行**规则（路径 `flex:1; min-width:0; text-overflow:ellipsis; white-space:nowrap;` + `title`，右侧统计与精简按钮 `Diff` / `保存` 全部 `flex-shrink:0; white-space:nowrap;`，`Ctrl+S` 放入 `title`）<br>5. `.disk-change-mark`：新增改 `var(--cle-diff-add)`、修改改 `var(--cle-diff-mod)`（替代旧 `#4889d9` 蓝）、删除改 `var(--cle-diff-del)`，行底统一 `10%` 透明混合，左侧 `2.5px` 竖条<br>6. 新增对话引用跳转行高亮动画 `@keyframes paseo-jump`（`1.2s` 森林绿 22% 渐隐至 0）<br>7. 底部状态微栏统一 `height: 24px; background: var(--cle-main-bg); border-top: 1px solid var(--cle-main-line);`；编辑器内部滚动条同步改为 Paseo 胶囊样式。 |
| `packages/explorer-ui/src/components/styles/status-and-market.ts` | 1. `.preview-market-popover`：`border-radius: 12px; background: var(--cle-paper-raised); border: 1px solid var(--cle-rule-strong); box-shadow: var(--cle-shadow-lg);`<br>2. `.preview-market-categories`（Segmented Control）：三分类对齐 **预览 Preview / 外观 Appearance / 工具 Tools**，轨道用 `var(--cle-subtle)` + `var(--cle-rule)`，激活滑块用 `var(--colors-surface-segment-thumb, var(--cle-paper))` + `var(--colors-border-segment-thumb, var(--cle-rule))`。 |
| `packages/explorer-ui/src/components/styles/plugin-cards.ts` | 1. 删除 `--cle-market-enable: #e5f0fe` 与 `--cle-download: #f1eef8`<br>2. `.preview-extension`：卡片底 `var(--cle-paper)` + `1px solid var(--cle-rule)`，悬停描边 `var(--cle-rule-strong)`<br>3. `.preview-extension-icon`：`36×36px`，默认中性 `var(--cle-subtle)` + `var(--cle-muted)`，启用态森林绿柔底 + `var(--cle-signal-text)`（替代旧 `--cle-icon-blue`）<br>4. `.preview-extension-action`：启用/下载主按钮统一 `background: var(--cle-signal); color: var(--cle-signal-fg); border-color: var(--cle-signal); border-radius: 6px;`，已启用按钮透明底 + `1px solid var(--cle-rule-strong)` + `var(--cle-muted)`；Pin 按钮聚焦/激活色由 `--cle-icon-blue` 改为 `--cle-signal-text`。 |
| `packages/explorer-ui/src/components/styles/git-history.ts` | 1. `.git-history-panel`：取消圆角 `8px 8px 0 0`、外框与顶部投影，改为 `background: var(--cle-paper); border: 0; border-top: 1px solid var(--cle-rule); border-radius: 0; box-shadow: none;`<br>2. 新增默认收起态 `[data-collapsed="true"]`：高度 `30px`，隐藏提交列表，仅展示单行 `.git-history-toolbar`（`height: 30px; background: var(--cle-paper);` + 悬停 `var(--cle-hover)` + 展开箭头旋转 `180deg`）<br>3. 未启用 Tools 插件或非 Git 仓库时保持 `[hidden]` 完全隐藏；主分支图谱节点改用 `var(--cle-signal)`。 |
| `packages/explorer-ui/src/components/styles/file-actions.ts` | `.context-menu` 阴影改用 `var(--cle-shadow-lg)`，菜单项高度收敛至 `28px`、圆角 `6px`，危险项统一用 `var(--cle-deleted)`。 |
| `packages/explorer-ui/src/components/styles/background-surfaces.ts` | 清理 Codex 专属属性前缀注释，保持对外观透明/背景插件的兼容钩子，同步使用 Paseo 胶囊滚动条而非硬编码覆盖。 |
| `packages/explorer-ui/src/inject.ts` & `application-menu.ts` & `host/native-preview-titlebar.ts` | 1. `NATIVE_PREVIEW_TAB_HEIGHT` 与 `--code-codex-topbar-height` 统一改为 **`36`**（px）<br>2. 彻底移除 `SHELL_LAYOUT_CSS` 中的 `8px` 灰缝与 `10px` 卡片圆角规则，改为直边 `1px solid var(--colors-border)` 拼接与无标签自动收回逻辑<br>3. `application-menu.ts` 改为 Paseo `36px` 顶栏左侧极简双控件组（文件树开关 + `IDE ▾` 聚合菜单），全量声明 `data-window-no-drag`，避让顶部 `4px` 与右侧 `≥ 150px` 窗口按钮，移除 `--color-codex-application-menu*` 旧变量，改用 `--colors-popover` / `--colors-border-accent` / `--colors-surface-hover`<br>4. 接入「开启 IDE 文件树自动折叠 Paseo 原生右侧抽屉」状态同步。 |
| `packages/explorer-ui/src/host/appearance/theme-probe.ts` | 主题探测覆盖 Paseo 全部 `:root` 类名（`.light`/`.pluginLight` vs `.dark`/`.darkZinc`/`.darkMidnight`/`.darkClaude`/`.darkGhostty`/`.darkNikus`/`.darkPureBlack`/`.pluginDark`）与 `--colors-surface0` 亮度兜底，移除 Codex 专属 appearance-actions 依赖。 |

---

## 6. 视觉验收 Checklist（供编码自测与走查）

- [ ] Light 模式下：仅最左侧 Paseo 原生导航栏为 `#f4f4f5`，文件树、编辑器（含标签栏/路径条/底栏）、Git 抽屉与对话区全为纯白 `#ffffff`，栏间仅见干净 `1px` 分割线。
- [ ] 切换 Paseo 全部内置主题（Light / Dark / Zinc / Midnight / Claude / PureBlack）零闪烁自动同步，无任何残留 `#2e82d2` 蓝或旧灰块。
- [ ] `36px` 顶栏双控件均可正常点击不触发窗口拖拽，顶部 `4px` 可拉窗口高度，右侧 `138px` 窗口三键无遮挡。
- [ ] 关闭所有文件标签后中间编辑栏立即收回、对话区占满右侧；点击文件树或对话内文件引用可重新展开并播放 `1.2s` 森林绿行脉冲。
- [ ] 拖窄编辑栏至 `280px` 时，`30px` 路径与操作条严格单行不折行不裁切，路径自动省略（`title` 悬停可见全路径），`Diff` / `保存` 文案完整无换行（`Ctrl+S` 在 `title` 中）。
- [ ] Git History 归属 Market → Tools；未启用或非 Git 仓库隐藏，已启用时默认收起为底部 `30px` 单行分支栏，点击展开、再点收起。
- [ ] 开启 IDE 文件树时，Paseo 原生右侧文件抽屉自动折叠，不出现左右双文件树。
- [ ] 全界面滚动条均为无箭头透明轨道细胶囊样式。
