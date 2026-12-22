/**
 * H18A–H18D：训练页移动端动作优先、面板独立折叠、界面偏好持久化、返回动作区。
 * 只用真实 DOM 路径（点击 summary / 输入 / 开始训练），不直接调用渲染函数。
 */
const PREFS = 'gym-ui-prefs-v1';
const STORE = 'gym-log-v4';
const HABIT = 'habit-calendar-v2';
const FOLDS = ['tCalFold', 'tD1Fold', 'tF1Fold'];

module.exports.run = async (t) => {
  const dk = t.dk;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  // details 的 toggle 事件按规范异步排队，读完偏好前先让事件派发完。
  const tick = () => new Promise((r) => setTimeout(r, 10));
  const media = (mobile) => (q) => ({
    matches: mobile && /max-width:\s*820px/.test(q), media: q,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
  });
  const snapshot = (app) => JSON.stringify([app.win.localStorage.getItem(STORE), app.win.localStorage.getItem(HABIT)]);

  /* 1) 结构：三个分析面板是独立 details，A1 为静态入口卡片；核心区与提示不被折叠包住 */
  const app = t.boot({ seed: { sessions: {} }, habits: [{ id: 'h1', name: '阅读' }] });
  for (const id of FOLDS) {
    const el = app.$('#' + id);
    t.ok(el && el.tagName === 'DETAILS', id + ' 使用原生 details');
    t.ok(!!app.$('#' + id + '>summary'), id + ' 有独立 summary');
    t.eq(el.open, true, id + ' 桌面默认展开');
  }
  t.eq(app.$('#tA1Fold'), null, 'A1 不再是可折叠面板');
  t.ok(!!app.$('#tA1Card') && app.$('#tA1Card').tagName !== 'DETAILS' && !!app.$('#tA1Card #a1Open'),
    'A1 改为静态入口卡片，仍保留训练建议按钮');
  t.eq(app.$('#tDay .items').closest('details'), null, '动作列表不被折叠包裹');
  t.eq(app.$('#tDay .addtoggle').closest('details'), null, '添加动作入口不被折叠包裹');
  t.eq(app.$('#tDataWarn').closest('details'), null, '数据保护提示不被折叠隐藏');
  t.eq(app.$('#restBar').closest('details'), null, '组间休息条不在折叠面板内');
  t.ok(!!app.$('#tCalFold #tDays') && !!app.$('#tD1Fold #tWeek') && !!app.$('#tF1Fold #tBody'),
    '折叠面板仍持有原有内容容器');

  /* 2) H18A：移动端规则前置当日训练主体，桌面双栏不变 */
  const css = app.$$('style').map((s) => s.textContent).join('\n');
  t.contains(css, '#tDay{order:-1}', '移动端把当日训练主体排到日历之前');
  t.contains(css, 'grid-template-columns:330px minmax(0,1fr)', '桌面保留原有双栏');
  t.contains(css, 'max-width:820px', '沿用原移动端断点');

  /* 3) 折叠只改可见性：DOM 不重建、输入不丢、业务存档不写 */
  app.goDay(-2);
  app.addEx('深蹲', '腿', 100, 8, 2);
  app.ensureOpen();
  const weight = app.$('#tDay .item input[data-f="w"]');
  weight.value = '77.5';
  weight.dispatchEvent(new app.win.Event('input', { bubbles: true }));
  const html = app.$('#tDay').innerHTML;
  const stored = snapshot(app);
  app.click(app.$('#tD1Fold>summary'));
  app.click(app.$('#tF1Fold>summary'));
  app.click(app.$('#tCalFold>summary'));
  t.eq(app.$('#tDay').innerHTML, html, '折叠不重渲染动作区');
  t.eq(app.$('#tDay .item input[data-f="w"]').value, '77.5', '折叠保留重量输入');
  t.eq(app.$('#tDay .item input[data-f="r"]').value, '8', '折叠保留次数输入');
  t.eq(snapshot(app), stored, '折叠不写训练与习惯存档');
  t.ok(app.$('#tDays').children.length > 0, '折叠后日历 DOM 仍保留');
  app.click(app.$('#tCalFold>summary'));
  const month = app.$('#tMonth').textContent;
  app.click(app.$('#tNext'));
  t.ok(app.$('#tMonth').textContent !== month, '重新展开后日期选择照常可用');
  app.close();

  /* 4) 偏好持久化与刷新恢复 */
  const keep = t.boot({ seed: { sessions: {} } });
  keep.click(keep.$('#tD1Fold>summary'));
  keep.click(keep.$('#tF1Fold>summary'));
  await tick();
  const saved = JSON.parse(keep.win.localStorage.getItem(PREFS));
  t.eq(saved.tD1, false, '折叠状态写入独立偏好键');
  t.eq(saved.tF1, false, '另一面板状态同样写入');
  t.eq(saved.tCal, true, '未操作的面板保持展开');
  const rawPrefs = keep.win.localStorage.getItem(PREFS);
  keep.close();
  const restored = t.boot({ seed: { sessions: {} }, beforeParse(w) {
    w.matchMedia = media(false);
    w.localStorage.setItem(PREFS, rawPrefs);
  } });
  t.eq(restored.$('#tD1Fold').open, false, '刷新后恢复折叠的 D1');
  t.eq(restored.$('#tF1Fold').open, false, '刷新后恢复折叠的 F1');
  t.eq(restored.$('#tCalFold').open, true, '刷新后未折叠面板仍展开');
  restored.close();

  /* 5) 偏好损坏 / 非法值回退默认，且不动原键与业务存档 */
  const corrupt = t.boot({ seed: { sessions: {} }, beforeParse(w) { w.localStorage.setItem(PREFS, '不是 JSON'); } });
  for (const id of FOLDS) t.eq(corrupt.$('#' + id).open, true, '损坏偏好回退默认 ' + id);
  t.eq(corrupt.win.localStorage.getItem(PREFS), '不是 JSON', '读取偏好不覆盖原值');
  t.eq(corrupt.win.localStorage.getItem(STORE), JSON.stringify({ sessions: {} }), '偏好损坏不影响训练存档');
  t.eq(corrupt.win.localStorage.getItem(HABIT), null, '偏好损坏不创建习惯存档');
  corrupt.close();
  const partial = t.boot({ seed: { sessions: {} }, beforeParse(w) {
    w.localStorage.setItem(PREFS, JSON.stringify({ tD1: 'no', tF1: false, extra: 1 }));
  } });
  t.eq(partial.$('#tD1Fold').open, true, '非法值按默认处理');
  t.eq(partial.$('#tF1Fold').open, false, '合法值正常生效');
  partial.close();

  /* 6) 移动端默认折叠非核心面板，核心区仍在 */
  const mob = t.boot({ seed: { sessions: {} }, beforeParse(w) { w.matchMedia = media(true); } });
  for (const id of FOLDS) t.eq(mob.$('#' + id).open, false, '移动端默认折叠 ' + id);
  t.ok(!!mob.$('#tDay .dayhead') && !!mob.$('#tDay .trainbar') && !!mob.$('#tDay .items') &&
    !!mob.$('#tDay .addtoggle'), '移动端日期、计时、动作列表与添加入口仍可见');
  t.eq(mob.win.localStorage.getItem(PREFS), null, '使用默认值时不写偏好键');
  t.eq(mob.$('#tDataWarn').closest('details'), null, '移动端提示仍不被折叠');
  mob.close();

  /* 7) 折叠不重置训练计时与组间休息 */
  const live = t.boot({ seed: { sessions: {} } });
  live.goDay(0);
  live.addEx('深蹲', '腿', 100, 8, 2);
  live.ensureOpen();
  live.click(live.$('#tDay [data-act="startTrain"]'));
  await wait(1200);
  const clock = live.$('#trainClock').textContent;
  live.click(live.$('#tF1Fold>summary'));
  await wait(1200);
  t.ok(live.$('#trainClock') && live.$('#trainClock').textContent !== clock, '折叠期间训练计时继续走');
  live.click(live.checks(0)[0]);
  t.eq(live.$('#restBar').hidden, false, '完成一组后出现休息条');
  const rest = live.$('#restTime').textContent;
  const startAt = live.stored().sessions[dk(0)].startAt;
  live.click(live.$('#tD1Fold>summary'));
  t.eq(live.$('#restTime').textContent, rest, '折叠不重置休息计时');
  t.eq(live.$('#restBar').hidden, false, '折叠不清掉休息条');
  t.eq(live.stored().sessions[dk(0)].startAt, startAt, '折叠不改训练开始时间');
  live.close();

  /* 8) 展开后 D1/F1/A1 内容仍在，A1 仍可打开 */
  const seeded = { schemaVersion: 6, sessions: {
    [dk(-1)]: { type: 'push', items: [{ name: '卧推', part: '胸', unit: '次', sets: [[40, 8, 0, true, false]] }] },
  } };
  const panel = t.boot({ seed: seeded });
  const week = panel.$('#tWeek').textContent;
  const body = panel.$('#tBody').textContent;
  t.ok(week.trim().length > 0 && body.trim().length > 0, 'D1/F1 有渲染内容');
  panel.click(panel.$('#tD1Fold>summary'));
  panel.click(panel.$('#tF1Fold>summary'));
  t.eq(panel.$('#tWeek').textContent, week, '折叠后 D1 内容不丢');
  t.eq(panel.$('#tBody').textContent, body, '折叠后 F1 内容不丢');
  panel.click(panel.$('#tD1Fold>summary'));
  panel.click(panel.$('#tF1Fold>summary'));
  t.eq(panel.$('#tWeek').textContent, week, '展开后 D1 正常');
  t.eq(panel.$('#tBody').textContent, body, '展开后 F1 正常');
  panel.click(panel.$('#a1Open'));
  t.eq(panel.$('#a1Modal').hidden, false, 'A1 面板仍可打开');
  t.ok(panel.$('#a1Panel').textContent.trim().length > 0, 'A1 面板有内容');
  panel.close();

  /* 9) H18D：返回动作区只滚动，不改日期、不写存档 */
  const scrolls = [];
  const nav = t.boot({ seed: { sessions: {} }, beforeParse(w) {
    w.matchMedia = media(false);
    w.Element.prototype.scrollIntoView = function (opt) {
      scrolls.push({ id: this.id, block: opt && opt.block });
    };
  } });
  nav.click(nav.$('[data-tab="train"]'));
  nav.goDay(-3);
  const picked = nav.$('#tDay').dataset.date;
  const beforeNav = snapshot(nav);
  t.ok(!!nav.$('#toDayActions'), '存在返回动作区入口');
  t.eq(nav.$('#toDayActions').hidden, false, '动作区不在视野时显示入口');
  t.eq(nav.$('#toDayActions').closest('details'), null, '入口不在折叠面板内');
  nav.click(nav.$('#toDayActions'));
  t.eq(scrolls.length, 1, '点击只触发一次滚动');
  t.eq(scrolls[0].id, 'tDay', '滚动目标是当日训练面板');
  t.eq(scrolls[0].block, 'start', '滚动到面板起始位置');
  t.eq(nav.$('#tDay').dataset.date, picked, '返回不切换选中日期');
  t.eq(snapshot(nav), beforeNav, '返回操作不写业务存档');

  /* 9b) 弹窗打开时悬浮按钮让位，关闭后按原条件恢复 */
  nav.click(nav.$('#a1Open'));
  await wait(80);
  t.eq(nav.$('#a1Modal').hidden, false, 'A1 弹窗已打开');
  t.eq(nav.$('#toDayActions').hidden, true, '弹窗打开时返回按钮隐藏');
  nav.click(nav.$('#toDayActions'));
  t.eq(scrolls.length, 1, '隐藏状态下点击不再滚动');
  nav.click(nav.$('#a1Close'));
  await wait(80);
  t.eq(nav.$('#toDayActions').hidden, false, '关闭 A1 后按原条件恢复显示');
  nav.click(nav.$('#tplOpen'));
  await wait(80);
  t.eq(nav.$('#tplModal').hidden, false, '模板弹窗已打开');
  t.eq(nav.$('#toDayActions').hidden, true, '任一业务弹窗都会让按钮隐藏');
  nav.click(nav.$('#tplClose'));
  await wait(80);
  t.eq(nav.$('#toDayActions').hidden, false, '关闭模板弹窗后恢复显示');
  t.eq(nav.$('#tDay').dataset.date, picked, '开关弹窗不改变选中日期');
  nav.close();

  /* 10) 习惯今日已完成项折叠同样持久化 */
  const hab = t.boot({ habits: [{ id: 'h1', name: '阅读' }] });
  t.eq(hab.$('#hCollapse').checked, false, '习惯折叠默认不勾选');
  const habBytes = hab.win.localStorage.getItem(HABIT);
  const box = hab.$('#hCollapse');
  box.checked = true;
  box.dispatchEvent(new hab.win.Event('change', { bubbles: true }));
  t.eq(JSON.parse(hab.win.localStorage.getItem(PREFS)).habitDone, true, '习惯折叠写入偏好键');
  t.eq(hab.win.localStorage.getItem(HABIT), habBytes, '习惯折叠不改动习惯存档');
  t.eq(hab.$('#hCollapse').checked, true, '重渲染后勾选状态保持');
  hab.close();
  const hab2 = t.boot({ habits: [{ id: 'h1', name: '阅读' }], beforeParse(w) {
    w.localStorage.setItem(PREFS, JSON.stringify({ habitDone: true }));
  } });
  t.eq(hab2.$('#hCollapse').checked, true, '刷新后恢复习惯折叠');
  hab2.close();

  /* 11) 偏好保存失败不影响训练写入 */
  const fail = t.boot({ seed: { sessions: {} } });
  const storage = fail.win.Storage.prototype;
  const native = storage.setItem;
  storage.setItem = function (k, v) {
    if (k === PREFS) throw Error('偏好写入失败');
    return native.call(this, k, v);
  };
  fail.click(fail.$('#tD1Fold>summary'));
  await tick();
  t.eq(fail.$('#tD1Fold').open, false, '偏好保存失败仍可折叠');
  fail.click(fail.$('[data-tab="train"]'));
  fail.click(fail.$('#tDay [data-act="startTrain"]'));
  t.ok(fail.stored().sessions[dk(0)] && fail.stored().sessions[dk(0)].startAt > 0, '偏好失败不影响训练记录');
  storage.setItem = native;
  t.eq(fail.errors.length, 0, '偏好写入失败不抛异常');
  fail.close();
};
