/**
 * dsh-monkey-typewriter —— 猴子打字机
 *
 * 一个纯计算的 Host 工具插件：生成指定长度的随机字符。
 *   · 长度可控（精确长度或区间）
 *   · 字符类型：random / chinese / english，以及配置里自定义的类型
 *   · 自定义字库：only（只用字库字符）或 must（结果必须包含字库内容）
 *   · 猴子智商：monkey 纯随机；scholar 每步抽 5 个、按前 1 字挑；doctor 每步抽 10 个、按前 2 字挑
 *
 * 语言模型数据在 data/zh.json、data/en.json，由 tools/build-data.mjs 生成。
 * 数据缺失时自动退化为「字符类别启发式」，插件仍然可用。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

export const name = 'dsh-monkey-typewriter';
export const inject = ['tools'];

const VERSION = '1.0.0';

/**
 * 找到宿主提供的 @deepseek-ai/schemastery。
 * 坑：这个插件是以 junction 装进 profile 的，Node 解析模块时用的是真实路径（工作区里的项目目录），
 * 从那里往上找不到 profile 的 node_modules。所以按「宿主可能提供该包的位置」逐个试。
 */
function resolveSchemastery() {
  const bases = [];
  const add = (p) => { if (p) bases.push(p); };
  try {
    add(path.join(path.dirname(fileURLToPath(import.meta.url)), '__monkey_resolve__.js'));
  } catch { /* ignore */ }
  if (process.env.DSH_PROFILE_DIR) add(path.join(process.env.DSH_PROFILE_DIR, '__monkey_resolve__.js'));
  if (process.cwd()) add(path.join(process.cwd(), '__monkey_resolve__.js'));
  if (process.resourcesPath) add(path.join(process.resourcesPath, 'app.asar', 'dsh', '__monkey_resolve__.js'));
  if (process.execPath) {
    const exeDir = path.dirname(process.execPath);
    add(path.join(exeDir, 'resources', 'app.asar', 'dsh', '__monkey_resolve__.js'));
    add(path.join(exeDir, '__monkey_resolve__.js'));
  }
  try {
    const profiles = path.join(os.homedir(), '.dsh', 'profiles');
    for (const name of fs.readdirSync(profiles)) add(path.join(profiles, name, '__monkey_resolve__.js'));
  } catch { /* ignore */ }
  for (const base of bases) {
    try {
      const mod = createRequire(base)('@deepseek-ai/schemastery');
      const z = mod && mod.z && typeof mod.z.object === 'function'
        ? mod.z
        : (mod && typeof mod.object === 'function' ? mod : mod && mod.default);
      if (z && typeof z.object === 'function') return z;
    } catch { /* try next base */ }
  }
  return undefined;
}

// 数据文件缺失时的兜底汉字池（约 500 常用字）
const FALLBACK_HANZI = '的一是在不了有和人这中大为上个国我以要他时来用们生到作地于出就分对成会可主发年动同工也能下过子说产种面而方后多定行学法所民得经十三之进着等部度家电力里如水化高自二理起小物现实加量都两体制机当使点从业本去把性好应开它合还因由其些然前外天政四日那社义事平形相全表间样与关各重新线内数正心反你明看原又么利比或但质气第向道命此变条只没结解问意建月公无系军很情者最立代想已通并提直题党程展五果料象员革位入常文总次品式活设及管特件长求老头基资边流路级少图山统接知较将组见计别她手角期根论运农指几九区强放决西被干做必战先回则任取据处理世车价传值持千山';

// ───────────────────────────── 配置 ─────────────────────────────

const DEFAULTS = {
  defaultLength: 20,
  maxLength: 1000,
  defaultIq: 'monkey',
  defaultCharset: 'random',
  chinesePoolSize: 5000,
  englishChars: 'abcdefghijklmnopqrstuvwxyz ',
  customCharsets: [],
  lexicons: [],
};

