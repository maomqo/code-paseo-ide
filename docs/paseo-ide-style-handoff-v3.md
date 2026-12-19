# Paseo Desktop IDE — 前端样式微调定稿增量交接单（v3，供编码实现）

- **状态**：用户已正式确认定稿（「没问题了」）
- **目标 worktree**：`C:\Users\maomao\.paseo\worktrees\04d7lcfn\code-paseo-ide-feat`
- **基线依赖**：在已通过验收的 v2 悬浮三卡片架构（见 `docs/paseo-ide-style-handoff-v2.md`）之上增量实施；**严禁回退 v2 的悬浮卡片底板、10px 独立槽位分隔条、20px 左侧收起槽位与亮色图标色板**。
- **视觉参照**：已确认的交互预览页 `docs/paseo-ide-preview.html`
- **本轮增量范围（共 3 项）**：
  1. 文件树顶部升级为完整 Windows 资源管理器式可编辑跳转地址栏（彻底杜绝内层双绿框）；
  2. 中间编辑栏右上角操作统一收拢为单个 `+` 按钮下拉菜单，**彻底移除「退出 / 退出编辑」按钮**；
  3. 文件树、中间编辑栏、右侧对话区三栏滚动条视觉与比例 100% 统一为 `6px` 圆角胶囊 + 闲置自动隐藏。

---

## 一、文件树顶部完整 Windows 资源管理器式地址栏

### 1.1 DOM 结构与双态切换（工作区模式 & 本机盘模式统一）

将现有 `.disk-address` / `.workspace-address` 升级为统一结构的地址栏组件（包裹在 `.breadcrumb-wrap` 内，位于 `.explorer-masthead` 下方、`.file-search-toolbar` 上方）：

```html
<div class="breadcrumb-wrap">
  <div class="disk-address" data-editing="false" data-error="false">
    <!-- 1. 默认面包屑导航态 -->
    <div class="disk-address-track">
      <!-- 例：此电脑 [›] E:\ [›] 材料 [›] 工作空间 -->
      <button class="disk-address-crumb" type="button" data-crumb-path="">…</button>
      <button class="disk-address-sep-btn" type="button" data-sep-path="" aria-expanded="false">›</button>
      ...
      <!-- 右侧可点击空白热区，点击切入可编辑态 -->
      <span class="disk-address-blank" aria-hidden="true"></span>
    </div>

    <!-- 2. 可编辑跳转态（默认 hidden） -->
    <input
      class="disk-address-input"
      type="text"
      spellcheck="false"
      autocomplete="off"
      hidden
      aria-label="当前目录路径"
    />
    <button class="disk-address-go" type="button" hidden title="跳转到路径 (Enter)" aria-label="跳转">→</button>

    <!-- 3. 默认态悬停显现的一键复制按钮（编辑态自动隐藏） -->
    <button class="disk-address-copy" type="button" title="复制完整路径" aria-label="复制完整路径">
      <!-- Copy SVG，点击成功切换为 Check SVG 持续 1200ms -->
    </button>
  </div>

  <!-- 点击 › 弹出的下级子目录快切 Popover（建议复用 popover="auto" 避免被卡片 overflow:hidden 裁切） -->
  <div class="disk-address-dropdown paseo-explorer-popover" role="menu" popover="auto" hidden></div>

  <!-- 路径无效/不存在时展示的克制轻量错误提示（默认 hidden） -->
  <div class="disk-address-error" role="alert" hidden></div>
</div>
```

> **重要**：若工作区模式（`data-paseo-disk="false"`）当前展示 `.workspace-address`，应**共用同一套地址栏控件与交互逻辑**（初始路径为 `context.rootPath`），用户在工作区模式下同样支持面包屑点击、一键复制、输入任意本地路径跳转（跳到当前工作区外路径时自动切入本机盘模式并定位）。

---

### 1.2 交互规格（零歧义状态机）

