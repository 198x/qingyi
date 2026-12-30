# 可选的 Apple 翻译组件

Windows 不需要此目录。Mac 上使用默认的 Chrome 翻译也不需要。只有手动选择 Apple 才需要安装。

1. 使用 macOS 26+、带 macOS 26 SDK 的 Xcode 26 或命令行工具。在 Mac 系统设置中搜索「翻译语言」，下载英语和简体中文。
2. 在 Chrome 的扩展程序页加载解压后的 extension 目录。打开轻译，切换到 Apple，复制本机扩展 ID。
3. 在终端进入解压后的 macOS 目录，运行 `bash install.sh 你的扩展ID`，将最后一个参数替换成 32 位 ID。脚本为当前 Mac 架构编译，不需要管理员权限。完成后应看到 Good morning. 的中文翻译。
4. 在轻译中选择 Apple，点「测试 Apple 翻译」并按 Chrome 提示授权本机通信。测试通过后点「设为默认引擎」或直接翻译。

插件只通过 Chrome Native Messaging 将当前批次文本交给本机组件，未使用本地网络端口。组件调用 Apple TranslationSession，不传入 API Key。仅允许注册时指定的扩展 ID。若改动扩展目录导致 ID 变化，需重新注册。组件仅为当前用户的 Google Chrome 注册。

卸载时先在轻译选择 Chrome 并设为默认。再从 Finder 的「前往文件夹」定位并移除以下两个文件。

- `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/org.qingyi.translate.json`
- `~/Library/Application Support/Qingyi/TranslateHost`

参考 [Apple TranslationSession](https://developer.apple.com/documentation/translation/translationsession) 和 [Chrome Native Messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)。
