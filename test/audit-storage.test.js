const { STORE_KEY, LEGACY_STORE_KEY } = require('./helpers');
const HABIT_KEY = 'habit-calendar-v2';

module.exports.run = async (t) => {
  const dk = t.dk;
  const day = (weight = 60, name = '卧推', extra = {}) => ({ type: 'push',
    items: [{ name, part: '胸', sets: [[weight, 5, null, true, false]] }], ...extra });
  const old = { schemaVersion: 3, sessions: { [dk(-1)]: day(60, 'constructor'), [dk(-2)]: day() } };
  const app = t.boot({ legacy: old });
  const { $, win, stored, click, goDay } = app;
  t.eq(stored().schemaVersion, 6, '首次读取旧键时建立独立新版存档');
  t.eq(stored().sessions[dk(-1)].items[0].name, 'constructor', '动作名不会命中继承的查表属性');
  t.eq(Object.keys(stored().sessions).length, 2, '特殊名称不会清空其他会话');
  const pre = $('[data-feedback="fatigue"]');
  pre.value = '0';
  pre.dispatchEvent(new win.Event('change', { bubbles: true }));
  const newRaw = win.localStorage.getItem(STORE_KEY);
  win.localStorage.setItem(LEGACY_STORE_KEY, JSON.stringify({ schemaVersion: 3, sessions: {} }));
  goDay(-1);
  click($('#tDay [data-type="pull"]'));
  t.eq(stored().sessions[dk(0)].feedback.pre.fatigue, 0, '旧标签改写旧键不会清除新版评分');
  const reopened = t.boot({ raw: newRaw, legacy: { schemaVersion: 3, sessions: {} } });
  t.eq(reopened.stored().sessions[dk(0)].feedback.pre.fatigue, 0, '重开优先读取新版存档');
  reopened.close();
  const externallyChanged = JSON.stringify({ ...stored(), extra: '另一标签已写入' });
  win.localStorage.setItem(STORE_KEY, externallyChanged);
  click($('#tDay [data-type="push"]'));
  t.eq(win.localStorage.getItem(STORE_KEY), externallyChanged, '过期新版标签的保存也会被拦截');
  t.contains($('#tDataWarn').textContent, '另一个页面更新', '清楚提示刷新再操作');
  t.eq(app.errors.length, 0, '旧键切换无运行错误');
  app.close();

  const broken = t.boot({ raw: '{"sessions":' });
  broken.click(broken.$('[data-type="push"]'));
  t.eq(broken.win.localStorage.getItem(STORE_KEY), '{"sessions":', '读档失败时原始字节不被默认状态覆盖');
  t.contains(broken.$('#tDataWarn').textContent, '暂停写入', '读档故障显式提示');
  broken.close();

  const importFile = async (instance, data, action) => {
    const input = instance.$('#tImport');
    Object.defineProperty(input, 'files', { configurable: true, value: [{ text: async () =>
      typeof data === 'string' ? data : JSON.stringify(data) }] });
    input.dispatchEvent(new instance.win.Event('change', { bubbles: true }));
    await new Promise(setImmediate);
    if (action) instance.click(instance.$(action));
  };
  const backup = (sessions, schemaVersion = 4) => ({ training: { schemaVersion, sessions } });
  const invalid = t.boot({ seed: old, habits: [{ id: 'local', name: '本机习惯' }] });
  const snapshot = [STORE_KEY, HABIT_KEY].map((key) => invalid.win.localStorage.getItem(key));
  await importFile(invalid, { training: true, habits: [{ id: 'other', name: '外来习惯' }] });
  t.eq(invalid.$('#impReplace').disabled, true, '无效组合备份不给出覆盖按钮');
  t.contains(invalid.$('#impInfo').textContent, '会话列表', '告知无效训练部分原因');
  t.contains(invalid.$('#impMerge').textContent, '仅合并习惯', '有效习惯需单独确认合并');
  const combined = { ...backup({ [dk(-1)]: day(80, 'constructor') }), habits: [{ id: 'other', name: '外来习惯' }] };
  const storage = invalid.win.Storage.prototype;
  const setItem = storage.setItem;
  storage.setItem = function (key, value) {
    if (key === HABIT_KEY) throw new Error('模拟第二个键写入失败');
    return setItem.call(this, key, value);
  };
  await importFile(invalid, combined, '#impReplace');
  await new Promise((resolve) => setTimeout(resolve, 10));
  t.eq(JSON.stringify([STORE_KEY, HABIT_KEY].map((key) => invalid.win.localStorage.getItem(key))),
    JSON.stringify(snapshot), '组合导入中途失败会回滚已经写入的训练键');
  storage.setItem = setItem;
  await importFile(invalid, { ...backup({}), habits: [] }, '#impReplace');
  await new Promise((resolve) => setTimeout(resolve, 10));
  t.eq(Object.keys(invalid.stored().sessions).length, 0, '显式覆盖合法空训练备份仍有效');
  t.eq(JSON.parse(invalid.win.localStorage.getItem(HABIT_KEY)).habits.length, 0, '显式覆盖空习惯仍有效');
  invalid.close();

  const initial = t.boot({ seed: backup({ [dk(-1)]: day(60, '卧推', {
    updatedAt: 100, feedback: { pre: { fatigue: 2 } },
  }) }).training });
  await importFile(initial, backup({ [dk(-1)]: day(70, '卧推', { updatedAt: 300 }) }, 3), '#impMerge');
  const firstMerge = initial.stored();
  t.eq(firstMerge.sessions[dk(-1)].feedback.updatedAt, 100, '无反馈的训练更新不会抬高反馈版本');
  initial.close();
  const second = t.boot({ seed: firstMerge });
  await importFile(second, backup({ [dk(-1)]: day(60, '卧推', {
    updatedAt: 200, feedback: { pre: { fatigue: 8 } },
  }) }), '#impMerge');
  t.eq(second.stored().sessions[dk(-1)].feedback.pre.fatigue, 8, '连续合并仍采纳较新的反馈');
  t.eq(second.stored().sessions[dk(-1)].items[0].sets[0][0], 70, '独立反馈版本不影响较新训练');
  second.close();

  const clear = t.boot({ seed: backup({ [dk(0)]: day(60, '卧推', {
    updatedAt: 100, feedback: { pre: { fatigue: 9, painRecorded: true, pains: [] } },
  }) }).training });
  const fatigue = clear.$('[data-feedback="fatigue"]');
  fatigue.value = '';
  fatigue.dispatchEvent(new clear.win.Event('change', { bubbles: true }));
  clear.click(clear.$('[data-feedback-act="clear"]'));
  clear.click(clear.$('#clearDay'));
  const cleared = clear.stored();
  t.ok(cleared.sessions[dk(0)].feedback.updatedAt > 100, '明确清除后的独立版本在清空训练时保留');
  clear.close();
  const clearedReload = t.boot({ seed: cleared });
  await importFile(clearedReload, backup({ [dk(0)]: day(60, '卧推', {
    updatedAt: 100, feedback: { pre: { fatigue: 9, painRecorded: true, pains: [] } },
  }) }), '#impMerge');
  t.eq(clearedReload.stored().sessions[dk(0)].feedback.pre.fatigue, null, '合并历史备份不会恢复已清空的疲劳');
  t.eq(clearedReload.stored().sessions[dk(0)].feedback.pre.painRecorded, false, '明确清除无痛记录后也不会复活');
  clearedReload.close();
};