#### A. 默认态：面包屑导航 + `›` 子目录下拉 + 悬停一键复制
1. **面包屑渲染**：显示 `此电脑 › <盘符>\ › <目录1> › … › <当前目录>`；路径过长时 `.disk-address-track` 横向自动滚至最右侧（`scrollLeft = scrollWidth`）保证当前目录可见。
2. **逐级点击**：点击任意层级按钮（含 `此电脑`）立即展开并定位到该目录，更新文件树与地址栏。
3. **`›` 下级子目录快切**：
   - 点击任意层级后的 `›` 按钮（`.disk-address-sep-btn`），调用 `callLocalDisk('roots', {})`（对于 `此电脑`）或 `callLocalDisk('list', { path, offset: 0 })`（过滤 `entry.directory === true`），在 `›` 下方弹出紧凑型 Popover 菜单（`min-width: 156px; max-width: 240px; max-height: 200px; overflow-y: auto;`）。
   - 当前路径对应的子目录项高亮（`background: var(--cle-selected); font-weight: 500;`）；点击任意子目录立即跳转并关闭弹窗；点击外部或按 `Esc` 关闭。
4. **右侧悬停一键复制**：
   - `.disk-address-copy` 平时 `opacity: 0`；鼠标悬停在 `.disk-address`、容器 `:focus-within` 或处于已复制状态（`.copied`）时 `opacity: 1`。
   - `mousedown` 执行 `event.preventDefault()`（防止意外触发失焦）；点击时调用 `navigator.clipboard.writeText(currentPath)`（带 textarea fallback），图标变为森林绿 `✓`（`color: var(--cle-signal-text)`）、`title` 变为 `已复制路径`，持续 **`1200ms`** 后恢复复制图标。

#### B. 可编辑跳转态：触发、归一化、校验与分流
1. **触发方式（全部支持）**：
   - 点击面包屑右侧空白区域（`.disk-address-blank`）；
   - 双击地址栏任意非按钮区域（排除 `.disk-address-copy`、`.disk-address-go`、`.disk-address-sep-btn`）；
   - 快捷键 **`Alt+D`** 或 **`Ctrl+L`**（焦点在文件树或主窗口非文本输入区时；若文件树处于收起态，先自动展开文件树再聚焦地址栏）。
2. **进入态行为**：
   - 隐藏 `.disk-address-track` 与 `.disk-address-copy`，显示 `.disk-address-input`（**真正可编辑的 `<input type="text">`，非 `readonly`**）与右侧确认箭头 `.disk-address-go`；
   - 预填当前完整 Windows 路径（如 `E:\材料\工作空间`），立即 `focus()` 并 `select()` 全选，用户可直接 `Ctrl+C` 复制，或直接键入/粘贴新路径。
3. **路径归一化规则（提交前自动执行）**：
   - 去除首尾空白；
   - 自动剥离成对首尾引号（`"..."` 或 `'...'`，兼容 Windows「复制文件地址」自带引号）；
   - 将所有 `/` 替换为 `\`，合并连续多余的 `\\`（非 UNC 场景）；
   - 盘符大写化与根目录补全：`e:` → `E:\`；非盘符根目录去除尾部多余反斜杠（如 `e:/材料/工作空间/` → `E:\材料\工作空间`）；
   - 输入 `此电脑` / `This PC`（忽略大小写）直接定位到磁盘根节点（`this.#diskTree.root`）。
4. **提交校验与跳转分流（按 `Enter` 或点击右侧 `→`）**：
   - **优先复用现有 `callLocalDisk` 能力**（`scripts/paseo/files.mjs` 已实现 `roots` / `list` / `stat`，无需新增高危后端能力）：
     1. 校验格式合法性（允许盘符路径 `^[A-Za-z]:\\` 或 `此电脑`）；格式不合法直接报错；
     2. 先调用 `callLocalDisk('list', { path: normalized, offset: 0 })` 检测是否为有效目录：
        - **成功（是目录）**：若当前处于工作区模式且目标路径在当前工作区外，切换至本机盘模式（`#paseoDiskMode = true`）；调用 `#diskTree.revealFolder(normalized)` 展开并定位到目标目录，退出编辑态恢复面包屑。
     3. 若 `list` 失败，再调用 `callLocalDisk('stat', { path: normalized })` 检测是否为有效本地文件：
        - **成功（是文件）**：提取父目录 `parentDir` 与文件名 `name`，切入本机盘模式并 `revealFolder(parentDir)` 定位父目录，同时调用 `#previewWorkspace.openLocalFile({ name, diskPath: normalized })` 在中间编辑器打开/激活该文件标签，退出编辑态恢复面包屑。
     4. **均失败（路径无效、无权限或不存在）**：
        - **保持编辑输入态与输入框焦点不丢失**（全选或保持光标便于修改）；
        - 外层 `.disk-address` 标记 `data-error="true"`（切换危险红描边）；
        - 在地址栏正下方显示 `.disk-address-error` 轻量错误提示（如 `找不到路径 “Z:\不存在”，请检查盘符或拼写后重试`）；
        - 用户继续输入任意字符（`input` 事件）时立即清除错误态。
