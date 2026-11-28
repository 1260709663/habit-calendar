const { STORE_KEY } = require('./helpers');

module.exports.run = async (t) => {
  const dk = t.dk;
  const now = Date.now();
  const move = (sets, name = '卧推') => ({ name, part: '胸', sets });
  const session = (items, extra = {}) => ({ type: 'push', ab: 'A', items, ...extra });
  const plan = session([move([[90000, 5, null, false, false], [50000, 5, null, true, true]])]);
  const planned = t.boot({ seed: { sessions: { [dk(-1)]: plan } } });
  t.eq(planned.$('#tDay .tbtn.on').dataset.type, 'push', '只有纯计划日期时不会推进轮转');
  t.eq(planned.$('#tPill').textContent, '本周 0 练', '计划与热身不计入周训练');
  planned.goDay(-1);
  t.contains(planned.$('#tDays .sel').getAttribute('aria-label'), '有计划', '日历标记计划日期');
  planned.goDay(0);
  planned.click(planned.$('#copyLast'));
  t.eq(planned.stored().sessions[dk(0)].items[0].sets[1][0], 90000, '计划日期依然可作为复制来源');
  planned.close();

  const complete = session([move([[30, 5, null, true, false]])],
    { startAt: now - 4 * 3600000, endAt: now - 3 * 3600000, ab: 'B' });
  const evaluation = t.boot({ seed: { sessions: {
    [dk(-2)]: session([move([[20, 5, null, true, false]])], { ab: 'B' }),
    [dk(-1)]: { ...plan, ab: 'B' },
    [dk(0)]: complete,
  } } });
  t.contains(evaluation.$('.repcard').textContent, '比上次 +50%', '评估跳过较近的纯计划日期');
  t.contains(evaluation.$('#tDays .today').getAttribute('aria-label'), '已训练', '日历区分实际训练日期');
  evaluation.click(evaluation.$('#planEdit'));
  evaluation.click(evaluation.$('#abSwitch'));
  const hidden = t.boot({ seed: evaluation.stored() });
  t.eq(hidden.$('#tDay .ab'), null, '关闭 A/B 时隐藏轮次');
  hidden.click(hidden.$('#planEdit'));
  hidden.click(hidden.$('#abSwitch'));
  t.eq(hidden.$('#tDay .ab .on').textContent, 'B', '刷新后重新开启仍恢复 B 标签');
  t.eq(hidden.stored().sessions[dk(-2)].ab, 'B', '历史标签也保留');
  hidden.close();
  evaluation.close();

  const oldEnd = now - 3 * 86400000;
  const timers = t.boot({ seed: { sessions: {
    [dk(-3)]: session([move([[30, 5, null, false, false]])], { startAt: oldEnd - 3600000, endAt: oldEnd }),
    [dk(-2)]: session([move([[30, 5, null, false, false]])]),
    [dk(-1)]: session([move([[30, 5, null, false, false]])]),
  } } });
  for (const d of [-3, -2, -1]) {
    timers.goDay(d);
    timers.ensureOpen();
    timers.click(timers.checks(0)[0]);
    t.eq(timers.$('#endAsk').hidden, d === -3, '结束确认按日期和训练状态判定 ' + d);
    if (d !== -3) timers.click(timers.$('#endNo'));
  }
  t.eq(timers.stored().sessions[dk(-3)].endAt, oldEnd, '补勾历史组保留原结束时间');
  timers.goDay(0);
  timers.click(timers.$('[data-act="startTrain"]'));
  timers.click(timers.$('[data-act="stopTrain"]'));
  const timedEnd = timers.stored().sessions[dk(0)].endAt;
  const timedReload = t.boot({ seed: timers.stored() });
  t.ok(!!timedReload.$('[data-act="editTrain"]'), '仅计时的会话重载后仍显示已结束');
  t.eq(timedReload.stored().sessions[dk(0)].endAt, timedEnd, '仅计时的结束时间不丢失');
  timedReload.close();
  timers.close();

  const importApp = t.boot({ seed: { schemaVersion: 4,
    plan: [{ id: 'push', label: '<b>x', color: '#4f8cff' }],
    overrides: { 卧推: '肩' }, sessions: { [dk(-1)]: complete },
  } });
  const { $, click, win } = importApp;
  click($('#tplOpen'));
  t.eq($('#tplList .tplhead > b').textContent, '<b>x日', '模板名称按纯文本展示');
  t.eq($('#tplList .tplhead > b b'), null, '模板标题没有解析成嵌套元素');
  click($('#tplClose'));
  const importFile = async (data, action) => {
    const input = $('#tImport');
    Object.defineProperty(input, 'files', { configurable: true, value: [{ text: async () =>
      typeof data === 'string' ? data : JSON.stringify(data) }] });
    input.dispatchEvent(new win.Event('change', { bubbles: true }));
    await new Promise(setImmediate);
    t.eq($('#impModal').hidden, false, '有效文件显示确认菜单');
    click($(action));
  };
  await importFile({ training: {
    schemaVersion: 4, overrides: { 卧推: '胸', 划船: '背' },
    plan: [{ id: 'custom', label: '自定义', color: '#123456' }, { id: 'push', label: '外来推', color: '#222222' }],
    templates: { custom: { items: [move([[50, 5]])] } },
    sessions: { [dk(-2)]: session([move([[55, 5]])], { type: 'custom' }) },
  } }, '#impMerge');
  const merged = importApp.stored();
  t.eq(merged.overrides.卧推, '肩', '同名覆盖使用本机配置');
  t.eq(merged.overrides.划船, '背', '保留外来的部位覆盖');
  t.eq(merged.plan[0].label, '<b>x', '保留本机排序和配置');
  t.ok(merged.plan.some((p) => p.id === 'custom' && p.label === '自定义' && p.color === '#123456'), '保留外来训练日名称和颜色');
  t.eq(merged.templates.custom.items[0].sets[0][0], 50, '保留外来模板');

  await importFile({ sessions: [{ date: dk(-2), split: 'Pull A', exercises: [
    { exercise: '辅助引体向上', working_load: { type: 'assistance', value: 25, unit: 'kg' }, sets: [{ reps: 8 }] },
    { exercise: '另一动作', working_load: { type: 'assistance', value: 55, unit: 'lb' },
      per_set_load: [44], sets: [{ reps: 5 }, { reps: 7 }] },
  ] }] }, '#impReplace');
  const items = importApp.stored().sessions[dk(-2)].items;
  t.eq(items[0].sets[0][0], 25, '结构化助力进入组数据');
  t.eq(items[0].sets[0][3], false, '导入的组仍待用户确认完成');
  t.eq(items[1].assist, true, '助力依据源字段，且不依赖动作名称');
  t.eq(items[1].sets[0][0], 20, '逐组磅值转换为公斤');
  t.eq(items[1].sets[1][0], 25, '缺少逐组数据时使用默认助力');
  importApp.close();

  const raw = '{"sessions":{"' + dk(0) + '":{"type":"push","items":[{"name":"卧推","part":"胸","sets":' +
    '[[1e308,5,null,true,false],[1e309,5,null,true,false],[50,5,null,true,false]]}]}}}';
  const numbers = t.boot({ raw });
  t.contains(numbers.$('#tDataWarn').textContent, '2 个无效训练组', '异常数值隔离并提示');
  t.contains(numbers.$('.daysum').textContent, '实际容量 250 kg', '计算只使用合法训练组');
  t.notContains(numbers.$('#tWeek').innerHTML, 'NaN', '周柱宽保持有限数值');
  t.eq(numbers.win.localStorage.getItem(STORE_KEY + '-quarantine'), raw, '保留异常训练组所在的原始数据');
  numbers.ensureOpen();
  const weight = numbers.$('.setrow input[data-f="w"]');
  numbers.setVal(weight, '1e308');
  weight.dispatchEvent(new numbers.win.Event('change', { bubbles: true }));
  t.eq(weight.value, '50', '超范围编辑被拒绝并恢复已保存值');
  numbers.close();
};
