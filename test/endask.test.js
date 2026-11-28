/**
 * 打勾最后一组后的结束确认：弹层、拒绝、重复询问规则、确认结束
 */
module.exports.run = async (t) => {
  const dk = t.dk;
  const app = t.boot({ seed: { sessions: {}, exercises: {}, templates: {} } });
  const { $, click, items, addEx, ensureOpen, stored, goDay } = app;

  goDay(-6);
  addEx('深蹲', '腿', 100, 8, 2);
  ensureOpen();

  const cks = () => [...items()[0].querySelectorAll('.setcheck')];

  // 1. 只完成一组：不弹
  click(cks()[0]);
  t.eq($('#endAsk').hidden, true, '没做完不该弹结束确认');
  t.eq($('#restBar').hidden, false, '完成一组后启动组间休息');
  click($('#tDay [data-act="pauseTrain"]'));
  t.contains($('#restLabel').textContent, '休息暂停', '暂停训练也会暂停组间休息');
  click($('#tDay [data-act="resumeTrain"]'));
  t.eq($('#restBar').classList.contains('paused'), false, '继续训练应恢复组间休息');
  Object.defineProperty(app.doc, 'visibilityState', { value: 'visible' });
  for (let i = 0; i < 6; i++) click($('#restMinus'));
  t.ok(app.osc() > 0, '休息结束后仍触发提示音');

  // 2. 完成最后一组：弹，但不写结束时间
  click(cks()[1]);
  t.eq($('#endAsk').hidden, false, '打勾最后一组应弹出结束确认');
  t.contains($('#endAskDesc').textContent, '已完成 2/2 组 · 实际容量 1.6 吨', '弹层应显示完成组数和容量');
  t.eq(stored().sessions[dk(-6)].endAt, 0, '未确认前不该写结束时间');

  // 3. 点「还没完」：关闭，继续计时
  click($('#endNo'));
  t.eq($('#endAsk').hidden, true, '点「还没完」应关闭弹层');
  t.eq(stored().sessions[dk(-6)].endAt, 0, '点「还没完」不该结束计时');
  t.ok(!!$('#trainClock'), '点「还没完」应继续保持训练中');

  // 4. 取消再打勾：同一批动作不重复询问
  click(cks()[0]);
  click(cks()[0]);
  t.eq($('#endAsk').hidden, true, '同一批动作取消再打勾不该重复询问');

  // 5. 新增动作并做完：再次询问
  addEx('腿弯举', '腿', 30, 12, 2);
  ensureOpen();
  const cks2 = () => [...items().slice(-1)[0].querySelectorAll('.setcheck')];
  click(cks2()[0]);
  click(cks2()[1]);
  t.eq($('#endAsk').hidden, false, '新增动作做完后应再次询问');

  // 6. 确认结束
  const confirmAt = Date.now();
  click($('#endYes'));
  t.eq($('#endAsk').hidden, true, '点结束应关闭弹层');
  const endAt = stored().sessions[dk(-6)].endAt;
  t.ok(endAt >= confirmAt && endAt <= Date.now(), '结束时间以点击确认为准');
  t.ok(!!$('#tDay .repcard'), '结束后应出现评估卡');
  t.eq($('#trainClock'), null, '结束后不该还有运行中的时钟');

  app.close();
};