5. **退出编辑态**：
   - 按 **`Esc`** 或输入框失焦（`blur`，注意点击 `.disk-address-go` 时先 `mousedown preventDefault` 避免抢先失焦）立即清除错误提示、放弃未提交输入并恢复面包屑态。

---

### 1.3 样式规范与「严禁双层绿框」铁律

> [!IMPORTANT]
> **必须彻底杜绝地址栏与搜索框出现「外框 + 内层 `<input>` 浏览器/全局聚焦环」双层套娃绿框！**

```css
/* 外层包裹与地址栏容器 */
.breadcrumb-wrap {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 8px 8px 6px;
}

.disk-address {
  position: relative;
  display: flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  height: 26px;
  margin: 0; /* margin 移至 .breadcrumb-wrap */
  padding: 0 3px 0 6px;
  background: var(--cle-subtle);
  border: 1px solid var(--cle-rule);
  border-radius: 6px;
  font-size: 11.5px;
  transition: border-color 110ms ease, background 110ms ease;
}
.disk-address:hover {
  border-color: var(--cle-rule-strong);
}

/* 编辑态：仅单层柔和中性灰边框，严禁使用 --cle-signal / --colors-ring 粗绿框 */
.disk-address[data-editing="true"] {
  background: var(--cle-paper);
  border-color: var(--cle-rule-strong); /* 对应 --colors-border-accent */
  box-shadow: none;
  padding-left: 7px;
}

/* 错误态：单层柔和危险红描边 */
.disk-address[data-error="true"] {
  border-color: var(--cle-deleted);
}

/* 内层可编辑 <input>：强制零边框、零聚焦环、零阴影，绝不出现内层绿框 */
.disk-address-input {
  flex: 1 1 auto;
  min-width: 0;
  height: 22px;
  padding: 0 2px;
  border: none;
  outline: none !important;
  box-shadow: none;
  background: transparent;
  color: var(--cle-ink);
  font: inherit;
  font-size: 11.5px;
}
.disk-address-input:focus,
.disk-address-input:focus-visible {
  outline: none !important;
  border: none;
  box-shadow: none;
  background: transparent;
}
.disk-address-input::selection {
  background: color-mix(in srgb, var(--cle-signal) 26%, transparent);
  color: var(--cle-ink);
}

/* 面包屑轨道、分隔符快切按钮、右侧空白热区 */
.disk-address-track {
  display: flex;
  align-items: center;
  gap: 0;
  flex: 1 1 auto;
  min-width: 0;
  height: 100%;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scrollbar-width: none;
}
.disk-address-track::-webkit-scrollbar { display: none; }
.disk-address-sep-btn {
  display: inline-grid;
  place-items: center;
  flex: 0 0 14px;
  width: 14px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--cle-placeholder);
  cursor: pointer;
}
.disk-address-sep-btn:hover,
.disk-address-sep-btn[aria-expanded="true"] {
  background: var(--cle-hover);
  color: var(--cle-ink);
}
.disk-address-blank {
  flex: 1 0 18px;
  height: 100%;
  cursor: text;
}

/* 一键复制按钮（悬停显现）与编辑态确认箭头 */
.disk-address-copy,
.disk-address-go {
  flex: 0 0 20px;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  display: grid;
  place-items: center;
  color: var(--cle-muted);
  cursor: pointer;
  transition: opacity 120ms ease, background 100ms ease, color 100ms ease;
}
.disk-address-copy { opacity: 0; }
.disk-address:hover .disk-address-copy,
.disk-address:focus-within .disk-address-copy,
.disk-address-copy[data-copied="true"] { opacity: 1; }
.disk-address[data-editing="true"] .disk-address-copy { display: none; }
.disk-address-copy:hover,
.disk-address-go:hover { background: var(--cle-hover); color: var(--cle-ink); }
.disk-address-copy[data-copied="true"],
.disk-address-go { color: var(--cle-signal-text); }

/* 地址栏下方轻量报错条 */
.disk-address-error {
  padding: 4px 7px;
  border-radius: 5px;
  background: var(--cle-deleted-tint);
  border: 1px solid color-mix(in srgb, var(--cle-deleted) 45%, transparent);
  color: var(--cle-deleted);
  font-size: 11px;
  line-height: 1.35;
}

/* 同步排查文件树搜索框：同样杜绝双层聚焦框 */
.file-filter,
.file-filter:focus,
.file-filter:focus-visible {
  outline: none !important;
  box-shadow: none;
}
.file-search:focus-within .file-filter {
  border-color: var(--cle-rule-focus);
  background: var(--cle-paper);
}
```

