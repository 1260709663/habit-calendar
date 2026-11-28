const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

module.exports.run = async (t) => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  const version = /const CACHE = '([^']+)'/.exec(source)[1];
  const stale = version.replace(/\d+$/, (n) => Number(n) - 1);
  const cacheNames = new Set([version, stale, 'unrelated-audit-app-v1', 'habit-app-other']);
  const handlers = {};
  let claimed = false;
  vm.runInNewContext(source, {
    self: {
      addEventListener(name, handler) { handlers[name] = handler; },
      clients: { async claim() { claimed = true; } },
    },
    caches: {
      async keys() { return [...cacheNames]; },
      async delete(key) { cacheNames.delete(key); },
    },
  });
  let activation;
  handlers.activate({ waitUntil(promise) { activation = promise; } });
  await activation;
  t.eq(cacheNames.has(stale), false, '清理旧版应用缓存');
  t.eq(cacheNames.has(version), true, '保留当前应用缓存');
  t.eq(cacheNames.has('unrelated-audit-app-v1'), true, '保留同源其他应用缓存');
  t.eq(cacheNames.has('habit-app-other'), true, '保留不符合版本格式的缓存');
  t.eq(claimed, true, '激活后声明客户端');
};
