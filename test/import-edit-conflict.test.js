const { deepStrictEqual } = require('node:assert/strict');
const { STORE_KEY } = require('./helpers');
const HABIT_KEY = 'habit-calendar-v2';

module.exports.run = async (t) => {
  const today = t.dk(0);
  const previous = t.dk(-1);
  const added = t.dk(-2);
  const noteSelector = '.item.open input[data-f="note"]';
  const newNote = '由用户编辑的备注';
  const set = (weight) => [weight, 5, 0, true, false];
  const item = { name: '卧推', part: '胸', sets: [set(60), set(70)], note: '原备注',
    archiveMeta: { item: { source: '旧存档', data: [1, 2] } } };
  const local = { schemaVersion: 4, sessions: {
    [today]: { type: 'push', ab: 'A', updatedAt: 100, items: [item],
      feedback: { updatedAt: 123, pre: { fatigue: 0, painRecorded: true, pains: [{ site: '左膝部', score: 0 }] },
        archiveMeta: { feedback: { source: '历史反馈', data: ['x'] } } } },
    [previous]: { type: 'pull', ab: 'B', items: [{ ...item, sets: [set(40)] }] },
  }, templates: { push: { items: [item], archiveMeta: { template: ['本机'] } } } };
  const habits = [{ id: 'local', name: '本机习惯' }];
  const partial = { training: { schemaVersion: 4, sessions: {
    [today]: { type: 'push', updatedAt: 222, items: [{ name: '卧推', part: '胸', sets: [set(60), set('非法')] }] },
    [added]: { type: 'pull', items: [{ name: '新动作', part: '背', sets: [set(30)] }] },
  } }, habits: [{ id: 'incoming', name: '外来习惯' }] };
  const boot = () => {
    const app = t.boot({ seed: local, habits });
    app.click(app.$('[data-tab="train"]'));
    return app;
  };
  const raw = (app, key = STORE_KEY) => app.win.localStorage.getItem(key);
  const offer = async (app, readFile = async () => JSON.stringify(partial)) => {
    const input = app.$('#tImport');
    Object.defineProperty(input, 'files', { configurable: true, value: [{ text: readFile }] });
    input.dispatchEvent(new app.win.Event('change', { bubbles: true }));
    await new Promise(setImmediate);
  };
  const offerReady = async (app) => {
    await offer(app);
    t.eq(app.$('#impModal').hidden, false, '稳定存档可以预览');
    t.eq(app.$('#impMerge').disabled, false, '稳定存档允许追加');
  };
  const confirmAppend = (app) => app.click(app.$('#impMerge'));
  const edit = (app) => {
    const first = app.items()[0];
    if (!first.classList.contains('open')) app.click(first.querySelector('.itemhead'));
    const note = app.$(noteSelector);
    note.focus();
    app.setVal(note, newNote);
    return note;
  };
  const waitFor = async (condition, msg) => {
    for (let i = 0; i < 100; i++) {
      if (condition()) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error(msg);
  };
  const waitSaved = (app) => waitFor(() => app.stored().sessions[today].items[0].note === newNote, '备注未正常保存');
  const existingEqual = (s1, s2) => {
    for (const field of ['sessions', 'templates']) {
      for (const [key, value] of Object.entries(s1[field])) {
        deepStrictEqual(s2[field][key], value, '导入前后的已有对象不同 ' + field + '/' + key);
      }
    }
  };
  const refused = (app, s0, habitsRaw, note) => {
    t.eq(raw(app), s0, '导入被拒绝的瞬间训练存档逐字不变');
    t.eq(raw(app, HABIT_KEY), habitsRaw, '拒绝导入也不写习惯存档');
    t.eq(note.value, newNote, '拒绝导入时保留用户输入');
    t.eq(app.doc.activeElement, note, '拒绝导入时未强制失焦');
    t.eq(app.$('#impModal').hidden, true, '旧预览不可继续执行');
    t.contains(app.$('#toast').textContent, '完成编辑保存', '提示保存后重新选择');
  };

  // F02：已有待保存编辑，再选择残缺备份。
  const f02 = boot();
  const s0 = raw(f02);
  const habitStart = raw(f02, HABIT_KEY);
  const inProgress = edit(f02);
  await offer(f02);
  confirmAppend(f02);
  refused(f02, s0, habitStart, inProgress);
  deepStrictEqual(f02.stored().sessions[today].items[0].archiveMeta, item.archiveMeta);
  deepStrictEqual(f02.stored().sessions[today].feedback.archiveMeta, local.sessions[today].feedback.archiveMeta);
  await waitSaved(f02);
  const s1 = f02.stored();
  t.ok(s1.sessions[today].updatedAt > 100, '正常编辑保存可更新会话时间');
  t.eq(s1.sessions[today].feedback.updatedAt, 123, '备注编辑不改变反馈版本');
  await offerReady(f02);
  confirmAppend(f02);
  const s2 = f02.stored();
  existingEqual(s1, s2);
  t.eq(s2.sessions[added].items[0].sets[0][0], 30, '保存后重新选择可追加新日期');
  f02.close();

  // B18：预览先打开，再编辑，保持焦点通过脚本执行确认。
  const focused = boot();
  await offerReady(focused);
  const editing = edit(focused);
  confirmAppend(focused);
  refused(focused, s0, habitStart, editing);
  await waitSaved(focused);
  t.eq(focused.stored().sessions[added], undefined, '被拒绝的导入不会在防抖后补执行');
  focused.close();

  // 文件读取期间完成保存，也应重新选择文件。
  const reading = boot();
  edit(reading);
  let finishRead;
  await offer(reading, () => new Promise((resolve) => { finishRead = resolve; }));
  await waitSaved(reading);
  finishRead(JSON.stringify(partial));
  await new Promise(setImmediate);
  t.eq(reading.$('#impModal').hidden, true, '选择文件时仍待保存，即使读取较慢也不复用请求');
  t.eq(reading.stored().sessions[added], undefined, '异步文件读取没有引入导入写入');
  reading.close();

  const stale = boot();
  await offerReady(stale);
  edit(stale);
  await waitSaved(stale);
  const afterSave = raw(stale);
  confirmAppend(stale);
  t.eq(raw(stale), afterSave, '预览后正常保存导致旧预览失效');
  t.ok(stale.errors.some((e) => e.includes('预览后已更新')), '说明需要重新预览');
  stale.close();

  const cancelled = boot();
  await offerReady(cancelled);
  const cancelledEdit = edit(cancelled);
  cancelled.click(cancelled.$('#impCancel'));
  t.eq(raw(cancelled), s0, '取消既有预览不会代替正常保存');
  t.eq(cancelledEdit.value, newNote, '取消保留尚未保存的输入');
  await waitSaved(cancelled);
  t.eq(cancelled.stored().sessions[added], undefined, '取消后仅正常保存备注');
  cancelled.close();

  const saveFailure = boot();
  await offerReady(saveFailure);
  const nativeSet = saveFailure.win.Storage.prototype.setItem;
  saveFailure.win.Storage.prototype.setItem = function (key, value) {
    if (key === STORE_KEY) throw new Error('模拟备注保存失败');
    return nativeSet.call(this, key, value);
  };
  const failedEdit = edit(saveFailure);
  await waitFor(() => saveFailure.$('#tDataWarn').textContent.includes('模拟备注保存失败'), '未观察到保存失败');
  confirmAppend(saveFailure);
  t.contains(saveFailure.$('#toast').textContent, '保存失败', '定时器跑完但失败后不能继续导入');
  t.eq(raw(saveFailure), s0, '保存失败期间不覆盖训练存档');
  t.eq(raw(saveFailure, HABIT_KEY), habitStart, '保存失败期间不覆盖习惯存档');
  t.eq(failedEdit.value, newNote, '保存失败后输入仍在');
  await offer(saveFailure);
  t.eq(saveFailure.$('#impModal').hidden, true, '保存失败后重新选择也仍受保护');
  saveFailure.win.Storage.prototype.setItem = nativeSet;
  saveFailure.setVal(failedEdit, newNote);
  await waitSaved(saveFailure);
  await offerReady(saveFailure);
  saveFailure.close();

  const stable = boot();
  const pure = stable.stored();
  await offerReady(stable);
  const write = stable.win.Storage.prototype.setItem;
  stable.win.Storage.prototype.setItem = function (key, value) {
    if (key === HABIT_KEY) throw new Error('模拟导入第二次写入失败');
    return write.call(this, key, value);
  };
  confirmAppend(stable);
  t.eq(raw(stable), s0, '组合导入失败后回滚到稳定存档');
  t.eq(raw(stable, HABIT_KEY), habitStart, '组合导入失败后习惯字节不变');
  stable.win.Storage.prototype.setItem = write;
  await offerReady(stable);
  confirmAppend(stable);
  const afterStable = stable.stored();
  existingEqual(pure, afterStable);
  deepStrictEqual(afterStable.sessions[today].items[0].archiveMeta, item.archiveMeta);
  deepStrictEqual(afterStable.sessions[today].feedback.archiveMeta, local.sessions[today].feedback.archiveMeta);
  deepStrictEqual(afterStable.templates.push.archiveMeta, local.templates.push.archiveMeta);
  stable.close();
};
