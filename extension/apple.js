import { UserError } from "./engine.js";

export async function checkApple() {
  if ((await chrome.runtime.getPlatformInfo()).os !== "mac")
    throw new UserError("Apple 翻译仅适用于 Mac，请改用 Chrome 本地翻译");
  if (!await chrome.permissions.contains({ permissions: ["nativeMessaging"] }))
    throw new UserError("请在轻译面板启用 Apple 本地组件");
}

export async function appleTranslate(texts) {
  await checkApple();
  let result;
  try {
    result = await chrome.runtime.sendNativeMessage("org.qingyi.translate", { texts });
  } catch {
    throw new UserError("未连接到 Apple 翻译组件，请按 Mac 安装说明检查扩展 ID");
  }
  if (result?.error === "languages")
    throw new UserError("请先在 Mac 的系统设置中下载英语和简体中文翻译语言包");
  if (!Array.isArray(result?.values) || result.values.length !== texts.length ||
      result.values.some(v => typeof v !== "string" || !v.trim()))
    throw new UserError("Apple 本地翻译失败，请检查系统语言包");
  return result.values;
}
