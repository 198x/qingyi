import { defaults, endpoint, UserError } from "./engine.js";

const $ = id => document.getElementById(id);
let cfg, kind, tabId, reading = false, busy = false, lastNotice = 0;
const drafts = {};
const engines = ["local", "apple", ...Object.keys(defaults)];
const offline = () => kind === "local" || kind === "apple";
async function send(type, body = {}) {
  const result = await chrome.runtime.sendMessage({ type, ...body });
  if (result.error) throw new UserError(result.error);
  return result.value;
}
function notify(text, error = false) {
  $("notice").textContent = text;
  $("notice").classList.toggle("bad", error);
  lastNotice = Date.now();
}
function values() {
  return { kind, url: kind === "deepseek" ? defaults.deepseek.url : $("url").value,
    model: $("model").value.trim(), key: $("key").value.trim() };
}
function refresh() {
  $("toggle").dataset.on = reading;
  if (offline()) {
    $("state").textContent = cfg.active === kind ? "当前使用" : "本地引擎";
    $("action").textContent = reading ? "还原原文" : "翻译当前页";
    $("useLocal").hidden = cfg.active === kind;
    return;
  }
  const input = values();
  let url;
  try { url = endpoint(input.url).url; } catch {}
  const saved = cfg.profiles[kind];
  const matches = saved && saved.url === url;
  $("host").textContent = url ? new URL(url).host : "所选接口";
  $("key").placeholder = matches ? "已保存 · 留空沿用原 Key" : "粘贴 API Key";
  $("remove").hidden = !saved;
  $("getkey").hidden = !!saved || kind !== "deepseek";
  $("state").textContent = !saved ? "尚未配置" : !matches || input.key || saved.model !== input.model ?
    "未保存" : cfg.active === kind ? "当前使用" : "保存后切换";
  $("action").textContent = reading ? "还原原文" : $("state").textContent === "当前使用" ? "翻译当前页" : "保存并翻译当前页";
}
function choose(next) {
  if (kind && !offline()) drafts[kind] = values();
  kind = next;
  const data = drafts[kind] || cfg.profiles[kind] || defaults[kind] || {};
  for (const name of engines) $(name).setAttribute("aria-pressed", kind === name);
  $("offline").hidden = $("privacy").hidden = !offline();
  $("config").hidden = $("cloud").hidden = offline();
  $("macInfo").hidden = kind !== "apple";
  $("localTitle").textContent = kind === "apple" ? "Apple 系统翻译" : "Chrome 本地翻译";
  $("localHelp").textContent = kind === "apple" ?
    "需要 macOS 26+。先下载英中翻译语言包，再按安装包内 macOS 说明安装本地组件。" :
    "Chrome 138+ 首次使用可能需要下载英中语言包。若网页底部出现启用按钮，点击即可继续。";
  $("endpoint").hidden = kind !== "custom";
  $("url").value = data.url || "";
  $("model").value = data.model || "";
  $("key").value = data.key || "";
  hideKey();
  refresh();
}
function hideKey() {
  $("key").type = "password";
  $("eye").title = $("eye").ariaLabel = "显示输入的 Key";
}
async function run(task) {
  if (busy) return;
  busy = true;
  document.querySelectorAll("button,input").forEach(e => e.disabled = true);
  try { await task(); }
  catch (e) { notify(e instanceof UserError ? e.message : "操作失败，请重新打开扩展", true); }
  finally {
    busy = false;
    document.querySelectorAll("button,input").forEach(e => e.disabled = false);
  }
}
async function configure(type) {
  if (offline()) {
    if (kind === "apple" && !await chrome.permissions.request({ permissions: ["nativeMessaging"] }))
      throw new UserError("需授权与本机 Apple 翻译组件通信");
    if (type === "probe") {
      notify("正在检查 Apple 翻译…");
      notify("连接成功 · " + await send(type, { kind }));
    } else if (cfg.active !== kind) {
      await send("save", { kind });
      cfg = await send("settings");
      refresh();
    }
    return;
  }
  const input = values();
  const { url, origin } = endpoint(input.url);
  const saved = cfg.profiles[kind];
  if (!input.model) throw new UserError("请填写模型名称");
  if (!input.key && saved?.url !== url) throw new UserError("请为该接口输入 API Key");
  if (type === "save" && !input.key && saved?.url === url && saved.model === input.model && cfg.active === kind &&
      await chrome.permissions.contains({ origins: [origin] })) return;
  if (kind === "custom" && !await chrome.permissions.request({ origins: [origin] }))
    throw new UserError("需要允许访问该接口域名");
  if (type === "probe") {
    notify("正在发送一句测试文本…");
    const result = await send(type, input);
    notify("连接成功 · " + result.slice(0, 40));
    return;
  }
  await send("save", input);
  cfg = await send("settings");
  $("key").value = "";
  hideKey();
  delete drafts[kind];
  refresh();
}
function showStatus(status) {
  reading = status.active;
  refresh();
  if (status.error) notify(status.error, true);
  else if (reading) notify(status.progress || (status.count ? "已翻译 " + status.count + " 段 · 滚动时继续" : "正在查找可见的英文段落…"));
}
$("eye").onclick = () => {
  if ($("key").type === "text") hideKey();
  else {
    $("key").type = "text";
    $("eye").title = $("eye").ariaLabel = "隐藏输入的 Key";
  }
};
for (const name of engines) $(name).onclick = () => {
  if (name !== kind) { choose(name); notify(""); }
};
$("config").oninput = e => {
  if (e.target === $("url")) $("key").value = "";
  refresh();
  notify("");
};
$("probe").onclick = () => run(() => configure("probe"));
$("appleTest").onclick = () => run(() => configure("probe"));
$("useLocal").onclick = () => run(async () => {
  await configure("save");
  notify(reading ? "已设为默认，还原后重新翻译即可生效" : "已设为默认引擎");
});
$("config").onsubmit = e => {
  e.preventDefault();
  run(async () => {
    await configure("save");
    notify(reading ? "已保存，还原后重新翻译即可生效" : "设置已保存");
  });
};
$("remove").onclick = () => run(async () => {
  if (!confirm("清除这个引擎在本机保存的模型、地址与 Key？")) return;
  await send("remove", { kind });
  cfg = await send("settings");
  delete drafts[kind];
  const next = kind;
  kind = null;
  choose(next);
  notify("已清除配置");
});
$("toggle").onclick = () => run(async () => {
  if (!reading) await configure("save");
  const status = await send("toggle", { tabId });
  showStatus(status);
  if (!reading) notify("已还原原文");
});
run(async () => {
  cfg = await send("settings");
  const mac = (await chrome.runtime.getPlatformInfo()).os === "mac";
  $("apple").hidden = !mac;
  $("extId").textContent = chrome.runtime.id;
  if (!mac && cfg.active === "apple") {
    await send("save", { kind: "local" });
    cfg.active = "local";
  }
  choose(cfg.active);
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  tabId = tab.id;
  const cmd = (await chrome.commands.getAll()).find(c => c.name === "toggle");
  $("shortcut").hidden = !cmd?.shortcut;
  if (cmd?.shortcut) $("shortcut").textContent = (mac ? cmd.shortcut.replace("Alt","Option") : cmd.shortcut).split("+").join(" + ");
  showStatus(await send("status", { tabId }));
  setInterval(async () => {
    if (!reading || busy || Date.now() - lastNotice < 1200) return;
    const info = await send("status", { tabId }).catch(() => null);
    if (info && !busy) showStatus(info);
  }, 1400);
});