---

## 二、编辑栏右上角操作收拢为单个 `+` 菜单 + 彻底移除「退出」按钮

### 2.1 顶栏路径条极简布局（`30px` 单行不折行）

- **左侧**：`.preview-location`（`flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`，`title` 放完整磁盘路径）。
- **右侧**：**仅保留唯一一个 `24×24px` `+` 按钮**（`.preview-actions-trigger`，与右侧 Paseo 对话栏顶部的原生 `+` 按钮视觉对称），彻底撤除原 inline 排列的 `Diff`、缩略图图标、`保存`、`另存为`、`源码/预览`、`编辑`、`退出` 以及窄屏 `⋯` 按钮。
- **未保存状态微提示**：当当前打开文件存在未保存草稿（`dirty === true`）时，在 `+` 按钮右上角叠加一个 `5px × 5px` 森林绿实心微圆点（`background: var(--cle-signal-text)`，同时标签页原有的未保存绿点保持不变）。

```css
:host(code-paseo-main-preview) .preview-meta-bar {
  height: 30px;
  padding: 0 6px 0 10px;
  gap: 8px;
  overflow: visible; /* 避免裁切菜单；若菜单采用 popover="auto" 仍保持干净定位 */
}

.preview-actions-trigger {
  position: relative;
  flex: 0 0 24px;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--cle-muted);
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: background 110ms ease, color 110ms ease;
}
.preview-actions-trigger:hover,
.preview-actions-trigger[aria-expanded="true"] {
  background: var(--cle-hover);
  color: var(--cle-ink);
}
.preview-actions-trigger[data-dirty="true"]::after {
  content: "";
  position: absolute;
  top: 3px;
  right: 3px;
  width: 5px;
  height: 5px;
  border-radius: 999px;
  background: var(--cle-signal-text);
  pointer-events: none;
}
```

---

### 2.2 `+` 按钮下拉菜单规格（复用现有 `.paseo-preview-popover` + `popover="auto"`）

- **容器**：`width: 220px; padding: 4px; border-radius: 8px; background: var(--cle-paper-raised); border: 1px solid var(--cle-rule-strong); box-shadow: var(--cle-shadow-lg);`；沿用现有 `#configureMenu(trigger, menu)` 右对齐贴底定位。
- **菜单项顺序与行为（全部文本/代码视图，中英双语遵循 `parameterLanguage()`）**：

| 序号 | 菜单项文案（中文 / English） | 右侧辅助显示 | 条件与交互行为 |
| --- | --- | --- | --- |
| 1 | `保存` / `Save` | 未保存时显示 `6px` 森林绿圆点 + `Ctrl+S` | 仅可编辑文件显示；保存中 `disabled`；派发 `MAIN_PREVIEW_SAVE_EVENT`（`copy: false`） |
| 2 | `另存为…` / `Save As…` | `Ctrl+Shift+S` | 仅可编辑文件显示；派发 `MAIN_PREVIEW_SAVE_EVENT`（`copy: true`） |
| — | 分隔线（`1px solid var(--cle-rule)`） | — | — |
| 3 | `切换编辑 / 只读` / `Toggle Edit / Read-Only` | `编辑中` / `只读` + 编辑态显示森林绿 `✓` | 仅可编辑文本文件显示；点击在编辑态与只读态之间切换（**严禁显示「退出」或「退出编辑」按钮**） |
| 4 | `行级 Diff 对比` / `Inline Disk Diff` | 若存在磁盘变更，显示 `+N -M`（绿/红等宽数字）+ 开启时显示 `✓` | 仅存在 `comparison.length > 0` 时启用（无变更时可禁用显示 `无变更` 或隐藏） |
| 5 | `代码缩略图` / `Code Minimap` | 开启时显示森林绿 `✓` | 文本/代码视图显示；切换 `this._minimapEnabled` 并持久化 `CODE_MINIMAP_PREFERENCE` |
| 5b | `切换源码 / 预览` / `Toggle Source / Preview` | 当前态标识 | 仅 Markdown / CSV / Diagram 等渲染型文本文件额外显示 |
| — | 分隔线（`1px solid var(--cle-rule)`） | — | — |
| 6 | `复制文件路径` / `Copy File Path` | 点击后短暂显示 `✓` | 复制 `this._state.diskPaths?.[view.path] ?? displayPath` 到剪贴板 |

