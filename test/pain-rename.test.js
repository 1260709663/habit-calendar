module.exports.run = async (t) => {
  const key = t.dk(0);
  const seed = { schemaVersion: 4, sessions: { [key]: {
    type: 'push', items: [], feedback: {
      updatedAt: 123,
      pre: { painRecorded: true, pains: [{ site: '左膝部', score: 0 }, { site: '右膝部', score: 4 }] },
      post: { painRecorded: true, pains: [{ site: '左膝部', score: 2 }] },
    },
  } } };
  const app = t.boot({ seed });
  const { $, win, setVal } = app;
  const site = '[data-phase="pre"] [data-feedback="site"][data-pain-index="0"]';
  const el = $(site);
  const feedback = () => app.stored().sessions[key].feedback;
  const record = JSON.stringify(feedback());
  const change = () => el.dispatchEvent(new win.Event('change', { bubbles: true }));
  const keydown = (key) => el.dispatchEvent(new win.KeyboardEvent('keydown', { key, bubbles: true }));

  for (const prefix of ['右', '右膝', '右膝部']) {
    setVal(el, prefix);
    t.eq(JSON.stringify(feedback()), record, '逐字输入不修改正式反馈或版本');
    t.notContains($('#feedbackSummary').textContent, '右膝0/10', '中间值不进入总结');
  }
  change();
  t.eq(el.value, '左膝部', 'R05：重复改名拒绝后恢复完整原名');
  t.eq(JSON.stringify(feedback()), record, 'R05：两条正式记录和评分完全不变');
  setVal(el, ' ');
  change();
  t.eq(el.value, '左膝部', '空白名恢复原名');
  setVal(el, '被取消的草稿');
  keydown('Escape');
  t.eq(el.value, '左膝部', 'Esc 取消编辑');
  t.eq(JSON.stringify(feedback()), record, '空白和取消不会改版本');

  el.dispatchEvent(new win.CompositionEvent('compositionstart', { bubbles: true }));
  setVal(el, 'zuoxi');
  keydown('Enter');
  t.eq(JSON.stringify(feedback()), record, '输入法组合期间回车不提交');
  t.eq(win.sessionStorage.getItem('gym-pain-site-draft-v4'), null, '拼音中间状态不保存为草稿');
  el.value = '左膝内侧';
  el.dispatchEvent(new win.CompositionEvent('compositionend', { bubbles: true }));
  win.dispatchEvent(new win.Event('pagehide'));
  const draft = win.sessionStorage.getItem('gym-pain-site-draft-v4');
  t.contains(draft, '左膝内侧', '有效改名草稿已单独保存');
  t.eq(JSON.stringify(feedback()), record, '快速刷新事件不提交草稿');

  let exportBlob;
  win.Blob = Blob;
  win.URL.createObjectURL = (b) => { exportBlob = b; return 'blob:local-test'; };
  win.URL.revokeObjectURL = () => {};
  win.HTMLAnchorElement.prototype.click = () => {};
  app.click($('#tExport'));
  const exported = JSON.parse(await exportBlob.text());
  t.eq(exported.training.sessions[key].feedback.pre.pains[0].site, '左膝部', '导出只含正式反馈');
  t.notContains(await exportBlob.text(), '左膝内侧', '导出不包含草稿数据');

  const restored = t.boot({ seed: app.stored(), painDraft: draft });
  const editable = restored.$(site);
  t.eq(editable.value, '左膝内侧', '刷新后恢复草稿输入');
  t.contains(restored.$('#feedbackSummary').textContent, '左膝部0/102/10+2', '未提交时评分比较仍使用正式名称');
  editable.dispatchEvent(new restored.win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  const saved = restored.stored();
  t.eq(saved.sessions[key].feedback.pre.pains[0].site, '左膝内侧', '显式提交后立即可靠写入');
  t.eq(saved.sessions[key].feedback.pre.pains[0].score, 0, '保存训练前评分 0');
  t.eq(saved.sessions[key].feedback.post.pains[0].score, 2, '保留独立的训练后评分');
  t.ok(saved.sessions[key].feedback.updatedAt > 123, '只在正式改名时更新反馈版本');
  t.contains(restored.$('[data-phase="post"] .feedback-suggestions').textContent, '左膝内侧', '已提交的改名刷新训练后提示');
  t.eq(restored.$('[data-phase="pre"] [data-feedback="pain"]').getAttribute('aria-label'), '左膝内侧疼痛程度', '已提交的改名更新无障碍标签');
  const again = t.boot({ seed: saved });
  t.eq(again.$(site).value, '左膝内侧', '刷新恢复已提交的记录');
  again.close();
  restored.close();

  const invalidDraft = JSON.stringify({ ...JSON.parse(draft), value: '右膝部' });
  const ignored = t.boot({ seed: app.stored(), painDraft: invalidDraft });
  t.eq(ignored.$(site).value, '左膝部', '无效重复草稿刷新后不会替换原名');
  t.eq(JSON.stringify(ignored.stored().sessions[key].feedback), record, '刷新不提交非法草稿');
  ignored.close();
  app.close();
};
