(() => {
  if (globalThis.qingyiInstalled) return;
  globalThis.qingyiInstalled = true;
  const { visitTranslationTargets, getNodeLayout, getRenderedVisibleText, readNextPlainTextChunk } = globalThis.kissTargets;
  const marker = "data-qingyi-output";
  const exclusions = [
    "[" + marker + "]", "script", "style", "noscript", "template", "iframe", "svg", "canvas", "math",
    "pre", "kbd", "samp", "form", "button", "input", "textarea", "select", "[role=textbox]",
    "[contenteditable]:not([contenteditable=false])", "[hidden]", "[aria-hidden=true]", "[translate=no]", ".notranslate"
  ].join(",");
  const skip = exclusions + ",code";
  const block = node => getNodeLayout(node) === "block";
  const hasText = node => Array.from(node.childNodes).some(n => n.nodeType === Node.TEXT_NODE && n.data.trim());
  const status = () => session ? { active: true, count: session.count, error: session.error,
    engine: session.engine, progress: session.progress, pending: session.busy } : { active: false };
  let session;

  function source(node) {
    if (!node.isConnected || node.closest(skip) || node.isContentEditable ||
        !node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return "";
    const device = session?.engine === "local" || session?.engine === "apple";
    const raw = getRenderedVisibleText(node, el => {
      if (el === node) return false;
      if (el.matches(exclusions) || block(el)) return true;
      // Some documentation marks domain names as code. Keep these short
      // inline identifiers on-device only. Never opt code into cloud requests.
      if (el.matches("code") && !(device && /^[\w.-]{1,253}$/.test(el.textContent.trim()))) return true;
      const style = getComputedStyle(el);
      return style.visibility === "hidden" || style.opacity === "0";
    });
    const text = raw.replace(/\s+/g, " ").trim();
    const latin = text.match(/[A-Za-z]/g)?.length || 0;
    return latin >= 2 && latin > (text.match(/\p{Script=Han}/gu)?.length || 0) * 2 &&
      !/^(https?:\/\/|www\.)\S+$/i.test(text) ? text : "";
  }

  function notice(s, text, persistent = false) {
    s.notice?.remove();
    if (!text) return;
    const el = document.createElement("div");
    el.setAttribute(marker, "");
    el.setAttribute("role", "status");
    el.style.cssText = "position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:2147483647;padding:12px 20px;background:#143c36;color:white;font:14px/1.6 system-ui;border-radius:12px;box-shadow:0 6px 28px #0002;pointer-events:none";
    el.textContent = "轻译 · " + text;
    document.documentElement.append(el);
    s.notice = el;
    if (!persistent) setTimeout(() => el.remove(), 5500);
  }

  function render(s, item) {
    if (s !== session || s.items.get(item.node) !== item || source(item.node) !== item.text) return;
    const span = document.createElement("span");
    span.setAttribute(marker, "");
    span.lang = "zh-CN";
    span.dir = "auto";
    span.style.cssText = "display:block!important;margin:.36em 0 .56em;line-height:1.68;font-size:.96em;font-weight:400;letter-spacing:normal;white-space:pre-wrap;overflow-wrap:anywhere;color:inherit;opacity:.85;border-inline-start:2px solid #36ab96;padding-inline-start:.7em;text-align:start";
    span.textContent = item.parts.map(key => s.cache.get(key)).join("");
    item.node.append(span);
    item.output = span;
    s.count++;
  }

  function schedule(s) {
    if (s.busy || s.timer || s.error) return;
    s.timer = setTimeout(() => { s.timer = null; pump(s); }, 100);
  }

  function enqueue(s, node) {
    const text = source(node);
    const prev = s.items.get(node);
    if (prev && prev.text === text && (!prev.output || prev.output.parentNode === node)) return;
    if (prev) {
      prev.output?.remove();
      if (prev.output) s.count--;
      s.items.delete(node);
    }
    if (!text) return;
    const item = { node, text, parts: [] };
    s.items.set(node, item);
    for (let offset = 0; offset < text.length;) {
      const chunk = readNextPlainTextChunk(text, offset, 2800);
      offset = chunk.nextOffset;
      item.parts.push(chunk.value);
    }
    s.queue.add(item);
    schedule(s);
  }

  async function pump(s) {
    if (s !== session || s.busy || s.error) return;
    const batch = new Set();
    let chars = 0;
    for (const item of s.queue) {
      if (!item.node.isConnected || s.items.get(item.node) !== item) { s.queue.delete(item); continue; }
      if (item.parts.every(t => s.cache.has(t))) {
        s.queue.delete(item);
        render(s, item);
        continue;
      }
      if (!s.visible.has(item.node)) continue;
      // A framework may have replaced the text or turned the block into an
      // editor since it entered the queue. Never send a stale snapshot.
      if (source(item.node) !== item.text) {
        s.queue.delete(item);
        enqueue(s, item.node);
        continue;
      }
      for (const t of item.parts) {
        if (s.cache.has(t) || batch.has(t)) continue;
        if (chars + t.length > 4800 || batch.size === 8) break;
        batch.add(t);
        chars += t.length;
      }
      if (batch.size === 8 || chars > 4400) break;
    }
    if (!batch.size) return;
    s.busy = true;
    try {
      s.sent += chars;
      if (s.sent > 100000 || s.cache.size + batch.size > 800)
        throw new Error("达到本次翻译上限，已暂停");
      const texts = [...batch];
      let values;
      if (s.engine === "local") {
        s.translate ??= await globalThis.openQingyiTranslator(s.controller.signal, text => {
          if (session !== s) return;
          s.progress = text;
          notice(s, text.startsWith("请点击") ? "" : text, true);
        });
        values = await s.translate(texts);
      } else {
        const reply = await chrome.runtime.sendMessage({ type: "translate", engine: s.engine, texts, version: s.version })
          .catch(() => ({ error: "扩展已更新，请刷新页面" }));
        if (reply.error) throw new Error(reply.error);
        values = reply.value;
      }
      if (session !== s) return;
      texts.forEach((t, i) => s.cache.set(t, values[i]));
      s.busy = false;
      schedule(s);
    } catch (e) {
      if (session !== s) return;
      s.error = e.message;
      s.busy = false;
      s.controller.abort();
      s.observer.disconnect();
      s.changes.disconnect();
      notice(s, s.error);
    }
  }

  function scan(s, root) {
    if (!root.isConnected || root.closest(skip)) return;
    visitTranslationTargets(root, {
      autoScan: "true", ignoreSelector: skip, hasText, isBlock: block, wrapperClass: "qingyi-skip"
    }, node => {
      if (!(node instanceof HTMLElement) || node.matches(skip)) return;
      if (s.visible.has(node)) enqueue(s, node);
      else s.observer.observe(node);
    });
  }

  function start(version, engine) {
    const s = session = { version, engine, controller: new AbortController(), count: 0, sent: 0, items: new Map(), visible: new WeakSet(),
      queue: new Set(), cache: new Map(), roots: new Set(), busy: false };
    s.observer = new IntersectionObserver(entries => {
      if (s !== session || s.error) return;
      for (const { target, isIntersecting } of entries) {
        if (isIntersecting) {
          s.visible.add(target);
          enqueue(s, target);
          schedule(s);
        } else s.visible.delete(target);
      }
    }, { rootMargin: "180px 0px" });
    s.changes = new MutationObserver(records => {
      for (const r of records) {
        const target = r.target.nodeType === 1 ? r.target : r.target.parentElement;
        if (!target || target.closest(skip)) continue;
        const changed = [...r.addedNodes, ...r.removedNodes];
        if (changed.length && changed.every(n => n.hasAttribute?.(marker))) continue;
        let root = target;
        while (root.parentElement && !block(root) && !s.items.has(root)) root = root.parentElement;
        s.roots.add(root);
      }
      if (!s.roots.size || s.scanTimer) return;
      s.scanTimer = setTimeout(() => {
        s.scanTimer = null;
        if (s !== session || s.error) return;
        for (const [node, item] of s.items) {
          if (!node.isConnected) {
            if (item.output) s.count--;
            item.output?.remove();
            s.items.delete(node);
            s.queue.delete(item);
            s.observer.unobserve(node);
            s.visible.delete(node);
          }
        }
        for (const root of s.roots) scan(s, root);
        s.roots.clear();
      }, 300);
    });
    s.changes.observe(document.body, { childList: true, subtree: true, characterData: true,
      attributes: true, attributeFilter: ["hidden", "aria-hidden", "contenteditable", "translate"] });
    scan(s, document.body);
    setTimeout(() => {
      if (session === s && !s.count && !s.busy && !s.error) notice(s, "当前区域未发现英文，滚动后会继续查找");
    }, 1500);
  }

  function stop() {
    const s = session;
    session = null;
    s.controller.abort();
    s.observer.disconnect();
    s.changes.disconnect();
    clearTimeout(s.timer);
    clearTimeout(s.scanTimer);
    s.notice?.remove();
    for (const item of s.items.values()) item.output?.remove();
  }
  chrome.runtime.onMessage.addListener(({type, version, engine}, sender, reply) => {
    if (sender.id !== chrome.runtime.id || !["status", "start", "stop"].includes(type)) return;
    if (type === "stop" && session) stop();
    if (type === "start" && !session) start(version, engine);
    reply(status());
  });
})();