- **彻底移除「退出 / 退出编辑」规则**：
  - 删除 `main-preview-element.ts` 中针对 Paseo 生成 `退出` / `Exit` 按钮的逻辑；
  - 编辑器标签的 `×` 按钮即为关闭/退出该文件；
  - 编辑态下文件直接可编辑，支持 `Ctrl+S` 快捷键与 `+` 菜单保存；
  - 底部 `22px` `.preview-statusbar` 保持纯只读状态栏（左：`UTF-8 · LF · <Language> · 编辑中/只读`，右：`Ln X, Col Y`），**严禁向底栏塞入任何按钮**。

---

## 三、三栏滚动条外观与比例统一 + 闲置自动隐藏

### 3.1 统一视觉 Token 与比例规范（对齐 Paseo 右侧原生胶囊风格）

| 属性 | 定稿规格 | 说明 |
| --- | --- | --- |
| 滑块宽度（Thumb） | `6px` | 与右侧 Paseo 原生圆角胶囊粗细一致 |
| 滑块圆角 | `999px` | 全胶囊圆角，无直角、无上下箭头 |
| 右侧内边距 | `right: 2px`（在 `12px` 悬浮轨道内居中偏右，距卡片右边框约 `4px`） | 严格关在圆角白卡内部，与外部 `10px` 分隔槽物理隔离 |
| 轨道背景 | `transparent` | 无灰色底槽，不挤占内容区宽度 |
| 滑块颜色（默认显现） | `color-mix(in srgb, var(--cle-muted) 42%, transparent)` | 亮/暗 8 套 Paseo 主题全自动适配，柔和中性灰 |
| 滑块颜色（悬停/拖拽） | `color-mix(in srgb, var(--cle-muted) 68%, transparent)` | 悬停/拖拽时轻微加深，反馈清晰不刺眼 |
| 滑块长度比例 | `min-height: 36px`，`max-height: Math.min(168, trackHeight * 0.68)`，按 `trackHeight * (clientHeight / scrollHeight)` 计算 | 彻底修复旧 `scroll-activity.ts` 中 `15px~62px` 过短失衡的问题，三栏长短观感完全一致 |
| 闲置自动隐藏 | 静止态 `opacity: 0`；滚动或鼠标进入 `12–16px` 右侧热区或拖拽时 `opacity: 1` | `transition: opacity 180ms ease, background-color 120ms ease` |
| 自动淡出延迟 | 停止滚动且指针不在热区/未拖拽后 **`900ms`** 淡出 | `prefers-reduced-motion: reduce` 下禁用 `transition` |

---

### 3.2 Chromium/Electron + RNW 稳定落地方案（零双轨冲突）

> [!NOTE]
> **技术关键点**：Chromium 原生 `::-webkit-scrollbar-thumb` 不支持平滑 `opacity` 过渡，且不同容器（Shadow DOM、CodeMinimap、React Native Web）各自绘制会导致粗细、比例和隐现节奏割裂。worktree 的 `packages/explorer-ui/src/components/scroll-activity.ts` **已内置** `attachVerticalScrollbar(scroller, pane)` 悬浮轨道引擎，本轮将其升级为统一控制器并接入全部三栏即可实现像素级一致。

