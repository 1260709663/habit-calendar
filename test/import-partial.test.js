const { isDeepStrictEqual } = require('node:util');
const { STORE_KEY } = require('./helpers');
const HABIT_KEY = 'habit-calendar-v2';

module.exports.run = async (t) => {
  const dk = t.dk;
  const set = (weight, done = true) => [weight, 5, 0, done, false];
  const item = (sets) => ({ name: '卧推', part: '胸', sets });
  const day = (sets, fields = {}) => ({ type: 'custom', ab: 'B', updatedAt: 100, items: [item(sets)], ...fields });
  const plan = (id, label = id, color = '#123456') => ({ id, label, color });
  const baseFeedback = {
    updatedAt: 150,
    pre: { fatigue: 0, painRecorded: true, pains: [{ site: '左膝部', score: 0 }], note: '训练前备注' },
    post: { fatigue: 2, painRecorded: true, pains: [], note: '训练后备注', muscleFeedback: { 胸: 1 } },
  };
  const local = {
    schemaVersion: 4, abOn: false, plan: [plan('custom', '全身'), plan('second', '恢复', '#fedcba')],
    sessions: {
      [dk(0)]: day([set(60), set(70)], { feedback: baseFeedback, feel: 'hard', extra: { keep: [1, 2] } }),
      [dk(-1)]: day([set(60)], { feedback: baseFeedback }),
      [dk(-2)]: day([], { items: [], startAt: 1000, endAt: 2000, pausedMs: 50 }),
      [dk(-3)]: day([set(40, false)]),
      [dk(-4)]: day([], { items: [], feedback: baseFeedback }),
      [dk(-5)]: day([], { items: [], feedback: { updatedAt: 350,
        pre: { fatigue: null, painRecorded: false, pains: [], note: '' } } }),
    },
    templates: { custom: { items: [item([set(15)])], updatedAt: 50, extra: '本机模板' } },
    exercises: { 卧推: '胸' }, overrides: { 卧推: '肩' },
  };
  const habits = [{ id: 'habit-a', name: '本机习惯', days: { [dk(-1)]: 1 }, updatedAt: 100 }];
  const archive = (sessions, fields = {}) => ({ training: { schemaVersion: 4, sessions, ...fields } });
  const newer = { updatedAt: 200, feedback: { updatedAt: 500, pre: { fatigue: 8 } } };
  const partial = {
    ...archive({
      [dk(0)]: day([set(60), set('非法重量')], { ...newer, type: 'collision' }),
      [dk(-1)]: day([set(5)], { updatedAt: 99, feedback: { updatedAt: 999, pre: { fatigue: '非法', note: '入站备注' } } }),
      [dk(-2)]: day([set(10)], newer),
      [dk(-3)]: day([set(20)], { ...newer, updatedAt: 100 }),
      [dk(-4)]: day([set(30)], newer),
      [dk(-5)]: day([set(40)], newer),
      [dk(-7)]: day([set(50)], { type: 'fresh' }),
      [dk(-8)]: { feedback: { pre: { fatigue: 0 } } },
    }, {
      plan: [plan('collision'), plan('fresh'), plan('custom', '外来同名'), plan('unused')],
      templates: { custom: { items: [item([set(25)])], updatedAt: 100 }, gift: { items: [item([set(20)])] } },
      exercises: { 卧推: '背', 新动作: '背' }, overrides: { 卧推: '背', 新动作: '背' }, abOn: true,
    }),
    habits: [{ id: 'habit-a', name: '更新的习惯', days: { [dk(0)]: 1 }, updatedAt: 200 }],
  };
  const equal = (a, b, msg) => t.ok(isDeepStrictEqual(a, b), msg);
  const raw = (app, key = STORE_KEY) => app.win.localStorage.getItem(key);
  const offer = async (app, data) => {
    const input = app.$('#tImport');
    Object.defineProperty(input, 'files', { configurable: true, value: [{ text: async () => JSON.stringify(data) }] });
    input.dispatchEvent(new app.win.Event('change', { bubbles: true }));
    await new Promise(setImmediate);
    t.eq(app.$('#impModal').hidden, false, '可恢复备份显示预览');
    return app.$('#impInfo').textContent;
  };
  const merge = (app) => app.click(app.$('#impMerge'));

  const app = t.boot({ seed: local, habits });
  const preview = await offer(app, partial);
  t.contains(preview, '可恢复 8 天训练', '预览报告可恢复日期');
  t.contains(preview, '6 天与本机日期冲突', '预览报告冲突日期');
  t.contains(preview, '可追加 2 个新日期、1 个新模板', '预览报告实际追加数量');
  t.contains(preview, '1 个组和 1 处异常字段', '预览报告异常数量');
  t.contains(preview, '同日期训练和身体反馈不会被替换', '预览说明只追加规则');
  t.eq(app.$('#impReplace').disabled, true, '残缺备份禁止覆盖');
  const originalRaw = raw(app);
  const originalHabits = raw(app, HABIT_KEY);
  app.click(app.$('#impCancel'));
  t.eq(raw(app), originalRaw, '取消后训练存档不变');
  t.eq(raw(app, HABIT_KEY), originalHabits, '取消后习惯存档不变');
  await offer(app, partial);
  merge(app);
  const merged = app.stored();
  for (const key of Object.keys(local.sessions)) {
    equal(merged.sessions[key], local.sessions[key], '冲突日整份本机对象保留 ' + key);
  }
  equal(merged.sessions[dk(0)].feedback, baseFeedback, 'D03：零分、明确疼痛语义、版本、肌群及备注全部保留');
  t.eq(merged.sessions[dk(-7)].items[0].sets[0][0], 50, '追加可恢复的新日期');
  t.eq(merged.sessions[dk(-8)].type, 'custom', '无显式训练类型的新反馈使用本机训练日');
  equal(merged.plan.slice(0, local.plan.length), local.plan, '本机训练日顺序、颜色和名称保留');
  equal(merged.plan.map((p) => p.id), ['custom', 'second', 'fresh', 'gift'], '不引入自动回填、无引用或仅冲突日期的类型');
  t.eq(merged.abOn, false, '本机 A/B 开关保留');
  equal(merged.templates.custom, local.templates.custom, '较新的冲突模板也完整保留本机对象');
  t.eq(merged.templates.gift.items[0].sets[0][0], 20, '追加有效新模板');
  equal(merged.exercises, local.exercises, '残缺备份不改本机动作库');
  equal(merged.overrides, local.overrides, '残缺备份不改本机部位覆盖');
  const habit = JSON.parse(raw(app, HABIT_KEY)).habits[0];
  equal(habit.days, { [dk(-1)]: {done:true,at:null}, [dk(0)]: {done:true,at:null} }, '习惯仍按日期独立合并并保留旧版本未知');
  app.close();

  const reloaded = t.boot({ seed: merged });
  t.contains(reloaded.$('.daysum').textContent, '实际容量 650 kg', 'D02/B14：重新载入后实际容量仍为 650 kg');
  const repeated = await offer(reloaded, { training: partial.training });
  t.contains(repeated, '没有可追加的训练记录或模板', '重复导入提示训练存档不会更新');
  t.eq(reloaded.$('#impMerge').disabled, true, '没有追加内容时不允许无效写入');
  const saved = raw(reloaded);
  merge(reloaded);
  t.eq(raw(reloaded), saved, '重复导入保持训练存档逐字不变');
  reloaded.close();

  const habitsOnly = t.boot({ seed: local, habits });
  const habitsPreview = await offer(habitsOnly, {
    ...archive({ [dk(0)]: partial.training.sessions[dk(0)] }), habits: partial.habits,
  });
  t.contains(habitsPreview, '训练存档不会更新', '只有习惯可合并时不误报训练已更新');
  t.eq(habitsOnly.$('#impMerge').textContent, '仅合并习惯', '允许单独合并习惯');
  merge(habitsOnly);
  t.eq(raw(habitsOnly), originalRaw, '只合并习惯不重写训练存档');
  t.eq(JSON.parse(raw(habitsOnly, HABIT_KEY)).habits[0].name, '本机习惯', '同 ID 配置冲突保留本机');
  t.eq(JSON.parse(raw(habitsOnly, HABIT_KEY)).habits[0].days[dk(0)].done, true, '只合并习惯时新日期正常写入');
  habitsOnly.close();

  const external = t.boot({ seed: local });
  const externalPreview = await offer(external, { sessions: [
    { date: dk(0), split: 'Push A', exercises: [{ exercise: '卧推', sets: [{ reps: 5 }, { reps: '非法' }] }] },
    { date: dk(-7), split: 'Pull B', exercises: [{ exercise: '辅助引体',
      working_load: { value: 55, unit: 'lb', type: 'assistance' }, per_set_load: [44],
      sets: [{ reps: 5 }, { reps: 5 }] }] },
  ] });
  t.contains(externalPreview, '可追加 1 个新日期', '外部残缺转换使用同一追加策略');
  merge(external);
  equal(external.stored().sessions[dk(0)], local.sessions[dk(0)], '外部备份同日冲突也完整保留');
  const imported = external.stored().sessions[dk(-7)].items[0];
  t.eq(imported.assist, true, '外部助力类型保留');
  equal(imported.sets, [[20, 5, null, false, false], [25, 5, null, false, false]],
    '外部逐组磅重转换正确，组完成状态不变');
  external.close();

  const complete = t.boot({ seed: local });
  await offer(complete, archive({ [dk(0)]: day([set(80)], newer) }));
  merge(complete);
  const replaced = complete.stored().sessions[dk(0)];
  t.eq(replaced.items[0].sets[0][0], 80, '完整备份仍按训练版本更新');
  t.eq(replaced.feedback.pre.fatigue, 8, '完整备份仍按独立反馈版本更新');
  const afterComplete = complete.stored();
  complete.close();
  const clearFeedback = t.boot({ seed: afterComplete });
  await offer(clearFeedback, archive({ [dk(0)]: day([set(1)], { updatedAt: 10, feedback: {
    updatedAt: 600, pre: { fatigue: null, painRecorded: false, pains: [], note: '' },
  } }) }));
  merge(clearFeedback);
  t.eq(clearFeedback.stored().sessions[dk(0)].items[0].sets[0][0], 80, '完整备份的较旧训练不能替换较新训练');
  t.eq(clearFeedback.stored().sessions[dk(0)].feedback.pre.fatigue, null, '完整备份的显式反馈清除仍有效');
  t.eq(clearFeedback.stored().sessions[dk(0)].feedback.updatedAt, 600, '完整备份保留清除版本');
  clearFeedback.close();

  const rollback = t.boot({ seed: local, habits });
  await offer(rollback, partial);
  const storage = rollback.win.Storage.prototype;
  const native = storage.setItem;
  storage.setItem = function (key, value) {
    if (key === HABIT_KEY) throw new Error('模拟第二个键写入失败');
    return native.call(this, key, value);
  };
  merge(rollback);
  t.eq(raw(rollback), originalRaw, '组合写入失败回滚全部训练变化');
  t.eq(raw(rollback, HABIT_KEY), originalHabits, '组合写入失败保留习惯数据');
  rollback.close();

  const conflict = t.boot({ seed: local, habits });
  await offer(conflict, partial);
  const other = JSON.stringify({ ...local, note: '另一标签的更新' });
  conflict.win.localStorage.setItem(STORE_KEY, other);
  merge(conflict);
  t.eq(raw(conflict), other, '预览后另一标签写入时取消本次写入');
  t.eq(raw(conflict, HABIT_KEY), originalHabits, '版本冲突时习惯也不写入');
  t.ok(conflict.errors.some((err) => err.includes('另一个页面更新')), '提示刷新以处理版本冲突');
  conflict.close();
};
