# 轻译 · 开源说明

本项目是基于 [KISS Translator v2.2.10](https://github.com/fishjar/kiss-translator/tree/v2.2.10) 的独立精简衍生版，非上游官方发行版。原作者 Gabe 及 KISS Translator 贡献者。遵循 GNU GPL v3，许可全文见 LICENSE。

2026-12-20 修改记录

- kiss/targets.js 取自上游 src/libs/translationTargets.js 和 src/libs/plainTextChunk.js。保留布局扫描、可见文本规范化与长文本断句，去掉编辑器、备份和富文本专用函数，封装为隔离环境脚本。
- kiss/chat.js 取自上游 src/providers/sdk/openai.js。保留请求构建与非流式响应解析，简化错误类型，去掉流式处理。
- DeepSeek 默认参数参考上游 src/builtin-plugins/presets.js。重新实现轻量界面、授权、请求调度及双语渲染。扩展目录即为可直接运行的未压缩源代码。
