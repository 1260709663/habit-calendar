module.exports.run = async (t) => {
  const now = Date.now();
  const app = t.boot({ seed: {
    schemaVersion: 3,
    sessions: {
      [t.dk(-7)]: {
        type: 'legs', ab: 'A', items: [
          { name: '腿举', part: '腿', sets: [[60, 10, null, true], [10000, 10, 0, false]] },
          { name: '高位下拉', part: '背', sets: [[8000, 10, 0, false]] },
        ],
      },
      [t.dk(0)]: {
        type: 'legs', ab: 'A', startAt: now - 4 * 3600000, endAt: now - 3 * 3600000,
        items: [{ name: '深蹲', part: '腿', sets: [[60, 10, null, true], [60, 10, 1, true], [60, 10, 8, false]] }],
      },
    },
  } });
  const { $, $$, click, setVal, checks, ensureOpen, lastItem, stored } = app;
  const summary = () => $('#tDay .daysum').textContent;
  const report = () => $('#tDay .repcard').textContent;
  const week = () => $('#tWeek .weektotal')?.textContent;
  const recovery = (p) => $('#tBody .rrow[data-part="' + p + '"] b').textContent;
  const legLoad = () => Number($('#tBody .rrow[data-part="腿"]').dataset.fLoad);
  // 深蹲与腿举都跨多个肌群，属复合动作，F1 使用复合半衰期 45 小时。
  const expectedLoad = (currentSets) => currentSets * 2 ** (-(Date.now() - (now - 3 * 3600000)) / (45 * 3600000)) +
    2 ** (-(Date.now() - new Date(t.dk(-7) + 'T12:00:00').getTime()) / (45 * 3600000));
  const field = (n, f) => $$('#tDay .setrow')[n].querySelector('[data-f="' + f + '"]');

  t.contains(summary(), '部分工作组未勾选', '结束后日汇总只保留未勾选提示');
  t.notContains(summary(), '实际容量', '结束后日汇总不再重复展示容量');
  t.contains(report(), '1.2 吨', '60×10 完成两组，实际容量应为 1200 kg');
  t.eq(lastItem().querySelector('.isets').textContent, '60×10×3', '动作摘要保留全部计划组');
  t.contains(report(), '已完成 2/3 组', '评估卡应显示完成率');
  t.contains(report(), '比上次 +100%', '两次容量均只累计已完成组');
  t.notContains(report(), '上次还有 背', '上次计划部位不应出现在实际部位对比');
  t.contains(report(), '1 组 RIR≤1', '缺失 RIR 不应当作 0');
  t.notContains(report(), 'RIR≥4', '未完成组的 RIR 不参与评估');
  t.contains(week(), '本周 1 练 · 已完成 2 组 · 实际容量 1.2 吨', '周统计只计两组工作组');
  t.ok(Math.abs(legLoad() - expectedLoad(2)) < 0.002, 'F1 计入当前两组和历史一组');
  t.eq(recovery('背'), '未记录', '计划组不产生部位残余负荷');

  ensureOpen();
  setVal(field(2, 'w'), 10000);
  setVal(field(2, 'rir'), 0);
  t.contains(report(), '1.2 吨', '极高的计划重量不应影响实际统计');
  t.contains(week(), '1.2 吨', '修改计划组不应改变周容量');
  t.contains(report(), '1 组 RIR≤1', '计划组填 0 不应改变强度分布');

  click(lastItem().querySelector('[data-act="warm"]'));
  click($('[data-wk="1"]'));
  click(checks(0)[0]);
  t.contains(report(), '已完成 2/3 组', '热身组不进入完成率分子和分母');
  t.contains(report(), '1.2 吨', '已完成的热身组不计容量');
  t.contains(report(), '含 1 组热身', '应保留热身组数量提示');

  setVal(field(1, 'w'), 120);
  setVal(field(1, 'rir'), 0);
  t.contains(report(), '1.8 吨', '编辑已完成组应刷新实际容量');
  t.contains($('#tDay .trainbar').textContent, '1 小时 0 分', '编辑已完成组应保留训练时长');
  t.contains(week(), '1.8 吨', '编辑已完成组应刷新周统计');
  t.contains(lastItem().querySelector('.itemvol').textContent, '1.8 吨', '动作详情应刷新实际容量');
  t.contains(report(), '比上次 +200%', '编辑已完成组应刷新历史对比');
  t.contains(report(), '2 组 RIR≤1', '显式 RIR 0 应参与评估');
  setVal(field(1, 'rir'), '');
  t.contains(report(), '1 组 RIR≤1', '清空 RIR 应立即从评估移除');
  const live = [summary(), report(), lastItem().querySelector('.isets').textContent];
  click(lastItem().querySelector('.itemhead'));
  ensureOpen();
  t.eq(JSON.stringify([summary(), report(), lastItem().querySelector('.isets').textContent]), JSON.stringify(live),
    '局部输入和完整重渲染的评估卡及 W 前缀应一致');

  click(checks(0)[1]);
  t.contains(report(), '已完成 1/3 组', '取消勾选应减少已完成组数');
  t.contains(report(), '600 kg', '取消后仅剩 600 kg');
  t.contains(week(), '已完成 1 组 · 实际容量 600 kg', '取消勾选应立即刷新周统计');
  t.contains($('#tDay .bodybox .rgrid').textContent, '腿1 组', '人体部位统计应同步减少');
  t.ok(Math.abs(legLoad() - expectedLoad(1)) < 0.002, '取消勾选应立即降低部位残余负荷');
  click(checks(0)[2]);
  t.eq($('#tDay .bodybox'), null, '只剩热身完成时不应显示实际训练部位');
  t.eq($('#tPill').textContent, '本周 0 练', '没有已完成工作组的日期不计入周训练次数');
  t.contains(report(), '0 kg', '只剩热身完成时实际容量为零');
  t.eq(stored().sessions[t.dk(0)].endAt > 0, true, '取消勾选不应重开早已结束的训练');
  t.eq(app.errors.length, 0, '运行期报错: ' + app.errors.join(' | '));
  app.close();
};
