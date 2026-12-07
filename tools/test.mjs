/**
 * 本地测试：不装进 profile，直接拿一个假 ctx 调 apply，验证工具注册与生成逻辑。
 * 运行：node tools/test.mjs
 */
import { apply } from '../index.js';

const registered = [];
const ctx = {
  tools: {
    register(def) {
      registered.push(def);
      return () => {};
    },
  },
  effect(fn) {
    return fn();
  },
};

apply(ctx, {});

const def = registered[0];
if (!def) {
  console.error('没有注册任何工具');
  process.exit(1);
}

console.log('tool:', def.name);
console.log('params:', Object.keys(def.parameters.properties).join(', '));

async function call(label, args) {
  try {
    const result = await def.execute(args, {});
    const text = def.output.render(args, result)[0].text;
    console.log(`\n=== ${label} ===`);
    console.log(text);
    return result;
  } catch (e) {
    console.log(`\n=== ${label} === ERROR: ${e.message}`);
    return null;
  }
}

await call('默认 random/monkey/20', {});
await call('中文 scholar/40', { charset: 'chinese', iq: 'scholar', length: 40 });
await call('中文 doctor/40', { charset: 'chinese', iq: 'doctor', length: 40 });
await call('英文 scholar/60', { charset: 'english', iq: 'scholar', length: 60 });
await call('英文 doctor/60', { charset: 'english', iq: 'doctor', length: 60 });
await call('random scholar/40', { charset: 'random', iq: 'scholar', length: 40 });
await call('only 糖/蜜/果', { charset: 'chinese', lexicon: ['糖', '蜜', '果'], lexicon_mode: 'only', length: 20, iq: 'scholar' });
await call('must 糖/蜜', { charset: 'chinese', lexicon: ['糖', '蜜'], lexicon_mode: 'must', length: 16 });
await call('length_range 5-8', { length_range: [5, 8], charset: 'chinese' });
await call('中文别名 + iq 中文别名', { charset: '中文', iq: '学者猴子', length: 12 });

const a = await call('seed 42 A', { charset: 'chinese', iq: 'scholar', length: 20, seed: 42 });
const b = await call('seed 42 B', { charset: 'chinese', iq: 'scholar', length: 20, seed: 42 });
console.log('\n同 seed 可复现:', Boolean(a && b && a.text === b.text));

for (const iq of ['monkey', 'scholar', 'doctor']) {
  await call(`同 seed 对比 ${iq}`, { charset: 'chinese', iq, length: 30, seed: 7 });
}

await call('自定义字符池', { chars: '猴猫狗', iq: 'scholar', length: 12 });
await call('错误：超长', { length: 99999 });
await call('错误：不存在的类型', { charset: 'nope' });
