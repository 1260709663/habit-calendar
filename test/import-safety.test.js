const { STORE_KEY, LEGACY_STORE_KEY } = require('./helpers');
const HABIT_KEY = 'habit-calendar-v2';
const QUARANTINE = STORE_KEY + '-quarantine';

module.exports.run = async (t) => {
  const dk = t.dk;
  const day = (sets, extra = {}) => ({
    type: 'push', ab: 'B', items: [{ name: '卧推', part: '胸', sets }], ...extra,
  });
  const feedback = { updatedAt: 123, pre: { fatigue: 0, painRecorded: true, pains: [{ site: '左膝部', score: 0 }] } };
  const archive = (sessions, extra = {}) => ({ training: { schemaVersion: 4, sessions, ...extra } });
  const training = archive({ [dk(0)]: day([[20, 5, null, true, false]], { feedback }) });
  const habits = [{ id: 'local', name: '本机习惯' }];
  const bytes = (a) => Object.fromEntries(Object.keys(a.win.localStorage).sort().map((key) =>
    [key, a.win.localStorage.getItem(key)]));
  const unchanged = (a, before, msg) => t.eq(JSON.stringify(bytes(a)), JSON.stringify(before), msg);
  const afterConfirmation = () => new Promise((resolve) => setTimeout(resolve, 10));
  const offer = async (a, d) => {
    const input = a.$('#tImport');
    Object.defineProperty(input, 'files', { configurable: true, value: [{ text: async () => JSON.stringify(d) }] });
    input.dispatchEvent(new a.win.Event('change', { bubbles: true }));
    await new Promise(setImmediate);
  };

  const live = t.boot({ seed: training.training, habits });
  const liveBefore = bytes(live);
  for (const d of [
    archive({ [dk(-1)]: day('bad sets') }),
    archive({ [dk(-1)]: { type: 'push', items: [{ name: '卧推' }] } }),
    archive({ [dk(-1)]: { items: [{ name: '卧推', sets: [[20, 5]] }] } }),
    { sessions: [{ date: dk(-1), split: 'Unknown', exercises: [{ exercise: '卧推', sets: [{ reps: 8 }] }] }] },
  ]) {
    await offer(live, d);
    t.eq(live.$('#impModal').hidden, true, '零可恢复记录时拒绝导入');
    live.click(live.$('#impReplace'));
    unchanged(live, liveBefore, 'R01/R02：无效导入保持全部存储键');
  }
  await offer(live, archive({
    [dk(-3)]: day([[50, 5, 0, true, false], [1e308, 8]]),
    [dk(-2)]: day('bad sets'),
    [dk(-1)]: day([[30, 6]], { type: '错误类型' }),
  }));
  t.contains(live.$('#impInfo').textContent, '2 条会话或模板、2 个动作、2 个组', '部分备份明确列出各层级跳过量');
  t.eq(live.$('#impReplace').disabled, true, '有实质性数据损失时禁止覆盖');
  live.click(live.$('#impReplace'));
  unchanged(live, liveBefore, '直接触发覆盖按钮也不能写入');
  live.click(live.$('#impCancel'));
  unchanged(live, liveBefore, '取消导入不改变任何键');
  await offer(live, archive({ [dk(-3)]: day([[50, 5, 0, true, false], [1e308, 8]]) }));
  live.click(live.$('#impMerge'));
  t.eq(live.stored().sessions[dk(-3)].items[0].sets[0][0], 50, '明确确认后可合并有效训练组');
  t.eq(live.stored().sessions[dk(0)].feedback.pre.fatigue, 0, '部分合并保留本机反馈');
  live.close();

  let emptyPrompt;
  let emptyConsent = false;
  const empty = t.boot({ seed: training.training, habits, confirm: (message) => { emptyPrompt = message; return emptyConsent; } });
  const emptyBackup = archive({ [dk(-1)]: { type: 'push', items: [], startAt: 0, endAt: 0 } });
  const emptyBefore = bytes(empty);
  await offer(empty, emptyBackup);
  t.contains(empty.$('#impInfo').textContent, '1 天训练记录和 1 天身体反馈', '空备份预览显示受影响本机数量');
  empty.click(empty.$('#impReplace'));
  t.contains(emptyPrompt, '确认清空', '合法空备份覆盖需要显式确认');
  unchanged(empty, emptyBefore, '拒绝空覆盖确认不改变任何键');
  emptyConsent = true;
  await offer(empty, emptyBackup);
  empty.click(empty.$('#impReplace'));
  await afterConfirmation();
  t.eq(Object.keys(empty.stored().sessions).length, 0, '合法空会话占位经确认后能覆盖');
  empty.close();

  const valid = t.boot({ seed: training.training });
  await offer(valid, archive({
    [dk(-2)]: { feedback },
    [dk(-1)]: { type: 'legs', endAt: 1000 },
  }));
  valid.click(valid.$('#impReplace'));
  t.eq(valid.stored().sessions[dk(-2)].feedback.pre.pains[0].score, 0, '反馈专用记录仍可导入');
  t.eq(valid.stored().sessions[dk(-1)].endAt, 1000, '计时专用记录仍可导入');
  valid.close();

  const raw = '{ "sessions":\r\n';
  for (const oldKey of [false, true]) {
    const key = oldKey ? LEGACY_STORE_KEY : STORE_KEY;
    const damaged = t.boot({ [oldKey ? 'legacyRaw' : 'raw']: raw, habits });
    damaged.win.localStorage.setItem(QUARANTINE, '已有隔离备份');
    const before = bytes(damaged);
    damaged.click(damaged.$('#tDay [data-type="push"]'));
    unchanged(damaged, before, 'R03：截断 JSON 下普通保存须继续受保护');
    await offer(damaged, training);
    t.eq(damaged.$('#impMerge').disabled, true, '损坏本机不允许合并');
    damaged.click(damaged.$('#impMerge'));
    unchanged(damaged, before, '强行触发合并也不改变存储');
    damaged.click(damaged.$('#impReplace'));
    await afterConfirmation();
    const store = damaged.win.localStorage;
    t.eq(store.getItem(QUARANTINE), '已有隔离备份', '不覆盖已有隔离备份');
    t.eq(store.getItem(QUARANTINE + '-1'), raw, '原始字节完整保留');
    if (oldKey) t.eq(store.getItem(key), raw, '旧存档键本身也保持原件');
    const data = damaged.stored();
    t.eq(data.sessions[dk(0)].feedback.updatedAt, 123, '保留反馈版本');
    t.eq(data.sessions[dk(0)].feedback.pre.fatigue, 0, '保留明确的疲劳 0');
    t.eq(data.sessions[dk(0)].feedback.pre.pains[0].score, 0, '保留明确的疼痛 0');
    t.eq(data.sessions[dk(0)].items[0].sets[0][0], 20, '保留原有动作训练数据');
    damaged.click(damaged.$('#tDay [data-type="pull"]'));
    t.eq(damaged.stored().sessions[dk(0)].type, 'push', '成功写入后仍保护旧页面，等重新加载才可保存');
    const reopened = t.boot({ seed: data });
    reopened.click(reopened.$('#tDay [data-type="pull"]'));
    t.eq(reopened.stored().sessions[dk(0)].type, 'pull', '重新载入有效档后解除保护');
    reopened.close();
    damaged.close();
  }

  for (const failedKey of [QUARANTINE, STORE_KEY, HABIT_KEY]) {
    const damaged = t.boot({ raw, habits });
    const before = bytes(damaged);
    const storage = damaged.win.Storage.prototype;
    const native = storage.setItem;
    storage.setItem = function (key, value) {
      if (key === failedKey) throw new Error('模拟恢复写入失败');
      return native.call(this, key, value);
    };
    await offer(damaged, { ...training, habits: [{ id: 'other', name: '外来习惯' }] });
    damaged.click(damaged.$('#impReplace'));
    await afterConfirmation();
    unchanged(damaged, before, '隔离或组合写入失败后保持所有键 ' + failedKey);
    damaged.close();
  }

  const conflict = t.boot({ legacyRaw: raw, confirm: (_, win) => {
    win.localStorage.setItem(LEGACY_STORE_KEY, '另一页面的新旧键内容');
    return true;
  } });
  await offer(conflict, training);
  conflict.click(conflict.$('#impReplace'));
  await afterConfirmation();
  t.eq(conflict.win.localStorage.getItem(LEGACY_STORE_KEY), '另一页面的新旧键内容', '确认后发现旧键被另一页面修改，保留新内容');
  t.eq(conflict.win.localStorage.getItem(STORE_KEY), null, '跨标签竞争中不写入当前键');
  t.eq(conflict.win.localStorage.getItem(QUARANTINE), null, '跨标签竞争中不留下隔离副本');
  t.ok(conflict.errors.some((e) => e.includes('另一个页面更新')), '提示刷新后再恢复');
  conflict.close();
};
