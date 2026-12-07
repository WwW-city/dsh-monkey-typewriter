# Changelog

## 1.0.0 — 2026-12-07

首个版本。

- 工具 `monkey_typewriter`：生成指定长度或长度区间的随机字符。
- 字符类型：`random` 可见 ASCII、`chinese` 常用汉字、`english` 小写字母 + 空格；配置 `customCharsets` 可加自定义类型，`chars` 参数可临时指定字符池。
- 自定义字库：`lexicon` / `lexicon_id` + `lexicon_mode`（`only` 只用字库字符 / `must` 结果必须包含）。
- 猴子智商：`monkey` 纯随机、`scholar` 每步 5 选 1 看前 1 字、`doctor` 每步 10 选 1 看前 2 字。
- `seed` 可复现同一结果。
- 内置中文词频（jieba，MIT）与英文字母 bigram / trigram 数据。
- 配置 schema（schemastery，多路径解析宿主依赖）。
