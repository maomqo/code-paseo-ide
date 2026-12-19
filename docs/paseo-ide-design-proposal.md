# Paseo Desktop IDE 改造适配方案（第三轮迭代稿）

> **定位**：将 `code-codex-ide`（独立启动器 + 本机 CDP 注入 + 本地工作区 Bridge）完整迁移并深度视觉适配至 **Paseo Desktop**（`E:\Paseo\Paseo.exe`，`@getpaseo/desktop` v0.21.5），打造浑然一体的 Paseo 原生 IDE 桌面体验。  
> **状态**：Round 3 细节打磨稿（已落实窄屏路径操作条防折行与 Git History 抽屉默认收起规范，待最终拍板后输出「前端样式定稿交接单」；**本阶段严禁且未修改任何项目业务源码**）。  
> **可交互视觉预览**：单文件零依赖原型 [paseo-ide-preview.html](file:///E:/材料/工作空间/项目/code-paseo-ide/docs/paseo-ide-preview.html)（**默认以 Light 浅色主题打开**，直观呈现“最左浅灰导航 + 右侧全白三栏 + 1px 分割线”，支持一键切换 Paseo 6 套内置主题、体验无文件时中栏自动收回、`36px` 顶栏双控件与聚合菜单、单行防折行路径操作条、底部默认收起的 `30px` Git History 抽屉、Market 浮层与对话引用跳转）。

---

## 本轮修订要点（Round 2 → Round 3）

1. **修复中间编辑栏「文件路径与操作条」窄屏折行/裁切问题**：
   - 整条次级操作栏严格锁定单行 `height: 30px`（`display: flex; align-items: center; gap: 8px; overflow: hidden;`）；
   - 左侧相对路径容器强制单行省略（`flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`），完整路径通过 `title` 悬停可见；
   - 右侧变更统计（`+14 -2`）与按钮组均设 `flex-shrink: 0; white-space: nowrap;`；按钮文案精简为 **`Diff`** 与 **`保存`**，快捷键 `Ctrl+S` 收纳至 `title` tooltip，彻底杜绝窄宽下换行与高度裁切。
2. **明确文件树底部 Git History 抽屉默认收起与三态规范**：
   - 明确 Git History 归属 **Preview Market → Tools（工具插件）**；
   - **未启用插件或非 Git 仓库**：底部抽屉完全隐藏（`0px`，文件树占满全高）；
   - **已启用且为 Git 仓库（默认态）**：**默认收起为单行 `30px` 标题栏**（仅显示分支图标 + 当前分支名 + 展开箭头），绝不默认挤压文件树可视空间；点击标题栏后展开提交记录列表（支持上沿拖拽调高）。

### 已锁定前序共识（Round 1 → Round 2 保留）
- **方案 A 布局**：左 Paseo 原生导航 | IDE 文件树 | 中间多标签编辑栏（无文件时自动收回） | 右侧 Paseo 对话；
- **底色二元律**：仅最左侧 Paseo 原生导航侧边栏保留 `--colors-surface-sidebar`（Light `#f4f4f5` / Dark `#141716`），其余所有组件统一 `--colors-surface0`（Light `#ffffff` / Dark `#181B1A`）+ `1px solid var(--colors-border)` 干净区隔；
- **`36px` 顶栏极简双控件组**：文件树图标按钮（`26×26px`）+ 聚合 `IDE ▾` 菜单按钮，全量 `data-window-no-drag`，避让右侧 `138px` 窗口按钮与顶部 `4px` 缩放边；
- **原生右侧抽屉联动**：开启 IDE 文件树时默认自动折叠 Paseo 原生右侧 `file-explorer` 面板。

---

## 一、Paseo Desktop 真实视觉设计系统（实测提取）

以下全部数据均直接提取自 Paseo 生产构建产物：
- 入口壳文件：`E:\Paseo\resources\app-dist\index.html`
- Web 主包：`E:\Paseo\resources\app-dist\_expo\static\js\web\index-26c05b31799c7acc8d88f155ac6058e5.js`（Module 170、294、350、351、352、354、426、809、1297、2155、2156、3911）
- Electron 主进程：`E:\Paseo\resources\app.asar`（`package.json`、`dist/main.js`、`dist/preload.js`）

### 1.1 运行时 CSS 变量机制

Paseo 前端基于 **Expo + React Native Web + Unistyles**。其 Web 样式引擎（Module 294 `addTheme` + Module 170 `hyphenate`）会在运行时自动把当前主题对象扁平化并注入 `:root.<unistylesName>`（同时为 `light`/`dark` 生成 `@media (prefers-color-scheme)` 规则）：

- **命名规则（实测）**：`hyphenate = s => s.replace(/[A-Z]/g, c => '-' + c.toLowerCase())`——仅在大写字母前插入 `-`，**数字前不加 `-`**。
- **关键实测变量名**：
  - 表面层级：`--colors-surface0`、`--colors-surface1`、`--colors-surface2`、`--colors-surface3`、`--colors-surface4`、`--colors-surface-workspace`
  - 交互态：`--colors-surface-hover`、`--colors-surface-selected`、`--colors-surface-sidebar`、`--colors-surface-sidebar-hover`、`--colors-surface-sidebar-selected`、`--colors-interaction-highlight`
  - 边框与树线：`--colors-border`、`--colors-border-accent`、`--colors-border-focus`、`--colors-tree-guide`
  - 文字：`--colors-foreground`、`--colors-foreground-muted`、`--colors-foreground-extra-muted`、`--colors-muted-foreground`
  - 品牌与焦点：`--colors-accent`、`--colors-accent-bright`、`--colors-accent-foreground`、`--colors-ring`、`--colors-primary`、`--colors-primary-foreground`
  - 浮层与危险色：`--colors-popover`、`--colors-popover-foreground`、`--colors-destructive`、`--colors-destructive-foreground`
  - Diff 与状态：`--colors-diff-addition`、`--colors-diff-deletion`、`--colors-status-success`、`--colors-status-warning`、`--colors-status-danger`、`--colors-status-merged`、`--colors-status-success-tint`、`--colors-status-warning-tint`、`--colors-status-danger-tint`、`--colors-status-dot-*`
  - 语法高亮：`--colors-syntax-keyword`、`--colors-syntax-comment`、`--colors-syntax-string`、`--colors-syntax-number`、`--colors-syntax-function`、`--colors-syntax-class`、`--colors-syntax-type`、`--colors-syntax-tag`、`--colors-syntax-attribute`、`--colors-syntax-property`、`--colors-syntax-variable`、`--colors-syntax-operator`、`--colors-syntax-punctuation`
  - 自定义字体：`--paseo-ui-font`

> **架构级红利**：CSS 自定义属性天然穿透 Shadow DOM。注入的 `<code-paseo-explorer>` 与 `<code-paseo-main-preview>` 以 `var(--colors-*, <fallback>)` 为第一优先级，切换 Paseo 任意内置主题（`light`、`dark`、`zinc`、`midnight`、`claude`、`ghostty`、`nikus`、`pureBlack`）或插件主题（`pluginLight` / `pluginDark`）时，IDE 界面均可**零延迟、零闪烁、100% 原生跟随**。

### 1.2 Paseo 浅色与深色核心色板（实测精确推导值）

边框阶梯（`deriveBorderLadder`）、悬停/选中态（`derivePageSurfaceStates` / `deriveSurfaceStates`）与树形引导线（`deriveTreeGuide`）均由 Paseo 内置 WCAG 对比度步进算法（Module 351/352）动态算出：

| 语义 Token | Paseo CSS 变量 | Light（浅色） | Dark（默认森林深灰） | 本方案角色定位 |
| :--- | :--- | :--- | :--- | :--- |
| 侧边栏基底 | `--colors-surface-sidebar` | `#f4f4f5` | `#141716` | **仅最左侧 Paseo 原生导航栏使用**（自顶到底通高） |
| 主内容画布 | `--colors-surface0` | `#ffffff` | `#181B1A` | **IDE 文件树、中间编辑器、右侧对话区、主区顶栏统一底色** |
| 微凹控件底 | `--colors-surface1` | `#fafafa` | `#1E2120` | 面包屑条、搜索框、Segmented 轨道、对话工具卡片 |
| 浮层/次级填色 | `--colors-surface2` | `#f4f4f5` | `#272A29` | 弹窗底（暗色）、次级徽章、插件图标底 |
| 强中性填充 | `--colors-surface3` | `#e4e4e7` | `#434645` | 暗色 Segmented 滑块 |
| 页面悬停/选中 | `--colors-surface-hover` / `-selected` | `#f3f3f3` / `#e9e9e9` | `#222423` / `#2b2d2c` | **文件树、标签栏、顶栏与菜单统一交互态**（对比度 1.11 / 1.21~1.245） |
| 主文字 | `--colors-foreground` | `#1a1a1e` | `#fafafa` | 正文、文件名、标题（对比度 > 13:1） |
| 次要文字 | `--colors-foreground-muted` | `#71717a` | `#A1A5A4` | 路径、非激活标签、图标默认态（对比度 > 4.6:1） |
| 弱化文字 | `--colors-foreground-extra-muted` | `#a1a1aa` | `#717574` | 占位符、行号、禁用态、折叠箭头 |
| 主分割线 | `--colors-border` | `rgba(26, 26, 30, 0.063)` | `rgba(250, 250, 250, 0.035)` | **所有栏位边界、顶栏底线、标签底线统一 1px 发丝线** |
| 强调边框 | `--colors-border-accent` | `rgba(26, 26, 30, 0.090)` | `rgba(250, 250, 250, 0.059)` | 浮层轮廓（Popover / Market）、输入框静息描边、插件卡片描边 |
| 聚焦边框 | `--colors-border-focus` | `rgba(26, 26, 30, 0.180)` | `rgba(250, 250, 250, 0.109)` | 树形引导线悬停提亮、强描边 |
| 树形引导线 | `--colors-tree-guide` | `rgba(26, 26, 30, 0.188)` | `rgba(250, 250, 250, 0.109)` | 目录缩进竖线（在 `surface0` 上实测对比度：亮 1.45 / 暗 1.33，清晰克制） |
| 品牌点缀色 | `--colors-accent` | `#20744A` | `#20744A` | 森林绿：激活标签底线、文件树左标、焦点环、主按钮 |
| 高亮强调绿 | `--colors-accent-bright` | `#239956`（文字推荐 `#20744A`） | `#7ccba0` | 暗色高亮绿字 / 文件引用链接文字 |
| 键盘聚焦环 | `--colors-ring` | `#20744A` | `#20744A` | `2px solid var(--colors-ring)` |
| 浮层背景 | `--colors-popover` | `#ffffff` | `#272A29` | 聚合下拉菜单、右键菜单、Preview Market 弹窗 |
| Diff 增/删 | `--colors-diff-addition` / `-deletion` | `#15803d` / `#b91c1c` | `#4ade80` / `#ef4444` | 磁盘变更与 Diff 高亮 |
| 状态色（增/改/删/合） | `--colors-status-*` | `#3e704a` / `#7b5d39` / `#9d433b` / `#7347af` | `#6cb17b` / `#c09664` / `#d8847b` / `#a890d5` | 文件树 Git 状态与徽标 |

### 1.3 字体、字号、圆角、阴影与窗口骨架规范

- **字体族**：
  - UI：`var(--paseo-ui-font, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif)`
  - 等宽代码：`SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace`
- **字号与行高**：代码 `12px / 22px`、文件树 `12.5px / 18px`（行高 `26px`）、标签与工具栏 `12px`、对话正文 `13px~14px`。
- **圆角体系**：`sm: 2px`、`base: 4px`、`md: 6px`（按钮、树行、输入框、下拉项）、`lg: 8px`（卡片、下拉菜单容器）、`xl: 12px`（Market 浮层）、`full: 9999px`（徽章、胶囊滚动条）。
- **图标规范**：`14px~16px`，统一 `stroke-width: 1.5` 极细线性风格。
- **阴影规范**：仅用于浮层（菜单与 Market 弹窗），主工作区三栏之间**零阴影**、纯靠 `1px solid var(--colors-border)` 区隔：
  - Light：`lg: 0 8px 24px rgba(0, 0, 0, 0.08)`
  - Dark：`lg: 0 12px 24px rgba(0, 0, 0, 0.40)`
- **滚动条规范**：复用 Paseo 原生无箭头透明轨道 + 胶囊滑块（`8px` 宽、`border: 2px solid transparent`、`border-radius: 999px`、`--colors-foreground-extra-muted`，悬停加深至 `--colors-foreground-muted`），彻底移除 Codex 版复古上下三角箭头。

---

## 二、第二轮收敛「Paseo IDE 视觉与交互方案」

### 2.1 整体栏位布局（已锁定方案 A）

采用 **左侧通顶浅灰导航栏 + 右侧全画布通体 `surface0` 三栏** 的现代桌面分裂架构：

```text
+---------------+---------------------------------------------------------------------------------------+
| Paseo 导航顶栏 | [⊞] [IDE ▾]  |  code-paseo-ide · main    ...窗口拖拽区 (36px)...    [_]  [□]  [×]    |
| (36px)        |  <- surface0 (#ffffff / #181B1A), 底边 1px solid var(--colors-border) -> (右留 138px) |
+---------------+-------------------+------------------------------------+------------------------------+
| Paseo 原生导航 |  IDE 文件树栏      |      中间多标签代码 / 文档编辑区       |      右侧 Paseo 对话主区       |
| (Host /       |  240~280px 可折叠  |      flex: 1 (无文件时自动收回隐藏)   |      360~460px (可拖拽)        |
|  Workspaces / |  - 盘符/工作区切换 |  - 多文件 Tab 条 (36px, surface0)   |  - Agent 对话流               |
|  Agents)      |  - 路径面包屑条    |  - 代码/Markdown/Office/PDF/Diff   |  - 点击文件引用 ->             |
|               |  - 虚拟滚动文件树  |  - 左侧 2.5px 磁盘变更 Gutter 高亮  |    中栏自动展开并定位行号       |
| surfaceSidebar|  - 底部可拉起 Git  |  - 底部状态微栏 (24px, surface0)    |  - 消息输入框                 |
| (#f4f4f5 /    |    History 抽屉   |                                    |                              |
|  #141716)     |  surface0         |  surface0                          |  surface0                    |
|               |  (#fff / #181B1A) |  (#fff / #181B1A)                  |  (#fff / #181B1A)            |
+---------------+-------------------+------------------------------------+------------------------------+
                 ^ 1px border        ^ 1px border                         ^ 1px border
```

- **表面色彩二元律（核心视觉纪律）**：
  - 全界面**只有最左侧 Paseo 原生导航侧边栏**使用 `--colors-surface-sidebar`（Light `#f4f4f5` / Dark `#141716`）；
  - 其右侧整个工作台——包括顶部主区标题栏、IDE 文件树、Git History 抽屉、中间多标签编辑栏（含 Tab 条、路径次级条、代码画布、状态微栏）以及右侧对话区背景——**100% 统一使用 `--colors-surface0`**（Light 纯白 `#ffffff` / Dark `#181B1A`）；
  - 栏与栏之间不使用灰缝间隙（废除 Codex 版 `8px` 灰底圆角卡片分隔），仅使用 **`1px solid var(--colors-border)`** 笔直贯通的发丝线做空间切分，并叠加透明的 `6px` 隐形拖拽热区（拖拽时呈现 `2px` `var(--colors-accent)` 提示线）。
- **无文件自动收回规则**：
  - 当中间编辑栏关闭最后一个文件标签后，编辑栏 DOM 立即折叠收回（`display: none` / `width: 0`），右侧对话区自动占满文件树右侧的全部剩余空间；
  - 只要在文件树点击任意文件或在对话流点击文件引用链接，中间编辑栏即刻重新展开并聚焦对应标签。
- **与 Paseo 原生右侧文件抽屉的联动（已锁定）**：
  - 当 IDE 文件树处于打开态时，注入层自动检测 Paseo 原生右侧 `file-explorer`（trailing pane）是否展开；若展开，则自动调用折叠逻辑将其收起，彻底杜绝“左右双文件树”并存；
  - 在 `IDE ▾` 聚合菜单中提供「自动折叠 Paseo 原生右侧面板」勾选开关（默认开启 `true`）。

### 2.2 36px 顶栏入口定夺方案（双控件极简组）

针对 Paseo Windows `custom-windows` 实测 `36px` 顶栏高度（`DESKTOP_WINDOW_CONTROLS_HEIGHT = 36`），在主工作区顶栏最左侧（紧挨左侧 `surfaceSidebar` 导航栏右边界，距左 `8px`）放置一组 **极克制的双控件**，总占宽约 `86px`，既保证最高频的文件树显隐一键直达，又不污染顶栏视觉密度：

| 控件 | 位置与尺寸 | 默认态 | 悬停态 (`:hover`) | 激活/展开态 | 拖拽与无障碍规范 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1. 文件树切换图标** | 主顶栏最左 `8px` 处；`26×26px`，`radius: 6px`，`15px` 线性侧栏树图标（`stroke-width: 1.5`） | 透明底，图标 `var(--colors-foreground-muted)` | `background: var(--colors-surface-hover)`，图标 `var(--colors-foreground)` | 展开时 `background: var(--colors-surface-selected)`，图标 `var(--colors-accent-bright)`（Light 映射 `#20744A`） | 声明 `data-window-no-drag` + `aria-pressed` + `title="显示/隐藏文件树 (Ctrl+B)"` |
| **2. 聚合 `IDE ▾` 菜单按钮** | 紧邻文件树按钮右侧 `4px`；高 `26px`，`padding: 0 7px`，`radius: 6px`，`13.5px` 图标 + `IDE`（`12px/500`）+ `10px` 下箭头 | 透明底，文字与图标 `var(--colors-foreground-muted)` | `background: var(--colors-surface-hover)`，文字与图标 `var(--colors-foreground)` | 菜单打开时 `background: var(--colors-surface-selected)`，文字 `var(--colors-foreground)` | 声明 `data-window-no-drag` + `aria-expanded` + `aria-haspopup="menu"` |
| **分隔线与安全区** | 控件组右侧 `6px` 处放 `1px × 14px` `var(--colors-border)` 竖线，随后接 Paseo 原生 Workspace 标题；顶栏顶部保留 `4px` 非拦截缩放边；右侧固定净空 **`≥ 150px`**（`138px` 窗口三键 + `12px` 留白） | — | — | — | 弹出的菜单层同样强制标记 `data-window-no-drag`（`-webkit-app-region: no-drag !important`） |

**聚合 `IDE ▾` 下拉菜单结构**（`width: 218px`，`padding: 4px`，`radius: 8px`，`background: var(--colors-popover)`，`border: 1px solid var(--colors-border-accent)`，`box-shadow: var(--shadow-lg)`）：
1. **工作台高频项**：`Preview Market（预览与扩展）`、`显示 / 隐藏 Git History`、`本机盘符浏览模式`
2. 分隔线（`1px solid var(--colors-border)`）
3. **协同与偏好项**：`自动折叠 Paseo 原生右侧面板 ✓`、`界面语言（跟随 Paseo / 简体中文 / English）`
4. 分隔线（`1px solid var(--colors-border)`）
5. **维护项**：`运行诊断信息`、`重启 Paseo IDE`

### 2.3 统一 `surface0` 下的浅/深对比度与完整 Token 映射

因文件树与编辑栏统一归入 `surface0`，所有组件 Token 做了严格重校，确保浅色纯白（`#ffffff`）下极净通透、深色（`#181B1A`）下沉稳清晰：

| IDE 变量 | 映射到 Paseo 运行时变量（带 Light / Dark 精确兜底） | 浅色实测对比度 / 视觉说明 | 深色实测对比度 / 视觉说明 |
| :--- | :--- | :--- | :--- |
| `--cle-paper` | `var(--colors-surface0, #ffffff)` | `#ffffff` 纯白通透画布 | `#181B1A` 主画布 |
| `--cle-paper-raised` | `var(--colors-popover, var(--colors-surface2, #ffffff))` | `#ffffff` + `border-accent` + 柔影 | `#272A29` 微浮升起 |
| `--cle-subtle` | `var(--colors-surface1, #fafafa)` | `#fafafa` 微凹面包屑/搜索槽 | `#1E2120` 微凹输入槽 |
| `--cle-ink` | `var(--colors-foreground, #1a1a1e)` | `#1a1a1e` on `#fff` ≈ **17.4:1** | `#fafafa` on `#181B1A` ≈ **16.5:1** |
| `--cle-muted` | `var(--colors-foreground-muted, #71717a)` | `#71717a` on `#fff` ≈ **4.8:1 (AA)** | `#A1A5A4` on `#181B1A` ≈ **6.9:1 (AA)** |
| `--cle-placeholder` | `var(--colors-foreground-extra-muted, #a1a1aa)` | `#a1a1aa` 占位符与弱化箭头 | `#717574` 占位符与行号 |
| `--cle-rule` | `var(--colors-border, rgba(26,26,30,0.063))` | 纯白上极细发丝分割线（1.12 阶） | 深灰上柔和分割线（1.09 阶） |
| `--cle-rule-strong` | `var(--colors-border-accent, rgba(26,26,30,0.090))` | 输入框/浮层/卡片轮廓（1.20 阶） | 输入框/浮层/卡片轮廓（1.16 阶） |
| `--cle-hover` | `var(--colors-surface-hover, #f3f3f3)` | `#f3f3f3` 轻盈浅灰悬停（1.11 阶） | `#222423` 沉稳悬停（1.11 阶） |
| `--cle-selected` | `var(--colors-surface-selected, #e9e9e9)` | `#e9e9e9` 选中底（1.21 阶）+ 左侧 `2px` 森林绿标 | `#2b2d2c` 选中底（1.245 阶）+ 左侧 `2px` 森林绿标 |
| `--cle-indent` | `var(--colors-tree-guide, rgba(26,26,30,0.188))` | 在 `#fff` 上对比度约 **1.45**，清晰不抢戏 | 在 `#181B1A` 上对比度约 **1.33**，自然通透 |
| `--cle-focus` / `--cle-signal` | `var(--colors-ring, var(--colors-accent, #20744A))` | `#20744A` 森林绿焦点环与指示条 | `#20744A` 森林绿焦点环与指示条 |
| `--cle-signal-text` | Light: `var(--colors-accent, #20744A)` / Dark: `var(--colors-accent-bright, #7ccba0)` | `#20744A` on `#fff` ≈ **5.6:1 (AA)** | `#7ccba0` on `#181B1A` ≈ **9.4:1 (AAA)** |
| `--cle-added` | `var(--colors-status-success, #3e704a)` | Git 新增（浅 `#3e704a` / 暗 `#6cb17b`） | 暗色对比度 > 6.5:1 |
| `--cle-modified` | `var(--colors-status-warning, #7b5d39)` | Git 修改（浅 `#7b5d39` / 暗 `#c09664`） | 暖金中性色，无刺眼亮黄 |
| `--cle-deleted` | `var(--colors-status-danger, #9d433b)` | Git 删除（浅 `#9d433b` / 暗 `#d8847b`） | 配删除线 |
| `--cle-renamed` | `var(--colors-status-merged, #7347af)` | Git 重命名（浅 `#7347af` / 暗 `#a890d5`） | 柔和紫 |
| `--cle-main-bg` / `-bar` / `-active` | 统一 `var(--colors-surface0)` | 标签栏与代码画布同白，靠 `1px border` + `2px accent` 底线区分 | 标签栏与代码画布同深灰，视觉无断层 |
| `--cle-syntax-*` | `var(--colors-syntax-*, ...)` | 完整同步 Paseo Module 426 GitHub Light 语法色 | 完整同步 Paseo Module 426 GitHub Dark 语法色 |

> **关键细节**：在浅色模式下，`--colors-accent-bright` 为 `#239956`（对白底对比度约 `3.5:1`，略低于正文 AA 4.5:1 标准），因此在浅色模式下所有文字链接与小号强调文字统一绑定 `var(--colors-accent)`（`#20744A`，对比度 `5.6:1` 达标 AA）；深色模式下则绑定 `var(--colors-accent-bright)`（`#7ccba0`，对比度 `9.4:1` 达标 AAA）。

### 2.4 核心模块视觉与交互细则

1. **IDE 文件树栏（`surface0` 纯底 + `1px` 分割线）**：
   - **顶部 Masthead（`36px`）**：与中间编辑栏 Tab 条、右侧对话标题栏严格等高 `36px`，底边贯通同一条 `1px solid var(--colors-border)` 水平线。左侧显示当前工作区名（`12.5px / 600`），右侧精简为 3 枚低干扰小图标按钮（切换盘符/工作区、新建文件、全部折叠，`24×24px / radius 6px`）。
   - **路径面包屑条与筛选框**：紧贴 `surface0` 内嵌，使用 `var(--colors-surface1)` 极浅底 + `1px solid var(--colors-border)` 描边，`radius: 6px`，高度 `26px`；输入框聚焦时边框转为 `var(--colors-ring)`。
   - **树形行与参考线**：行高 `26px`，左右留白 `6px`，圆角 `6px`；缩进每级 `14px`，沿每级绘制 `1px solid var(--colors-tree-guide)` 竖向参考线，悬停父目录时该级参考线轻提亮至 `var(--colors-border-focus)`。
   - **悬停与选中态**：悬停 `var(--colors-surface-hover)`；选中 `var(--colors-surface-selected)` + 左侧 `2px` 森林绿圆角指示条（`var(--colors-accent)`）。
   - **Git 状态徽标**：右侧极简胶囊 `M` / `A` / `D`，使用 Paseo 原生 `status*` 与 `status*Tint` 柔底，无厚重黑块。

2. **中间多标签预览 / 编辑栏 \u0026 磁盘变更 Diff 高亮（`surface0` 纯底）**：
   - **多标签条（`36px`）**：背景 `var(--colors-surface0)`，底部 `1px solid var(--colors-border)`；标签间用 `1px solid var(--colors-border)` 极细竖线分隔。
     - 激活标签：背景保持 `var(--colors-surface0)`，文字 `var(--colors-foreground)`（`500` 字重），底部 **`2px` 森林绿指示条（`var(--colors-accent)`）** 紧贴底边；
     - 非激活标签：文字 `var(--colors-foreground-muted)`，悬停背景 `var(--colors-surface-hover)`；
     - 脏标：文件名右侧 `6px` 圆点（浅色 `var(--colors-accent)` / 深色 `var(--colors-accent-bright)`），悬停平滑显露关闭按钮 `×`。
   - **次级路径操作条（`30px`，单行防折行规范）**：
     - 布局锁定：`height: 30px; display: flex; align-items: center; gap: 8px; padding: 0 10px; overflow: hidden;`；背景 `var(--colors-surface0)` + 底部 `1px solid var(--colors-border)`。
     - 左侧文件路径：`flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`，完整路径写入 `title` 属性悬停查看，窄屏下绝不折行。
     - 右侧变更统计与按钮组：`flex: 0 0 auto; white-space: nowrap;`，包含变更行数（`+14 -2`，`font-variant-numeric: tabular-nums`）以及精简文案按钮 **`Diff`**（`title="切换磁盘变更 Diff 对比"`）与 **`保存`**（森林绿实底，`title="保存文件 (Ctrl+S)"`，快捷键不写进按钮正文），确保任何窄宽下绝不折行或被裁切。
   - **代码编辑与磁盘变更 Diff 高亮**：
     - 新增行（Added）：左侧 `2.5px` `var(--colors-diff-addition)` + 行底 `color-mix(in srgb, var(--colors-diff-addition) 10%, transparent)`；
     - 修改行（Modified）：左侧 `2.5px` `var(--colors-status-warning)` + 行底 `color-mix(in srgb, var(--colors-status-warning) 10%, transparent)`；
     - 删除行（Deleted）：左侧 `2.5px` `var(--colors-diff-deletion)` + 行底 `color-mix(in srgb, var(--colors-diff-deletion) 10%, transparent)`。
   - **会话引用跳转反馈**：在右侧 Paseo 对话流点击文件路径引用（如 `paseo-desktop.ts:12`）时，若中栏处于收回状态则自动展开，平滑滚至目标行，并以 `1.2s` 森林绿柔光脉冲（`color-mix(in srgb, var(--colors-accent) 20%, transparent)` 渐隐至 `0`）标注落点。
   - **底部状态微栏（`24px`）**：背景 `var(--colors-surface0)` + 顶部 `1px solid var(--colors-border)`，展示编码、语言、行号列号与主题同步状态。

3. **Git History 抽屉 \u0026 Preview Market 浮层**：
   - **Git History 抽屉（Preview Market → Tools 可选插件，默认收起）**：
     - **未启用插件 / 非 Git 仓库**：完全隐藏（`0px`，文件树占满全部高度）；
     - **已启用且为 Git 仓库（默认态）**：停靠于文件树栏底部，**默认收起为单行 `30px` 标题栏**（保持 `var(--colors-surface0)` 纯底 + 顶部 `1px solid var(--colors-border)` 分隔，仅展示分支图标 + 当前分支名 + 向上展开箭头，不挤压文件树可视区域）；
     - **点击展开态**：平滑展开提交记录与分支图谱（默认高约 `160px`，支持上沿拖拽改高），主分支节点点缀 `var(--colors-accent)`，提交行悬停使用 `var(--colors-surface-hover)`，再次点击标题栏一键收起回 `30px`。
   - **Preview Market 弹窗**：浮层容器使用 `var(--colors-popover)` + `1px solid var(--colors-border-accent)` + `radius: 12px` + `var(--shadow-lg)`；顶部分类采用 Paseo 原生 Segmented Control（**预览 Preview / 外观 Appearance / 工具 Tools**，`surface1` 轨道 + `surfaceSegmentThumb` 滑块）；插件卡片采用 `surface0`/`surface1` + `1px solid var(--colors-border)`，启用按钮统一森林绿 `var(--colors-accent)`，彻底清除 Codex 版写死的蓝/紫按钮色。

4. **空态 / 加载态 / 错误态**：
   - **空态**：居中 `28px` 线性图标（`stroke-width: 1.25`，`--colors-foreground-extra-muted`）+ 简短提示 + 幽灵描边操作按钮；
   - **加载态**：文件树顶部 `2px` 细森林绿进度线 + 柔和骨架条（`surface1`）；
   - **错误态**：`var(--colors-status-danger-tint)` 柔底 + `1px solid var(--colors-status-danger)` 细框 + 重试与诊断按钮。

---

## 三、架构适配评审（Codex Desktop → Paseo Desktop）

基于对 `code-paseo-ide`（`crates/` + `packages/explorer-ui/src/`）与 `E:\Paseo\resources\app.asar` 的实测交叉检查，核心迁移改造清单与风险如下（与第一轮结论一致，补充原生右侧抽屉自动折叠接入点）：

### 3.1 模块级改造清单

| 模块 / 路径 | Codex 原实现（实测） | Paseo 目标实现（改造要点） | 改动量 |
| :--- | :--- | :--- | :--- |
| **`crates/launcher/src/discovery.rs`** | 查询 Windows Store MSIX 包、解析内嵌 `codex app-server` | 发现标准 Electron 安装路径（默认 `E:\Paseo\Paseo.exe`、配置/环境变量、注册表 Uninstall / `%LOCALAPPDATA%\Programs\Paseo\Paseo.exe`），读 `resources/app.asar` 版本；移除 MSIX 与 `app_server` | **高** |
| **`crates/launcher/src/main.rs` \u0026 `launch_recovery/`** | 传 `--remote-debugging-port=<port>` 启动 Codex | 启动 `Paseo.exe --remote-debugging-port=<port>`；Preflight 检测 Paseo `app.requestSingleInstanceLock()` 单实例冲突，引导安全重启（不强杀） | **中** |
| **`crates/cdp-client/src/qualification/document.rs` \u0026 `lib.rs`** | 信任源 `app://-`；探针查 `main.main-surface`；绑定 `__codeCodex` | 信任源改为 **`paseo://app`**；严格过滤 `type == "page"` 且匹配 `paseo://app/` + `window.paseoDesktop`，屏蔽内置浏览器 `<webview>`（`persist:paseo-browser`）；重构绑定命名空间 | **高** |
| **`crates/context-resolver/`** | 启动 `codex app-server` JSONL 查 `cwd` | 替换为 Paseo 路由 `/h/:serverId/(workspace|agent)/:id` + 本地 daemon / 前端状态解析 `cwd`；无工作区时降级至本机盘符模式 | **高** |
| **`crates/workspace-service/`** | 目录、读写、Watcher、预览、Git、设置 | **90%+ 直接复用**，仅改配置目录名（`code-codex` → `code-paseo`）与偏好项 | **低** |
| **`packages/explorer-ui/src/adapters/`** | `codex-26.715.ts` 依赖 Codex 专属 `data-app-shell-*` | 新增 **`paseo-desktop.ts`**：通过 `window.paseoDesktop`、`paseo://app` 与稳定锚点（`[data-window-drag-region]`、`[data-testid="workspace-header-title"]`、`[data-testid="message-input-root"]`）认证与定位挂载容器，并提供原生右侧 `file-explorer` 自动折叠钩子 | **高** |
| **`packages/explorer-ui/src/inject.ts` \u0026 `application-menu.ts`** | 向 Codex 注入文件树与菜单；扫描 `webview.asar` 读外观模块 | 1. 适配 RNW Flex 主工作区行挂载（方案 A）与无文件时自动收回中间编辑栏<br>2. 在 `36px` 顶栏左侧注入双控件极简组（`data-window-no-drag`，避让 `138px` 窗口控制区）<br>3. 移除 `webview.asar` 扫描，改为监听 `:root` 类名与 `--colors-*` 变量 | **高** |
| **会话文件引用点击拦截** | 监听 Codex 对话文件链接 | 在 Paseo 对话流挂 capture 点击代理，命中可读文件及 `:line:col` / `#L10-L20` 时拦截外跳 `openInEditor`，直接展开/定位中间编辑栏 | **中** |

### 3.2 核心技术风险与缓解策略

1. **RNW 扁平 DOM 漂移风险（最高）**：不依赖 RNW 哈希类名，改用「稳定 `data-testid` 锚点 + 盒模型几何校验」，并保留悬浮抽屉（`drawer`）兜底。
2. **与 Paseo 原生右侧 `file-explorer` 与多窗口冲突（高）**：开启 IDE 文件树时默认自动收起原生右侧抽屉（菜单可关闭联动）；CDP 按主窗口 Target 独立管理。
3. **单实例锁阻塞 CDP 端口挂载（高）**：Preflight 检测无调试端口的已有 `Paseo.exe`，提供一键优雅重启进入 IDE 模式。
4. **多暗色主题类名覆盖（中）**：不写死 `.dark`，所有样式直接绑定 `var(--colors-*, ...)`；极性判断同时识别 `light`/`pluginLight` 或计算 `--colors-surface0` 实际亮度。
5. **内置 `<webview>` 误注入风险（中）**：CDP 准入同时要求 `type === "page"` + `paseo://app/` + `window === window.top && Boolean(window.paseoDesktop)`。
