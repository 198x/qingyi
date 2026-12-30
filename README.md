# 轻译 · Qingyi

在英文网页上逐段显示简体中文译文，也可以选中一句，右键查看翻译。默认使用 Chrome 本地翻译，无需 API Key。支持 Windows 和 macOS。

**[下载轻译 v1.2.0](https://github.com/198x/qingyi/releases/download/v1.2.0/qingyi-lite-1.2.0-win-mac.zip)** · [版本记录](https://github.com/198x/qingyi/releases) · [反馈问题](https://github.com/198x/qingyi/issues)

轻译是独立的 Manifest V3 扩展，基于 [简约翻译 v2.2.10](https://github.com/fishjar/kiss-translator/tree/v2.2.10) 的页面扫描、断句和 OpenAI 协议代码精简开发。无运行时第三方依赖，无需打包或自建中转服务。

## 加载与使用

1. 解压并保留文件夹。在桌面 Chrome 打开 `chrome://extensions`，开启开发者模式。
2. 选择「加载未打包的扩展程序」或「加载已解压的扩展程序」，选中直接包含 manifest.json 的 **extension** 文件夹。
3. 打开英文 HTTPS 网页，点击工具栏的「轻译」，默认使用 Chrome 本地翻译，无需 API Key。点击「翻译当前页」。网页底部若出现「启用 Chrome 英中翻译」，请点击一次并等待语言包下载。首次访问不同网站时，Chrome 可能要求重新点击。
4. 点击「还原原文」或用 Windows 的 Alt+Q、Mac 的 Option+Q 切换。快捷键冲突时可在扩展快捷键设置中修改。

升级时请保留原扩展目录和扩展 ID，替换文件后在扩展管理页重新加载，刷新之前翻译的标签页。旧版账户配置仍在。从 1.0 升级时默认选 Chrome，从 1.1 升级时沿用已选引擎。

## 右键翻译选中文本

在普通网页上用鼠标选中英文，右键点击选区，选择「轻译 · 翻译选中文本」。Mac 也可以按住 Control 点击。浮窗显示原文摘要和简体中文译文，可复制译文，按 Esc、点击 × 或点击浮窗外即可关闭。右键操作不切换整页翻译。

右键菜单沿用已保存的引擎。Chrome 本地模式首次在新网站使用时，按浮窗提示启用语言包。云端模式只把 Chrome 提供的选区分段送往所选服务，不附带相邻段落。请勿选择敏感信息。单次最多 10 万字符，浏览器可能限制选区长度。浏览器内部页、扩展商店和无权访问的跨域框架不支持浮窗。

「测试连接」发送一句固定的英文测试文本，可能产生 API 费用。测试成功后仍需保存配置。翻译开启期间修改设置，请先还原再重新翻译。

## 引擎

- Chrome 默认使用 [Translator API](https://developer.chrome.com/docs/ai/translator-api) 的 en → zh，在 Chrome 138 及以上桌面浏览器中逐段翻译。网站权限策略、网络、磁盘或设备限制可能导致模型无法使用。不会自动降级到云端。
- Apple 仅在 Mac 上显示，需要 macOS 26+、已安装的英语和简体中文语言包，以及可选的 [macOS 本机组件](macOS/README.md)。仅选择 Apple 时才请求原生消息权限。该组件尚未在 Mac 真机验证，普通 Chrome 翻译无须安装此组件。

- DeepSeek 默认使用 `https://api.deepseek.com/chat/completions`、`deepseek-flash` 和关闭思考模式，可改模型名。
- 自定义接口使用 OpenAI Chat Completions 格式和 Bearer Key，填写基础地址（例如 `https://api.example.com/v1`）或以 `/chat/completions` 结尾的完整地址。模型需能按提示返回含 id 与 text 的 JSON 数组。首次连接时浏览器会请求该域名的访问权限。
- 各保存一套 DeepSeek 和自定义配置。已保存的 Key 不会回填到界面。更换自定义地址后须重新输入 Key。清除配置可移除本地记录，网站访问权限可在浏览器扩展管理中撤销。

## 数据与范围

本地模式不读取 Key 用于翻译，不向云端接口发送页面正文。语言包首次下载需联网。选择 DeepSeek 或自定义引擎时，Key 存在本机浏览器扩展的 storage.local 中，限制为扩展可信上下文读取，未额外加密。仅向选中的接口发送认证信息和待译文本。远程接口要求 HTTPS，本机 localhost 和 127.0.0.1 也可使用 HTTP。扩展不使用云同步、遥测或远程脚本。

只在手动触发后扫描当前标签页的主文档。按可见区域及其附近 180 像素分批发送，每次最多 8 段、4800 个字符，长段自动切分。单次开启累计最多 10 万字符或 800 个不同文本块。译文缓存仅保留在当前页面会话内，关闭翻译或刷新即释放。还原会停止后续请求，已发送的请求仍可能计费。

按拉丁字母与汉字占比筛选英文，可能纳入其他拉丁字母语言。跳过代码块、表单、可编辑内容等，不能保证自动识别所有隐私文本，请避免在敏感页面启用。暂不处理 iframe、Shadow DOM 内部、图片、PDF、浏览器内置页或扩展商店。复杂站点可能受自身布局影响。

## 开发和测试

直接编辑 extension 下的源码，回到扩展管理页重新加载，并刷新被测网页。上游来源及变更见 [NOTICE](extension/NOTICE.md)，按 [GPL v3](extension/LICENSE) 分发。

使用 Node.js 22 以上版本。单元测试只需运行 `npm test`。浏览器测试需要安装测试依赖。

```sh
npm install
npx playwright install chromium --no-shell
node tests/browser.mjs --release
npm run test:browser
```

第一组浏览器测试使用原始扩展。第二组使用 .work 下的独立副本，仅在测试副本中预授权回环测试主机并暴露选区菜单的测试入口。两组都通过扩展的弹窗页面操作，使用拦截的英文样例页面，注入测试用的 Translator 并模拟 macOS 平台标识。DeepSeek 请求由本地模拟响应处理，避免使用真实凭据。

另可在 [IANA 示例域名说明页](https://www.iana.org/help/example-domains) 手动验证本地模型，检查首段仍有 example.com 和 example.org，切换后可以完整还原。Apple 真机验证需在 Mac 上安装组件并运行「测试 Apple 翻译」。

## 官网源码

`website/` 是面向 `qingyi.8600.cn` 的静态站点。将此目录的内容放到站点根目录，保留 `assets/` 和 `downloads/` 的相对位置即可。无需 Node.js 或数据库。页面中的双语和划词示例使用固定文案，不向任何翻译引擎发起请求。湖畔插画为本项目使用 AI 生成的演示素材。
