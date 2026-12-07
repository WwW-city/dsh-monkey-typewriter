/**
 * build-data.mjs —— 给「猴子打字机」生成内置语言模型数据
 *
 * 中文：jieba 词频表（MIT, https://github.com/fxsjy/jieba）累计出单字频 / 双字词频 / 三字词频。
 * 英文：扫描本机 profile 里已发布 npm 包的文档与代码（公开文本），统计字母 bigram / trigram。
 *       不碰用户工作区的内容，避免把私人文本带进插件。
 *
 * 产物：data/zh.json, data/en.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(here, '..');
const outDir = path.join(projectRoot, 'data');

function topN(map, n) {
  return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
}

// ───────────────────────── 中文 ─────────────────────────
function buildChinese() {
  const raw = fs.readFileSync(path.join(projectRoot, 'jieba-dict.txt'), 'utf8');
  const HAN = /^[\u4e00-\u9fff]+$/;
  const uni = new Map();
  const bi = new Map();
  const tri = new Map();
  let words = 0;

  for (const line of raw.split('\n')) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 2) continue;
    const word = parts[0];
    const freq = Number(parts[1]);
    if (!word || !Number.isFinite(freq) || freq <= 0) continue;
    if (!HAN.test(word)) continue;
    words += 1;
    for (const ch of word) uni.set(ch, (uni.get(ch) || 0) + freq);
    if (word.length === 2) bi.set(word, (bi.get(word) || 0) + freq);
    else if (word.length === 3) tri.set(word, (tri.get(word) || 0) + freq);
  }

  const uniTop = topN(uni, 8000);
  const biTop = topN(bi, 8000);
  const triTop = topN(tri, 3000);
  fs.writeFileSync(path.join(outDir, 'zh.json'), JSON.stringify({
    source: 'jieba dict.txt (MIT)',
    uni: uniTop,
    bi: biTop,
    tri: triTop,
  }));
  console.log(`[zh] 词条 ${words}，字 ${uni.size} -> ${uniTop.length}，双字 ${bi.size} -> ${biTop.length}，三字 ${tri.size} -> ${triTop.length}`);
  console.log(`[zh] 字频头: ${uniTop.slice(0, 12).map(([c, f]) => c + f).join(' ')}`);
  console.log(`[zh] 双字头: ${biTop.slice(0, 10).map(([w, f]) => w + f).join(' ')}`);
}

// ───────────────────────── 英文 ─────────────────────────
const MAX_FILES = 4000;
const MAX_BYTES_PER_FILE = 300 * 1024;
const MAX_TOTAL = 12 * 1024 * 1024;

function collectTextFiles(root, limit = MAX_FILES) {
  const out = [];
  const exts = new Set(['.md', '.txt', '.d.ts', '.js', '.mjs', '.cjs', '.json', '.yml', '.yaml']);
  const stack = [root];
  let visited = 0;
  while (stack.length && out.length < limit) {
    const dir = stack.pop();
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (out.length >= limit) break;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name === 'node_modules' || e.name === '.git') continue;
        stack.push(p);
      } else if (e.isFile()) {
        const ext = path.extname(e.name).toLowerCase();
        if (!exts.has(ext)) continue;
        if (e.name.endsWith('.min.js') || e.name.endsWith('.map')) continue;
        visited += 1;
        out.push(p);
      }
    }
  }
  return out;
}

function buildEnglish() {
  const roots = [
    'C:\\Users\\weiji\\.dsh\\profiles\\desktop\\node_modules',
  ];
  const uni = new Map();
  const bi = new Map();
  const tri = new Map();
  let total = 0;
  let used = 0;

  const feed = (seq) => {
    let p2 = '', p1 = '';
    for (const ch of seq) {
      uni.set(ch, (uni.get(ch) || 0) + 1);
      if (p1) bi.set(p1 + ch, (bi.get(p1 + ch) || 0) + 1);
      if (p2) tri.set(p2 + p1 + ch, (tri.get(p2 + p1 + ch) || 0) + 1);
      p2 = p1; p1 = ch;
    }
  };

  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    const files = collectTextFiles(root);
    for (const file of files) {
      if (total >= MAX_TOTAL) break;
      let text;
      try {
        const st = fs.statSync(file);
        if (st.size > MAX_BYTES_PER_FILE) continue;
        text = fs.readFileSync(file, 'utf8');
      } catch { continue; }
      // normalize：只留 a-z 与单词间单个空格
      const seq = text.toLowerCase().replace(/[^a-z]+/g, ' ').trim();
      if (!seq) continue;
      feed(seq + ' ');
      total += seq.length;
      used += 1;
    }
  }

  const uniTop = [...uni.entries()].sort((a, b) => b[1] - a[1]);
  const biTop = [...bi.entries()].sort((a, b) => b[1] - a[1]);
  const triTop = topN(tri, 4000);
  fs.writeFileSync(path.join(outDir, 'en.json'), JSON.stringify({
    source: 'profile node_modules public text',
    uni: uniTop,
    bi: biTop,
    tri: triTop,
  }));
  console.log(`[en] 文件 ${used}，字符 ${total}，uni ${uniTop.length}，bi ${biTop.length}，tri ${triTop.length}`);
  console.log(`[en] 字频头: ${uniTop.slice(0, 10).map(([c, f]) => (c === ' ' ? '␣' : c) + f).join(' ')}`);
  console.log(`[en] bigram 头: ${biTop.slice(0, 12).map(([w, f]) => w.replace(' ', '␣') + f).join(' ')}`);
}

fs.mkdirSync(outDir, { recursive: true });
buildChinese();
buildEnglish();
for (const f of ['zh.json', 'en.json']) {
  const p = path.join(outDir, f);
  console.log(`${f}: ${(fs.statSync(p).size / 1024).toFixed(1)} KB`);
}