export const Config = (() => {
  try {
    const z = resolveSchemastery();
    if (!z) return undefined;
    return z.object({
      defaultLength: z.number().default(20).description('不传长度时默认生成多少个字符'),
      maxLength: z.number().default(1000).description('单次生成的长度上限'),
      defaultIq: z.string().default('monkey').description('默认智商档位：monkey / scholar / doctor'),
      defaultCharset: z.string().default('random').description('默认字符类型：random / chinese / english 或自定义类型 id'),
      chinesePoolSize: z.number().default(5000).description('「仅中文」从常用字里取前多少个字当字符池'),
      englishChars: z.string().default('abcdefghijklmnopqrstuvwxyz ').description('「仅英文」的字符池'),
      customCharsets: z.array(z.object({
        id: z.string(),
        label: z.string(),
        chars: z.string(),
      })).default([]).description('自定义字符类型：[{id, label, chars}]，用 charset 参数引用 id'),
      lexicons: z.array(z.object({
        id: z.string(),
        words: z.array(z.string()),
      })).default([]).description('命名字库：[{id, words}]，用 lexicon_id 参数引用'),
    });
  } catch (e) {
    if (process.env.MONKEY_TYPEWRITER_DEBUG) console.error('[monkey-typewriter] Config 构建失败:', e && e.stack ? e.stack : e);
    return undefined;
  }
})();

// ───────────────────────────── 工具函数 ─────────────────────────────

function visibleAscii() {
  let s = '';
  for (let i = 32; i <= 126; i++) s += String.fromCharCode(i);
  return s;
}

function clampInt(v, lo, hi, fallback) {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(hi, Math.max(lo, n));
}

function normalizeConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const cfg = { ...DEFAULTS };
  for (const key of Object.keys(DEFAULTS)) {
    if (src[key] !== undefined && src[key] !== null) cfg[key] = src[key];
  }
  cfg.maxLength = clampInt(cfg.maxLength, 1, 50000, 1000);
  cfg.defaultLength = clampInt(cfg.defaultLength, 1, cfg.maxLength, 20);
  cfg.chinesePoolSize = clampInt(cfg.chinesePoolSize, 100, 20000, 5000);
  if (typeof cfg.englishChars !== 'string' || !cfg.englishChars.length) cfg.englishChars = DEFAULTS.englishChars;

  const iqRaw = String(cfg.defaultIq || '').trim();
  cfg.defaultIq = IQ_ALIASES.get(iqRaw.toLowerCase()) || IQ_ALIASES.get(iqRaw) || 'monkey';

  const charsets = [];
  if (Array.isArray(cfg.customCharsets)) {
    for (const item of cfg.customCharsets) {
      if (!item || typeof item !== 'object') continue;
      const id = String(item.id || '').trim();
      const chars = String(item.chars || '');
      if (!id || !chars) continue;
      charsets.push({ id, label: String(item.label || id), chars });
    }
  }
  cfg.customCharsets = charsets;

  const lexicons = [];
  if (Array.isArray(cfg.lexicons)) {
    for (const item of cfg.lexicons) {
      if (!item || typeof item !== 'object') continue;
      const id = String(item.id || '').trim();
      const words = Array.isArray(item.words) ? item.words.map((w) => String(w)).filter(Boolean) : [];
      if (!id || !words.length) continue;
      lexicons.push({ id, words });
    }
  }
  cfg.lexicons = lexicons;
  return cfg;
}

function loadData(file) {
  try {
    const url = new URL(`./data/${file}`, import.meta.url);
    return JSON.parse(fs.readFileSync(url, 'utf8'));
  } catch {
    return null;
  }
}

function buildModel(data, alphabetSize) {
  if (!data || !Array.isArray(data.uni) || !data.uni.length) return null;
  const uni = new Map(data.uni);
  let total = 0;
  for (const [, f] of uni) total += f;
  if (!total) return null;
  return {
    uni,
    bi: new Map(Array.isArray(data.bi) ? data.bi : []),
    tri: new Map(Array.isArray(data.tri) ? data.tri : []),
    total,
    alphabetSize,
  };
}

