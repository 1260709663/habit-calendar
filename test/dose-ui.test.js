const { STORE_KEY } = require('./helpers');

module.exports.run = async (t) => {
  const done = (rir) => [45, 8, rir, true, false];
  const item = (name, part, sets, extra = {}) => ({ name, part, sets, ...extra });
  const day = (...items) => ({ type: 'push', ab: 'B', startAt: 1000, endAt: 3000, updatedAt: 5000, items });
  const seed = { schemaVersion: 5, sessions: {
    [t.dk(0)]: day(item('上斜卧推', '胸', [done(0), done(2), done(null)]),
      item('坐姿器械划船', '背', [done(null)]), item('平板支撑', '核心', [[0, 30, null, true, false]], { unit: '秒' })),
    [t.dk(-7)]: day(item('上斜卧推', '胸', [done(5)])),
    [t.dk(-14)]: day(item('跑步机', '有氧', [[0, 2, null, true, false]], { unit: '分' })),
    [t.dk(1)]: day(item('上斜卧推', '胸', [done(10), done(10)])),
  } };
  const app = t.boot({ seed });
  const { $, win, click } = app;
  const bytes = () => win.localStorage.getItem(STORE_KEY);
  const orig = bytes();
  const group = (part) => $('#tWeek [data-muscle-group="' + part + '"]');
  const summary = (part) => group(part).querySelector('summary').textContent;
  const changePeriod = (period) => {
    const input = $('#dosePeriod');
    input.value = period;
    input.dispatchEvent(new win.Event('change', { bubbles: true }));
  };
  t.eq($('#dosePeriod').value, 'week', '默认本周');
  t.contains($('#tWeek .weektotal').textContent, '本周 1 练', '默认统计排除未来');
  t.contains($('[data-dose-overview]').textContent, '抗阻 4 组 · 稳定训练 1 组', '默认总览区分训练类型');
  t.contains(summary('胸'), '已分类折算 3 组', '默认显示一级折算');
  t.contains(summary('背'), '已分类折算 0 组 · 另有 1 组主要细分待确认', '显示待确认和已分类零组');
  t.eq($('#tWeek [data-dose-legacy]'), null, '移除旧导航部位分表');
  t.notContains($('#tWeek').textContent, '原一级部位统计', '不再显示旧统计入口');
  t.contains($('#tWeek .weektotal').textContent, '实际容量', '总览保留实际容量');

  click(group('胸').querySelector('summary'));
  const muscle = () => $('#tWeek [data-dose-muscle="sternocostal_chest"]');
  click(muscle().querySelector('summary'));
  t.contains(muscle().textContent, '已分类折算 1.5 组', '肌群细分折算');
  t.contains(muscle().textContent, 'RIR 0 0.5 折算组', '显示 RIR 0 折算');
  t.contains(muscle().textContent, '未记 RIR 0.5 折算组', '显示缺失 RIR 折算');
  t.contains(muscle().textContent, '上斜卧推', '显示动作贡献');
  t.ok($('#tWeek [data-dose-muscle="latissimus"]'), '待分类肌群有详情');
  t.contains($('#tWeek [data-dose-muscle="latissimus"]').textContent, '坐姿器械划船', '细分详情同时显示待确认动作');

  const trend = () => muscle().querySelector('[data-dose-trend]');
  click(trend().querySelector('summary'));
  await new Promise((resolve) => setTimeout(resolve, 10));
  t.eq(trend().querySelectorAll('li').length, 8, '显示八周明细');
  t.contains(trend().textContent, '当前周，未完整', '趋势明确当前周不完整');
  t.contains(trend().textContent, '暂无已完成记录', '趋势标记缺失周');

  changePeriod('days7');
  t.contains(summary('胸'), '已分类折算 3 组', '最近七天不含第八天');
  changePeriod('days28');
  t.contains(summary('胸'), '已分类折算 4 组', '28 天纳入更早记录');
  t.contains(group('胸').textContent, '最近28天平均每7天记录量 1 折算组', '正确显示 28 日均量');
  t.contains($('#tWeek').textContent, '可观察的完成日期跨度', '说明观察跨度');
  t.contains($('[data-dose-overview]').textContent, '有氧 1 条，记录时长 2 分钟', '总览时长单位正确');
  click($('#tBody .rrow[data-part="胸"]'));
  t.contains($('#bodyMuscleDetail').textContent, '最近28天', '人体图跟随统计范围');
  t.contains($('#bodyMuscleDetail').textContent, '已分类折算 4 组', '人体图和 28 日科学统计同口径');
  click($('#tDay .bodybox .rrow[data-part="胸"]'));
  t.contains($('#dayMuscleDetail').textContent, '已分类折算 3 组', '当日人体图只用当前训练');
  t.contains($('#tDay .repcard').textContent, '记录负重容量 1080 kg·次', '报告按动作列出适用记录容量');
  t.eq(bytes(), orig, '展开、趋势、换窗口、人体图均不写原存档或改变更新时间');
  t.eq(app.errors.length, 0, '统计交互无运行错误');
  app.close();

  const empty = t.boot({ seed: { schemaVersion: 5, sessions: { [t.dk(0)]:
    day(item('卧推', '胸', [[60, 10, 0, false, false]])) } } });
  t.contains(empty.$('#tWeek').textContent, '暂无已完成记录', '只有计划组时正确展示空状态');
  t.contains(empty.$('#tWeek').textContent, '抗阻 RIR 记录覆盖率 —', '无抗阻时使用破折号');
  t.eq(empty.$$('#tWeek [data-muscle-group]').length, 0, '空窗口不铺开无意义的零组');
  empty.close();
};