1. **升级 `packages/explorer-ui/src/components/scroll-activity.ts`**：
   - 将 `attachVerticalScrollbar` 的轨道与滑块样式升级为上述 v3 规范：
     - 轨道（`rail`）：`width: 12px`、`pointer-events: auto`、距容器右边 `2px`、上下各留 `4px` 边距；
     - 滑块（`thumb`）：`width: 6px; right: 2px; border-radius: 999px; opacity: 0; transition: opacity 180ms ease, background-color 120ms ease;`；
     - 颜色 token：改用 `var(--cle-scroll-thumb-v3, color-mix(in srgb, var(--colors-foreground-muted, #71717a) 42%, transparent))`，悬停/拖拽态切至 `68%`（因 `rail` 挂在 `document.body` 上，可直接读取 `:root` 上的 Paseo `--colors-foreground-muted`，自动跟随全部 8 套主题！）；
     - 滑块高度公式：`thumbSize = Math.round(Math.min(Math.max(36, height * scroller.clientHeight / scroller.scrollHeight), Math.min(168, height * 0.68)))`；
     - 隐藏计时器：`900ms`（替代原 `1100ms`）；
     - 新增容器右侧边缘热区侦听（在 `scroller` 上监听 `pointermove`，当 `bounds.right - event.clientX <= 16` 时置 `hovered = true` 并显现，移出或 `pointerleave` 时置 `hovered = false`），确保滑块在 `opacity: 0` 时鼠标靠近卡片右边就能顺滑唤出；
     - 在 `scroller[data-code-codex-overlay-scrollbar]` 上强制彻底隐藏原生滚动条：
       ```css
       ${selector}[data-code-codex-overlay-scrollbar] { scrollbar-width: none; }
       ${selector}[data-code-codex-overlay-scrollbar]::-webkit-scrollbar { width: 0; height: 0; display: none; }
       ```
     - 当页面分屏拖拽（`ResizeObserver` / `window resize` / `scroll`）或卡片被隐藏（`bounds.width <= 0` / `checkVisibility() === false`）时，自动刷新或隐藏对应 `rail`，绝不出现悬浮残影。
   - 保留 `zIndex` 层级低于弹窗（如 `zIndex: '25'`，确保不会压过 `popover` 下拉菜单与模态框）。

2. **统一接入全部三栏（Paseo 模式全面启用，移除旧的 `!isPaseoDesktop()` 门禁）**：
   - **栏 1：IDE 文件树（`explorer-element.ts`）**：
     - 取消第 1044 行 `if (!isPaseoDesktop())` 限制，为 `.disk-tree`（本机盘模式）与 `.tree-shell`（工作区模式）均挂载 `attachVerticalScrollbar(..., 'explorer')`；
     - 切换盘符/工作区模式或收起文件树时，自动 `pause()` 不可见的那一套滚动条并 `refresh()` 可见的一套。
   - **栏 2：中间多标签编辑栏（`code-minimap.ts` & `main-preview-element.ts`）**：
     - 在 `code-minimap.ts` 取消第 125 行 `if (!isPaseoDesktop())` 限制：为代码滚动容器直接挂载 `attachVerticalScrollbar(this.scroller, 'editor')`（或挂载在 `this.scrollbar` 上并将 `--code-scrollbar-width` 设为 `0px`，使 `code-vertical-scrollbar` 不再占宽，悬浮胶囊叠在最右缘且不遮挡正文）；
     - 在 `main-preview-element.ts` 为非代码类预览滚动容器（`.preview-content:not(.code-source-scroller)`，如 Markdown / Diff / Office 预览）在面板渲染时挂载 `attachVerticalScrollbar(content, 'editor')`，切换标签或重渲染 `_renderPanel()` 时先 `dispose()` 旧实例防止泄漏。
   - **栏 3：右侧 Paseo 对话区（`host/paseo-layout.ts`）**：
     - 在 `reconcilePaseoLayout` 中获取当前活跃对话滚动容器 `const chatScroll = mount.conversation?.querySelector<HTMLElement>('[data-testid="agent-chat-scroll"]')`；
     - 维护单个 `activeConversationScroll: { el: HTMLElement; handle: ReturnType<typeof attachVerticalScrollbar> }`：若 RNW 路由切换导致 DOM 节点变更或断开连接，立即 `dispose()` 旧句柄并对新 `chatScroll` 调用 `attachVerticalScrollbar(chatScroll, 'conversation')`；
     - 在 `paseo-layout.ts` 注入 CSS，隐藏 Paseo 在该对话滚动容器上的原生滚动条及原生 overlay 指示条（避免与统一胶囊重影）：
       ```css
       [data-code-paseo-conversation] [data-testid="agent-chat-scroll"] {
         scrollbar-width: none !important;
       }
       [data-code-paseo-conversation] [data-testid="agent-chat-scroll"]::-webkit-scrollbar {
         width: 0 !important;
         height: 0 !important;
         display: none !important;
       }
       ```
       > 若真机运行时观察到 Paseo RNW 自身仍额外渲染了一个同级 overlay 滚动条 DOM（位于 `[data-overlay-scrollbar="true"]` 兄弟节点），通过 `paseo-layout.ts` 隐藏该同级指示节点，确保右侧对话区只保留唯一一根统一的 `6px` 自动隐藏胶囊滚动条。