// 可复现的伪随机数（mulberry32）
function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function charClass(ch) {
  if (ch === ' ') return 'space';
  if (ch >= '0' && ch <= '9') return 'digit';
  if (/^[A-Za-z]$/.test(ch)) return 'letter';
  if (/^[\u4e00-\u9fff]$/.test(ch)) return 'han';
  if (/^[\u3040-\u30ff]$/.test(ch)) return 'kana';
  if (/^[，。！？；：、,.!?;:'"()[\]{}<>《》「」『』…—－\-~·]$/.test(ch)) return 'punct';
  return 'other';
}

// 没有语言模型时的「类别转移」先验：用于 random 类型和自定义字符池
const TRANS = {
  letter: { letter: 2.0, digit: 0.2, space: 1.2, punct: -1.0, han: -0.5, kana: -0.5, other: -1.2 },
  digit: { letter: 0.2, digit: 1.8, space: 0.5, punct: -1.0, han: -1.0, kana: -1.0, other: -1.0 },
  space: { letter: 1.2, digit: 0.6, space: -4.0, punct: -1.5, han: 1.2, kana: 1.0, other: -1.0 },
  han: { letter: -1.0, digit: -1.0, space: 0.3, punct: -1.5, han: 2.0, kana: 0.2, other: -0.6 },
  kana: { letter: -1.0, digit: -1.0, space: 0.3, punct: -1.5, han: 0.2, kana: 2.0, other: -0.6 },
  punct: { letter: 1.0, digit: 0.3, space: 1.2, punct: -2.0, han: 1.0, kana: 1.0, other: 0.0 },
  other: { letter: 0.3, digit: 0.1, space: 0.4, punct: -1.0, han: 0.0, kana: 0.0, other: 0.0 },
};

function scoreHeuristic(ch, p1, p2) {
  const cls = charClass(ch);
  let s;
  if (!p1) {
    s = { letter: 1.0, han: 1.0, kana: 1.0, digit: 0.3, space: -5.0, punct: -2.0, other: -1.0 }[cls] || 0;
  } else {
    const table = TRANS[charClass(p1)] || TRANS.other;
    s = table[cls] ?? 0;
    if (ch === p1) s -= 2.0;
    if (p2 && ch === p2) s -= 0.5;
  }
  return s;
}

function scoreModel(model, ch, p1, p2) {
  const V = model.alphabetSize;
  const uni = model.uni.get(ch) || 0;
  const puni = uni / model.total;
  if (!p1) {
    return Math.log(puni + 0.5 / V) + (ch === ' ' ? -4 : 0);
  }
  const p1f = model.uni.get(p1) || 0;
  const bif = model.bi.get(p1 + ch) || 0;
  const pbi = (bif + 0.5) / (p1f + 0.5 * V + 1);
  let s;
  if (p2) {
    const triF = model.tri.get(p2 + p1 + ch) || 0;
    const biPrev = model.bi.get(p2 + p1) || 0;
    const ptri = (triF + 0.5) / (biPrev + 0.5 * V + 1);
    s = Math.log(ptri + 0.5 * pbi + 0.02 * puni + 1e-12);
  } else {
    s = Math.log(pbi + 0.02 * puni + 1e-12);
  }
  // 别让候选池小的时候原地打转（语言模型本身不管重复）
  if (ch === p1) s -= 0.6;
  if (p2 && ch === p2) s -= 0.15;
  return s;
}

function sampleDistinct(pool, k, rand) {
  if (pool.length <= k) {
    const copy = pool.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const t = copy[i]; copy[i] = copy[j]; copy[j] = t;
    }
    return copy;
  }
  const picked = [];
  const used = new Set();
  while (picked.length < k) {
    const idx = Math.floor(rand() * pool.length);
    if (used.has(idx)) continue;
    used.add(idx);
    picked.push(pool[idx]);
  }
  return picked;
}

function generate({ length, pool, iq, model, rand }) {
  if (!pool.length) throw new Error('字符池是空的，没法生成。');
  const out = [];
  for (let i = 0; i < length; i++) {
    const p1 = i > 0 ? out[i - 1] : '';
    const p2 = i > 1 ? out[i - 2] : '';
    if (iq === 'monkey') {
      out.push(pool[Math.floor(rand() * pool.length)]);
      continue;
    }
    const k = iq === 'doctor' ? 10 : 5;
    const candidates = sampleDistinct(pool, k, rand);
    let best = candidates[0];
    let bestScore = -Infinity;
    for (const c of candidates) {
      const s = model ? scoreModel(model, c, p1, p2) : scoreHeuristic(c, p1, p2);
      if (s > bestScore) {
        bestScore = s;
        best = c;
      }
    }
    out.push(best);
  }
  return out.join('');
}

/** must 模式：把字库词条尽量都塞进已生成的字符串（覆盖等长片段，长度不变） */
function injectLexicon(text, words, rand) {
  const arr = Array.from(text);
  const placed = [];
  const occupied = [];
  const shuffled = words.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const t = shuffled[i]; shuffled[i] = shuffled[j]; shuffled[j] = t;
  }
  for (const word of shuffled) {
    const wc = Array.from(word);
    if (!wc.length) continue;
    if (arr.join('').includes(word)) {
      placed.push(word);
      continue;
    }
    if (arr.length < wc.length) continue;
    let pos = -1;
    for (let attempt = 0; attempt < 40; attempt++) {
      const cand = Math.floor(rand() * (arr.length - wc.length + 1));
      const end = cand + wc.length;
      if (occupied.every(([a, b]) => end <= a || cand >= b)) {
        pos = cand;
        break;
      }
    }
    if (pos < 0) pos = Math.floor(rand() * (arr.length - wc.length + 1));
    for (let i = 0; i < wc.length; i++) arr[pos + i] = wc[i];
    occupied.push([pos, pos + wc.length]);
    placed.push(word);
  }
  return { text: arr.join(''), placed };
}

