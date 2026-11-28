module.exports.run = async (t) => {
  const set = (w, r, done = true, warm = false) => [w, r, null, done, warm];
  const lift = (sets, unit = '次', assist = false) => ({ name: '卧推', part: '胸', sets, unit, assist });
  const session = (...items) => ({ type: 'push', ab: 'A', items });
  const now = Date.now();
  const app = t.boot({ seed: { sessions: {
    [t.dk(-6)]: session(lift([set(300, 10, true, true), set(200, 10, false)]),
      lift([set(500, 10)], '秒'), lift([set(600, 10)], '次', true), lift([set(60, 10)])),
    [t.dk(-5)]: session(lift([set(425, 10, false), set(999, 10, true, true)])),
    [t.dk(-4)]: session(lift([set('Infinity', 10)])),
    [t.dk(-2)]: {
      ...session(lift([set(60, 10, false), set(70, 10, false)])),
      startAt: now - 4 * 3600000, endAt: now - 3 * 3600000,
    },
    [t.dk(0)]: session(lift([set(90, 10)])),
    [t.dk(1)]: session(lift([set(9999, 10)])),
  } } });
  const { $, $$, win, click, setVal, goDay, ensureOpen, checks, lastItem } = app;
  const badge = () => !!lastItem().querySelector('.prbadge') && lastItem().classList.contains('pr');
  const toast = () => $('#toast').classList.contains('show') ? $('#toast').textContent : '';
  const report = () => $('#tDay .repcard').textContent;
  const check = (i) => click(checks(0)[i]);
  const field = (i, f) => $('.setrow [data-s="' + i + '"][data-f="' + f + '"]');
  const commit = (el) => el.dispatchEvent(new win.Event('change', { bubbles: true }));

  goDay(-2);
  ensureOpen();
  t.contains($('.last').textContent, '60×10×1', '上次摘要应跳过仅有热身、未完成或无效成绩的日期');
  t.eq(badge(), false, '当前计划不得显示 PR');
  setVal(field(1, 'w'), 700);
  commit(field(1, 'w'));
  t.eq(badge(), false, '输入更高的计划重量不产生 PR');
  t.notContains(toast(), '新纪录', '输入更高的计划重量不应提示 PR');
  setVal(field(1, 'w'), 70);
  check(0);
  t.eq(badge(), false, '相同 e1RM 不构成 PR');
  t.eq($('#restBar').hidden, true, '已结束的训练补勾不启动组间休息');
  setVal(field(0, 'w'), 64);
  setVal(field(0, 'r'), 7.5);
  t.eq(badge(), false, '次数沿用整数规则');
  setVal(field(0, 'w'), 60);
  setVal(field(0, 'r'), 10);
  check(1);
  t.eq(badge(), true, '后续日期、热身、未完成和不同动作模式不能抬高历史基准');
  t.contains(toast(), 'e1RM 93.3', '完成真正突破纪录的组应发出 Epley 提示');
  t.contains(report(), '纪录🏆 卧推', '评估卡应使用同一结果');
  t.eq($('#endAsk').hidden, true, '已经结束的历史训练补勾后不再弹出结束确认');

  click(lastItem().querySelector('[data-act="chart"]'));
  t.contains($('#mPr').textContent, '3 次记录 · 估算 1RM 最高 120.0 kg', '趋势可展示后续有效历史，不计未来或无效记录');
  t.eq($$('#mChart circle').length, 3, '趋势每天只显示有效最佳组');
  t.notContains($('#mList').textContent, '300×10', '趋势忽略已完成的热身组');
  t.notContains($('#mList').textContent, '200×10', '趋势忽略未完成组');
  click($('#tClose'));

  check(1);
  t.eq(badge(), false, '取消完成后移除 PR');
  t.notContains(report(), '纪录🏆', '取消完成后评估卡移除 PR');
  check(1);
  const reps = field(1, 'r');
  setVal(reps, 3);
  t.eq(badge(), false, '编辑次数低于历史基准时立即移除 PR');
  setVal(reps, 10);
  t.eq(badge(), true, '编辑次数再次突破时即时恢复 PR');
  t.eq(field(1, 'r'), reps, '更新 PR 不替换输入框，保留编辑状态');
  commit(reps);
  t.contains(toast(), '新纪录', '编辑已完成组并确认时可提示纪录');
  setVal(field(1, 'w'), 50);
  t.eq(badge(), false, '编辑重量低于历史基准时移除 PR');
  t.notContains(toast(), '新纪录', '成绩失效时清除对应提示');
  setVal(field(1, 'w'), 72);
  setVal(field(1, 'r'), 3);
  t.eq(badge(), false, '72×3 与 60×10 的 Epley 分数相同');
  setVal(field(1, 'r'), 10);
  t.eq(badge(), true, '增加次数后重新确认突破');
  click(lastItem().querySelector('[data-act="delLastSet"]'));
  t.eq(badge(), false, '删除 PR 组后应按剩余组重新计算');
  t.notContains(report(), '纪录🏆', '删组后评估卡移除 PR');
  t.eq(app.errors.length, 0, '运行期报错: ' + app.errors.join(' | '));
  app.close();
};
