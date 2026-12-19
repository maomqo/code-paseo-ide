import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { build } from "esbuild";

const ui = resolve(import.meta.dirname, "..");
const repo = resolve(ui, "../..");
const { version } = JSON.parse(await readFile(resolve(ui, "package.json"), "utf8"));
const { packages } = JSON.parse(await readFile(resolve(repo, "resources/plugin-distribution.lock.json"), "utf8"));
const git = packages.find(item => item.descriptor.id === "git-history");
const gitSource = await readFile(resolve(repo, git.artifactRoot, git.descriptor.asset), "utf8");
const image = packages.find(item => item.descriptor.id === "image-preview");
const imageSource = await readFile(resolve(repo, image.artifactRoot, image.descriptor.asset), "utf8");
const { outputFiles } = await build({
  absWorkingDir: ui, entryPoints: ["src/index.ts"], bundle: true, write: false,
  format: "iife", target: "chrome120",
  define: {
    __CODE_CODEX_VERSION__: JSON.stringify(version),
    __CODE_CODEX_PLUGIN_CATALOG__: JSON.stringify(packages.map(item => item.descriptor)),
    __CODE_CODEX_BUILD_ID__: JSON.stringify("123456789abc"),
    __CODE_CODEX_STARTUP_EXAMPLES__: "[]",
    __CODE_CODEX_PIXEL_SCULPT_IMAGE__: '""',
    __CODE_CODEX_STARTUP_TRANSITION_CSS__: '""',
    __CODE_CODEX_PPT_VIEWER_STYLES__: '""',
  },
});

const html = `<!doctype html><html class="light" lang="zh-CN"><meta charset="utf-8"><style>
*{box-sizing:border-box}html,body{height:100%;margin:0}
.light{--colors-surface0:#fff;--colors-surface-sidebar:#f4f4f5;--colors-border:rgba(26,26,30,.063)}
.darkMidnight{--colors-surface0:#151725;--colors-surface-sidebar:#10121d}
#shell{display:flex;height:100%}nav{flex:none;width:212px;height:100%}
#workspace{display:flex;flex:1;min-width:0}
#topbar{position:relative;flex:none;height:36px;display:flex;align-items:center}
[data-window-drag-region]{position:absolute;inset:0;pointer-events:none}#title-slot{display:flex;align-items:center;height:36px}
#row{display:flex;flex-direction:column;min-height:0;flex:1;overflow:hidden}
header{height:36px}#conversation-body{display:flex;flex:1;min-height:0;min-width:0;flex-direction:column;overflow:hidden}[data-testid="agent-chat-scroll"]{flex:1;overflow:auto}
[data-testid="message-input-root"]{height:90px}#native-dock{width:220px}
#conversation-body {position:relative}
[data-testid="workspace-overlay-scrollbar"] {position:absolute;right:0;top:4px;width:12px;height:65%}
[data-testid="workspace-overlay-scrollbar"] span {display:block;position:absolute;right:4px;width:4px;height:90px;border-radius:999px;background:#a1a1aa;opacity:.4}
[data-testid="workspace-overlay-scrollbar"]:hover span {background:#71717a;opacity:1}
</style><body><div id="shell">
<nav aria-label="Workspaces"><span data-testid="left-sidebar-resize-handle">Navigation</span></nav>
<div id="workspace"><div id="row" data-testid="workspace-pane-main">
<div id="topbar" data-testid="composer-dock-header"><div data-window-drag-region></div><div id="title-slot"><span data-testid="workspace-header-title">Fixture</span></div></div>
<div id="tabs-header"><header data-testid="workspace-tabs-row"><button id="view-window">查看窗口</button><button id="new-window" onclick="window.newWindowClicks=(window.newWindowClicks||0)+1">+</button></header></div>
<main id="conversation-body">
<article data-testid="agent-chat-scroll"><div data-testid="assistant-message"><a id="reference" href="./src/file.ts#L20-L24">src/file.ts:20</a><div style="height:1750px"></div></div></article>
<div data-testid="workspace-overlay-scrollbar"><span></span></div>
<div data-testid="message-input-root"><textarea aria-label="Message"></textarea></div></main></div>
<aside id="native-dock"><button data-testid="workspace-explorer-toggle" aria-expanded="true" onclick="this.parentElement.hidden=true">Close native explorer</button><div data-testid="files-pane-header">Files</div></aside>
</div></div>
<script>
window.originalNativePaneChildren = [...document.querySelector("#row").children];
window.paseoDesktop = {};
window.calls = [];
window.errors = [];
window.clipboardText = "";
Object.defineProperty(navigator, "clipboard", { value: { async writeText(text) { window.clipboardText = text; } } });
const drives = ${JSON.stringify(["C:\\", "E:\\"])};
const projectRoot = ${JSON.stringify("E:\\材料\\fixture")};
const agentRoot = ${JSON.stringify("C:\\agent")};
const separator = String.fromCharCode(92);
const diskFile = projectRoot + separator + "local.txt";
function diskEntry(path, directory) { return {name:path.split(separator).at(-1),path,directory}; }
window.diskCalls = [];
window.diskText = "Local disk preview";
window.__codeCodexLocalDiskV1 = input => {
  const {id,method,args} = JSON.parse(input);
  diskCalls.push({method,args});
  let data;
  let error;
  switch(method) {
    case "roots": data=drives; break;
    case "list": {
      if (args.path === diskFile || !drives.some(drive => args.path.startsWith(drive))) { error = {code:"NOT_FOUND", message:"Not a directory"}; break; }
      const firstPage=args.path === drives[1] && args.offset === 0;
      const entries=firstPage ? Array.from({length:250},(_,i)=>diskEntry(drives[1]+"folder"+i,true))
        : args.path === drives[1] ? [diskEntry(drives[1]+"材料",true)]
        : args.path === drives[1]+"材料" ? [diskEntry(projectRoot,true)]
        : args.path === drives[0] ? [diskEntry(agentRoot,true)]
        : args.path === projectRoot ? [diskEntry(projectRoot+separator+"nested",true),diskEntry(diskFile,false)] : [];
      data={rows:entries,more:firstPage};
      break;
    }
    case "stat": if(args.path === diskFile) data={size:diskText.length,stamp:"disk-stamp"}; else error={code:"NOT_FOUND",message:"Missing"}; break;
    case "read": data=btoa(diskText.slice(args.offset,args.offset+args.length)); break;
    case "save": diskText=atob(args.content); data=args.content; break;
    case "contextMenu": data=true; break;
  }
  queueMicrotask(() => dispatchEvent(new CustomEvent("code-codex:local-disk-reply", {detail:JSON.stringify({id,data,error})})));
};
window.contents = Array.from({length:90},(_,i)=>'const entry' + i + ' = ' + i + ';').join('\\n');
addEventListener('error', event => errors.push(event.message));
addEventListener('unhandledrejection', event => errors.push(String(event.reason)));
window.__CODE_CODEX_BOOTSTRAP__ = {token:'fixture', language:{schema:1,locale:'zh-CN',revision:1,source:'menu'}};
const listeners = new Set();
window.notice = (method, params) => listeners.forEach(listener=>listener({method,params}));
window.__codeCodex = {
  subscribe(listener){ listeners.add(listener); return () => listeners.delete(listener); },
  async request({id,method,params}) {
    calls.push({method,params});
    switch (method) {
      case 'explorer.language.get': return {preference:{schema:1,locale:'zh-CN',revision:1,source:'menu'}};
      case 'explorer.settings.get': return JSON.parse(localStorage.getItem('fixture-settings') || '{"panelWidth":256,"collapsed":false}');
      case 'explorer.settings.set': localStorage.setItem('fixture-settings', JSON.stringify(params)); return params;
      case 'explorer.context':
        if (params.paseo.serverId === 'unavailable') return {id,ok:false,error:{code:'NO_CONTEXT',message:'Workspace unavailable'}};
        return {threadId:params.threadId,projectName:params.paseo.id,rootName:'fixture',rootPath:params.paseo.kind==='agent'?agentRoot:projectRoot,compatible:true,workspaceRevision:1,watching:true};
      case 'explorer.list': return {entries:[{name:'src',relativePath:'src',kind:'directory'},{name:'file.ts',relativePath:'src/file.ts',kind:'file'},{name:'other.ts',relativePath:'other.ts',kind:'file'}]};
      case 'explorer.preview': return {kind:'text',text:contents,sizeBytes:contents.length,truncated:false,editable:true,version:'a'.repeat(64),lineEnding:'lf'};
      case 'explorer.plugins.status': return [{id:'git-history',category:'developer-tools',installed:true}];
      case 'explorer.plugins.load':
        if (params.id === 'git-history' || params.id === 'image-preview') (0,eval)(await (await fetch(params.id === 'git-history' ? '/git.js' : '/image.js')).text());
        return {};
      case 'explorer.git.history':
        if (location.pathname.endsWith('/nonrepo')) throw Object.assign(Error('Not a repository'),{code:'NOT_GIT_REPOSITORY'});
        return {branch:'main',commits:[],hasMore:false,detached:false};
      default:return {};
    }
  }
};
</script><script src="/ide.js"></script>`;

