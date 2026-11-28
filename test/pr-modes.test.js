module.exports.run = async (t) => {
  const set = (w, r, done = true, warm = false) => [w, r, null, done, warm];
  const move = (name, sets, unit = '次', assist = false) => ({ name, part: '背', sets, unit, assist });
  const assist = (sets) => move('辅助引体向上', sets, '次', true);
  const day = (...items) => ({ type: 'pull', ab: 'A', items });
  const app = t.boot({ seed: { sessions: {
    [t.dk(-6)]: day(assist([set(40, 8), set(0, 99, false), set(5, 30, true, true)]),
      move('辅助引体向上', [set(0, 100)]), move('划船', [set(500, 30)])),
    [t.dk(-5)]: day(assist([set(50, 12)]), move('划船', [set(0, 30)], '秒')),
    [t.dk(-4)]: day(move('划船', [set(0, 0.5), set(0, 1), set(0, 10, false)], '分')),
    [t.dk(0)]: day(
      assist([set(40, 8), set(40, 9, false), set(50, 7, false), set(0, 5, false)]),
      move('划船', [set(0, 2), set(0, 5, false)], '分'),
      move('无历史动作', [set(500, 10, false), set(100, 10, true, true)]),
      move('自重动作', [set(0, 10)]),
      move('辅助引体向上', [set(30, 8)]),
      move('首次负重动作', [set(100, 10)]),
    ),
  } } });
  const { $, $$, click, setVal, items, checks } = app;
  const badge = (i) => items()[i].classList.contains('pr');
  const openItem = (i) => {
    if (!items()[i].classList.contains('open')) click(items()[i].querySelector('.itemhead'));
  };
  const chart = (i) => {
    openItem(i);
    click(items()[i].querySelector('[data-act="chart"]'));
  };
  const closeChart = () => click($('#tClose'));

  openItem(0);
  t.eq(badge(0), false, '辅助重量和次数均相同不破纪录');
  click(checks(0)[2]);
  t.eq(badge(0), false, '被历史组同时以更低助力和更多次数超过，不构成纪录');
  click(checks(0)[1]);
  t.eq(badge(0), true, '相同助力但更多次数构成纪录，即使另一历史组在更高助力下做过更多次');
  t.contains($('#toast').textContent, '辅助 40 kg × 9', '辅助提示使用助力单位');
  click(checks(0)[1]);
  click(checks(0)[3]);
  t.eq(badge(0), true, '较低助力的另一组仍可按原规则构成纪录');
  chart(0);
  t.contains($('#mPr').textContent, '最低辅助 0 kg', '明确完成的零助力可显示为 0 kg 助力');
  t.notContains($('#mPr').textContent, '1RM', '辅助趋势没有 1RM 指标');
  t.ok(!!$('#mChart svg[aria-label="辅助重量趋势"]'), '辅助曲线的无障碍标签正确');
  t.notContains($('#mList').textContent, '0×100', '同名普通动作不应混入辅助历史');
  closeChart();

  openItem(1);
  t.eq(badge(1), false, '计时组不进入负重 PR');
  t.contains(items()[1].querySelector('.last').textContent, '0.5/1分', '历史摘要按实际完成时长和原单位展示');
  chart(1);
  t.eq($$('#mList .hist').length, 2, '分模式只列出同名且同为分钟的历史');
  t.notContains($('#mList').textContent, '5分', '未完成计时组不进入历史');
  t.notContains($('#mPr').textContent, '1RM', '计时详情不显示 1RM');
  t.eq($('#mChart svg'), null, '计时组不生成力量曲线');
  closeChart();

  openItem(2);
  t.contains(items()[2].querySelector('.last').textContent, '暂无同类型的已完成历史', '动作详情有清晰的历史空状态');
  chart(2);
  t.eq($('#tModal').hidden, false, '无有效成绩时趋势面板仍能打开');
  t.contains($('#mPr').textContent, '暂无同类型的已完成历史', '趋势面板显示空状态');
  t.eq($('#mList').textContent, '', '切换到空历史时清除之前的列表');
  t.eq($('#mChart').textContent, '', '空历史不会留下之前的图');
  closeChart();

  chart(3);
  t.contains($('#mList').textContent, '自重×10', '自重是有效训练记录');
  t.contains($('#mChart').textContent, '暂无有效的负重 1RM 成绩', '零外部负重不伪造 0 kg 1RM');
  closeChart();
  chart(4);
  t.contains($('#mPr').textContent, '估算 1RM 最高 38.0 kg', '同名动作以存档的辅助模式为准');
  t.eq($$('#mList .hist').length, 1, '普通趋势排除同名辅助动作和无负重的次数记录');
  closeChart();
  t.eq(badge(5), false, '首次有效记录不显示 PR');

  click($('#tDay .addtoggle'));
  setVal('#exName', '划船');
  t.contains($('#addHint').textContent, '500×30', '添加区提示使用力量单位的历史');
  click(app.seg('时'));
  t.contains($('#addHint').textContent, '30秒', '切到秒后即时更新为秒单位历史');
  const unit = $('#exUnit');
  unit.value = '分';
  unit.dispatchEvent(new app.win.Event('change', { bubbles: true }));
  t.contains($('#addHint').textContent, '0.5/1分', '切到分钟后只显示分钟历史');
  t.eq(app.errors.length, 0, '运行期报错: ' + app.errors.join(' | '));
  app.close();
};