---

## 四、面向 worktree 源码的精确改动清单

所有改动限定在 `C:\Users\maomao\.paseo\worktrees\04d7lcfn\code-paseo-ide-feat\packages\explorer-ui\src\` 内（**不改动后端 `scripts/paseo/files.mjs` 安全边界**）：

| 序号 | 目标文件（相对 `packages/explorer-ui/src/`） | 具体改动内容 |
| --- | --- | --- |
| 1 | `components/styles/shell.ts` | 1) 升级 `.disk-address` / `.workspace-address` 样式：新增 `.breadcrumb-wrap`、`.disk-address-track`、`.disk-address-sep-btn`、`.disk-address-blank`、`.disk-address-input`、`.disk-address-go`、`.disk-address-copy`、`.disk-address-dropdown`、`.disk-address-error`；<br>2) 落实「严禁双层绿框」：`.disk-address-input` 与 `:focus`/`:focus-visible` 强制 `outline: none !important; border: none; box-shadow: none; background: transparent;`，外层 `[data-editing="true"]` 仅单层 `1px solid var(--cle-rule-strong)`；<br>3) `.file-filter` 同步加 `outline: none !important; box-shadow: none;`，聚焦仅用 `border-color: var(--cle-rule-focus)`。 |
| 2 | `features/workspace/local-disk-tree.ts` | 1) 重构 `renderAddress()` 为完整 Windows 资源管理器式地址栏（面包屑 + `›` 下级目录 Popover + 空白点击/双击/`Alt+D`/`Ctrl+L` 编辑态 + 悬停一键复制与 `1.2s` 绿 `✓`）；<br>2) 实现 `normalizeWindowsPath()` 与提交校验分流（先 `callLocalDisk('list')` 目录跳转 → 再 `callLocalDisk('stat')` 文件回调打开 → 失败时展示 `.disk-address-error` 并保持编辑态焦点）。 |
| 3 | `app/explorer-element.ts` | 1) 统一工作区模式与本机盘模式的地址栏交互（在工作区模式下输入工作区外绝对路径时自动切入盘符模式并 `revealFolder`，若指向文件则调用 `#previewWorkspace.openLocalFile(...)`）；<br>2) 注册 `Alt+D` / `Ctrl+L` 地址栏快捷键（含收起态自动展开）；<br>3) 移除第 1044 行 `!isPaseoDesktop()` 限制，为 `.disk-tree` 与 `.tree-shell` 统一挂载 `attachVerticalScrollbar(..., 'explorer')`，切换模式/收起时正确 `pause`/`refresh`；`disconnectedCallback` 清理句柄。 |
| 4 | `app/main-preview-element.ts` | 1) Paseo 模式下将 `.preview-meta-actions` 全部操作收拢为唯一一个 `24×24px` `+` 按钮（`.preview-actions-trigger`，支持 `data-dirty="true"` 右上角 `5px` 森林绿圆点）；<br>2) 点击 `+` 弹出 `.paseo-preview-popover`（`popover="auto"`），包含 `保存 (Ctrl+S)`、`另存为…`、`切换编辑 / 只读`、`行级 Diff 对比 (✓)`、`代码缩略图 (✓)`、（渲染型文件额外含 `源码/预览`）、`复制文件路径`；<br>3) **彻底删除「退出 / Exit」按钮**；底部 `22px` `.preview-statusbar` 保持纯只读并附加 `编辑中 / 只读` 状态；<br>4) 为 `.preview-content:not(.code-source-scroller)` 挂载统一 `attachVerticalScrollbar(..., 'editor')` 并在 `_renderPanel()` / `disconnectedCallback` 正确 `dispose()`。 |
| 5 | `components/styles/main-preview.ts` | 1) 新增 `.preview-actions-trigger`、`[data-dirty="true"]::after` 及 `+` 菜单分隔线/快捷键右对齐/绿色 `✓`/Diff 计数样式；<br>2) 清理旧 Paseo 内联多按钮（`.preview-more`、`⋯`）冗余样式。 |
| 6 | `components/scroll-activity.ts` | 升级 `attachVerticalScrollbar`：`6px` 宽 `999px` 圆角胶囊、`min-height: 36px`、`max-height: min(168px, 68%)`、中性柔灰 `42%` / 悬停 `68%`、`180ms ease` 淡入淡出、`900ms` 闲置自动隐藏、`16px` 右边缘指针热区唤出、`[data-code-codex-overlay-scrollbar]` 彻底隐藏原生滚动条（`scrollbar-width: none` + `display: none`）。 |
| 7 | `code-minimap.ts` | 移除第 125 行 `!isPaseoDesktop()` 限制，Paseo 模式下使用统一的 `attachVerticalScrollbar`（`--code-scrollbar-width: 0px`），避免代码编辑器与其余两栏滚动条不一致或出现双轨。 |
| 8 | `host/paseo-layout.ts` | 在 `reconcilePaseoLayout` 中为当前活跃 `[data-testid="agent-chat-scroll"]` 挂载并维护单一 `attachVerticalScrollbar(..., 'conversation')` 实例（路由切换自动 `dispose` 重绑），并注入规则隐藏原生滚动条，确保三栏滚动条视觉与自动隐藏节奏完全一致。 |

