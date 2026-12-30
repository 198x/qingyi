// Runs in the extension's isolated world. Never pass text to the page's JS.
(() => {
  const pair = { sourceLanguage: "en", targetLanguage: "zh" };

  function promptDownload(signal, report, create) {
    return new Promise((resolve, reject) => {
      signal.throwIfAborted();
      const host = document.createElement("div");
      host.setAttribute("data-qingyi-output", "");
      host.style.cssText = "all:initial;position:fixed!important;bottom:24px!important;left:50%!important;transform:translateX(-50%)!important;z-index:2147483647!important";
      const shadow = host.attachShadow({ mode: "closed" });
      const button = document.createElement("button");
      button.textContent = "轻译 · 启用 Chrome 英中翻译";
      button.style.cssText = "font:600 14px/1.6 system-ui;padding:12px 20px;border:0;border-radius:12px;background:#106758;color:#fff;box-shadow:0 4px 20px #0003;cursor:pointer;white-space:nowrap";
      shadow.append(button);
      document.documentElement.append(host);
      report("请点击网页底部的「启用 Chrome 英中翻译」");
      const cancel = () => { host.remove(); reject(signal.reason); };
      signal.addEventListener("abort", cancel, { once: true });
      button.addEventListener("click", e => {
        if (!e.isTrusted) return;
        signal.removeEventListener("abort", cancel);
        host.remove();
        resolve(create());
      });
    });
  }

  globalThis.openQingyiTranslator = async (signal, report, activate = promptDownload) => {
    const api = globalThis.Translator;
    if (!api?.availability || !api.create)
      throw new Error("此页不支持本地翻译，请在 Chrome 138+ 打开 HTTPS 网页");
    let state;
    try { state = await api.availability(pair); } catch { state = "unavailable"; }
    if (state === "unavailable")
      throw new Error("此设备或网站无法使用 Chrome 英中翻译，请手动切换引擎");
    const create = async () => {
      signal.throwIfAborted();
      report(state === "available" ? "正在启动本地翻译…" : "Chrome 正在准备英中语言包…");
      const timeout = AbortSignal.timeout(180000);
      try {
        return await api.create({
          ...pair, signal: AbortSignal.any([signal, timeout]),
          monitor(m) {
            m.addEventListener("downloadprogress", e => {
              if (Number.isFinite(e.loaded)) report("正在准备英中语言包 · " + Math.round(e.loaded * 100) + "%");
            });
          }
        });
      } catch (e) {
        if (e.name === "NotAllowedError") throw e;
        throw new Error(timeout.aborted ? "语言包准备超时，请检查网络后重试" : "Chrome 语言包未就绪，请检查网络、磁盘空间或浏览器策略");
      }
    };
    let translator;
    try {
      translator = await create();
    } catch (e) {
      if (e.name !== "NotAllowedError") throw e;
      try { translator = await activate(signal, report, create); }
      catch (retry) {
        if (retry.name === "NotAllowedError") throw new Error("此页面不允许启动 Chrome 翻译，请换一个 HTTPS 页面");
        throw retry;
      }
    }
    if (signal.aborted) { translator.destroy(); signal.throwIfAborted(); }
    signal.addEventListener("abort", () => translator.destroy(), { once: true });
    report("");
    return async texts => {
      const values = [];
      for (const text of texts) {
        signal.throwIfAborted();
        try {
          const value = await translator.translate(text, { signal });
          if (!value?.trim()) throw new Error();
          values.push(value.trim());
        } catch {
          throw new Error("Chrome 本地翻译中断，请还原后重试");
        }
      }
      return values;
    };
  };
})();
