module.exports.run = async (t) => {
  const oldKey = t.dk(-8);
  const pastKey = t.dk(-1);
  const app = t.boot({ seed: {
    sessions: {
      [oldKey]: {
        type: 'push', ab: 'A',
        items: [{ name: '卧推', part: '胸', note: '保留旧训练备注', sets: [[55, 10], [60, 8, 0]] }],
      },
      [pastKey]: {
        type: 'push', ab: 'A', items: [
          { name: '卧推', part: '胸', sets: [[30, 8, null, true, true], [60, 10, 2, true], [65, 9, null, false]] },
          { name: '辅助引体向上', part: '背', sets: [[40, 8, null, false]] },
          { name: '跑步机', part: '有氧', unit: '分', sets: [[15, 0.5, null, false]] },
          { name: '提踵', part: '小腿', sets: [[35, 10, null, true, true]] },
        ],
      },
    },
  } });
  const { $, $$, click, setVal, checks, goDay, stored } = app;
  const summary = () => $('#tDay .daysum').textContent;

  const readBtn = $('#chips .chip');
  click(readBtn);
  click($('#hToday .check'));
  click($('#hToday [data-h-action="calendar"]'));
  t.eq($('#board .day.today').getAttribute('aria-pressed'), 'true', '训练统计不影响习惯打卡');
  click($('#board .day.today'));
  t.eq($('#hToday .check').classList.contains('on'), false, '习惯仍可取消打卡');

  goDay(-8);
  t.contains(summary(), '已完成 0/2 组 · 实际容量 0 kg', '旧存档不能从重量、次数和 RIR 推断完成');
  t.contains(summary(), '旧记录漏记', '旧记录少标记时应给出手动确认提示');
  t.eq($('#tBody .rrow[data-part="小腿"] b').textContent, '未记录', '纯热身不增加恢复负荷');
  const before = stored().sessions[oldKey].items[0];
  t.eq(JSON.stringify(before.sets), '[[55,10],[60,8,0]]', '只读旧记录时不重写本地存档');

  goDay(-1);
  click($('#tplOpen'));
  click($('[data-tpl-save="push"]'));
  const save = stored();
  t.eq(save.schemaVersion, 8, '写入当前存档版本');
  const legacy = save.sessions[oldKey].items[0];
  t.eq(legacy.note, before.note, '保留历史备注');
  t.eq(JSON.stringify(legacy.sets), '[[55,10,null,false,false],[60,8,0,false,false]]',
    '旧记录原值保留，缺失完成标记只补 false');
  t.eq(JSON.stringify(save.templates.push.items[0].sets), '[[60,10,2],[65,9,null]]', '模板保存全部计划工作组');
  t.eq(save.templates.push.items[0].warm, 1, '模板仍保留计划热身组数');
  t.eq(save.sessions[pastKey].items[2].sets[0][1], 0.5, '重读旧存档时保留小数分钟');
  click($('#tplClose'));

  goDay(0);
  click($('#tDay [data-type="push"]'));
  click($('#copyLast'));
  const copied = stored().sessions[t.dk(0)].items;
  t.eq(JSON.stringify(copied[0].sets), '[[35,8,null,false,true],[60,10,2,false,false],[65,9,null,false,false]]',
    '复制应保留计划并按原规则重建热身，所有组重新开始');
  t.eq(JSON.stringify(copied[3].sets), '[[35,10,null,false,true]]', '复制仅有热身组的动作时保留该组');
  t.contains(summary(), '已完成 0/4 组', '复制后的计划工作组全部待完成');

  for (const i of [1, 2]) {
    click(app.items()[i].querySelector('.itemhead'));
    click(checks(i)[0]);
  }
  t.contains(summary(), '已完成 2/4 组', '已完成的辅助和计时组仍计入工作组数');
  t.contains(summary(), '实际容量 0 kg', '已有辅助重量和计时时长仍不计入容量');
  t.contains($('#tWeek [data-muscle-group="背"] summary').textContent, '已分类折算 1 组', '辅助引体计入背部');
  t.contains($('#tWeek [data-dose-overview]').textContent, '有氧 1 条', '计时组单独计入有氧');
  const monday = new Date().getDay() === 1;
  t.contains($('#tWeek .weektotal').textContent, monday ? '已完成 2 组 · 实际容量 0 kg' : '已完成 3 组 · 实际容量 600 kg',
    '辅助与计时组不增加容量，仅昨日也在本周时计入昨日卧推');
  t.contains(app.items()[2].querySelector('.isets').textContent, '0.5分×1', '计时组保留半分钟');

  click(app.items()[1].querySelector('.itemhead'));
  setVal($('[data-i="1"][data-f="w"]'), 38);
  const assistSummary = app.items()[1].querySelector('.isets').textContent;
  t.contains(assistSummary, '辅38', '输入后保留辅助前缀');
  click(app.items()[1].querySelector('.itemhead'));
  t.eq(app.items()[1].querySelector('.isets').textContent, assistSummary, '辅助摘要与完整渲染一致');
  t.eq(app.errors.length, 0, '运行期报错: ' + app.errors.join(' | '));
  app.close();

  const reloaded = t.boot({ seed: save });
  reloaded.click(reloaded.$('#tplOpen'));
  reloaded.click(reloaded.$('[data-tpl-apply="push"]'));
  const applied = reloaded.stored().sessions[t.dk(0)].items;
  t.eq(applied[0].sets.length, 3, '重载后套用模板应恢复三组计划');
  t.eq(applied[0].sets[0][4], true, '重载后套用模板应恢复热身');
  t.eq(applied[2].sets[0][1], 0.5, '套用模板时保留半分钟');
  t.eq(applied[3].sets[0][4], true, '重载后仍能套用仅有热身的动作');
  t.ok(applied.every((it) => it.sets.every((s) => s.length === 5 && s[3] === false)), '模板不带入完成状态');
  reloaded.goDay(-8);
  reloaded.ensureOpen();
  reloaded.click(reloaded.checks(0)[0]);
  t.contains(reloaded.$('#tDay .daysum').textContent, '已完成 1/2 组 · 实际容量 550 kg',
    '可以手动确认旧存档中实际完成的组');
  t.eq(reloaded.errors.length, 0, '重载运行报错: ' + reloaded.errors.join(' | '));
  reloaded.close();
};
