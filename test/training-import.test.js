module.exports.run = async (t) => {
  const oldKey = t.dk(-3);
  const importedKey = t.dk(-1);
  const app = t.boot({ seed: {
    sessions: {
      [oldKey]: { type: 'push', items: [{ name: '卧推', part: '胸', sets: [[60, 10, 2, false, false]] }] },
    },
  } });
  const { $, win, click, stored } = app;
  const importBackup = async (data, action) => {
    const input = $('#tImport');
    Object.defineProperty(input, 'files', { configurable: true, value: [{ text: async () => JSON.stringify(data) }] });
    input.dispatchEvent(new win.Event('change', { bubbles: true }));
    await new Promise(setImmediate);
    t.eq($('#impModal').hidden, false, '应进入导入确认');
    click($(action));
  };
  await importBackup({
    sessions: [{ date: importedKey, split: 'Legs A', exercises: [{
      exercise: '深蹲', working_load: { value: 80 }, notes: '保留导入备注',
      sets: [{ reps: 10 }, { reps: 8, rir: 0 }],
    }] }],
  }, '#impMerge');

  const merged = stored();
  t.eq(JSON.stringify(merged.sessions[oldKey].items[0].sets), '[[60,10,2,false,false]]', '合并保留原记录');
  const imported = merged.sessions[importedKey].items[0];
  t.eq(JSON.stringify(imported.sets), '[[80,10,null,false,false],[80,8,0,false,false]]',
    'ChatGPT 导入保留重量、次数、RIR，且不会推断完成');
  t.eq(imported.note, '保留导入备注', '保留导入备注');

  await importBackup({ training: {
    schemaVersion: 2,
    sessions: {
      [importedKey]: { type: 'pull', items: [{ name: '引体向上', part: '背', sets: [[0, 8, 0, true], [0, 8]] }] },
    },
  } }, '#impReplace');
  const replaced = stored();
  t.eq(JSON.stringify(replaced.sessions[importedKey].items[0].sets), '[[0,8,0,true,false],[0,8,null,false,false]]',
    '原生备份保留明确勾选的组，缺完成位的组保持待完成');
  // jsdom 不会刷新页面。读取实际写入的数据，再启动一个新实例。
  t.eq(app.errors.filter((e) => !e.includes('navigation to another Document')).length, 0,
    '导入运行报错: ' + app.errors.join(' | '));
  app.close();
  const reloaded = t.boot({ seed: replaced });
  reloaded.goDay(-1);
  t.contains(reloaded.$('#tDay .daysum').textContent, '已完成 1/2 组 · 实际容量 0 kg', '导入后重载统计仅计明确勾选的组');
  t.contains(reloaded.$('#tDay .daysum').textContent, '旧记录漏记', '导入后仍可发现并补勾历史组');
  t.eq(reloaded.errors.length, 0, '导入重载运行报错: ' + reloaded.errors.join(' | '));
  reloaded.close();
};
