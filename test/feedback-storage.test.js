const { isDeepStrictEqual } = require('node:util');

module.exports.run = async (t) => {
  const dk = t.dk;
  const now = Date.now();
  const session = (extra = {}) => ({
    type: 'push', ab: 'A', startAt: now - 7200000, endAt: now - 3600000, pausedAt: 0, pausedMs: 5, est: false, feel: 'hard',
    items: [{ name: '卧推', part: '胸', also: ['肩'], unit: '次', assist: false, note: '旧动作备注',
      sets: [[40, 10, null, true, true], [60, 8, 2, true, false], [65, 8, null, false, false]] }],
    updatedAt: 25, ...extra,
  });
  const legacy = session();
  const app = t.boot({ seed: {
    schemaVersion: 3,
    sessions: { [dk(-1)]: legacy },
  } });
  const { $, click, win, stored } = app;
  const setFatigue = (value) => {
    const el = $('#tDay [data-phase="pre"] [data-feedback="fatigue"]');
    el.value = String(value);
    el.dispatchEvent(new win.Event('change', { bubbles: true }));
  };
  setFatigue(0);
  const upgraded = stored();
  const { feedback: empty, ...oldTraining } = upgraded.sessions[dk(-1)];
  t.eq(upgraded.schemaVersion, 7, 'v3 自动迁移到当前版本');
  t.ok(isDeepStrictEqual(oldTraining, legacy), '迁移保留训练类型、时间、计时元数据、感受和动作数据');
  t.eq(JSON.stringify(empty.pre), '{"fatigue":null,"painRecorded":false,"pains":[],"note":""}', '旧训练前反馈留空');
  t.eq(JSON.stringify(empty.post), '{"fatigue":null,"painRecorded":false,"pains":[],"note":"","muscleFeedback":{}}',
    '旧训练后反馈留空');
  app.close();

  const data = {
    schemaVersion: 4,
    sessions: {
      [dk(-4)]: session({ feedback: { pre: null, post: { fatigue: 11, painRecorded: true,
        pains: [{ site: ' ', score: 0 }, { site: '左\n膝', score: 4 }, null], note: 8,
        muscleFeedback: { 胸: 0, 臂: 2.5, 核心: '5', 腿: -1, 上胸: 10 } } } }),
      [dk(-3)]: session({ feedback: { pre: { fatigue: 'NaN', painRecorded: true,
        pains: [{ site: '  左肩部  ', score: 99 }, { site: '腰骶部', score: null }, { site: '左肩部', score: 0 }] } } }),
      [dk(-2)]: session({ feedback: { pre: { painRecorded: false, pains: [{ site: '左肩部', score: 10 }] },
        post: { painRecorded: true, pains: '无痛', muscleFeedback: [] } } }),
      [dk(-1)]: session({ feedback: { pre: { fatigue: 6 }, post: { note: '历史训练后反馈' } } }),
    },
  };
  const plans = t.boot({ seed: data });
  plans.click(plans.$('#tDay [data-type="push"]'));
  plans.click(plans.$('#copyLast'));
  let planData = plans.stored();
  const invalid = planData.sessions[dk(-4)].feedback;
  t.eq(invalid.pre.fatigue, null, '空阶段回退到未填写');
  t.eq(invalid.post.fatigue, null, '超范围分数回退到未填写');
  t.eq(invalid.post.painRecorded, false, '只有无效部位的列表不能解释为明确无痛');
  t.eq(invalid.post.note, '', '非文本备注忽略');
  t.eq(JSON.stringify(invalid.post.muscleFeedback), '{"胸":0}', '无效分数和未定义的细分肌群被忽略');
  const deduped = planData.sessions[dk(-3)].feedback.pre;
  t.eq(deduped.fatigue, null, '非数字分数回退到未填写');
  t.eq(JSON.stringify(deduped.pains), '[{"site":"左肩部","score":null},{"site":"腰骶部","score":null}]',
    '部位去重，异常分数留空');
  const malformed = planData.sessions[dk(-2)].feedback;
  t.eq(malformed.pre.pains.length, 0, '未填写阶段忽略矛盾的部位列表');
  t.eq(malformed.post.painRecorded, false, '无效疼痛数组不保存为无痛');
  t.eq(planData.sessions[dk(0)].feedback.pre.fatigue, null, '复制上次训练不复制历史身体反馈');
  t.eq(planData.sessions[dk(0)].items[0].sets.length, 3, '复制保留训练计划');

  const preFatigue = plans.$('#tDay [data-phase="pre"] [data-feedback="fatigue"]');
  preFatigue.value = '1';
  preFatigue.dispatchEvent(new plans.win.Event('change', { bubbles: true }));
  plans.goDay(-1);
  plans.click(plans.$('#tplOpen'));
  plans.click(plans.$('[data-tpl-save="push"]'));
  t.eq(plans.stored().templates.push.feedback, undefined, '模板只保存动作计划');
  plans.click(plans.$('#tplClose'));
  plans.goDay(0);
  plans.click(plans.$('#tplOpen'));
  plans.click(plans.$('[data-tpl-apply="push"]'));
  planData = plans.stored();
  t.eq(planData.sessions[dk(0)].feedback.pre.fatigue, 1, '套用模板保留目标日期已填反馈');
  t.eq(planData.sessions[dk(0)].feedback.post.note, '', '套用模板不带入历史反馈');
  plans.close();

  const local = t.boot({ seed: {
    schemaVersion: 4, sessions: {
      [dk(-1)]: session({ feedback: { pre: { fatigue: 0 }, post: { fatigue: 4 } } }),
      [dk(-2)]: session({ feedback: { pre: { note: '本机训练前' } } }),
      [dk(-3)]: session({ feedback: { pre: { painRecorded: true, pains: [] } } }),
      [dk(-4)]: session(),
    },
  } });
  const importData = async (instance, data, action) => {
    const input = instance.$('#tImport');
    Object.defineProperty(input, 'files', { configurable: true, value: [{ text: async () => JSON.stringify(data) }] });
    input.dispatchEvent(new instance.win.Event('change', { bubbles: true }));
    await new Promise(setImmediate);
    t.eq(instance.$('#impModal').hidden, false, '导入进入确认菜单');
    instance.click(instance.$(action));
  };
  await importData(local, { training: { schemaVersion: 3, sessions: {
    [dk(-1)]: session({ updatedAt: 100 }),
  } } }, '#impMerge');
  const legacyMerged = local.stored();
  t.eq(legacyMerged.sessions[dk(-1)].feedback.post.fatigue, 4, '较新的旧存档不会把有记录反馈替换为空');
  local.close();

  const conflicting = t.boot({ seed: legacyMerged });
  await importData(conflicting, { training: { schemaVersion: 4, sessions: {
    [dk(-2)]: session({ updatedAt: 100, feedback: { post: { note: '备份训练后' } } }),
    [dk(-3)]: session({ feedback: { pre: { fatigue: 10 } } }),
    [dk(-4)]: session({ items: [], startAt: 0, endAt: 0, updatedAt: 100,
      feedback: { pre: { fatigue: 2 } } }),
  } } }, '#impMerge');
  const merged = conflicting.stored();
  t.eq(merged.sessions[dk(-2)].feedback.pre.note, '', '冲突时整份选择，不把另一版本的训练前反馈拼进来');
  t.eq(merged.sessions[dk(-2)].feedback.post.note, '备份训练后', '真实反馈冲突时取较新的整份');
  t.eq(merged.sessions[dk(-3)].feedback.pre.painRecorded, true, '同时间优先保留本机真实反馈');
  t.eq(merged.sessions[dk(-4)].items[0].sets[1][0], 60, '反馈专用日期不会覆盖对方训练动作');
  t.eq(merged.sessions[dk(-4)].feedback.pre.fatigue, 2, '有填写的一份反馈优先');
  conflicting.close();

  const exporting = t.boot({ seed: merged });
  let exportBlob;
  exporting.win.Blob = Blob;
  exporting.win.URL.createObjectURL = (blob) => { exportBlob = blob; return 'blob:local-test'; };
  exporting.win.URL.revokeObjectURL = () => {};
  exporting.win.HTMLAnchorElement.prototype.click = () => {};
  exporting.click(exporting.$('#tExport'));
  const json = JSON.parse(await exportBlob.text());
  const restoring = t.boot({ seed: { sessions: {} } });
  await importData(restoring, json, '#impReplace');
  await new Promise((resolve) => setTimeout(resolve, 10));
  for (const key of Object.keys(merged.sessions)) {
    t.eq(JSON.stringify(restoring.stored().sessions[key].feedback), JSON.stringify(merged.sessions[key].feedback),
      '导出与重新导入保留反馈 ' + key);
  }
  for (const instance of [local, conflicting, exporting, restoring]) {
    t.eq(instance.errors.filter((e) => !e.includes('navigation to another Document')).length, 0,
      '运行期报错: ' + instance.errors.join(' | '));
  }
  exporting.close();
  restoring.close();
};