function detectModel(pool, models) {
  let han = 0;
  let lat = 0;
  for (const ch of pool) {
    if (/^[\u4e00-\u9fff]$/.test(ch)) han += 1;
    else if (/^[A-Za-z]$/.test(ch)) lat += 1;
  }
  if (han >= pool.length * 0.6) return models.chinese;
  if (lat >= pool.length * 0.6) return models.english;
  return null;
}

// ───────────────────────────── 参数解析 ─────────────────────────────

const IQ_ALIASES = new Map([
  ['monkey', 'monkey'], ['猴子', 'monkey'], ['猴子猴子', 'monkey'], ['0', 'monkey'],
  ['scholar', 'scholar'], ['学者', 'scholar'], ['学者猴子', 'scholar'], ['1', 'scholar'],
  ['doctor', 'doctor'], ['博士', 'doctor'], ['博士猴子', 'doctor'], ['2', 'doctor'],
]);

const IQ_LABELS = { monkey: '猴子猴子（纯随机）', scholar: '学者猴子（5 选 1，看前 1 字）', doctor: '博士猴子（10 选 1，看前 2 字）' };

const CHARSET_ALIASES = new Map([
  ['random', 'random'], ['纯随机', 'random'], ['随机', 'random'],
  ['chinese', 'chinese'], ['中文', 'chinese'], ['仅中文', 'chinese'], ['汉字', 'chinese'],
  ['english', 'english'], ['英文', 'english'], ['仅英文', 'english'], ['英语', 'english'],
]);

const MODE_ALIASES = new Map([
  ['off', 'off'], ['none', 'off'], ['关闭', 'off'],
  ['only', 'only'], ['仅用', 'only'], ['只使用', 'only'],
  ['must', 'must'], ['必须', 'must'], ['必须包含', 'must'], ['包含', 'must'],
]);

function normalizeRange(value, cfg) {
  let a;
  let b;
  if (Array.isArray(value)) {
    a = Math.floor(Number(value[0]));
    b = Math.floor(Number(value[1]));
  } else if (typeof value === 'string') {
    const m = value.match(/^\s*(\d+)\s*[-~,，到]\s*(\d+)\s*$/);
    if (m) {
      a = Number(m[1]);
      b = Number(m[2]);
    }
  }
  if (!Number.isFinite(a) || !Number.isFinite(b)) throw new Error('length_range 需要两个数字，例如 [10, 30]。');
  if (a > b) { const t = a; a = b; b = t; }
  a = clampInt(a, 1, cfg.maxLength, 1);
  b = clampInt(b, 1, cfg.maxLength, cfg.maxLength);
  return [a, b];
}

// ───────────────────────────── 工具 ─────────────────────────────