const server = createServer((request, response) => {
  const script = ["/ide.js", "/git.js", "/image.js"].includes(request.url);
  response.setHeader("Content-Type", script ? "text/javascript; charset=utf-8" : "text/html; charset=utf-8");
  response.end(request.url === "/ide.js" ? outputFiles[0].text : request.url === "/git.js" ? gitSource : request.url === "/image.js" ? imageSource : html);
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const profileRoot = resolve(ui, "node_modules/.cache");
await mkdir(profileRoot, { recursive: true });
const profile = await mkdtemp(resolve(profileRoot, "paseo-browser-"));
const chrome = spawn(process.env.PASEO_TEST_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", [
  "--headless", "--disable-gpu", "--disable-background-networking", "--no-first-run",
  "--window-size=1400,900", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank",
], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
let socket;
let nextId = 0;
const pending = new Map();
let sessionId;
const cmd = (method, params = {}, session = sessionId) => new Promise((resolve, reject) => {
  const id = ++nextId;
  const timer = setTimeout(() => { pending.delete(id); reject(Error(`Browser timeout for ${method}`)); }, 10000);
  pending.set(id, { resolve, reject, timer });
  socket.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }));
});
const evalPage = async expression => {
  const result = await cmd("Runtime.evaluate", { expression, returnByValue: true });
  if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
};
const check = async (expression, message) => {
  for (let attempt = 0; attempt < 70; attempt++) {
    if (await evalPage(expression)) return;
    await delay(40);
  }
  const state = await evalPage(`({
    errors:window.errors, url:location.pathname,
    preview:window.editor?.state.tabs.map(tab=>({kind:tab.kind,path:tab.path,code:tab.code})),
    calls:window.calls?.filter(call=>!call.method.startsWith("explorer.runtime")).slice(-14),
    click:window.lastClick,
    cards: [window.tree?.shadowRoot.querySelector(".frame"), window.editor?.shadowRoot.querySelector(".surface"), window.chat,
      window.tree?.shadowRoot.querySelector(".resize-handle"),window.editor?.shadowRoot.querySelector(".editor-divider"),
      window.tree?.shadowRoot.querySelector(".masthead"),window.editor?.shadowRoot.querySelector(".tab-strip"),document.querySelector("#tabs-header")]
      .map(node => {
        if (!node) return null;
        const {x,y,width,height} = node.getBoundingClientRect();
        const css = getComputedStyle(node);
        return {x,y,width,height, radius:css.borderRadius, overflow:css.overflow, border:css.borderTopWidth, bg:css.backgroundColor, shadow:css.boxShadow};
      }),
    dimensions:(() => {
      const bar = window.editor?.shadowRoot.querySelector(".preview-meta-bar");
      const save = bar?.querySelector(".preview-save-button");
      const path = bar?.querySelector(".preview-location");
      return {width:window.editor?.offsetWidth, bar:bar?.offsetHeight, save:save?.offsetHeight,
        saveRight:save?.getBoundingClientRect().right, barRight:bar?.getBoundingClientRect().right,
        pathWrap:path && getComputedStyle(path).whiteSpace, pathOverflow:path && getComputedStyle(path).textOverflow};
    })()
  })`);
  assert.fail(`${message}. ${JSON.stringify(state)}`);
};
const dragDivider = async (pane, selector, delta) => {
  const handle = `${pane}.shadowRoot.querySelector(${JSON.stringify(selector)})`;
  await cmd("Input.dispatchMouseEvent", { type: "mouseMoved", x: 10, y: 100 });
  await check(`getComputedStyle(${handle}, "::before").height === "28px"`, `${selector} has a 28px resting capsule`);
  const point = await evalPage(`(() => {
    const handle = ${handle}, box = handle.getBoundingClientRect(), css = getComputedStyle(handle, "::before");
    const x = Math.round(box.x + box.width / 2), y = Math.round(box.y + box.height / 2);
    return {x,y,width:${pane}.offsetWidth,hit:handle.getRootNode().elementFromPoint(x,y) === handle,
      gutterWidth:box.width, capsule:Math.abs(box.width - 10) < 0.1 && css.width === "3px" && css.borderRadius === "999px"};
  })()`);
  assert.ok(point.hit && point.capsule, `${selector} has a hittable centered capsule: ${JSON.stringify(point)}`);
  const { x, y } = point;
  await cmd("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  await cmd("Input.dispatchMouseEvent", { type: "mousePressed", button: "left", clickCount: 1, x, y });
  await check(`${handle}.hasAttribute("data-dragging")`, `${selector} captures the pointer`);
  await check(`getComputedStyle(${handle}, "::before").height === "52px" && getComputedStyle(${handle}, "::before").backgroundColor === "rgb(32, 116, 74)"`, `${selector} grows and highlights while dragging`);
  await cmd("Input.dispatchMouseEvent", { type: "mouseMoved", button: "left", buttons: 1, x: x + delta, y });
  await check(`Math.abs(${pane}.offsetWidth - ${point.width + delta}) <= 1`, `${selector} updates pane width during the drag`);
  await cmd("Input.dispatchMouseEvent", { type: "mouseReleased", button: "left", clickCount: 1, x: x + delta, y });
  await check(`!${handle}.hasAttribute("data-dragging")`, `${selector} releases the pointer`);
  return point.width + delta;
};
const clickReference = async () => {
  const point = await evalPage(`(() => {
    const link = document.querySelector("#reference");
    link.closest("[data-testid=agent-chat-scroll]").scrollTop = 0;
    const r = link.getBoundingClientRect();
    return {x:r.x+r.width/2,y:r.y+r.height/2};
  })()`);
  for (const type of ["mousePressed", "mouseReleased"]) await cmd("Input.dispatchMouseEvent", { type, button: "left", clickCount: 1, ...point });
};

try {
  const endpoint = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("Chrome startup timed out")), 10000);
    chrome.once("error", error => { clearTimeout(timer); reject(error); });
    let stderr = "";
    chrome.stderr.on("data", chunk => {
      stderr += chunk;
      const url = stderr.match(/DevTools listening on (ws:\/\/\S+)/)?.[1];
      if (url) { clearTimeout(timer); resolve(url); }
    });
  });
  socket = new WebSocket(endpoint);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    clearTimeout(entry.timer);
    if (message.error) entry.reject(Error(message.error.message));
    else entry.resolve(message.result);
  };
  const { targetInfos } = await cmd("Target.getTargets", {}, null);
  ({ sessionId } = await cmd("Target.attachToTarget", { targetId: targetInfos.find(target => target.type === "page").targetId, flatten: true }, null));
  await cmd("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/h/local/workspace/project` });
  await check('document.querySelector("code-paseo-explorer")?.dataset.state === "ready"', "Workspace mounted and bound");
  await evalPage(`window.tree = document.querySelector("code-paseo-explorer"); window.editor = document.querySelector("code-paseo-main-preview"); window.chat = document.querySelector("main");`);
  await check('tree.parentElement.id === "row" && editor.previousElementSibling === tree && chat.previousElementSibling === editor && editor.hidden', "Inline layout with editor initially hidden");
  await check(`chat.matches("[data-code-paseo-conversation]") && document.querySelector("#row").matches("[data-code-paseo-grid]") &&
    document.querySelector("#tabs-header").matches("[data-code-paseo-tabs-header]") &&
    ["#row", "#topbar", "nav"].every(selector => getComputedStyle(document.querySelector(selector)).backgroundColor === "rgb(244, 244, 245)") &&
    getComputedStyle(document.querySelector("#row")).padding === "0px 8px 8px 4px" &&
    getComputedStyle(document.querySelector("#topbar")).borderBottomWidth === "0px"`, "Sidebar-colored shell and native sibling grid");
  await check(`(() => {
    const row = document.querySelector("#row"), topbar = row.querySelector("#topbar");
    const rect = node => node.getBoundingClientRect();
    const tabs = rect(row.querySelector('[data-testid="workspace-tabs-row"]'));
    const native = [...row.children].filter(node => !node.hasAttribute("data-code-codex-owned"));
    return rect(tree).top === 36 && tabs.top === 36 && tabs.left >= rect(tree).right &&
      rect(topbar).top === 0 && rect(topbar).height === 36 && rect(topbar).width === rect(row).width &&
      rect(chat).top === 72 && rect(chat).left === rect(row.querySelector("#tabs-header")).left &&
      native.length === 3 && native.every((node, i) => node === originalNativePaneChildren[i]);
  })()`, "Native siblings retain identity and order with conversation tabs at x beyond the tree and y=36");
  await evalPage('document.querySelector("#new-window").click()');
  assert.equal(await evalPage('newWindowClicks'), 1, "Native new-window handler remains connected");
  await check('document.querySelector("#native-dock").hidden', "Native right drawer folded");
  await evalPage('document.querySelector("#tabs-header").hidden = true');
  await check('chat.getBoundingClientRect().top === 36 && getComputedStyle(chat).borderRadius === "10px" && !document.querySelector("#tabs-header").hasAttribute("data-code-paseo-tabs-header")', "A workspace without session tabs uses a two-row grid with a full conversation card");
  await evalPage('document.querySelector("#tabs-header").hidden = false');
  await check('chat.getBoundingClientRect().top === 72 && document.querySelector("#tabs-header").hasAttribute("data-code-paseo-tabs-header")', "Returning session tabs restore the stacked right card");
  await check(`tree.dataset.paseoDisk === "true" &&
    tree.shadowRoot.querySelector(".disk-address [aria-current]").title === ${JSON.stringify("E:\\材料\\fixture")} &&
    tree.shadowRoot.querySelectorAll(".disk-address-crumb").length === 4 &&
    tree.shadowRoot.querySelectorAll(".disk-tree > details > div > details").length === 2 &&
    diskCalls.some(x => x.method === "list" && x.args.offset === 250)`, "Default local tree lists both drives and locates a paged workspace path");
  await evalPage('tree.shadowRoot.querySelectorAll(".disk-address-crumb")[1].click()');
  await check('tree.shadowRoot.querySelectorAll(".disk-address-crumb").length === 2', "Clicking a drive crumb selects the parent");
  await evalPage('tree.shadowRoot.querySelector(".disk-address-crumb").click()');
  await check('tree.shadowRoot.querySelectorAll(".disk-address-crumb").length === 1', "This PC crumb selects the drive overview");
  await evalPage('tree.shadowRoot.querySelector(".paseo-locate").click()');
  await check('tree.shadowRoot.querySelectorAll(".disk-address-crumb").length === 4', "Locate button restores the workspace breadcrumb");
  const address = selector => `tree.shadowRoot.querySelector(${JSON.stringify(selector)})`;
  await evalPage(`${address('.disk-address-copy')}.click()`);
  await check(`clipboardText === projectRoot && ${address('.disk-address-copy')}.dataset.copied === "true"`, "Copy full path and show green check");
  await check(`${address('.disk-address-copy')}.dataset.copied === "false"`, "Copy feedback clears");
  await evalPage(`${address('.disk-address-sep-btn')}.click()`);
  await check(`${address('.disk-address-dropdown')}.matches(":popover-open") && tree.shadowRoot.querySelectorAll(".disk-address-dropdown button").length === 2 && ${address('.disk-address-dropdown [data-current]')}.textContent === drives[1]`, "Separator opens drive menu with the active drive highlighted");
  await evalPage(`${address('.disk-address-dropdown button')}.click()`);
  await check(`${address('.disk-address [aria-current]')}.title === drives[0]`, "Selecting a submenu entry navigates");
  await evalPage(`${address('.disk-address-blank')}.click()`);
  await check(`(() => {
    const field = ${address('.disk-address-input')}, bar = ${address('.disk-address')};
    const css = getComputedStyle(field), outside = getComputedStyle(bar);
    return tree.shadowRoot.activeElement === field && field.value === drives[0] && field.selectionStart === 0 &&
      field.selectionEnd === field.value.length && css.outlineStyle === "none" && css.borderTopWidth === "0px" &&
      css.boxShadow === "none" && css.backgroundColor === "rgba(0, 0, 0, 0)" &&
      outside.borderTopWidth === "1px" && outside.borderTopColor === "rgba(26, 26, 30, 0.09)";
  })()`, "Address shows a selected editable path with one neutral border");
  const submitPath = (path, go = false) => evalPage(`(() => {
    const input = ${address('.disk-address-input')}; input.value = ${JSON.stringify(path)};
    input.dispatchEvent(new Event("input", {bubbles:true}));
    ${go ? `${address('.disk-address-go')}.click()` : 'input.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}))'};
  })()`);
  await submitPath('"e:/材料//fixture/"');
  await check(`${address('.disk-address [aria-current]')}.title === projectRoot && ${address('.disk-address-input')}.hidden`, "Quoted slash path normalizes and returns to breadcrumbs");
  await evalPage(`${address('.disk-address-blank')}.click()`);
  await submitPath('Z:/missing', true);
  await check(`${address('.disk-address')}.dataset.error === "true" && tree.shadowRoot.activeElement === ${address('.disk-address-input')} && !${address('.disk-address-error')}.hidden`, "Invalid path retains editing and shows the error");
  await cmd("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape" });
  await check(`${address('.disk-address')}.dataset.error === "false" && ${address('.disk-address-input')}.hidden`, "Escape clears error and restores the path");
  await evalPage('tree.togglePaseoDiskMode()');
  await evalPage(`${address('.disk-address-blank')}.click()`);
  await submitPath('C:/agent');
  await check(`tree.dataset.paseoDisk === "true" && ${address('.disk-address [aria-current]')}.title === agentRoot`, "Workspace mode navigates outside its root into local disk mode");
  await evalPage('tree.shadowRoot.querySelector(".paseo-locate").click()');
  await check(`${address('.disk-address [aria-current]')}.title === projectRoot`, "Locate returns to project after crossing drives");
  await evalPage('tree.togglePaseoDiskMode()');
  await check(`(() => {
    const folder = tree.shadowRoot.querySelector(".tree-window .node-icon[data-icon-kind=folder] path");
    const code = tree.shadowRoot.querySelector(".tree-window .node-icon[data-icon-kind=typescript]");
    return folder?.checkVisibility() && getComputedStyle(folder).stroke === "rgb(197, 139, 11)" &&
      getComputedStyle(folder).fill === "rgb(255, 210, 86)" && getComputedStyle(code).color === "rgb(40, 136, 239)";
  })()`, "Workspace tree uses the same folder and file palette as LocalDisk");
  await evalPage('tree.shadowRoot.querySelector(".file-search-toolbar").hidden = false; tree.shadowRoot.querySelector(".file-filter").focus()');
  await check(`(() => {
    const css=getComputedStyle(${address('.file-filter')});
    return css.outlineStyle === "none" && css.boxShadow === "none" && css.borderTopWidth === "1px";
  })()`, "Workspace search focus uses a single border");
  await evalPage('tree.shadowRoot.querySelector(".file-filter").blur()');
  await evalPage('tree.togglePaseoDiskMode()');
  const treeWidth = await dragDivider("tree", ".resize-handle", 40);
  await check(`calls.some(x => x.method === "explorer.settings.set" && x.params.panelWidth === ${treeWidth})`, "Tree drag persists the new width through Bridge settings");
  await evalPage('tree.shadowRoot.querySelector(".collapse").click()');
  await check(`(() => {
    const slot = tree.getBoundingClientRect(), button = tree.shadowRoot.querySelector(".collapsed-tab"), box = button.getBoundingClientRect();
    const toggle = document.querySelector("[data-paseo-ide-controls] button");
    return slot.width === 24 && box.width === 16 && box.height === 38 &&
      box.x - slot.x === 2 && Math.abs(box.y + box.height / 2 - (slot.y + slot.height / 2)) <= 1 &&
      tree.dataset.collapsed === "true" && toggle.getAttribute("aria-pressed") === "false" &&
      tree.shadowRoot.querySelector(".frame").offsetWidth === 0 && tree.shadowRoot.querySelector(".resize-handle").offsetWidth === 0 &&
      box.right < chat.getBoundingClientRect().left && slot.left >= document.querySelector("nav").getBoundingClientRect().right &&
      button.title === "展开文件树 (Ctrl+B)";
  })()`, "Chevron leaves a 20px rail, 4px gap and centered 16x38 expand button without overlap");
  await evalPage('tree.shadowRoot.querySelector(".collapsed-tab").click()');
  await check(`tree.offsetWidth === ${treeWidth} && document.querySelector("[data-paseo-ide-controls] button").getAttribute("aria-pressed") === "true"`, "Rail action restores tree and pressed state");
  await evalPage('document.querySelector("[data-paseo-ide-controls] button").click()');
  await check('tree.offsetWidth === 24', "Topbar collapses to the rail");
  await evalPage('document.querySelector("[data-paseo-ide-controls] button").click()');
  await check(`tree.offsetWidth === ${treeWidth}`, "Topbar restores the tree at its saved width");
  await evalPage('tree.shadowRoot.querySelector(".disable").click()');
  await check('tree.offsetWidth === 24', "Close button collapses to the rail");
  await cmd("Input.dispatchKeyEvent", { type: "keyDown", key: "b", code: "KeyB", modifiers: 2 });
  await cmd("Input.dispatchKeyEvent", { type: "keyUp", key: "b", code: "KeyB", modifiers: 2 });
  await check(`tree.offsetWidth === ${treeWidth}`, "Ctrl+B restores the explorer");
  await evalPage('tree.shadowRoot.querySelector(".collapse").click(); document.body.focus()');
  await cmd("Input.dispatchKeyEvent", { type: "keyDown", key: "l", code: "KeyL", modifiers: 2 });
  await cmd("Input.dispatchKeyEvent", { type: "keyUp", key: "l", code: "KeyL", modifiers: 2 });
  await check(`tree.offsetWidth === ${treeWidth} && tree.shadowRoot.activeElement === ${address('.disk-address-input')}`, "Ctrl+L opens a collapsed tree and focuses its address");
  await evalPage(`${address('.disk-address-input')}.blur()`);
  await check(`${address('.disk-address-input')}.hidden`, "Blur restores breadcrumbs");
  await cmd("Input.dispatchKeyEvent", { type: "keyDown", key: "d", code: "KeyD", modifiers: 1 });
  await cmd("Input.dispatchKeyEvent", { type: "keyUp", key: "d", code: "KeyD", modifiers: 1 });
  await check(`tree.shadowRoot.activeElement === ${address('.disk-address-input')}`, "Alt+D focuses the path");
  await evalPage(`${address('.disk-address-input')}.blur(); ${address('.disk-address')}.dispatchEvent(new MouseEvent('dblclick', {bubbles:true}))`);
  await check(`tree.shadowRoot.activeElement === ${address('.disk-address-input')}`, "Double-click opens the address input");
  await evalPage(`${address('.disk-address-input')}.blur()`);
  await check(`(() => {
    const controls = document.querySelector("[data-paseo-ide-controls]");
    const rect = controls.getBoundingClientRect();
    return rect.top >= 4 && rect.right <= innerWidth - 150 && controls.querySelector("button").offsetWidth === 26 &&
      controls.querySelectorAll("button[data-window-no-drag]").length === 2;
  })()`, "Topbar size and safe areas");
  await evalPage('document.querySelector("[data-paseo-ide-controls] [aria-haspopup=menu]").click()');
  await check('document.querySelector("[data-paseo-menu-item=fold]")?.getAttribute("aria-checked") === "true" && document.querySelector("[data-paseo-ide-popup]").offsetWidth === 224', "Menu opens with folding enabled");
  await evalPage('document.querySelector("[data-paseo-menu-item=fold]").click(); document.querySelector("#native-dock").hidden = false;');
  await delay(100);
  assert.equal(await evalPage('document.querySelector("#native-dock").hidden'), false);
  await evalPage('document.querySelector("[data-paseo-ide-controls] [aria-haspopup=menu]").click(); document.querySelector("[data-paseo-menu-item=fold]").click();');
  await check('document.querySelector("#native-dock").hidden', "Folding can be enabled again");
  for (const theme of ["dark", "darkZinc", "darkClaude", "darkGhostty", "darkNikus", "darkPureBlack", "pluginDark", "pluginLight", "light"]) {
    await evalPage(`document.documentElement.className = ${JSON.stringify(theme)}`);
    const polarity = ["pluginLight", "light"].includes(theme) ? "light" : "dark";
    await check(`tree.dataset.theme === "${polarity}" && editor.dataset.theme === "${polarity}"`, `Theme polarity for ${theme}`);
  }
  await evalPage('document.documentElement.className = "darkMidnight"');
  await check('tree.dataset.theme === "dark" && editor.dataset.theme === "dark" && getComputedStyle(tree.shadowRoot.querySelector(".frame")).backgroundColor === "rgb(21, 23, 37)"', "Theme polarity and surface token");
  await evalPage(`window.addEventListener('click', event => window.lastClick = {id:event.target.id, trusted:event.isTrusted}, true)`);
  await clickReference();
  await check('editor.shadowRoot.querySelector(".paseo-jump-line") && !editor.hidden', "Conversation reference opened and pulsed");
  await check(`(() => {
    const frame = tree.shadowRoot.querySelector(".frame"), surface = editor.shadowRoot.querySelector(".surface");
    const tabsHeader = document.querySelector("#tabs-header"), tabs = tabsHeader.firstElementChild;
    const header = tree.shadowRoot.querySelector(".masthead"), strip = editor.shadowRoot.querySelector(".tab-strip");
    const disk = tree.shadowRoot.querySelector(".disk-tree"), code = editor.shadowRoot.querySelector(".preview-content");
    const rect = node => node.getBoundingClientRect();
    const aligned = nodes => nodes.every(node => rect(node).top === rect(nodes[0]).top);
    const isolated = (pane, card, scroll, selector, next) => {
      const gutter = rect(pane.shadowRoot.querySelector(selector));
      return gutter.width === 10 && Math.abs(gutter.left - rect(card).right) < 1 &&
        Math.abs(gutter.right - rect(next).left) < 1 && rect(scroll).right < gutter.left;
    };
    return [frame, surface, tabsHeader, chat].every(card => {
      const css = getComputedStyle(card);
      const radius = card === tabsHeader ? "10px 10px 0px 0px" : card === chat ? "0px 0px 10px 10px" : "10px";
      return css.borderRadius === radius && css.overflow === "hidden" && css.borderTopWidth === (card === chat ? "0px" : "1px") &&
        css.backgroundColor === "rgb(21, 23, 37)" && css.boxShadow === "none";
    }) && aligned([frame, surface, tabsHeader]) && rect(tabs).top === 36 && aligned([header, strip]) &&
      [header,strip,tabs].every(node => node.offsetHeight === 36) &&
      rect(tabs).left >= rect(editor).right && rect(chat).top === rect(tabsHeader).bottom && rect(chat).left === rect(tabsHeader).left &&
      disk.scrollHeight > disk.clientHeight && code.scrollHeight > code.clientHeight &&
      isolated(tree, frame, disk, ".resize-handle", surface) && isolated(editor, surface, code, ".editor-divider", tabsHeader);
  })()`, "Three aligned floating cards clip scrollbars inside both 10px divider gutters");
  await check(`(() => {
    const folder = tree.shadowRoot.querySelector(".disk-folder-icon path");
    const icon = editor.shadowRoot.querySelector(".tab-icon[data-file-kind=typescript]");
    return getComputedStyle(folder).fill === "rgba(250, 204, 21, 0.88)" &&
      getComputedStyle(folder).stroke === "rgb(234, 179, 8)" && getComputedStyle(icon).color === "rgb(88, 166, 255)";
  })()`, "Dark folder and TypeScript icon palette");
  await evalPage('document.documentElement.className = "light"');
  await check(`getComputedStyle(tree.shadowRoot.querySelector(".disk-folder-icon path")).fill === "rgb(255, 210, 86)" &&
    getComputedStyle(editor.shadowRoot.querySelector(".tab-icon[data-file-kind=typescript]")).color === "rgb(40, 136, 239)" &&
    getComputedStyle(chat).backgroundColor === "rgb(255, 255, 255)" && getComputedStyle(chat).boxShadow !== "none"`, "Light file colors and floating card shadow");
  const editorWidth = await dragDivider("editor", ".editor-divider", -55);
  await check(`Math.abs(parseFloat(localStorage.getItem("code-paseo:editor-width")) * (editor.parentElement.clientWidth - 12) / 100 - ${editorWidth}) <= 1`, "Editor drag persists the new width");
  await check('Math.abs(document.querySelector("#tabs-header").getBoundingClientRect().left - editor.getBoundingClientRect().right) < 1', "Editor divider moves the native conversation column");
  const rail = pane => `document.querySelector('[data-code-codex-scroll-rail="${pane}"]:not([hidden])')`;
  const nativeRail = 'chat.querySelector("[data-testid=workspace-overlay-scrollbar]")';
  for (const [pane, scroller, card] of [
    ["explorer", 'tree.shadowRoot.querySelector(".disk-tree")', 'tree.shadowRoot.querySelector(".frame")'],
    ["editor", 'editor.shadowRoot.querySelector(".preview-content")', 'editor.shadowRoot.querySelector(".surface")'],
  ]) {
    await check(`(() => {
      const track = ${rail(pane)}; if (!track) return false;
      const thumb = track.firstElementChild.getBoundingClientRect(), outer = ${card}.getBoundingClientRect();
      const scroll = ${scroller}, rect = scroll.getBoundingClientRect();
      const contentRight = rect.right - parseFloat(getComputedStyle(scroll).paddingInlineEnd);
      return track.offsetWidth === 12 && thumb.width === 4 && thumb.height >= 40 && thumb.height <= 96 &&
        contentRight <= track.getBoundingClientRect().left + 0.5 &&
        thumb.right <= outer.right - 4 && getComputedStyle(${scroller}).scrollbarWidth === "none" &&
        getComputedStyle(track.firstElementChild).transitionDuration.includes("0.18s");
    })()`, `${pane} uses the unified thumb within its card and hides the native track`);
  }
  await check(`!document.querySelector("[data-code-codex-scroll-rail=conversation]") &&
    getComputedStyle(${nativeRail}).display !== "none" && getComputedStyle(${nativeRail}.firstElementChild).width === "4px" &&
    !chat.querySelector("[data-testid=agent-chat-scroll]").hasAttribute("data-code-codex-overlay-scrollbar")`, "Conversation keeps only the native scrollbar");
  await evalPage(`tree.shadowRoot.querySelector(".disk-tree").scrollTop += 30;
    editor.shadowRoot.querySelector(".preview-content").scrollTop += 30;
    chat.querySelector("[data-testid=agent-chat-scroll]").scrollTop += 30;`);
  const allThumbs = opacity => `["explorer","editor"].every(pane => {
    const el = document.querySelector('[data-code-codex-scroll-rail="' + pane + '"]:not([hidden]) div');
    return el && getComputedStyle(el).opacity === "${opacity}";
  }) && getComputedStyle(${nativeRail}).opacity === "${opacity}"`;
  await check(allThumbs(1), "All three scrollbars fade in on scroll");
  await cmd("Input.dispatchMouseEvent", { type: "mouseMoved", x: 20, y: 100 });
  await delay(450);
  assert.equal(await evalPage(allThumbs(1)), true, "Thumbs remain visible before the idle delay");
  await check(allThumbs(0), "All three scrollbars fade out when idle");
  for (const pane of ["explorer", "editor", "conversation"]) {
    const track = pane === "conversation" ? nativeRail : rail(pane);
    const thumb = pane === "conversation" ? track : `${track}.firstElementChild`;
    const point = await evalPage(`(() => { const box = ${track}.getBoundingClientRect(); return {x:box.right-4,y:box.top+12}; })()`);
    await cmd("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
    await check(`getComputedStyle(${thumb}).opacity === "1"`, `${pane} wakes on edge hover`);
  }
  const nativePoint = await evalPage(`(() => {
    const box = ${nativeRail}.getBoundingClientRect();
    return {x:box.right - 5,y:box.top + 12};
  })()`);
  await cmd("Input.dispatchMouseEvent", { type: "mousePressed", button: "left", clickCount: 1, ...nativePoint });
  await cmd("Input.dispatchMouseEvent", { type: "mouseMoved", button: "left", buttons: 1, x: nativePoint.x - 35, y: nativePoint.y + 20 });
  await delay(1100);
  assert.equal(await evalPage(`getComputedStyle(${nativeRail}).opacity`), "1", "Native scrollbar remains visible while held off the rail");
  await cmd("Input.dispatchMouseEvent", { type: "mouseReleased", button: "left", clickCount: 1, x: nativePoint.x - 35, y: nativePoint.y + 20 });
  await check(`getComputedStyle(${nativeRail}).opacity === "0"`, "Native scrollbar fades after the drag ends outside its hot zone");
  const zoomButton = 'editor.shadowRoot.querySelector(".preview-zoom-reset")';
  const codePoint = await evalPage(`(() => {
    const box = editor.shadowRoot.querySelector(".preview-content").getBoundingClientRect();
    return { x:Math.round(box.left + 50), y:Math.round(box.top + 50) };
  })()`);
  const zoomWheel = deltaY => cmd("Input.dispatchMouseEvent", { type: "mouseWheel", modifiers: 2, deltaX: 0, deltaY, ...codePoint });
  const fontSize = selector => `parseFloat(getComputedStyle(editor.shadowRoot.querySelector("${selector}")).fontSize)`;
  await zoomWheel(-100);
  await check(`${zoomButton}.textContent === "110%" && Math.abs(${fontSize(".literal-text")} - 13.2) < .02 &&
    ${fontSize(".literal-text")} === ${fontSize(".code-line-numbers")} && visualViewport.scale === 1`, "Ctrl+wheel scales code and line numbers without zooming the host");
  await zoomWheel(100);
  await zoomWheel(100);
  await check(`${zoomButton}.textContent === "90%" && ${fontSize(".literal-text")} < 12`, "Ctrl+wheel also zooms out");
  await evalPage('editor.shadowRoot.querySelector(".preview-panel").focus()');
  await cmd("Input.dispatchKeyEvent", { type: "keyDown", key: "0", code: "Digit0", modifiers: 2 });
  await cmd("Input.dispatchKeyEvent", { type: "keyUp", key: "0", code: "Digit0", modifiers: 2 });
  await check(`${zoomButton}.hidden && ${fontSize(".literal-text")} === 12`, "Ctrl+0 resets code zoom");
  await evalPage(`for(let i=0;i<15;i++) editor.shadowRoot.querySelector(".preview-content")
    .dispatchEvent(new WheelEvent("wheel",{ctrlKey:true,deltaY:-1,bubbles:true,cancelable:true}))`);
  await check(`${zoomButton}.textContent === "200%"`, "Zoom is capped at 200%");
  await evalPage(`${zoomButton}.click()`);
  await check(`${zoomButton}.hidden`, "Zoom percentage click resets");
  const previewAction = action => evalPage(`(() => {
    const root = editor.shadowRoot, menu = root.querySelector(".preview-actions-menu");
    if (!menu.matches(":popover-open")) root.querySelector(".preview-actions-trigger").click();
    menu.querySelector('[data-preview-action="' + ${JSON.stringify(action)} + '"]').click();
  })()`);
  await check(`(() => {
    const bar = editor.shadowRoot.querySelector(".preview-meta-bar");
    const trigger = bar.querySelector(".preview-actions-trigger");
    return bar.offsetHeight === 30 && trigger.offsetWidth === 24 && trigger.offsetHeight === 24 &&
      trigger.textContent === "+" && bar.querySelectorAll("button:not(.preview-actions-menu button)").length === 1 &&
      !bar.querySelector(".preview-edit-toggle, .preview-save-button, .preview-more");
  })()`, "Only a 24px plus button remains beside the path");
  await previewAction("edit");
  await check('editor.shadowRoot.querySelector(".preview-status-mode").textContent.includes("编辑中")', "Menu enters editing");
  await previewAction("edit");
  await check('editor.shadowRoot.querySelector(".preview-status-mode").textContent.includes("只读")', "Menu restores read-only mode");
  await evalPage('contents = contents.replace("entry20 = 20", "entry20 = 100"); notice("explorer.changed", {changes:[{relativePath:"src/file.ts",kind:"modified"}]});');
  await check('editor.shadowRoot.querySelector(".preview-diff-added")?.textContent === "+1"', "Workspace disk diff statistics");
  await evalPage('editor.shadowRoot.querySelector(".editor-divider").dispatchEvent(new KeyboardEvent("keydown",{key:"Home",bubbles:true}));');
  await previewAction("diff");
  await check('editor.shadowRoot.querySelector(".git-diff-line-remove")?.textContent.includes("entry20 = 20")', "Menu toggles disk diff and previous line");
  await previewAction("diff");
  await previewAction("edit");
  await check(`(() => {
    const footer = editor.shadowRoot.querySelector(".preview-statusbar");
    const fmt = footer.querySelector(".preview-status-format");
    const cursor = footer.querySelector(".preview-status-position");
    return editor.offsetWidth === 280 && footer.offsetHeight === 22 && !footer.querySelector("button:not([hidden])") &&
      fmt.textContent.includes("UTF-8 · LF") && fmt.scrollWidth === fmt.clientWidth &&
      fmt.getBoundingClientRect().right < cursor.getBoundingClientRect().left;
  })()`, "Full read-only status fits at 280px");
  await evalPage('editor.shadowRoot.querySelector(".preview-actions-trigger").click()');
  await check(`(() => {
    const menu = editor.shadowRoot.querySelector(".preview-actions-menu");
    return menu.matches(":popover-open") && menu.offsetWidth === 220 &&
      [...menu.querySelectorAll("button")].map(b=>b.dataset.previewAction).join() === "save,save-as,edit,diff,minimap,copy-path" &&
      menu.querySelector("kbd").textContent === "Ctrl+S" &&
      menu.querySelector("[data-preview-action=edit]").getAttribute("aria-checked") === "true" &&
      [...editor.shadowRoot.querySelectorAll(".preview-meta-bar button")].every(button => !/退出|Exit/.test(button.textContent + button.title));
  })()`, "Plus menu contains all actions and no Exit button");
  await previewAction("copy-path");
  await check(`clipboardText === projectRoot + separator + "src" + separator + "file.ts" && !editor.shadowRoot.querySelector("[data-preview-action=copy-path] .preview-action-check").hidden`, "Copy file path shows confirmation");
  await previewAction("minimap");
  await evalPage('editor.style.setProperty("--code-paseo-editor-width","430px")');
  await evalPage(`(() => {
    const input = editor.shadowRoot.querySelector(".code-editor");
    input.setSelectionRange(input.value.indexOf("\\n") + 3, input.value.indexOf("\\n") + 3);
    input.dispatchEvent(new Event("select", {bubbles:true}));
  })()`);
  await check('editor.shadowRoot.querySelector(".preview-status-position").textContent === "Ln 2, Col 3"', "Status follows the editor caret");
  const dispatchZoom = (delta, count) => evalPage(`for(let i=0;i<${count};i++) editor.shadowRoot.querySelector(".preview-content")
    .dispatchEvent(new WheelEvent("wheel",{ctrlKey:true,deltaY:${delta},bubbles:true,cancelable:true}))`);
  await dispatchZoom(1, 8);
  await check(`${zoomButton}.textContent === "70%" &&
    ${fontSize(".code-editor")} === ${fontSize(".code-editor-highlight")} &&
    ${fontSize(".code-editor")} === ${fontSize(".code-editor-line-numbers")}`, "Zoom stops at 70% with textarea, highlight and line numbers aligned");
  await evalPage(`${zoomButton}.click();
    window.beforeImage = editor.state;
    const bytes = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aMugAAAAASUVORK5CYII="), c=>c.charCodeAt(0));
    editor.setState({...beforeImage, activePath:"fixture.png", enabledPreviewers:["code-codex.image-preview"],
      tabs:[...beforeImage.tabs, {kind:"image",path:"fixture.png",name:"fixture.png",mimeType:"image/png",sizeBytes:bytes.length,bytes}]});`);
  await check('editor.shadowRoot.querySelector(".media-preview-image")?.naturalWidth === 1', "Real image viewer fixture loads");
  await evalPage('window.imageWidth = editor.shadowRoot.querySelector(".media-preview-image").getBoundingClientRect().width');
  await dispatchZoom(-1, 5);
  await check(`(() => {
    const content = editor.shadowRoot.querySelector(".preview-content");
    const image = content.querySelector(".media-preview-image");
    return ${zoomButton}.textContent === "150%" && image.getBoundingClientRect().width > imageWidth * 1.4 &&
      content.scrollWidth > content.clientWidth && content.scrollHeight > content.clientHeight;
  })()`, "Rich preview zoom scales the image and permits two-axis scrolling");
  await evalPage('editor.shadowRoot.querySelector(".preview-content").scrollTo(40,40)');
  await check(`(() => {
    const viewport = editor.shadowRoot.querySelector(".preview-content");
    return viewport.scrollTop > 0 && viewport.scrollLeft > 0 && !!${rail("editor")};
  })()`, "Zoomed rich content scrolls and refreshes editor rail geometry");
  await evalPage('editor.setState(beforeImage)');
  await check(`${zoomButton}.textContent === "150%" && ${fontSize(".code-editor")} === 18`, "Zoom carries across preview types and tabs");
  await evalPage(`${zoomButton}.click()`);
  await evalPage('editor.shadowRoot.querySelector(".tab-close").click()');
  await check('editor.hidden && editor.getBoundingClientRect().width === 0', "Editor collapses after last tab");
  await check('!document.querySelector("[data-code-codex-scroll-rail=editor]")', "Closing the editor disposes its overlay");
  await check('editor.shadowRoot.querySelector(".editor-divider").getBoundingClientRect().width === 0', "Last tab also removes its divider gutter");
  await check('Math.abs(document.querySelector("#tabs-header").getBoundingClientRect().left - tree.getBoundingClientRect().right) < 1', "Closing the editor leaves no blank middle grid track");
  for (let index = 1; index <= 7; index++) {
    const path = `src/long-workspace-filename-${index}.ts`;
    await evalPage(`document.querySelector("#reference").setAttribute("href", ${JSON.stringify(`./${path}#L1`)})`);
    await clickReference();
    await check(`editor.state.tabs.length === ${index}`, `Opened file tab ${index}`);
  }
  await check(`(() => {
    const shadow = editor.shadowRoot, slot = shadow.querySelector(".tab-slot.file"), strip = shadow.querySelector(".tab-strip");
    const css = getComputedStyle(slot), label = getComputedStyle(slot.querySelector(".tab-label"));
    return css.flex === "1 1 132px" && css.minWidth === "96px" && css.maxWidth === "176px" && slot.offsetWidth === 96 &&
      label.textOverflow === "ellipsis" && label.whiteSpace === "nowrap" &&
      strip.scrollWidth > strip.clientWidth && shadow.querySelector(".tab-overflow-count").textContent === "7" &&
      !shadow.querySelector(".tab-overflow-wrap").hidden;
  })()`, "Seven tabs shrink to 96px, ellipsize names and expose the overflow count");
  const stripPoint = await evalPage(`(() => {
    const rect = editor.shadowRoot.querySelector(".tab-strip").getBoundingClientRect();
    return {x:Math.round(rect.left + rect.width / 2),y:Math.round(rect.top + rect.height / 2)};
  })()`);
  await cmd("Input.dispatchMouseEvent", { type: "mouseWheel", deltaX: 0, deltaY: -90, ...stripPoint });
  await check(`(() => {
    const wrap = editor.shadowRoot.querySelector(".tab-strip-wrap");
    return wrap.dataset.fadeLeft === "true" && wrap.dataset.fadeRight === "true" &&
      getComputedStyle(wrap, "::before").width === "20px" && getComputedStyle(wrap, "::after").width === "20px";
  })()`, "Vertical mouse wheel scrolls tabs horizontally and updates both fade edges");
  await evalPage('editor.shadowRoot.querySelector(".tab-overflow-btn").click()');
  await check('editor.shadowRoot.querySelector(".tab-overflow-menu").matches(":popover-open") && editor.shadowRoot.querySelectorAll(".tab-overflow-item").length === 7', "Overflow menu lists all tabs");
  await evalPage('editor.shadowRoot.querySelector(".tab-overflow-close").click()');
  await check('editor.state.tabs.length === 6 && editor.shadowRoot.querySelectorAll(".tab-overflow-item").length === 6', "Quick close from the overflow menu updates the count");
  await evalPage('editor.shadowRoot.querySelector(".tab-overflow-item").click()');
  await check('editor.state.activePath.endsWith("-2.ts") && !editor.shadowRoot.querySelector(".tab-overflow-menu").matches(":popover-open")', "Overflow selection activates and reveals the selected tab");
  await evalPage('while (editor.shadowRoot.querySelector(".tab-close")) editor.shadowRoot.querySelector(".tab-close").click()');
  await evalPage(`${address('.disk-address-blank')}.click()`);
  await submitPath("e:/材料/fixture/local.txt", true);
  await check('!editor.hidden && editor.state.tabs.some(tab => tab.text === "Local disk preview") && diskCalls.some(x => x.method === "read")', "Local disk file previews through stat and read");
  await check('!!editor.shadowRoot.querySelector(".code-editor")', "Local disk file is editable");
  await evalPage(`(() => {
    const textarea = editor.shadowRoot.querySelector(".code-editor");
    textarea.value = "Saved local disk file";
    textarea.dispatchEvent(new Event("input", {bubbles:true}));
  })()`);
  await check('editor.shadowRoot.querySelector(".preview-actions-trigger").dataset.dirty === "true" && getComputedStyle(editor.shadowRoot.querySelector(".preview-actions-trigger"), "::after").width === "5px"', "Unsaved draft lights the plus button");
  await previewAction("save");
  await check('diskText === "Saved local disk file" && diskCalls.some(x => x.method === "save")', "Local editor saves through the LocalDisk contract");
  await evalPage('editor.shadowRoot.querySelector(".tab-close").click()');
  await evalPage(`(() => {
    const file = tree.shadowRoot.querySelector(".disk-file");
    const folder = [...tree.shadowRoot.querySelectorAll("summary[data-disk-entry]")].find(row => row.textContent === "nested");
    const dataTransfer = new DataTransfer();
    file.dispatchEvent(new DragEvent("dragstart", {dataTransfer,bubbles:true,cancelable:true}));
    folder.dispatchEvent(new DragEvent("drop", {dataTransfer,bubbles:true,cancelable:true}));
    file.dispatchEvent(new DragEvent("dragend", {dataTransfer,bubbles:true}));
  })()`);
  await check('calls.some(x => x.method === "explorer.entry.move" && x.params.relativePath === "local.txt" && x.params.destinationParentRelativePath === "nested")', "Local tree drag uses the workspace move contract");
  await evalPage('tree.openPreviewMarket(); tree.shadowRoot.querySelector("[data-preview-market-category=developer-tools]").click();');
  await check('!tree.shadowRoot.querySelector(".git-history-open").hidden', "Git History discoverable in Tools");
  await evalPage('tree.shadowRoot.querySelector(".git-history-open").click()');
  await check('(() => { const panel = tree.shadowRoot.querySelector(".git-history-panel"); return !panel.hidden && panel.dataset.collapsed === "true" && panel.offsetHeight === 30; })()', "Git History initially occupies 30px");
  await evalPage('tree.shadowRoot.querySelector(".git-history-toggle").click()');
  await check('tree.shadowRoot.querySelector(".git-history-panel").offsetHeight === 164', "Git History expands");
  await evalPage(`window.previousChatScrollbar = ${nativeRail};
    previousChatScrollbar.replaceWith(previousChatScrollbar.cloneNode(true));`);
  await check(`!previousChatScrollbar.hasAttribute("data-code-paseo-scroll-active") &&
    ${nativeRail}.dataset.codePaseoScrollActive === "false" &&
    !document.querySelector("[data-code-codex-scroll-rail=conversation]")`, "Replacing the native scrollbar rebinds activity without creating an overlay");
  await evalPage('history.replaceState(null, "", "/h/second/agent/nonrepo")');
  await check(`calls.some(x => x.params?.paseo?.serverId === "second" && x.params.paseo.kind === "agent") &&
    tree.shadowRoot.querySelector(".git-history-panel").hidden &&
    tree.shadowRoot.querySelector(".disk-address [aria-current]").title === ${JSON.stringify("C:\\agent")}`, "Agent route locates its local folder and hides the non-repository Git drawer");
  await evalPage('history.pushState(null, "", "/h/unavailable/workspace/fixture")');
  await check('tree.dataset.paseoDisk === "true" && tree.shadowRoot.querySelectorAll(".disk-address-crumb").length === 1 && calls.some(x => x.params?.threadId === "/h/unavailable/workspace/fixture")', "NO_CONTEXT falls back to This PC");
  await evalPage('history.replaceState(null, "", "/h/second/agent/nonrepo")');
  await check(`tree.dataset.paseoDisk === "true" && tree.shadowRoot.querySelector(".disk-address [aria-current]").title === ${JSON.stringify("C:\\agent")}`, "Local disk workspace location recovers after NO_CONTEXT");
  await evalPage('history.pushState(null, "", "/")');
  await check('tree.dataset.paseoDisk === "true" && calls.some(x => x.method === "explorer.context.clear")', "Local drive fallback");
  await cmd("Emulation.setDeviceMetricsOverride", { width: 850, height: 700, deviceScaleFactor: 1, mobile: false });
  await check('tree.dataset.placement === "drawer" && tree.dataset.paseoSuppressed === "true" && tree.offsetWidth === 0 && !document.querySelector("#row").hasAttribute("data-code-paseo-grid")', "Narrow window leaves native layout and suppresses the IDE drawer");
  assert.deepEqual(await evalPage("window.errors"), []);
  console.log("Paseo Desktop fixture passed native scrollbar activity, isolated 4px thumbs, code and rich preview zoom, and existing layout and integration checks.");
} finally {
  if (socket?.readyState === WebSocket.OPEN) await cmd("Browser.close", {}, null).catch(() => {});
  socket?.close();
  chrome.kill();
  server.close();
}
