module.exports.run = (t) => {
  const app = t.boot({ inspect: 'calculateTrainingDose, doseWindow, doseSessions, trainingDoseTrend, mappingForNew, state' });
  const { calculateTrainingDose: calculate, doseWindow, doseSessions, trainingDoseTrend, mappingForNew, state } = app.win.inspection;
  const jsonEq = (a, b, msg) => t.eq(JSON.stringify(a), JSON.stringify(b), msg);
  const group = (load = 20, reps = 8, rir = null, done = true, warm = false) => [load, reps, rir, done, warm];
  const item = (name, part, sets, extra = {}) => ({ name, part, sets, unit: '次', assist: false, ...extra });
  const num = (n) => Array.from({ length: n }, () => group());
  const dose = (...items) => calculate([{ items }]);
  const roles = (primary, secondary = [], stabilizer = []) => ({ primary, secondary, stabilizer });
  const move = (name, muscles, n, extra = {}) => item(name, '胸', num(n), {
    trainingType: 'resistance', mappingStatus: 'suggested', mappingVersion: 1, muscles, ...extra,
  });
  const sum = (xs) => Object.values(xs).reduce((a, x) => a + x, 0);

  let stats = dose(item('腿屈伸', '腿', num(3)));
  t.eq(stats.doseModelVersion, 1, '固定 D1');
  t.eq(stats.muscles.rectus_femoris.dose, 3, '腿屈伸股直肌 3');
  t.eq(stats.muscles.vasti.dose, 3, '腿屈伸股肌群 3');
  t.eq(stats.groups.腿.dose, 3, '两个同部位主要角色只取单组最大权重');
  t.eq(stats.types.resistance, 3, '实际抗阻总数独立');
  const incline = item('上斜卧推', '胸', [group(45, 7, 0), group(50, 7, 2), group()]);
  stats = dose(incline);
  t.eq(stats.groups.胸.dose, 3, '胸部主要 + 次要只取主要');
  t.eq(stats.groups.胸.secondary, 3, '原一级次要参与不受折算去重影响');
  t.eq(stats.muscles.upper_chest.dose, 3, '上胸折算 3');
  t.eq(stats.muscles.sternocostal_chest.dose, 1.5, '中下胸折算 1.5');
  jsonEq(stats.globalRir, { rir0: 1, rir1to3: 1, rir4to5: 0, rir6to10: 0, unknown: 1 }, '全局 RIR 0、2、null 各一组');
  jsonEq(stats.muscles.upper_chest.rir, stats.globalRir, '主要折算组按 RIR 累计');
  jsonEq(stats.muscles.sternocostal_chest.rir, { rir0: 0.5, rir1to3: 0.5, rir4to5: 0, rir6to10: 0, unknown: 0.5 },
    '次要 RIR 区间保留 0.5');
  jsonEq(stats.groups.胸.rir, stats.globalRir, '部位 RIR 单组最大权重');
  for (const x of [stats.rirCoverage, stats.groups.胸.rirCoverage, stats.muscles.sternocostal_chest.rirCoverage]) {
    t.eq(x, 2 / 3, '全局及两级覆盖均为 2/3');
  }
  t.eq(stats.groups.腿.rirCoverage, null, '部位无折算组时覆盖为 null');
  t.eq(stats.muscles.hamstrings.rirCoverage, null, '肌群无折算组时覆盖为 null');

  stats = dose(item('罗马尼亚硬拉', '腿', num(3)));
  t.eq(stats.muscles.hamstrings.dose, 3, '腘绳肌折算 3');
  t.eq(stats.muscles.gluteus_maximus.dose, 3, '臀大肌折算 3');
  t.eq(stats.muscles.hip_adductors.dose, 1.5, '髋内收肌折算 1.5');
  t.eq(stats.groups.腿.dose, 3, '大腿跨角色最大权重为 1');
  t.eq(stats.groups.臀.dose, 3, '臀组与腿组分别计量');
  t.eq(stats.muscles.erector_spinae.stabilizer, 3, '稳定负荷保留');
  t.eq(stats.muscles.erector_spinae.dose, 0, '稳定角色折算为零');
  t.eq(stats.tensor.erector_spinae.stabilizer.unknown, 3, '零权重稳定角色保留 RIR 张量');
  t.eq([...stats.muscles.erector_spinae.contributions.values()][0].stabilizer, 3, '稳定动作贡献保留');

  const secondary = move('双次要测试', roles(['triceps'], ['upper_chest', 'sternocostal_chest']), 9);
  stats = dose(secondary);
  t.eq(stats.groups.胸.dose, 4.5, '同部位两个次要每组只算 0.5');
  t.eq(stats.groups.胸.rir.unknown, 4.5, '同部位两个次要 RIR 也只算 0.5');
  stats = dose(incline, secondary);
  t.eq(stats.muscles.upper_chest.dose, 7.5, '3 主要 + 9 次要折算 7.5');
  t.eq(stats.types.resistance, 12, '跨部位参与不放大原始工作组');
  t.eq([...stats.groups.胸.contributions.values()].reduce((a, x) => a + x.dose, 0), 7.5, '部位动作贡献遵循相同去重');
  t.eq(sum(stats.globalRir), 12, '全局 RIR 区间和等于实际抗阻组数');
  t.ok([...Object.values(stats.muscles), ...Object.values(stats.groups)].every((x) => sum(x.rir) === x.dose),
    '所有折算 RIR 区间和与折算量一致');
  t.ok(Object.entries(stats.tensor).every(([id, x]) => Object.entries(x).every(([role, bins]) =>
    sum(bins) === stats.muscles[id][role])), '张量无损保留所有肌群角色');

  const mixed = item('腿屈伸', '腿', [...num(3), group(100, 20, 0, false), group(100, 20, 0, false),
    group(100, 20, 0, true, true), group(100, 10, 0, true, true)]);
  stats = dose(mixed);
  t.eq(stats.total, 3, '未完成及热身不参与');
  t.eq(stats.globalRir.rir0, 0, '计划及热身的 RIR 不统计');
  stats = dose(item('卧推', '胸', [group(20, 5, 4), group(20, 5, 5), group(20, 5, 6),
    group(20, 5, 10), group(20, 5, undefined)]));
  jsonEq(stats.globalRir, { rir0: 0, rir1to3: 0, rir4to5: 2, rir6to10: 2, unknown: 1 }, '覆盖高 RIR 区间与缺失');

  const row = item('坐姿器械划船', '背', num(3));
  const plank = item('平板支撑', '核心', [group(0, 30), group(0, 15), group(0, 20)], { unit: '秒' });
  const timed = item('平板支撑', '核心', [group(0, 2)], { unit: '分' });
  const jog = item('跑步机', '有氧', [group(0, 2)], { unit: '分' });
  stats = dose(row, item('腿屈伸', '腿', num(4)), plank, jog);
  t.eq(stats.mappingCoverage, 4 / 7, '覆盖率分母包括未分类抗阻，仅排除稳定及有氧');
  t.eq(stats.unresolvedResistance, 3, '全局待确认按实际工作组');
  t.eq(stats.unresolvedGroups.背, 3, '划船背部待细分');
  t.eq(stats.muscles.latissimus.dose, 0, '划船不虚构背阔参与');
  t.eq(stats.muscles.elbow_flexors.dose, 1.5, '未分类划船保留肘屈肌群次要折算');
  t.eq(stats.unresolvedActions.resistance.get(row.name).sets, 3, '待分类动作明细');
  t.eq(stats.types.stability, 3, '平板支撑单独分类');
  t.eq(stats.muscles.rectus_abdominis.dose, 0, '稳定训练不计抗阻折算组');
  t.eq(stats.stabilityMuscles.rectus_abdominis.primary, 3, '稳定训练独立保留角色');
  t.eq(stats.durations.cardio, 120, '有氧保留记录时长');
  t.eq(dose({ ...plank, sets: [group(0, 30)] }, timed).durations.stability, 150, '秒和分钟折算为 150 秒');
  t.eq(dose(item('哑铃仰卧上拉', '胸', num(3))).unresolvedResistance, 3, '多个候选部位不重复累计全局');
  t.eq(dose(item('哑铃仰卧上拉', '胸', num(3))).unresolvedGroups.背, 3, '多个部位分别显示');
  const stabilityUnknown = dose(item('登山跑', '核心', num(2)));
  t.eq(stabilityUnknown.unresolvedStabilityGroups.核心, 2, '稳定训练待细分单独保留');
  t.eq(stabilityUnknown.mappingCoverage, null, '仅有稳定训练时抗阻覆盖为 null');
  t.eq(dose().rirCoverage, null, '空统计 RIR 覆盖为 null');

  const assist = item('辅助引体向上', '背', [group(35, 8, 0)], { assist: true });
  const dumbbell = item('单臂哑铃卧推', '胸', [group(12, 9)]);
  const composite = item('Pallof Press（复合计数版本）', '核心', [group(5, 19, 2)], { note: '左右合计' });
  stats = dose(assist, dumbbell, composite, timed, { ...timed, unit: '次', sets: [group(0, 4)] },
    { ...assist, assist: false }, item('跑步机', '有氧', [group(0, 0.5)], { unit: '分' }));
  const metric = (name) => stats.actions.find((x) => x.name === name);
  t.eq(metric(assist.name).repetitions, 8, '辅助次数保留');
  t.eq(metric(assist.name).capacity, null, '辅助重量不算负重容量');
  t.eq([...metric(assist.name).loads][0], 35, '辅助负重保留');
  t.eq(stats.actions.filter((m) => m.name === assist.name && m.conflict)[0].capacity, null, '明确辅助变式与原模式冲突时容量不适用');
  t.eq(metric(dumbbell.name).capacity, 108, '哑铃不翻倍');
  t.eq(metric(dumbbell.name).repetitions, 9, '单侧不翻倍');
  t.eq(metric(composite.name).capacity, null, '复合计数不产生普通容量');
  t.eq(metric(composite.name).repetitions, 0, '复合计数不混入次数');
  jsonEq(metric(composite.name).compositeRecords, [{ value: 19, unit: '次', note: '左右合计' }], 'Pallof 原始计数与备注保留');
  t.eq(stats.actions.filter((m) => m.name === '平板支撑').length, 2, '同名动作的计划单位分开计量');
  t.eq(stats.durations.cardio, 30, '保留小数分钟精度');

  const snapshot = move('上斜卧推', roles(['triceps']), 2, { mappingStatus: 'confirmed' });
  state.exerciseMappings[incline.name] = { ...snapshot, muscles: roles(['rear_deltoid']) };
  jsonEq(mappingForNew(incline.name, '胸', '次').muscles.primary, ['rear_deltoid'], '未来默认仅用于新建');
  stats = dose(incline, snapshot);
  t.eq(stats.muscles.upper_chest.dose, 3, '无快照历史仍用 V1');
  t.eq(stats.muscles.triceps.dose, 3.5, '已保存快照仍参与独立计算');
  t.eq(stats.muscles.rear_deltoid.dose, 0, '历史统计不使用未来默认');

  const today = t.dk(0);
  const archive = Object.fromEntries([-50, -28, -27, -7, -6, 0, 1].map((i) => [t.dk(i), { items: [incline] }]));
  const windows = { week: doseWindow('week', today), days7: doseWindow('days7', today), days28: doseWindow('days28', today) };
  jsonEq(windows.days7, [t.dk(-6), today], '最近 7 天边界');
  jsonEq(windows.days28, [t.dk(-27), today], '最近 28 天边界');
  const weekday = new Date().getDay();
  jsonEq(windows.week, [t.dk(-((weekday + 6) % 7)), today], '本周周一至今天');
  const before = JSON.stringify(archive);
  t.eq(calculate(doseSessions(archive, windows.days7)).days, 2, '最近 7 天包含今天及第六天');
  t.eq(calculate(doseSessions(archive, windows.days28)).days, 4, '最近 28 天包含第二十七天且排除未来');
  const weeks = trainingDoseTrend(archive, 'upper_chest', today);
  t.eq(weeks.length, 8, '趋势含 8 个自然周');
  t.ok(weeks.at(-1).current && weeks.slice(0, 7).every((w) => !w.current), '仅当前周标记不完整');
  t.ok(weeks.some((w) => w.dose === null), '缺失周不会伪装成零');
  t.ok(weeks.every((w) => w.model === 1), '历史趋势全窗口使用 D1');
  t.eq(weeks.at(-1).dose, calculate(doseSessions(archive, windows.week)).muscles.upper_chest.dose, '周趋势和周统计一致');
  t.eq(dose(incline).muscles.upper_chest.dose, calculate([[today, archive[today]]]).muscles.upper_chest.dose, '日计算同口径');
  t.eq(JSON.stringify(archive), before, '计算不改变输入及快照');
  t.eq(app.errors.length, 0, '数学接口运行无错误');
  app.close();
};
