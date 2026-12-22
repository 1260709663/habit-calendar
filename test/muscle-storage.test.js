const { isDeepStrictEqual } = require('node:util');

module.exports.run = async (t) => {
  const dk = t.dk;
  const compositeName = 'Pallof Press（复合计数版本）';
  const compositeNote = '保留原有复合计数方式及备注';
  const work = (w, r) => [w, r, 0, true, false];
  const move = (name, part, sets, extra = {}) => ({ name, part, also: [], unit: '次', assist: false, note: '', sets, ...extra });
  const earlier = move('卧推', '胸', [work(100, 8), [50, 10, null, true, true]]);
  const original = move('杠铃平板卧推', '胸', [work(60, 6)]);
  const composite = move(compositeName, '核心', [work(9, 19)], { note: compositeNote });
  const day = (items, extra = {}) => ({ type: 'push', ab: 'B', items, ...extra });
  const seed = {
    schemaVersion: 4, overrides: { [compositeName]: '核心' }, exercises: { [compositeName]: '核心' },
    sessions: {
      [dk(-2)]: day([earlier]),
      [dk(-1)]: day([original, composite], { startAt: 1000, endAt: 2000, pausedMs: 5,
        feel: 'ok', updatedAt: 4000, feedback: {
          pre: { fatigue: 0, painRecorded: true, pains: [{ site: '左膝部', score: 0 }] },
          post: { muscleFeedback: { 胸: 8, 核心: 6 } },
        } }),
    },
  };
  const app = t.boot({ seed });
  const { $, $$, click, win, goDay, stored } = app;
  const equal = (a, b, msg) => t.ok(isDeepStrictEqual(a, b), msg);
  const historical = () => stored().sessions[dk(-1)];
  const role = (id) => $('[data-mapping-muscle="' + id + '"]');
  const saveMapping = (scope) => click($('#mappingForm button[value="' + scope + '"]'));
  const open = (i) => {
    if (!app.items()[i].classList.contains('open')) click(app.items()[i].querySelector('.itemhead'));
  };
  const openMapping = (i) => {
    open(i);
    click(app.items()[i].querySelector('[data-act="mapping"]'));
  };
  const change = (el, value) => {
    el.value = value;
    el.dispatchEvent(new win.Event('change', { bubbles: true }));
  };
  goDay(-1);
  equal(stored(), seed, '打开 v4 存档及查看历史时原存档按原样保留');
  t.eq(historical().items[1].name, compositeName, '保留完整的复合计数原始名称');
  t.contains($('#feedbackSummary').textContent, '胸 8/10 · 核心 6/10', '历史一级反馈完整显示');
  open(0);
  click(app.items()[0].querySelector('[data-act="chart"]'));
  t.eq($$('#mList .hist').length, 1, '别名趋势维持原历史名称身份');
  t.notContains($('#mList').textContent, '100×8', '标准同家族动作的历史不混入别名');
  click($('#tClose'));
  openMapping(1);
  t.eq($('[data-variant="countingMode"]').value, 'composite', 'Pallof 复合计数映射保留明确的计数变式');
  t.contains($('#mappingInfo').textContent, '标准建议', '旧历史首次查看是未确认的建议');
  click($('#mappingClose'));
  t.eq(historical().items[1].mappingVersion, undefined, '关闭查看没有批量保存历史快照');

  openMapping(0);
  role('sternocostal_chest').value = 'secondary';
  saveMapping('item');
  const snapshot = historical().items[0];
  t.eq(snapshot.mappingStatus, 'confirmed', '显式确认只保存本条历史记录');
  t.eq(snapshot.mappingVersion, 1, '映射快照固定使用 v1');
  equal(snapshot.muscles.primary, ['upper_chest'], '每个肌群只能保存一个角色');
  t.ok(snapshot.muscles.secondary.includes('sternocostal_chest'), '从主要改到次要后只保留次要');
  openMapping(0);
  role('sternocostal_chest').value = 'primary';
  role('upper_chest').value = 'secondary';
  $('[data-variant="position"]').value = 'supine';
  saveMapping('future');
  equal(historical().items[0], snapshot, '保存未来默认后已有快照深度相等');
  openMapping(0);
  click($('#mappingSwitch'));
  t.eq(role('sternocostal_chest').value, 'primary', '可查看已保存的未来默认');
  click($('#mappingClose'));
  t.eq(historical().items[1].mappingVersion, undefined, '普通保存也不批量写入其他历史映射');

  t.ok(!!$('[data-phase="post"] [data-muscle="upper_chest"]'), '训练后优先显示已完成组的细分主肌');
  change($('[data-phase="post"] [data-muscle="upper_chest"]'), '0');
  equal(historical().feedback.post.muscleFeedback, { 胸: 8, 核心: 6, upper_chest: 0 }, '保留旧评分并保存新细分的明确 0');
  t.eq(historical().feedback.pre.fatigue, 0, '疲劳 0 保留');
  t.eq(historical().feedback.pre.pains[0].score, 0, '疼痛 0 保留');
  t.eq(historical().feel, 'ok', '原训练感受保留');
  t.eq(historical().endAt, 2000, '编辑映射和反馈不改训练时间');
  t.eq(historical().ab, 'B', '保存后保留历史 A/B');
  equal(historical().items[1].sets, composite.sets, '原复合计数及已完成标记保留');
  t.eq(historical().items[1].note, compositeNote, '原复合计数备注保留');

  click($('#tplOpen'));
  click($('[data-tpl-save="push"]'));
  const tpl = stored().templates.push;
  equal(tpl.items[0].muscles, snapshot.muscles, '保存模板保留历史映射快照');
  t.eq(tpl.items[1].variant.countingMode, 'composite', '旧复合计数模板生成固定版本快照');
  t.eq(tpl.items[1].note, compositeNote, '复合计数模板保留必要备注');
  click($('#tplClose'));
  goDay(0);
  click($('#tDay [data-type="push"]'));
  click($('#copyLast'));
  let today = stored().sessions[dk(0)];
  equal(today.items[0].muscles, snapshot.muscles, '复制计划继承来源快照');
  t.eq(today.items[1].sets[0][1], 19, '复制复合计数不换算次数');
  t.eq(today.items[1].note, compositeNote, '复制复合计数保留原备注');
  t.ok(today.items.every((i) => i.sets.every((s) => s[3] === false)), '复制不带完成状态');
  t.eq(today.feedback.pre.fatigue, null, '复制不带身体反馈');
  click($('#tplOpen'));
  click($('[data-tpl-apply="push"]'));
  today = stored().sessions[dk(0)];
  equal(today.items[0].muscles, snapshot.muscles, '套用模板保留模板快照');
  t.eq(today.items[1].unit, '次', '套用复合计数保留原单位');
  app.addEx(original.name, '胸', 62, 7, 1);
  today = stored().sessions[dk(0)];
  equal(today.items[2].muscles.primary, ['sternocostal_chest'], '新记录采用已确认的未来映射');
  t.eq(today.items[2].variant.position, 'supine', '已确认变式写入新快照');

  let exportedBlob;
  win.URL.createObjectURL = (blob) => { exportedBlob = blob; return 'blob:synthetic'; };
  win.URL.revokeObjectURL = () => {};
  win.HTMLAnchorElement.prototype.click = () => {};
  click($('#tExport'));
  const exported = await new Promise((resolve, reject) => {
    const reader = new win.FileReader();
    reader.onload = () => resolve(JSON.parse(reader.result));
    reader.onerror = reject;
    reader.readAsText(exportedBlob);
  });
  const saved = stored();
  equal(exported.training, saved, '正式导出包含映射、变式和完整反馈');
  t.eq(app.errors.length, 0, '保存及导出过程无运行错误');
  app.close();

  const importFile = async (instance, data) => {
    const input = instance.$('#tImport');
    Object.defineProperty(input, 'files', { configurable: true, value: [{ text: async () => JSON.stringify(data) }] });
    input.dispatchEvent(new instance.win.Event('change', { bubbles: true }));
    await new Promise(setImmediate);
  };
  const reloaded = t.boot({ seed: saved });
  reloaded.goDay(-1);
  t.contains(reloaded.$('#feedbackSummary').textContent, '胸 8/10', '总结仍显示一级部位的主观刺激感');
  t.notContains(reloaded.$('#feedbackSummary').textContent, '上胸 0/10', '总结只展示一级部位，不重复列细分');
  equal(reloaded.stored(), saved, '刷新不改动已保存快照');
  const target = t.boot({ seed: { schemaVersion: 4, sessions: {} } });
  await importFile(target, exported);
  t.eq(target.$('#impModal').hidden, false, '新版正式导出可重新导入');
  target.click(target.$('#impReplace'));
  await new Promise((resolve) => setTimeout(resolve, 10));
  const roundtrip = target.stored();
  equal(roundtrip.sessions, saved.sessions, '完整导入后会话及分类反馈深度一致');
  equal(roundtrip.exerciseMappings, saved.exerciseMappings, '完整导入后未来默认深度一致');
  equal(roundtrip.templates.push.items.map((i) => i.muscles), saved.templates.push.items.map((i) => i.muscles),
    '完整导入后的模板保留角色');

  const oldTarget = t.boot({ seed });
  await importFile(oldTarget, exported);
  oldTarget.click(oldTarget.$('#impMerge'));
  const merged = oldTarget.stored();
  equal(merged.sessions[dk(-1)], saved.sessions[dk(-1)], '完整合并按原有版本规则保留较新映射与反馈');
  equal(merged.exerciseMappings, saved.exerciseMappings, '完整合并保留新增的未来默认');
  equal(merged.templates.push.items.map((i) => i.variant), saved.templates.push.items.map((i) => i.variant),
    '完整合并保留新增模板的变式');
  oldTarget.close();

  await importFile(reloaded, { training: { schemaVersion: 5, sessions: {
    [dk(-1)]: day([move('异源动作', '臀', [work(20, 5)])], { updatedAt: 9999999999999 }),
    [dk(-3)]: day([move('腿屈伸', '腿', [work(30, 5)], { ...snapshot, name: '腿屈伸', part: '腿',
      sets: [work(30, 5)], muscles: { primary: ['vasti'], secondary: [], stabilizer: [] } })]),
    [dk(-4)]: day([{ name: '无效', sets: 'invalid' }]),
  }, templates: { push: { items: [earlier], updatedAt: 9999999999999 } } } });
  t.eq(reloaded.$('#impReplace').hidden, true, '残缺导入不提供覆盖');
  reloaded.click(reloaded.$('#impMerge'));
  const appended = reloaded.stored();
  for (const [key, value] of Object.entries(saved.sessions)) equal(appended.sessions[key], value, '残缺导入保护所有原会话 ' + key);
  equal(appended.templates, saved.templates, '残缺导入保护已有模板的所有字段');
  equal(appended.exerciseMappings, saved.exerciseMappings, '残缺导入保护未来默认');
  equal(appended.sessions[dk(-3)].items[0].muscles.primary, ['vasti'], '可恢复的新日期及分类快照成功追加');
  target.close();
  reloaded.close();
};
