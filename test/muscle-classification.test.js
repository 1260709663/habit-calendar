module.exports.run = async (t) => {
  const app = t.boot({
    inspect: 'PARTS, MUSCLES, SEED, EXERCISE_V1, exerciseCatalogue, suggestedMapping, normalizeMapping, muscleParticipation',
    seed: { schemaVersion: 4, sessions: {}, overrides: { 髋内收: '臀' } },
  });
  const { $, $$, win, click, addEx, stored } = app;
  const { PARTS, MUSCLES, SEED, EXERCISE_V1, exerciseCatalogue, suggestedMapping, normalizeMapping,
    muscleParticipation } = win.inspection;
  const equal = (a, b, message) => t.eq(JSON.stringify(a), JSON.stringify(b), message);
  const change = (el, value) => {
    el.value = value;
    el.dispatchEvent(new win.Event('change', { bubbles: true }));
  };
  const names = (id) => $$(id + ' option').map((el) => el.value);
  const ids = MUSCLES.map(([id]) => id);
  equal(PARTS, ['胸', '背', '腿', '臀', '小腿', '肩', '臂', '核心', '有氧'], '保留九个一级入口的顺序');
  equal(ids, ['upper_chest', 'sternocostal_chest', 'latissimus', 'upper_back', 'upper_trapezius', 'erector_spinae',
    'front_deltoid', 'lateral_deltoid', 'rear_deltoid', 'elbow_flexors', 'triceps', 'forearm', 'rectus_femoris',
    'vasti', 'hamstrings', 'hip_adductors', 'gluteus_maximus', 'hip_abductors', 'gastrocnemius', 'soleus',
    'rectus_abdominis', 'obliques', 'deep_core'], '固定的 23 个肌群 ID');
  const seed = SEED.map(([name]) => name);
  t.eq(new Set(seed).size, 188, '188 个原有动作且没有重复');
  equal([...exerciseCatalogue.keys()].sort(), [...seed].sort(), '目录与原动作库逐名匹配');
  t.eq(EXERCISE_V1.reduce((n, [, entries]) => n + entries.split(' ').length, 0), seed.length, '映射源无重复');
  t.ok(SEED.every(([name, part]) => {
    const m = suggestedMapping(name, part);
    const muscles = Object.values(m.muscles).flat();
    return muscles.every((id) => ids.includes(id)) && new Set(muscles).size === muscles.length &&
      m.mappingVersion === 1 && (part === '有氧' ? m.trainingType === 'cardio' && !muscles.length : true);
  }), '全库仅用合法不重叠的肌群，有氧保持独立');
  const mapping = (name, part = '背') => suggestedMapping(name, part);
  equal(mapping('上斜俯卧撑').muscles.primary, ['sternocostal_chest'], '手部抬高俯卧撑与上斜卧推分开');
  equal(mapping('上斜卧推').muscles.primary, ['upper_chest'], '上斜卧推主要训练上胸');
  equal(mapping('宽握坐姿划船').muscles.primary, ['upper_back'], '宽握只提供上背建议');
  t.eq(mapping('宽握坐姿划船').variant.elbowPath, undefined, '宽握不推断展肘');
  equal(mapping('中立握坐姿划船').muscles.primary, [], '中立握不推断背阔肌主导');
  equal(mapping('坐姿器械划船（肘贴身）').muscles.primary, ['latissimus'], '有明确夹肘信息才使用背阔映射');
  equal(mapping('坐姿器械划船（展肘）').muscles.primary, ['upper_back', 'rear_deltoid'], '仅对明确动作家族和已知限定词推断');
  t.eq(mapping('坐姿器械划船（其他备注）').exerciseId, undefined, '不能任意去除括号后匹配');
  t.contains(mapping('反向提踵').mappingNote, '未覆盖胫骨前肌', '清楚标记当前模型未覆盖的动作');
  equal(mapping('反向提踵').muscles.primary, [], '未覆盖动作不产生细分映射');

  const issues = { fields: 0 };
  const invalid = normalizeMapping({ ...mapping('卧推'), muscles: {
    primary: ['upper_chest', 'wrong'], secondary: ['upper_chest', 'triceps'], stabilizer: ['triceps'],
  }, variant: { gripType: 'wrong' } }, issues);
  equal(invalid.muscles, { primary: ['upper_chest'], secondary: ['triceps'], stabilizer: [] }, '非法与跨角色重复项经过统一校验');
  t.eq(issues.fields, 1, '残缺的分类会进入导入异常计数');
  t.eq(invalid.mappingStatus, 'unresolved', '非法分类不能声明已确认');

  click($('#tDay .addtoggle'));
  const selectMuscle = (value) => change($('#tDay [data-muscle-filter]'), value);
  click(app.chip('臀'));
  t.ok(names('#exList').includes('髋内收'), '髋内收保留用户自定义臀部入口');
  t.ok(names('#exList').includes('罗马尼亚硬拉'), '一级入口包含科学主要归属');
  click(app.chip('腿'));
  selectMuscle('hip_adductors');
  t.ok(names('#exList').includes('髋内收'), '髋内收也能从腿部二级筛选找到');
  t.ok(!names('#exList').includes('深蹲'), '默认二级筛选只匹配主要参与');
  click($('#tDay [data-muscle-secondary]'));
  t.ok(names('#exList').includes('深蹲'), '次要开关可加入次要参与动作');
  t.eq(names('#exList').filter((n) => n === '髋内收').length, 1, '同一动作在一个列表中只出现一次');
  click(app.chip('核心'));
  selectMuscle('deep_core');
  t.ok(!names('#exList').includes('死虫'), '稳定关系不进入主要或次要筛选');
  click($('#tplOpen'));
  click($('[data-tpl-edit="push"]'));
  click($('[data-tep="腿"]'));
  change($('#teMuscleFilter select'), 'hip_adductors');
  t.ok(names('#teExList').includes('髋内收'), '模板编辑使用相同二级筛选');
  app.setVal('#teName', '测试自定义动作');
  click($('#teAdd'));
  t.eq(stored().templates.push.items[0].mappingStatus, 'unresolved', '模板可手动添加自定义动作');
  click($('#teClose'));
  click($('#tplClose'));
  addEx('髋内收', '腿', 30, 8, 1);
  const newItem = stored().sessions[t.dk(0)].items[0];
  t.eq(newItem.part, '臀', '通过科学筛选添加时保留一级导航覆盖');
  equal(newItem.muscles.primary, ['hip_adductors'], '保存独立科学归属');

  const bouts = (n) => Array.from({ length: n }, () => [20, 10, null, true, false]);
  const item = (name, part, n) => ({ name, part, sets: bouts(n) });
  const isolation = muscleParticipation([{ items: [item('腿屈伸', '腿', 3)] }]);
  t.eq(isolation.total, 3, '3 组腿屈伸只产生 3 组实际训练');
  t.eq(isolation.groups.腿.primary, 3, '同一一级部位的多个肌群按组去重');
  t.eq(isolation.muscles.rectus_femoris.primary, 3, '股直肌主要参与 3 组');
  t.eq(isolation.muscles.vasti.primary, 3, '股肌群主要参与 3 组');
  const curl = item('罗马尼亚硬拉', '腿', 3);
  curl.sets.push([100, 10, 1, false, false], [90, 5, 1, true, true]);
  const stats = muscleParticipation([{ items: [
    curl, item('髋内收', '臀', 1), item('哑铃仰卧上拉', '胸', 2), item('反向提踵', '小腿', 1),
    item('杠铃划船', '背', 1), item('死虫', '核心', 2), item('跑步机', '有氧', 1),
  ] }]);
  t.eq(stats.total, 11, '热身及未勾选组排除，跨部位参与不放大实际总组数');
  t.eq(stats.muscles.hamstrings.primary, 3, '罗马尼亚硬拉归入腘绳肌');
  t.eq(stats.muscles.gluteus_maximus.primary, 3, '髋内收导航归臀仍不计入臀大肌');
  t.eq(stats.groups.腿.primary, 4, '腿主要参与为硬拉加髋内收');
  t.eq(stats.groups.臀.primary, 3, '臀部科学次数独立于臀导航');
  equal(stats.types, { resistance: 8, stability: 2, cardio: 1 }, '抗阻、核心稳定和有氧独立合计');
  t.eq(stats.muscles.deep_core.stabilizer, 0, '死虫不计入抗阻');
  t.eq(stats.stabilityMuscles.deep_core.stabilizer, 2, '保留稳定训练的定性肌群关系');
  t.eq(stats.muscles.erector_spinae.stabilizer, 4, '保留抗阻动作已知的稳定参与');
  t.eq(stats.unresolved, 4, '同时待分类到胸和背的组只计一次');
  t.eq(stats.coveredResistance, 4, '跨部位的动作覆盖率仍按原始工作组去重');
  t.eq(app.errors.length, 0, '分类交互无运行错误');
  app.close();
};