---

## 五、验收 Checklist（供「测试」与「视觉走查」逐项核对）

- [ ] **地址栏默认态**：展示 `此电脑 › E:\ › …` 面包屑，逐级点击可正常跳转；点击 `›` 弹出下级目录菜单可快捷切换；鼠标悬停路径栏右侧显现复制图标，点击复制路径并变绿 `✓` 持续约 `1.2s`。
- [ ] **地址栏可编辑跳转态**：点击空白处、双击或按 `Alt+D` / `Ctrl+L` 进入可编辑 `<input>` 并全选完整路径；粘贴带引号/正斜杠路径（如 `"E:/材料/工作空间"`）按 `Enter` 或点 `→` 可自动归一化跳转；输入本地文件路径能定位父目录并打开预览；输入不存在路径时地址栏下方出现轻量红框报错并保持输入态；按 `Esc` 或失焦恢复面包屑。
- [ ] **零双层绿框**：地址栏进入编辑态后，内层 `<input>` **完全没有**任何绿色 outline/border，外层仅保留单层 `1px solid var(--colors-border-accent)` 柔和中性灰边框；搜索框聚焦同样无双层套框。
- [ ] **编辑器右上角 `+` 菜单**：路径栏右侧仅剩单个 `24×24px` `+` 按钮（未保存时带 `5px` 森林绿圆点）；点击展开包含 `保存`、`另存为…`、`切换编辑 / 只读`、`行级 Diff 对比`、`代码缩略图`、`复制文件路径`；全界面**彻底不存在**「退出 / 退出编辑」按钮；底部 `22px` 状态栏无任何按钮且不截断。
- [ ] **三栏滚动条统一与自动隐藏**：文件树、中间编辑栏（含代码与 Markdown 预览）、右侧 Paseo 对话区三栏滚动条外观（`6px` 圆角胶囊、柔和中性灰、无箭头、透明轨道、最小高 `36px`）完全一致；静止约 `900ms` 后平滑淡出至不可见；滚动或指针移至各栏右侧热区时以 `180ms ease` 平滑浮现；无双滚动条重影，且不与 `10px` 独立分屏分隔条冲突。
- [ ] **亮/暗主题与 v2 回归保护**：Light / Dark / DarkZinc / DarkMidnight / DarkClaude 主题下对比度正常；v2 悬浮三卡片、`10px` 槽位分隔条、`20px` 左侧收起展开柄、亮色文件图标色板均完好无回退。
