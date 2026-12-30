(() => {
  if (globalThis.qingyiSelectionInstalled) return;
  globalThis.qingyiSelectionInstalled = true;
  let dismiss;
  const labels = { local: "Chrome 本地", apple: "Apple 本地", deepseek: "DeepSeek", custom: "自定义接口" };

  function openPanel(port) {
    dismiss?.();
    const control = new AbortController();
    const { signal } = control;
    const selection = window.getSelection();
    const range = selection?.rangeCount && !selection.isCollapsed ? selection.getRangeAt(0).cloneRange() : null;
    const field = document.activeElement?.matches("input,textarea") ? document.activeElement : null;
    const host = document.createElement("div");
    host.setAttribute("data-qingyi-output", "");
    host.setAttribute("data-qingyi-selection", "");
    host.style.cssText = "all:initial!important;position:fixed!important;z-index:2147483647!important;display:block!important;width:min(354px,calc(100vw - 24px))!important;left:12px;top:12px";
    const shadow = host.attachShadow({ mode: "closed" });
    function element(tag, text, parent = shadow) {
      const node = document.createElement(tag);
      node.textContent = text;
      parent.append(node);
      return node;
    }
    element("style", `
      *{box-sizing:border-box}
      section{color-scheme:light dark;display:flex;flex-direction:column;max-height:min(420px,calc(100vh - 26px));border-radius:14px;border:1px solid #d5e3df;background:white;color:#18332d;box-shadow:0 9px 32px #102d2530,0 2px 5px #1529230c;font:14px/1.65 system-ui,"PingFang SC","Microsoft YaHei",sans-serif;overflow:hidden;user-select:text;direction:ltr;text-align:left}
      header{display:flex;align-items:center;gap:8px;padding:10px 12px 8px 16px;border-bottom:1px solid #e6efeb;color:#106758;flex:none}
      strong{font-size:15px}small{font-size:12px;color:#647972;margin-right:auto}
      main{padding:12px 16px 16px;overflow:auto;overscroll-behavior:contain;overflow-wrap:anywhere;white-space:pre-wrap}
      p{font-size:13px;line-height:1.5;color:#667773;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin:0 0 8px}
      div{font-size:16px}div.error{color:#b54421;font-size:14px}
      button{background:none;border:0;color:inherit;font:inherit;font-size:13px;cursor:pointer;border-radius:7px;padding:3px 8px;line-height:22px}
      button:hover,button:focus-visible{background:#16886b16}
      button.close{font-size:22px;padding:3px 6px}
      button.start{background:#106758;color:white;padding:6px 12px;margin-top:10px}
      [hidden]{display:none}
      @media(prefers-color-scheme:dark){section{background:#1e2b28;color:#f3f7f6;border-color:#3f534c}header{color:#8ce1c5;border-color:#354b43}small,p{color:#adbfba}div.error{color:#ffad93}}
    `);
    const panel = element("section", "");
    panel.setAttribute("role","dialog");
    panel.setAttribute("aria-label","轻译选区翻译");
    const header = element("header","",panel);
    element("strong","轻译",header);
    const engine = element("small","",header);
    const copy = element("button","复制译文",header);
    copy.hidden = true;
    const close = element("button","×",header);
    close.className = "close";
    close.setAttribute("aria-label","关闭翻译");
    const body = element("main","",panel);
    const source = element("p","",body);
    const output = element("div","正在翻译…",body);
    output.setAttribute("role","status");
    output.lang = "zh-CN";
    const enable = element("button","启用 Chrome 英中翻译",body);
    enable.className = "start";
    enable.hidden = true;
    document.documentElement.append(host);

    function position() {
      const rect = field?.getBoundingClientRect() || range?.getBoundingClientRect();
      const { width, height } = host.getBoundingClientRect();
      const anchor = rect?.height && rect.bottom >= 0 && rect.top <= innerHeight ? rect : null;
      const left = anchor ? anchor.left : (innerWidth - width) / 2;
      let top = anchor ? anchor.bottom + 10 : (innerHeight - height) / 2;
      if (anchor && top + height > innerHeight - 12 && anchor.top > innerHeight - anchor.bottom)
        top = anchor.top - height - 10;
      host.style.setProperty("left", Math.max(12, Math.min(left, innerWidth - width - 12)) + "px", "important");
      host.style.setProperty("top", Math.max(12, Math.min(top, innerHeight - height - 12)) + "px", "important");
    }
    const resize = new ResizeObserver(position);
    resize.observe(host);
    function hide() {
      if (signal.aborted) return;
      control.abort();
      resize.disconnect();
      host.remove();
      port.disconnect();
      dismiss = null;
    }
    dismiss = hide;
    close.onclick = hide;
    document.addEventListener("pointerdown", e => { if (!e.composedPath().includes(host)) hide(); }, {capture:true,signal});
    document.addEventListener("keydown", e => { if (e.key === "Escape") hide(); }, {capture:true,signal});
    window.addEventListener("resize", position, {signal});
    window.addEventListener("scroll", position, {capture:true,passive:true,signal});
    window.addEventListener("pagehide", hide, {once:true,signal});
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(output.textContent); copy.textContent = "已复制"; }
      catch { copy.textContent = "请选中复制"; }
      setTimeout(() => copy.textContent = "复制译文", 1600);
    };
    position();
    let done = false, local = false;
    function finish(value, error = false) {
      if (signal.aborted || done) return;
      done = true;
      output.textContent = value;
      output.classList.toggle("error", error);
      copy.hidden = error;
      enable.hidden = true;
    }
    function activate(signal, report, create) {
      return new Promise((resolve, reject) => {
        signal.throwIfAborted();
        report("此网站首次使用需要启用语言包");
        enable.hidden = false;
        signal.addEventListener("abort", () => reject(signal.reason), {once:true});
        enable.onclick = e => {
          if (!e.isTrusted) return;
          enable.hidden = true;
          resolve(create());
        };
      });
    }
    port.onDisconnect.addListener(() => {
      if (!local && !done) finish("翻译已中断，请重新选择文本", true);
    });
    port.onMessage.addListener(async msg => {
      if (msg.type === "error") return finish(msg.error, true);
      if (msg.type === "result") return finish(msg.value);
      if (msg.type !== "open") return;
      engine.textContent = labels[msg.engine];
      source.textContent = msg.text;
      local = msg.engine === "local";
      if (!local) return;
      const job = new AbortController();
      signal.addEventListener("abort", () => job.abort(), {once:true});
      try {
        const translate = await globalThis.openQingyiTranslator(job.signal, text => {
          output.textContent = text || "正在翻译…";
        }, activate);
        finish((await translate(msg.chunks)).join(""));
      } catch (e) { finish(e.message, true); }
      finally { job.abort(); }
    });
  }
  chrome.runtime.onConnect.addListener(port => {
    if (port.name === "qingyi-selection" && port.sender?.id === chrome.runtime.id) openPanel(port);
  });
})();
