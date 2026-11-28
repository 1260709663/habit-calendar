const { STORE_KEY } = require('./helpers');

module.exports.run = (t) => {
  const now = Date.now();
  const today = t.dk(0);
  const yesterday = t.dk(-1);
  const set = (done, rir = 2) => [20, 8, rir, done, false];
  const seed = { schemaVersion: 5, sessions: {
    [today]: { type: 'legs', updatedAt: now - 50000, startAt: Math.max(now - 30000, new Date(today + 'T00:00:00').getTime()), items: [
      { name: '腿屈伸', part: '腿', sets: [set(true), set(false), set(false)] },
    ], feedback: { pre: { fatigue: 0, painRecorded: true, pains: [{ site: '膝部', score: 1 }] } } },
    [yesterday]: { type: 'push', items: [{ name: '器械推胸', part: '胸', sets: [set(true)] }],
      feedback: { post: { fatigue: 7, painRecorded: true, pains: [], muscleFeedback: { 胸: 0 } }, updatedAt: now } },
  } };
  const app = t.boot({ seed });
  const { $, click, win } = app;
  click($('[data-tab="train"]'));
  const overall = () => Number($('[data-f-overall]').dataset.fLoad);
  const part = (name) => $('#tBody .rrow[data-part="' + name + '"]');
  const body = () => $('#tBody').textContent;
  const raw = () => win.localStorage.getItem(STORE_KEY);
  const phase = (name, selector) => $('#tDay [data-phase="' + name + '"] ' + selector);
  const openDetail = (name) => click($('#tBody [data-f-detail="' + name + '"] > summary'));
  const change = (selector, value) => {
    const el = typeof selector === 'string' ? $(selector) : selector;
    el.value = value;
    el.dispatchEvent(new win.Event('change', { bubbles: true }));
  };

  t.contains(body(), '整体抗阻残余负荷', 'F1 默认总览');
  t.contains(body(), '训练后疲劳 7/10（' + yesterday + '）', '历史反馈保留日期语义');
  t.contains(body(), '今天该阶段未记录', '历史疲劳没有被当作今天的分数');
  t.contains(body(), '查询时刻的主观状态未知', '查询时刻未观察');
  t.contains(body(), '含进行中或暂停训练的临时输入', '正在训练有时间精度提示');
  t.eq(part('腿').querySelector('b').textContent, '1.0', '腿部最大值而非相加');
  t.eq(part('臀').querySelector('b').textContent, '未记录', '臀部不借用腿部');
  t.eq(part('小腿').querySelector('b').textContent, '未记录', '小腿不借用腿部');
  t.eq(part('胸').querySelector('b').textContent, '待细分', '没有分类负荷时保留待细分');
  t.notContains(body(), '需要休息', '图例不再输出固定训练许可');
  t.notContains(body(), '已恢复', '图例不再输出旧恢复等级');

  const snapshot = raw();
  const initial = overall();
  click(part('胸'));
  t.contains($('#bodyFatigueDetail').textContent, '胸 · 当前 F1 局部负荷', '人体图部位入口显示 F1');
  t.contains($('#bodyFatigueDetail').textContent, '一级部位反馈 · ' + yesterday + ' 训练后 0/10', '并列显示原一级反馈');
  t.contains($('#bodyFatigueDetail').textContent, '器械推胸', '显示关联待细分动作');
  t.contains($('#bodyMuscleDetail').textContent, '本周', '同时可以看 D1 当前窗口');
  click(part('腿'));
  openDetail('muscle-vasti');
  openDetail('scenarios-vasti');
  openDetail('channels');
  $('#fatigueHours').focus();
  change('#fatigueHours', '24');
  t.eq($('#fatigueHours').value, '24', '切换 S0 按小时的窗口');
  t.eq(win.document.activeElement.id, 'fatigueHours', '统计控件刷新后保留焦点');
  t.eq($('[data-f-detail="scenarios-vasti"]').open, true, '打开的 F1 详情保留');
  const beforeD1 = overall();
  change('#dosePeriod', 'days28');
  t.eq(overall(), beforeD1, 'D1 切换不会改变 F1 当前结果');
  t.contains($('#bodyMuscleDetail').textContent, '最近28天', 'D1 人体详情随统计窗口更新');
  t.eq(raw(), snapshot, '选择部位、展开和切换只读');

  app.ensureOpen();
  click(app.checks(0)[1]);
  t.ok(overall() > initial + 0.99, '勾选普通工作组立即增加整体抗阻输入');
  click($('#tDay [data-act="pauseTrain"]'));
  t.contains(body(), '含进行中或暂停训练的临时输入', '暂停时继续可见');
  click($('#tDay [data-act="resumeTrain"]'));
  app.ensureOpen();
  const rir = $('#tDay [data-f="rir"][data-s="0"]');
  rir.focus();
  const beforeRir = overall();
  app.setVal(rir, 0);
  t.ok(Math.abs(overall() - beforeRir - 0.25) < 0.001, '已完成组 RIR 从 2 到 0 即时增加 0.25');
  t.eq(win.document.activeElement, rir, '更新 F1 不打断训练表单焦点');
  t.eq($('[data-f-detail="scenarios-vasti"]').open, true, '修改 RIR 保留展开详情');
  click($('#tDay [data-act="stopTrain"]'));
  t.notContains(body(), '含进行中或暂停训练的临时输入', '正式结束后取消临时标记');
  t.contains(body(), '记录的结束时间 1 次', '正式结束后采用实际结束时间');
  const afterStop = overall();
  change(phase('post', '[data-feedback="fatigue"]'), '4');
  t.contains(body(), '同次训练疲劳变化 +4', '最近主观疲劳显示 +4');
  change(phase('post', '[data-feedback="pick"]'), 'custom');
  phase('post', '[data-custom-site]').value = '膝部';
  click(phase('post', '[data-feedback-act="add"]'));
  change(phase('post', '[data-feedback="pain"]'), '3');
  t.contains(body(), '训练前 1/10 · 训练后 3/10 · 变化 +2', '同一部位疼痛即时变化');
  t.ok(Math.abs(overall() - afterStop) < 0.001, '修改反馈不改变 F1 输入');
  app.goDay(-1);
  t.contains(body(), '参考日期 ' + yesterday, '查看另一个日期时更新基线参考日');
  t.contains(body(), '基线数据不足', '不足 7 次显示不足');
  const dwell = raw();
  Object.defineProperty(win.document, 'hidden', { value: false });
  win.document.dispatchEvent(new win.Event('visibilitychange'));
  t.eq(raw(), dwell, '恢复可见的刷新不写存档');
  t.eq(app.errors.length, 0, '界面交互无运行错误');
  app.close();
};
