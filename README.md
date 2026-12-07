# 猴子打字机 · dsh-monkey-typewriter

> 一只坐在打字机前的猴子。你能管三件事：它敲**多长**、敲**哪些字**、以及它到底**有多聪明**。

一个 [DeepSeek Harness](https://github.com/deepseek-ai) 插件，注册工具 `monkey_typewriter`，用来生成可控制的随机字符。

```
猴子猴子  → 纯随机，闭着眼乱敲
学者猴子  → 每步随机摸 5 个字符，挑最像接在前一个字后面的
博士猴子  → 每步随机摸 10 个字符，按前两个字一起挑
```

## 特性

- **长度可控**：精确字符数，或随机长度区间。
- **字符类型**：`random`（可见 ASCII）、`chinese`（常用汉字）、`english`（小写字母 + 空格）；配置里可以加自定义类型，也可以临时指定字符池。
- **自定义字库**：只使用字库里的字符，或者要求生成结果必须包含字库内容。
- **猴子智商**：三档，从纯随机到带 bigram / trigram 偏向的「有样学样」。
- **可复现**：传同一个 `seed`，得到同一串字符。

## 安装

这是一个 DSH bundle，本身没有第三方运行时依赖，语言模型数据随包提供。

```bash
git clone https://github.com/WwW-city/dsh-monkey-typewriter.git
```

然后在 DSH 的插件管理器里安装这个目录（`install_bundle` 的 target 填目录绝对路径）。安装后 `monkey_typewriter` 工具即可用；如果工具列表没刷新，重启 DSH。

## 用法

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `length` | 整数 | 生成多少个字符。默认 20，上限默认 1000（可配置）。与 `length_range` 二选一。 |
| `length_range` | `[最小, 最大]` | 随机长度区间；给了它就不看 `length`。 |
| `charset` | 字符串 | `random` / `chinese` / `english`，或配置里自定义的类型 id。 |
| `chars` | 字符串 | 直接指定字符池，例如 `"猴猫狗"`，覆盖 `charset`。 |
| `lexicon` | 字符串数组 | 自定义字库词条，例如 `["糖", "蜜"]`。 |
| `lexicon_id` | 字符串 | 使用配置里命名的字库（与 `lexicon` 二选一）。 |
| `lexicon_mode` | 字符串 | `only` 只用字库字符；`must` 结果必须包含字库内容（默认）；`off` 不用。 |
| `iq` | 字符串 | `monkey` / `scholar` / `doctor`，也认「猴子猴子」「学者猴子」「博士猴子」。 |
| `seed` | 整数 | 随机种子；不传则随机，返回里会给出本次种子。 |

调用示例：

- 用猴子打字机生成 50 个中文字，学者猴子
- 生成 30 个字符，必须包含「糖」和「蜜」
- 只用「猴猫狗」三个字生成 20 个字，博士猴子
- 生成 40 个纯随机字符，seed 42

### 三档智商，同 seed 对比（中文 24 字）

```
猴子猴子  着改栉榆娥拓屯损峨诫梅乎咙痴罪披井烹荒瘸乘犵侧配
学者猴子  着损乎井配林胺知如哨验比畔案宦学诀惑得高隔座岁攒
博士猴子  着乎林知如比案学惑得座岁杂地京舍革井宜精界棉印双
```

它不是语言模型，就是每步随机抽 5 个或 10 个候选再挑，所以输出落在「半通不通」的区间，偶尔成词、偶尔莫名其妙——机制本来的样子。

## 配置

所有可调项都在 profile 的 `cordis.patch.yml` 里这一段下面：

```yaml
- id: dsh-monkey-typewriter
  config:
    defaultLength: 20
    maxLength: 1000
    defaultIq: monkey          # monkey / scholar / doctor
    defaultCharset: random     # random / chinese / english 或自定义 id
    chinesePoolSize: 5000      # 「仅中文」从常用字里取前多少个字
    englishChars: "abcdefghijklmnopqrstuvwxyz "
    customCharsets:
      - id: kana
        label: 日文假名
        chars: "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん"
      - id: emoji
        label: 表情符号
        chars: "😀😁😂🤣😊😍🤔😎🥳😭"
    lexicons:
      - id: sweet
        words: ["糖", "蜜", "果"]
```

配置里加的类型会直接出现在工具的 `charset` 枚举里；命名字库用 `lexicon_id: sweet` 引用。

## 「合适」是怎么算的

- **中文**：内置字频表 + 常用双字词 / 三字词表（来自 [jieba](https://github.com/fxsjy/jieba) 词频，MIT）。学者猴子算 P(候选字 | 前一个字)，博士猴子算 P(候选字 | 前两个字)，没有对应词频时平滑回退到字频。
- **英文**：内置字母 bigram / trigram 频率（从公开 npm 包的英文文本统计）。空格也算字符，所以学者 / 博士猴子会自己断词。
- **纯随机 / 自定义字符池**：没有语言模型，用「字符类别转移」先验（字母接字母、数字接数字、空格接字母……）加重复惩罚，让高智商猴子敲出来的东西不至于是一团乱码。

## 数据文件与重建

`data/zh.json`、`data/en.json` 是生成出来的，不手改。重新生成：

```bash
node tools/build-data.mjs
```

需要项目根目录下的 `jieba-dict.txt`（jieba 词频表，仓库里没有，去 [jieba 仓库](https://github.com/fxsjy/jieba/blob/master/jieba/dict.txt) 下载）。

## 已知行为

- `must` 模式是**覆盖式插入**：先按正常规则生成整串，再把字库词条写到随机位置、覆盖等长字符，总长度不变。
- `only` 模式把字库词条拆成字符当池子，所以 `["糖", "蜜"]` 等价于从「糖蜜」两个字里抽。
- 字库词条比生成长度还长时会报错。
- 长度按 Unicode 码点算。
- `random` + `monkey` 才是真正的全 ASCII 随机；纯随机类型下高智商靠类别先验生效。

## License

[MIT](LICENSE)