function makeTool(cfg, models, index) {
  const customById = new Map(cfg.customCharsets.map((c) => [c.id, c]));
  const lexiconById = new Map(cfg.lexicons.map((l) => [l.id, l]));
  const charsetIds = ['random', 'chinese', 'english', ...cfg.customCharsets.map((c) => c.id)];

  function resolveCharset(args) {
    const rawId = String(args.charset || '').trim();
    let id = CHARSET_ALIASES.get(rawId) || rawId || cfg.defaultCharset;
    if (!charsetIds.includes(id) && !CHARSET_ALIASES.has(rawId)) {
      // 不在已知列表里，且没有直接给 chars 时给出可用清单
      if (!args.chars) {
        throw new Error(`没有字符类型「${rawId}」。可用：${charsetIds.join(' / ')}（也可以在配置的 customCharsets 里加，或用 chars 参数直接给字符池）。`);
      }
      id = 'custom';
    }
    if (args.chars) {
      return { id: 'custom', label: '自定义字符池', chars: String(args.chars) };
    }
    if (id === 'random') return { id, label: '纯随机', chars: index.randomChars };
    if (id === 'chinese') return { id, label: '仅中文', chars: index.zhPool };
    if (id === 'english') return { id, label: '仅英文', chars: cfg.englishChars };
    const custom = customById.get(id);
    if (custom) return { id, label: custom.label, chars: custom.chars };
    return { id: 'random', label: '纯随机', chars: index.randomChars };
  }

  function resolveLexicon(args) {
    if (args.lexicon !== undefined && args.lexicon !== null) {
      const words = Array.isArray(args.lexicon) ? args.lexicon : [args.lexicon];
      return words.map((w) => String(w)).filter((w) => w.length > 0);
    }
    const id = String(args.lexicon_id || '').trim();
    if (!id) return [];
    const named = lexiconById.get(id);
    if (!named) {
      throw new Error(`配置里没有字库「${id}」。现有：${cfg.lexicons.map((l) => l.id).join(' / ') || '（空）'}`);
    }
    return named.words.slice();
  }

  function run(args) {
    const a = args && typeof args === 'object' ? args : {};
    const iq = IQ_ALIASES.get(String(a.iq || '').trim().toLowerCase()) || IQ_ALIASES.get(String(a.iq || '').trim()) || cfg.defaultIq;
    const seed = Number.isFinite(Number(a.seed))
      ? (Number(a.seed) >>> 0)
      : ((Math.floor(Math.random() * 0xffffffff) >>> 0));
    const rand = mulberry32(seed);

    // 长度
    let length;
    if (a.length_range !== undefined) {
      const [lo, hi] = normalizeRange(a.length_range, cfg);
      length = lo + Math.floor(rand() * (hi - lo + 1));
    } else {
      length = Math.floor(Number(a.length));
      if (!Number.isFinite(length)) length = cfg.defaultLength;
    }
    if (length < 1) throw new Error('长度至少是 1。');
    if (length > cfg.maxLength) throw new Error(`长度上限是 ${cfg.maxLength}（当前 ${length}）。要更长请改插件配置的 maxLength。`);

    // 字库与模式
    let words = resolveLexicon(a);
    let mode = MODE_ALIASES.get(String(a.lexicon_mode || '').trim().toLowerCase()) || MODE_ALIASES.get(String(a.lexicon_mode || '').trim()) || '';
    if (!mode) mode = words.length ? 'must' : 'off';
    if (!words.length) mode = 'off';

    // 字符池
    let charset = resolveCharset(a);
    let pool = Array.from(new Set(Array.from(charset.chars)));
    if (!pool.length) throw new Error(`字符类型「${charset.id}」的字符池是空的。`);

    if (mode === 'only') {
      const set = new Set();
      for (const w of words) for (const ch of Array.from(w)) set.add(ch);
      pool = Array.from(set);
      if (!pool.length) throw new Error('字库是空的，「仅用字库」模式下没有字符可用。');
    }

    // 选语言模型：中文/英文按类型，其余按池子内容自动判断
    let model = null;
    if (charset.id === 'chinese') model = models.chinese;
    else if (charset.id === 'english') model = models.english;
    else model = detectModel(pool, models);

    let text = generate({ length, pool, iq, model, rand });
    let placed = [];

    if (mode === 'must') {
      const usable = words.filter((w) => Array.from(w).length <= length);
      if (!usable.length) {
        throw new Error(`长度 ${length} 放不下字库里的任何词条（最短的「${words[0]}」也需要 ${Array.from(words[0]).length} 个字符）。`);
      }
      const injected = injectLexicon(text, usable, rand);
      text = injected.text;
      placed = injected.placed;
      const missing = usable.filter((w) => !text.includes(w));
      if (missing.length) {
        throw new Error(`这些词条放不进去：「${missing.join('」「')}」。`);
      }
    }

    return {
      ok: true,
      text,
      length: Array.from(text).length,
      charset: charset.id,
      charsetLabel: charset.label,
      iq,
      iqLabel: IQ_LABELS[iq],
      lexicon: { mode, words, placed },
      seed,
      version: VERSION,
    };
  }

  return {
    name: 'monkey_typewriter',
    description: [
      '猴子打字机：生成指定长度的随机字符。',
      '可限定长度（length 或 length_range）、字符类型（charset：random 纯随机 / chinese 仅中文 / english 仅英文，以及配置里自定义的类型；也可用 chars 直接给字符池）、',
      '自定义字库（lexicon 或 lexicon_id + lexicon_mode：only 只用字库字符，must 生成结果必须包含字库内容），',
      '并用 iq 调节猴子智商：monkey=纯随机；scholar=每步随机抽 5 个候选字符、选最可能接在前 1 个字符后面的；doctor=每步抽 10 个、按前 2 个字符挑。',
      '传 seed 可复现同一结果。适合造随机串、测试文本、做「无限猴子」演示。',
    ].join(''),
    parameters: {
      type: 'object',
      properties: {
        length: {
          type: 'integer',
          minimum: 1,
          maximum: cfg.maxLength,
          description: `生成多少个字符（默认 ${cfg.defaultLength}，上限 ${cfg.maxLength}）。与 length_range 二选一。`,
        },
        length_range: {
          type: 'array',
          items: { type: 'integer' },
          minItems: 2,
          maxItems: 2,
          description: '随机长度区间 [最小, 最大]；给了它就不看 length。',
        },
        charset: {
          type: 'string',
          enum: charsetIds,
          description: '字符类型：random=纯随机（可见 ASCII）/ chinese=仅中文 / english=仅英文；配置 customCharsets 加的类型也在这里。',
        },
        chars: {
          type: 'string',
          description: '直接指定字符池（给了就覆盖 charset），例如 "猴猴猫猫" 或 "abc123"。',
        },
        lexicon: {
          type: 'array',
          items: { type: 'string' },
          description: '自定义字库词条，例如 ["糖","蜜"]；配合 lexicon_mode 使用，默认 must。',
        },
        lexicon_id: {
          type: 'string',
          description: '使用配置里命名的字库（与 lexicon 二选一）。',
        },
        lexicon_mode: {
          type: 'string',
          enum: ['off', 'only', 'must'],
          description: 'only=只用字库里的字符生成；must=生成结果必须包含字库内容（默认）；off=不用字库。',
        },
        iq: {
          type: 'string',
          enum: ['monkey', 'scholar', 'doctor'],
          description: '猴子智商：monkey 纯随机；scholar 每步抽 5 个候选、按前 1 个字符挑最合适的；doctor 每步抽 10 个、按前 2 个字符挑。',
        },
        seed: {
          type: 'integer',
          description: '随机种子（整数）；同一 seed + 参数会得到同一结果。不传则随机并在返回里给出。',
        },
      },
      additionalProperties: false,
    },
    output: {
      schema: { type: 'object' },
      render(_args, value) {
        const v = value && typeof value === 'object' ? value : {};
        const lines = [];
        lines.push(v.text == null ? '' : String(v.text));
        lines.push('');
        lines.push(`长度 ${v.length} · 类型 ${v.charsetLabel || v.charset} · 智商 ${v.iqLabel || v.iq}`);
        if (v.lexicon && v.lexicon.mode && v.lexicon.mode !== 'off') {
          const modeText = v.lexicon.mode === 'only' ? '仅用字库' : '必须包含';
          lines.push(`字库（${modeText}）：${v.lexicon.words.join(' / ')}${v.lexicon.placed && v.lexicon.placed.length ? ` ｜ 命中 ${v.lexicon.placed.length} 个` : ''}`);
        }
        lines.push(`种子 ${v.seed}`);
        return [{ type: 'text', text: lines.join('\n') }];
      },
    },
    isConcurrencySafe: () => true,
    execute: async (args) => run(args),
  };
}

// ───────────────────────────── 入口 ─────────────────────────────

export function apply(ctx, rawConfig) {
  const cfg = normalizeConfig(rawConfig);

  const zhData = loadData('zh.json');
  const enData = loadData('en.json');
  const models = {
    chinese: buildModel(zhData, cfg.chinesePoolSize),
    english: buildModel(enData, Array.from(new Set(Array.from(cfg.englishChars))).length || 27),
  };

  const zhPool = (zhData && Array.isArray(zhData.uni))
    ? Array.from(new Set(zhData.uni.slice(0, cfg.chinesePoolSize).map(([ch]) => ch))).join('')
    : FALLBACK_HANZI;

  const tool = makeTool(cfg, models, {
    randomChars: visibleAscii(),
    zhPool: zhPool || FALLBACK_HANZI,
  });

  const register = () => ctx.tools.register(tool);
  if (typeof ctx.effect === 'function') ctx.effect(register, 'monkey-typewriter:tool');
  else register();
}
