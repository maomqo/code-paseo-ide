# Paseo Desktop IDE 前端样式微调定稿增量交接单（v2）

> **适用目标**：worktree `C:\Users\maomao\.paseo\worktrees\04d7lcfn\code-paseo-ide-feat`（基于 v1 定稿落地后的真机实测增量微调）  
> **状态**：**已拍板定稿（Final Delta Spec v2）** — 本文档为本次 6 项视觉与布局微调的唯一编码事实来源；未在本文档变更的 v1 规范（如 Paseo 全主题跟随、Git History Tools 插件三态、36px 顶栏双控件与 `data-window-no-drag`、1.2s 对话跳转脉冲、自动折叠原生右侧抽屉等）保持不变。  
> **视觉对照基准**：[paseo-ide-preview.html](file:///E:/材料/工作空间/项目/code-paseo-ide/docs/paseo-ide-preview.html)

---

## 1. 悬浮三卡片架构 + 滚动条与分屏拖动条物理隔离

### 1.1 底板与悬浮面板视觉规范

- **统一外壳底板（`--colors-surface-sidebar`）**：
  - 最左侧 Paseo 原生导航栏（`[data-code-paseo-navigation]`）、主工作区 `36px` 顶栏（`[data-code-paseo-titlebar]`）与主工作区行容器（`[data-code-paseo-row]`）统一使用 **`var(--colors-surface-sidebar, #f4f4f5)`**（Dark 兜底 `#141716`）；
  - 主顶栏取消硬生生的底部分割线，与左侧导航栏及工作区底板融为一体；顶栏内双控件按钮悬停/激活改用侧栏级交互态 `var(--colors-surface-sidebar-hover)` / `var(--colors-surface-sidebar-selected)`；
  - `[data-code-paseo-row]` 设置外圈留白：**`padding: 0 8px 8px 4px !important; gap: 0 !important;`**。
- **三张独立悬浮 `surface0` 面板**：
  - IDE 文件树卡片（`code-paseo-explorer` 内部 `.frame`）、中间多标签编辑栏卡片（`code-paseo-main-preview` 内部 `.surface`）、右侧 Paseo 对话卡片（`[data-code-paseo-conversation]`）统一采用：
    ```css
    background: var(--cle-paper); /* var(--colors-surface0, #ffffff / #181B1A) */
    border: 1px solid var(--cle-rule-strong); /* var(--colors-border-accent) */
    border-radius: 10px;
    overflow: hidden;
    box-shadow: var(--cle-panel-shadow); /* Light: 0 1px 2px rgba(0,0,0,0.035); Dark: none */
    ```
  - **内部滚动条严格内收**：所有可滚区域（`.tree-shell`、`.disk-tree`、`.code-viewport` / `.preview-content`、`[data-testid="agent-chat-scroll"]`）严格位于 `overflow: hidden; border-radius: 10px;` 的卡片内部，滚动条绝不越出圆角面板边界。

### 1.2 独立 `10px` 浅灰槽位与分屏拖动条实现（零遮挡架构）

> **推荐实现（免插删 Light DOM 节点，且自动随面板隐藏）**：宿主自定义元素本身保持 `background: transparent; overflow: visible; border: 0;`，由宿主右侧 `padding-inline-end: 10px` 形成浅灰槽位，真正渲染圆角白板的是 Shadow DOM 内的 `.frame` / `.surface`，`.pane-divider` 作为其兄弟节点精准定位在右侧 `10px` 槽位正中。

- **文件树宿主（展开内嵌态）**：
  - `code-paseo-explorer[data-placement="inline"]:not([data-collapsed="true"])`：`background: transparent; border: 0; padding-inline-end: 10px; box-sizing: border-box;`
  - 内部 `.frame` 占满除右侧 `10px` 槽位外的全部区域并绘制 `10px` 圆角白板卡片。
- **编辑器宿主（有打开标签态）**：
  - `code-paseo-main-preview[data-editor-column]`：`background: transparent; border: 0; padding-inline-end: 10px; box-sizing: border-box;`
  - 内部 `.surface` 绘制 `10px` 圆角白板卡片；无打开文件时宿主 `hidden`（`display: none !important`），编辑器卡片与其右侧 `10px` 分屏槽自动同步消失。
- **分屏拖动条（`.pane-divider`）精确样式**：
  ```css
  .pane-divider {
    position: absolute;
    inset-block: 0;
    inset-inline-end: 0;
    z-index: 10;
    width: 10px;
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: col-resize;
    touch-action: none;
    pointer-events: auto;
  }
  .pane-divider::before {
    content: "";
    width: 3px;
    height: 28px;
    border-radius: 999px;
    background: var(--cle-rule-focus);
    opacity: 0.55;
    transition: height 140ms ease, background 110ms ease, opacity 110ms ease;
  }
  .pane-divider:is(:hover, :focus-visible, [data-dragging])::before {
    height: 52px;
    background: var(--cle-signal, #20744A);
    opacity: 1;
  }
  ```
- **物理隔离验收基准**：文件树右侧滚动条位于 `.frame` 右内侧，编辑器右侧滚动条位于 `.surface` 右内侧；两条 `.pane-divider` 完全位于两张面板之间的 `10px` 浅灰槽位正中，与任何面板内滚动条零重叠。

---

## 2. 文件树收起态：专属 `20px` 浅灰槽位 + 居中 `>` 展开柄（零遮挡）

- **移除粗暴隐藏**：移除 `paseo-layout.ts` 中 `code-paseo-explorer[data-collapsed="true"] { display: none !important; }`（窄屏抽屉被强制抑制 `#paseoDrawerSuppressed` 时仍可隐藏，用户主动收起文件树时必须保留窄槽位）。
- **收起态宿主占位槽位**：
  - `code-paseo-explorer[data-placement="inline"][data-collapsed="true"]`：
    ```css
    flex: 0 0 24px !important;
    width: 24px !important;
    min-width: 24px !important;
    padding: 0 4px 0 0; /* 20px 专属槽位 + 4px 右间距，透出 --colors-surface-sidebar */
    display: flex !important;
    align-items: center;
    justify-content: center;
    background: transparent;
    border: 0;
    ```
  - 此时 Shadow DOM 内 `.frame` 与 `.resize-handle` 隐藏（`display: none`），`--code-paseo-inline-tree-width` 同步计为 `24px`，右侧编辑器/对话卡片自动左边界紧贴槽位右侧，**绝对不压盖左边栏文字或右侧编辑器/对话正文**。
- **垂直居中 `>` 胶囊展开按钮（`.collapsed-tab`）**：
  ```css
  :host([data-collapsed="true"]) .collapsed-tab {
    position: static;
    display: grid;
    place-items: center;
    width: 16px;
    height: 38px;
    padding: 0;
    border-radius: 6px;
    background: var(--cle-paper);
    border: 1px solid var(--cle-rule-strong);
    box-shadow: var(--cle-panel-shadow);
    color: var(--cle-muted);
    cursor: pointer;
    transition: background 110ms ease, border-color 110ms ease, color 110ms ease;
  }
  :host([data-collapsed="true"]) .collapsed-tab:hover {
    background: var(--cle-hover);
    border-color: var(--cle-rule-focus);
    color: var(--cle-signal-text);
  }
  :host([data-collapsed="true"]) .collapsed-tab svg {
    width: 12px;
    height: 12px;
    stroke-width: 1.8;
  }
  ```
- **交互联动**：点击 `.collapsed-tab` 立即展开文件树，并与顶栏文件树开关按钮（`aria-pressed`）及 `Ctrl+B` 快捷键保持 100% 双向同步；`title="展开文件树 (Ctrl+B)"` / `"Expand file tree (Ctrl+B)"`。

---

## 3. 明亮鲜活文件与文件夹图标色板（Light & Dark 双主题）

将 `paseo-palette.ts` 中的暗淡图标变量替换为以下明亮鲜活色板，并**统一应用于工作区文件树（`tree.ts`）、本机盘符树（`shell.ts`）与编辑器标签栏图标（`main-preview.ts`）**：

| 图标语义 Token | 覆盖文件类型 | Light 色值 | Dark 色值 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `--cle-icon-folder-stroke` | 文件夹描边 | `#c58b0b` | `#eab308` | 与实心金黄填充形成清晰轮廓 |
| `--cle-icon-folder-fill` | 文件夹填充 | `#ffd256` | `rgba(250, 204, 21, 0.88)` | 明亮金黄目录视觉锚点 |
| `--cle-icon-blue` | TS / Go / C / C++ / CSS / PS1 / Document / Code | `#2888ef` | `#58a6ff` | 明亮代码蓝 |
| `--cle-icon-gold` | JSON / JS / YAML / ENV / Config / Data | `#d99300` | `#f2c94c` | 明黄/琥珀配置色 |
| `--cle-icon-orange` | HTML / Rust / ZIP 压缩包 / Git / Web | `#ed7438` | `#fb923c` | 亮橙 |
| `--cle-icon-teal` | Markdown / Database / Python | `#0899af` | `#38bdf8` | 亮青 |
| `--cle-icon-green` | Shell / Terminal / Spreadsheet / CSV / TSV | `#19a35b` | `#4ade80` | 明绿 |
| `--cle-icon-violet` | Image / Video / Media / Kotlin / C# / Sass / Diagram | `#9663ed` | `#c084fc` | 明紫 |
| `--cle-icon-red` | PDF / Java | `#ee535f` | `#f87171` | 亮红 |
| `--cle-icon-neutral` | 普通文本 / Lockfile / Generic | `#6c86a8` | `#94a9c9` | 清晰灰蓝（不再发灰暗沉） |

- **文件夹图标规则**：工作区 `.node-icon[data-icon-kind="folder"]` 与本机盘符 `.disk-folder-icon` 统一设置 `color: var(--cle-icon-folder-stroke);` 且其内部 `<svg>` 路径设置 `fill: var(--cle-icon-folder-fill); stroke: var(--cle-icon-folder-stroke); stroke-width: 1.25;`。
- **本机盘符统一**：`shell.ts` 中 `.disk-tree-icon` 的硬编码色全部替换为上述 `var(--cle-icon-*)`，确保切至暗色模式时本机盘符图标也自动提亮、保持双主题一致。

---

## 4. 中间编辑栏多标签栏（Tab Bar）优化

### 4.1 弹性紧凑尺寸与关闭按钮露显规则

- **标签槽（`.tab-slot.file`）**：
  - 废除固定宽 `width: clamp(150px, 19vw, 238px); flex: 0 0 auto;`；
  - 改为：**`flex: 1 1 132px; min-width: 96px; max-width: 176px; height: 36px; border-right: 1px solid var(--cle-main-line);`**。
  - 标签内文件名 `.tab-label` 强制单行省略：`flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`（悬停 `title` 显示完整路径）。
- **关闭 `×` 与未保存脏标同位切换**：
  - 非激活标签默认隐藏 `×`（`opacity: 0`），仅在 `.tab-slot.active`、`.tab-slot:hover` 或 `:focus-within` 时显现 `16×16px` `×` 按钮；
  - 当标签处于脏态（`[data-dirty]`）时，非悬停态隐藏 `×` 并展示同位 `6px` 森林绿圆点（`var(--cle-signal-text)`），悬停时圆点隐藏、显现 `×`。

### 4.2 滚轮横滚 + 左右 `20px` 渐隐边缘 + 右侧 `N ▾` 溢出下拉

- **结构拆分**：
  ```html
  <div class="tab-bar-shell">
    <div class="tab-strip-wrap" data-fade-left="false" data-fade-right="false">
      <div class="tab-strip" role="tablist">...</div>
    </div>
    <div class="tab-overflow-wrap" hidden>
      <button class="tab-overflow-btn" type="button" aria-haspopup="menu" aria-expanded="false">
        <span class="tab-overflow-count">7</span>
        <svg>...</svg>
      </button>
      <div class="tab-overflow-menu" role="menu" hidden>...</div>
    </div>
  </div>
  ```
- **横向滚动与鼠标滚轮**：
  - `.tab-strip` 设 `overflow-x: auto; overflow-y: hidden; scrollbar-width: none; scroll-behavior: smooth;`；
  - 监听 `.tab-strip` 的 `wheel` 事件（`passive: false`）：当 `Math.abs(e.deltaY) > Math.abs(e.deltaX)` 且发生横向溢出时，`e.preventDefault(); tabStrip.scrollLeft += e.deltaY;`。
- **左右 `20px` 边缘渐隐提示**：
  - `.tab-strip-wrap::before` / `::after` 宽 `20px`，使用 `linear-gradient(to right/left, var(--cle-main-bg), transparent)`，`pointer-events: none; z-index: 3;`；
  - 在 `scroll`、`ResizeObserver` 与标签增删后同步 `data-fade-left`（`scrollLeft > 4`）与 `data-fade-right`（`scrollLeft + clientWidth < scrollWidth - 4`）。
- **溢出下拉切换菜单（`N ▾`）**：
  - 当 `tabStrip.scrollWidth > tabStrip.clientWidth + 2` 时显示 `.tab-overflow-wrap`（右侧紧贴 `border-left: 1px solid var(--cle-main-line)`，`padding: 0 5px`）；
  - 按钮高 `24px`，显示总标签数 `N` + `10px` 下箭头；点击弹出 `width: 220px; max-height: 260px;` 的 Paseo Popover 列表，列出全部已打开标签（含类型图标、文件名、未保存圆点与快捷关闭），选中任意项即激活并 `scrollIntoView({ inline: 'center', behavior: 'smooth' })`。

---

## 5. 编辑操作统一移至右上角 + 底部 `22px` 纯净只读状态条

### 5.1 右上角 `30px` 单行操作条（收拢全部编辑操作）

- 容器 `.preview-meta-bar` 保持单行 `height: 30px; padding: 0 10px; gap: 8px; overflow: hidden;`；左侧 `.preview-location` 保持 `flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`（`title` 为完整路径）。
- 右侧 `.preview-meta-actions`（`flex: 0 0 auto; white-space: nowrap; gap: 5px;`）按当前状态渲染**全部**操作按钮（全部高 `22px`，`border-radius: 5px`，`font-size: 11px`）：
  - **浏览态（非编辑）**：
    1. `+N -M` 变更统计（仅存在磁盘变更时显示）
    2. `Diff`（仅存在磁盘变更时显示，`title="切换磁盘变更 Diff 对比"`）
    3. `预览 / 源码` 切换按钮（仅 Markdown/CSV/Diagram 支持渲染切换时显示）
    4. `缩略图开关`（`22×22px` 图标按钮，`title="切换代码缩略图"`，开启态 `background: var(--cle-selected); color: var(--cle-signal-text);`）
    5. `编辑`（主按钮或清晰描边按钮，仅可编辑文本显示）
  - **编辑态**：
    1. `+N -M` / `Diff`（有磁盘变更时）
    2. `缩略图开关`（`22×22px` 图标按钮）
    3. **`保存`**（森林绿实底主按钮 `--cle-signal` / `--cle-signal-fg`，`title="保存文件 (Ctrl+S)"`，快捷键严禁写入按钮正文）
    4. **`另存为`**（描边按钮，`title="另存为 (Ctrl+Shift+S)"`）
    5. **`退出`**（描边按钮，`title="退出编辑"`）
- **极窄宽自适应（容器宽 `< 380px`）**：
  - 使用 `@container` 或面板 `ResizeObserver` 检测编辑栏宽 `< 380px` 时，将次级按钮（`另存为`、`缩略图`、`预览`）自动收进右上角一枚 `22×22px` 的 `⋯` 更多菜单按钮中，确保核心按钮 **`保存` / `退出` / `Diff`** 与左侧路径永远单行不折行、不裁切。

### 5.2 底部 `22px` 纯净只读状态条（零按钮、绝不截断）

- `.preview-panel:has(.preview-statusbar)` 改为 `grid-template-rows: 30px minmax(0, 1fr) 22px;`；
- **彻底清空底栏所有按钮**（移除原 `statusActions` 内的 `退出编辑`、`另存为`、`缩略图`、`预览`）以及冗余的 `主题同步` 文案；
- 仅保留极简两段只读信息：
  - 左侧：编码 · 行尾 · 语言（如 `UTF-8 · LF · TypeScript`；非文本文件显示精简元信息如大小/类型）
  - 右侧：光标位置（如 `Ln 14, Col 28`，非文本文件为空）
- **防截断硬约束**：左侧编码/行尾/语言与右侧行号均设 **`flex-shrink: 0; white-space: nowrap;`**（仅在整条极端不足时允许语言名称尾部省略，**绝不允许把 `UTF-8` 截断成 `U`**）。

---

## 6. 最右侧对话面板上方独立保留 Paseo 原生会话窗口标签栏（含 `+`）

### 6.1 问题根因（已实测）

Paseo Desktop 原生 DOM 中，显示会话窗口标签与 `+` 新开窗口按钮的 `[data-testid="workspace-tabs-row"]` 位于右侧对话 `Pane` 列容器的顶部（与下方 `[data-testid="agent-chat-scroll"]` + `[data-testid="message-input-root"]` 同属一个 `Pane` 列）。此前 `probePaseoMount` 把 `[data-code-paseo-row]` 挂在了 `workspace-tabs-row` 下方的内层节点上，导致原生会话标签栏横跨在文件树和对话区最上方。

### 6.2 精确修正方案

1. **修正 `probePaseoMount(doc)`（`packages/explorer-ui/src/adapters/paseo-desktop.ts`）**：
   - 先查找可见的 `tabsRow = firstVisible(doc, '[data-testid="workspace-tabs-row"]')`；
   - 若找到 `tabsRow` 且存在对话内容（`input ?? transcript`）：
     - 向上求 `tabsRow` 与 `input ?? transcript` 的**最小公共祖先（LCA）**，再向上沿单子包装链找到直接挂在主工作区容器下、满足 `!node.contains(navigation)`、`!node.contains(titleGroup)` 且 `bounds.top >= top + 28` 的**完整原生对话 `Pane` 容器**，作为 `conversation`；
     - `conversation.parentElement` 即为挂载文件树与编辑器的水平行容器 `row`（紧贴 `36px` 主顶栏正下方）；
   - 若当前路由无 `tabsRow`（如特殊单页视图），回退沿用现有 `candidates` 探测逻辑。
2. **修正 `paseo-layout.ts` 对话卡片与头部样式**：
   - `[data-code-paseo-conversation]` 应用与其他两张卡片一致的悬浮面板样式：`background: var(--cle-paper) !important; border: 1px solid var(--cle-rule-strong); border-radius: 10px !important; overflow: hidden; box-shadow: var(--cle-panel-shadow);`；
   - `[data-code-paseo-conversation] [data-testid="workspace-tabs-row"]` 保持原生全部交互（切换窗口、`+` 新开窗口、分屏按钮），仅对齐 `height: 36px; background: var(--cle-paper); border-bottom: 1px solid var(--cle-rule);`，确保与左侧文件树 `36px` 抬头、中间编辑栏 `36px` 多文件标签栏在同一水平线上齐平。

---

## 7. 针对当前 Worktree 的逐文件增量改动清单

| 文件路径（相对 worktree 根） | 精确增量改动项 |
| :--- | :--- |
| `packages/explorer-ui/src/components/styles/paseo-palette.ts` | 1. 新增 `--cle-panel-shadow`（Light `0 1px 2px rgba(0,0,0,0.035)` / Dark `none`）<br>2. 新增 `--cle-icon-folder-stroke` / `--cle-icon-folder-fill` 并将全部 8 个 `--cle-icon-*` 替换为第 3 节明亮鲜活双主题色板。 |
| `packages/explorer-ui/src/host/paseo-layout.ts` | 1. `[data-code-paseo-titlebar]` 与 `[data-code-paseo-row]` 背景改为 `var(--colors-surface-sidebar, var(--code-paseo-sidebar-fallback, #f4f4f5)) !important;`；顶栏去除底边框；`[data-code-paseo-row]` 设置 `padding: 0 8px 8px 4px !important;`<br>2. `[data-code-paseo-conversation]` 改为悬浮圆角面板样式（`border: 1px solid var(--cle-rule-strong); border-radius: 10px !important; overflow: hidden; box-shadow: var(--cle-panel-shadow);`），其内部 `[data-testid="workspace-tabs-row"]` 保持 `36px` 高度与 `surface0` 底色<br>3. 移除 `code-paseo-explorer[data-collapsed="true"] { display: none !important; }`，改为第 2 节 `24px` 占位槽位（仅在 `[data-paseo-suppressed="true"]` 时隐藏）；更新 `--code-paseo-inline-tree-width` 在收起态同步为 `24px`<br>4. `code-paseo-explorer[data-placement="inline"]` 与 `code-paseo-main-preview[data-editor-column]` 去除 `border-right`，改为 `background: transparent; padding-inline-end: 10px; box-sizing: border-box;` 形成 `10px` 浅灰槽位。 |
| `packages/explorer-ui/src/adapters/paseo-desktop.ts` | 重构 `probePaseoMount`：优先探测 `[data-testid="workspace-tabs-row"]`，定位包含 `workspace-tabs-row` 与 `transcript`/`input` 的完整原生对话 `Pane` 作为 `conversation`，使 `row` 位于 `36px` 顶栏正下方、`workspace-tabs-row` 严格归属右侧对话面板顶部。 |
| `packages/explorer-ui/src/components/pane-divider.ts` | 将 `.pane-divider` 宽度改为 `10px`、`inset-inline-end: 0`、`display: grid; place-items: center;`，`::before` 改为居中 `3×28px` 圆角胶囊（悬停/拖拽延展至 `52px` 并高亮 `var(--cle-signal)`）。 |
| `packages/explorer-ui/src/components/styles/shell.ts` | 1. `.frame` 改为悬浮卡片样式：`border: 1px solid var(--cle-rule-strong); border-radius: 10px; overflow: hidden; box-shadow: var(--cle-panel-shadow);`<br>2. `.pane-divider.resize-handle` 改为 `inset-inline-end: 0;`（落在宿主右侧 `10px` 槽位正中）<br>3. `.disk-folder-icon` 与 `.disk-tree-icon` 全部改用 `var(--cle-icon-*)` 与 `--cle-icon-folder-fill/stroke`。 |
| `packages/explorer-ui/src/components/styles/tree.ts` | 为 `.node-icon[data-icon-kind="folder"]` 增加明亮金黄填充与描边规则（`--cle-icon-folder-fill` / `--cle-icon-folder-stroke`），其余类型沿用已升级的明亮 `--cle-icon-*`。 |
| `packages/explorer-ui/src/components/styles/git-history.ts` & `tokens-and-host.ts` | 按第 2 节重写 `:host([data-collapsed="true"]) .collapsed-tab` 为垂直居中 `16×38px`、`border-radius: 6px`、`surface0` 胶囊 `>` 按钮，并取消旧 `14px` 宽度覆盖。 |
| `packages/explorer-ui/src/components/styles/main-preview.ts` | 1. `:host([data-editor-column])` 去除 `border-right` 与背景，改为透明宿主 + `padding-inline-end: 10px`，`.editor-divider { inset-inline-end: 0; }`；`.surface` 应用 `10px` 圆角白板卡片（`border: 1px solid var(--cle-rule-strong); border-radius: 10px; overflow: hidden; box-shadow: var(--cle-panel-shadow);`）<br>2. 实现第 4 节多标签样式：`.tab-bar-shell`、`.tab-strip-wrap` 左右 `20px` 渐隐、`.tab-slot.file` 弹性 `flex: 1 1 132px; min-width: 96px; max-width: 176px;`、`.tab-overflow-wrap` 与弹出菜单<br>3. `.preview-panel:has(.preview-statusbar)` 改为 `grid-template-rows: 30px minmax(0, 1fr) 22px;`，`.preview-statusbar` 高 `22px` 且所有只读文本设 `flex-shrink: 0; white-space: nowrap;`；增加 `< 380px` 右上角更多菜单样式。 |
| `packages/explorer-ui/src/app/main-preview-element.ts` | 1. 渲染 `.tab-bar-shell` + `.tab-strip-wrap` + `.tab-overflow-wrap`（溢出菜单），绑定 `wheel` 纵向转横向滚动与 `ResizeObserver` 渐隐/溢出检测<br>2. 将 `退出`、`另存为`、`缩略图开关`、`预览` 全部从底栏 `statusActions` 移回右上角 `.preview-meta-actions`（编辑态按钮文案精简为 `保存` / `另存为` / `退出`，`< 380px` 自动收纳次级按钮进 `⋯` 菜单）<br>3. 清空 `.preview-statusbar` 内所有按钮与 `主题同步`，仅保留左侧 `UTF-8 · LF · 语言` 与右侧 `Ln X, Col Y`。 |
| `packages/explorer-ui/src/host/paseo-application-menu.ts` | 顶栏双控件悬停/激活态适配 `--colors-surface-sidebar-hover` / `--colors-surface-sidebar-selected`（与 `surfaceSidebar` 顶栏底色完全协调）。 |
| `packages/explorer-ui/src/app/explorer-element.ts` | 区分用户主动收起（`data-collapsed="true"`，显示 `24px` 槽位与居中 `>` 按钮）与窄窗自动抑制（`data-paseo-suppressed="true"`，完全隐藏不占位），确保与顶栏按钮、`Ctrl+B` 同步；为 `.collapsed-tab` 补齐 `>` 线性箭头图标与中英文 `title`。 |
| `packages/explorer-ui/scripts/test-paseo-desktop.mjs` | 补充自动化断言：1）三面板悬浮圆角与 `10px` 槽位分屏条不压盖滚动条；2）收起文件树出现 `24px` 槽位居中 `>` 按钮且零重叠；3）多标签溢出出现 `N ▾` 按钮与横滚；4）底栏高度 `22px` 无按钮且 `UTF-8` 不截断；5）`workspace-tabs-row` 位于右侧对话面板内部顶部且与左中两栏 `36px` 齐平。 |

---

## 8. 增量验收 Checklist（真机 + 自动化走查）

- [ ] Light 模式下，左侧 Paseo 导航、主顶栏与主工作区底板统一为 `#f4f4f5`（Dark `#141716`），文件树 / 编辑器 / 对话区三张 `#ffffff`（Dark `#181B1A`）圆角 `10px` 面板悬浮其上，轮廓清晰无厚重阴影。
- [ ] 文件树与代码编辑器滚动内容溢出时，上下滚动条完全位于各自圆角面板内部；两面板间的 `10px` 浅灰槽位正中可见竖向胶囊分屏条（悬停变长且亮森林绿），与滚动条零重叠、可流畅拖拽改宽。
- [ ] 点击收起文件树后，最左侧出现 `20px` 专属浅灰槽位，`16×38px` 圆角 `>` 按钮垂直居中，不遮挡左侧导航也不遮挡右侧正文；点击 `>`、顶栏按钮或 `Ctrl+B` 均可双向切换。
- [ ] 文件树、本机盘符树与标签栏中的文件夹呈明亮金黄填充，各类代码/JSON/压缩包/Markdown/PDF/图片图标明亮鲜活，Light 与 Dark 均高对比不刺眼。
- [ ] 连续打开 6~10 个文件时，标签平滑收缩至 `96px` 不破版，鼠标滚轮可横向滚动，出现左右渐隐与右侧 `N ▾` 溢出下拉切换菜单。
- [ ] 进入编辑态时，`保存`（森林绿，`Ctrl+S` 在 `title`）、`另存为`、`退出`、`Diff`、`缩略图` 全部整齐排在右上角 `30px` 单行操作条（`< 380px` 自动收进 `⋯`）；底部 `22px` 状态栏无任何按钮且 `UTF-8` 永不被截断成 `U`。
- [ ] Paseo 原生会话窗口标签栏（查看窗口 + `+` 新开窗口按钮）严格留在最右侧对话卡片顶部，与左侧文件树抬头、中间多文件标签栏三者 `36px` 水平齐平。
