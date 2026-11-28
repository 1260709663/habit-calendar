module.exports.run = async (t) => {
  const dk = t.dk;
  const items = [{ name: '卧推', part: '胸', sets: [[20, 5, null, true, false]] }];
  const day = (type) => ({ type, ab: 'B', items });
  const local = { schemaVersion: 4, abOn: false,
    plan: [{ id: 'custom', label: '全身', color: '#123456' }],
    sessions: { [dk(-1)]: day('custom') } };
  const old = { schemaVersion: 3, sessions: { [dk(-2)]: day('custom') } };
  const apply = async (a, training, id) => {
    const input = a.$('#tImport');
    Object.defineProperty(input, 'files', { configurable: true, value: [{ text: async () => JSON.stringify({ training }) }] });
    input.dispatchEvent(new a.win.Event('change', { bubbles: true }));
    await new Promise(setImmediate);
    t.eq(a.$('#impModal').hidden, false, '有效计划备份可以导入');
    a.click(a.$(id));
    return a.stored();
  };
  const merge = t.boot({ seed: local });
  const merged = await apply(merge, old, '#impMerge');
  t.eq(JSON.stringify(merged.plan), JSON.stringify(local.plan), 'R04：旧档默认项不改变本机 custom 配置');
  t.eq(merged.abOn, false, '合并保留本机 A/B 开关');
  t.eq(merged.sessions[dk(-2)].ab, 'B', '合并保留历史 A/B');
  merge.close();
  const reopen = t.boot({ seed: merged });
  t.eq(reopen.$('#tDay .tbtn.on').dataset.type, 'custom', '重载后轮转未改');
  const added = await apply(reopen, {
    schemaVersion: 3, abOn: true,
    plan: [{ id: 'custom', label: '文件同名', color: '#ffffff' },
      { id: 'explicit', label: '外部显式', color: '#654321' }],
    sessions: { [dk(-3)]: day('pull'), [dk(-4)]: { feedback: { pre: { fatigue: 0 } } } },
    templates: { templated: { items } },
  }, '#impMerge');
  t.eq(added.plan.map((p) => p.id).join(','), 'custom,explicit,pull,templated', '只追加显式或有效引用的训练日');
  t.eq(added.plan[0].label, '全身', '冲突保留本机名称');
  t.eq(added.plan[0].color, '#123456', '冲突保留本机颜色');
  t.eq(added.sessions[dk(-3)].type, 'pull', '保留历史引用的训练类型');
  t.eq(added.sessions[dk(-4)].type, 'custom', '仅反馈的旧记录缺类型时沿用本机第一项');
  t.eq(added.templates.templated.items[0].name, '卧推', '保留有效模板引用');
  reopen.close();

  const loaded = t.boot({ legacy: old });
  t.eq(loaded.stored().plan.map((p) => p.id).join(','), 'push,pull,legs,custom', '旧档直接载入仍补默认项');
  loaded.close();
  const replace = t.boot({ seed: local });
  const replaced = await apply(replace, old, '#impReplace');
  t.eq(replaced.plan.map((p) => p.id).join(','), 'push,pull,legs,custom', '覆盖导入仍补默认项');
  replace.close();
};
