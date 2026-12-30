import { defaults, endpoint, profile, translate, UserError } from "./engine.js";
import { appleTranslate, checkApple } from "./apple.js";
import { selectionChunks } from "./selection-text.js";

const ready = chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
const requests = new Map();
const selections = new Map();
const message = e => e instanceof UserError ? e.message : "操作失败，请刷新页面后重试";
const popupURL = chrome.runtime.getURL("popup.html");
const menuId = "qingyi-selection";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: menuId, title: "轻译 · 翻译选中文本", contexts: ["selection"],
    documentUrlPatterns: ["https://*/*", "http://*/*"]
  });
});

// Use the text Chrome captured at the menu click, never page-supplied messages.
// Keep selection requests independent of any full-page session in the same tab.
async function translateSelection(info, tab) {
  const text = info.selectionText?.trim();
  if (!tab?.id || !text) return;
  const tabId = tab.id;
  const cfg = await settings();
  const [frame] = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [info.frameId ?? 0] },
    files: ["local.js", "selection.js"]
  });
  if (!frame?.documentId) throw new UserError("无法访问选区");
  const port = chrome.tabs.connect(tabId, { documentId: frame.documentId, name: menuId });
  const controller = new AbortController();
  const { signal } = controller;
  selections.get(tabId)?.abort();
  selections.set(tabId, controller);
  const release = () => {
    if (selections.get(tabId) === controller) selections.delete(tabId);
  };
  port.onDisconnect.addListener(() => { controller.abort(); release(); });
  signal.addEventListener("abort", () => port.disconnect(), { once: true });
  try {
    const chunks = selectionChunks(text);
    port.postMessage({ type: "open", engine: cfg.engine, text: text.length > 180 ? text.slice(0, 180) + "…" : text,
      chunks: cfg.engine === "local" ? chunks : undefined });
    if (cfg.engine === "local") return;
    const config = cfg.profiles[cfg.engine];
    if (cfg.engine !== "apple") await checkPermission(config);
    const results = [];
    for (const chunk of chunks) {
      signal.throwIfAborted();
      const [value] = cfg.engine === "apple" ? await appleTranslate([chunk])
        : await translate(config, [chunk], signal);
      results.push(value);
    }
    if (!signal.aborted) port.postMessage({ type: "result", value: results.join("") });
  } catch (error) {
    if (!signal.aborted) port.postMessage({ type: "error", error: message(error) });
  } finally {
    release();
  }
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== menuId || !tab?.id) return;
  try {
    await chrome.action.setBadgeText({ tabId: tab.id, text: "" });
    await translateSelection(info, tab);
  } catch {
    await chrome.action.setBadgeText({ tabId: tab.id, text: "!" }).catch(() => {});
  }
});

async function settings() {
  await ready;
  // v1.0 used "active" for the last cloud account. Keep the credentials but
  // require an explicit engine selection before any new cloud translation.
  return chrome.storage.local.get({ engine: "local", profiles: {}, version: "" });
}

async function checkPermission(config) {
  if (!config) throw new UserError("请先设置 API Key");
  const origins = [endpoint(config.url).origin];
  if (!await chrome.permissions.contains({ origins })) throw new UserError("请在设置中重新授权接口域名");
}

async function control(tabId, action) {
  const status = await chrome.tabs.sendMessage(tabId, { type: "status" }, { frameId: 0 }).catch(() => null);
  if (action === "status") return status || { active: false };
  if (status?.active) {
    requests.get(tabId)?.abort();
    return chrome.tabs.sendMessage(tabId, { type: "stop" }, { frameId: 0 });
  }
  const cfg = await settings();
  if (cfg.engine === "apple") await checkApple();
  else if (cfg.engine !== "local") await checkPermission(cfg.profiles[cfg.engine]);
  try {
    if (!status) await chrome.scripting.executeScript({
      target: { tabId }, files: ["kiss/targets.js", "local.js", "reader.js"]
    });
    await chrome.action.setBadgeText({ tabId, text: "" });
    return await chrome.tabs.sendMessage(tabId, { type: "start", engine: cfg.engine, version: cfg.version }, { frameId: 0 });
  } catch {
    throw new UserError("当前页无法翻译，请打开普通网页并刷新后重试");
  }
}

async function handle(data, sender) {
  if (sender.id !== chrome.runtime.id) throw new UserError("请求来源无效");
  if (data.type === "translate" && sender.tab && sender.frameId === 0) {
    const { texts, version } = data;
    if (!Array.isArray(texts) || !texts.length || texts.length > 8 ||
        !texts.every(t => typeof t === "string" && t.length <= 3200) || texts.join("").length > 4800)
      throw new UserError("段落超出翻译上限");
    const cfg = await settings();
    if (version !== cfg.version || cfg.engine !== data.engine || cfg.engine === "local")
      throw new UserError("设置已更新，请还原后重新翻译");
    if (cfg.engine === "apple") return appleTranslate(texts);
    const config = cfg.profiles[cfg.engine];
    await checkPermission(config);
    const tabId = sender.tab.id;
    const controller = new AbortController();
    requests.set(tabId, controller);
    try { return await translate(config, texts, controller.signal); }
    finally { if (requests.get(tabId) === controller) requests.delete(tabId); }
  }
  if (sender.url !== popupURL) throw new UserError("仅扩展面板可以管理设置");
  if (data.type === "status" || data.type === "toggle") return control(data.tabId, data.type);
  const cfg = await settings();
  if (data.type === "settings") {
    const profiles = {};
    for (const [kind, p] of Object.entries(cfg.profiles)) profiles[kind] = { url: p.url, model: p.model };
    return { active: cfg.engine, profiles };
  }
  const kind = data.kind;
  if (kind === "local" || kind === "apple") {
    if (kind === "apple") {
      const [sample] = await appleTranslate(["Good morning."]);
      if (data.type === "probe") return sample;
    }
    if (data.type !== "save") throw new UserError("未知操作");
    cfg.engine = kind;
  } else if (!Object.hasOwn(defaults, kind)) throw new UserError("未知引擎");
  else if (data.type === "remove") {
    delete cfg.profiles[kind];
    if (cfg.engine === kind) cfg.engine = "local";
  } else {
    const config = profile(data, cfg.profiles[kind]);
    await checkPermission(config);
    if (data.type === "probe") return (await translate(config, ["Good morning."]))[0];
    if (data.type !== "save") throw new UserError("未知操作");
    cfg.profiles[kind] = config;
    cfg.engine = kind;
  }
  cfg.version = crypto.randomUUID();
  await chrome.storage.local.set(cfg);
  for (const c of requests.values()) c.abort();
  for (const c of selections.values()) c.abort();
  return true;
}

chrome.runtime.onMessage.addListener((data, sender, reply) => {
  handle(data, sender).then(value => reply({ value }), err => reply({ error: message(err) }));
  return true;
});
chrome.commands.onCommand.addListener(async (name, tab) => {
  if (name !== "toggle" || !tab?.id) return;
  try { await control(tab.id, "toggle"); }
  catch {
    await chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: "#b64e33" });
    await chrome.action.setBadgeText({ tabId: tab.id, text: "!" });
  }
});
chrome.tabs.onRemoved.addListener(id => {
  requests.get(id)?.abort();
  selections.get(id)?.abort();
});
