module.exports.run = (t) => {
  const app = t.boot({ inspect: 'calculateFatigueState, fatigueTime, FATIGUE_MODEL, calculateTrainingDose, toKey' });
  const { calculateFatigueState: f1, fatigueTime, FATIGUE_MODEL, calculateTrainingDose, toKey } = app.win.inspection;
  const hour = 3600000;
  const today = t.dk(0);
  const asOf = new Date(today + 'T10:00:00').getTime();
  const group = (rir = null, done = true, warm = false, reps = 8) => [20, reps, rir, done, warm];
  const move = (name, part, sets, extra = {}) => ({ name, part, unit: '次', assist: false, sets, ...extra });
  const reps = (n, rir = 2) => Array.from({ length: n }, () => group(rir));
  const bench = (n) => move('上斜卧推', '胸', reps(n));
  const day = (at, items, fields = {}) => ({ endAt: at, items, ...fields });
  const single = (...items) => f1({ [today]: day(asOf, items) }, asOf);
  const near = (x, y, msg) => t.ok(Math.abs(x - y) < 1e-10 * Math.max(1, Math.abs(y)), msg + ' (' + x + ' ≈ ' + y + ')');
  const jsonEq = (a, b, msg) => t.eq(JSON.stringify(a), JSON.stringify(b), msg);

  const COMPOUND = FATIGUE_MODEL.compoundHalfLifeHours;
  const ISOLATION = FATIGUE_MODEL.isolationHalfLifeHours;
  const FAIL_EXTRA = FATIGUE_MODEL.failureExtraHalfLifeHours;
  const pulse = { [t.dk(-4)]: day(asOf - 96 * hour, [bench(10)]) };
  const end = pulse[t.dk(-4)].endAt;
  const loads = [0, 36, 72].map((h) => f1(pulse, end + h * hour).muscles.upper_chest.load);
  [0, 36, 72].forEach((h, i) => near(10 * 2 ** (-h / COMPOUND), loads[i],
    '复合动作 ' + h + ' 小时按 ' + COMPOUND + ' 小时半衰期衰减'));
  t.ok(loads.every((x, i) => x >= 0 && (!i || x <= loads[i - 1])), '无新输入时非负单调');
  near(10 * 2 ** (-10 / COMPOUND) * 2 ** (-62 / COMPOUND), loads[2], '分段衰减与一次衰减一致');
  const earlier = asOf - 36 * hour;
  const two = { [toKey(new Date(earlier))]: day(earlier, [bench(10)]), [today]: day(asOf, [bench(10)]) };
  near(f1(two, asOf).overall.load, 15, '两次原始抗阻输入独立累加');
  near(f1(two, asOf).muscles.upper_chest.load, 10 + f1(two, earlier).muscles.upper_chest.load * 2 ** (-36 / COMPOUND),
    '解析累加与递推等价');
  const isoAt = asOf - 27 * hour;
  const isolation = { [toKey(new Date(isoAt))]: day(isoAt, [move('腿屈伸', '腿', reps(4))]) };
  near(f1(isolation, asOf).muscles.rectus_femoris.load, 4 * 2 ** (-27 / ISOLATION),
    '孤立动作按 ' + ISOLATION + ' 小时半衰期衰减');
  const failAt = asOf - (COMPOUND + FAIL_EXTRA) * hour;
  const failure = { [toKey(new Date(failAt))]: day(failAt, [move('上斜卧推', '胸', [group(0), group(0)])]) };
  near(f1(failure, asOf).muscles.upper_chest.load, 2 * 1.25 * 2 ** (-(COMPOUND + FAIL_EXTRA) / (COMPOUND + FAIL_EXTRA)),
    'RIR 0 组按 ' + (COMPOUND + FAIL_EXTRA) + ' 小时半衰期衰减');
  const at45 = asOf - COMPOUND * hour;
  const oneGroup = move('单组复合测试', '胸', [group(2), group(2)], {
    mappingStatus: 'suggested', mappingVersion: 1, trainingType: 'resistance', movementPattern: 'compound',
    muscles: { primary: ['upper_chest'], secondary: [], stabilizer: [] } });
  near(f1({ [toKey(new Date(at45))]: day(at45, [oneGroup]) }, asOf).muscles.upper_chest.load, 2 * 2 ** (-1),
    'movementPattern=compound 时单肌群也按 ' + COMPOUND + ' 小时衰减');
  const at27 = asOf - ISOLATION * hour;
  const twoGroupIso = move('跨肌群孤立测试', '胸', [group(2), group(2)], {
    mappingStatus: 'suggested', mappingVersion: 1, trainingType: 'resistance', movementPattern: 'isolation',
    muscles: { primary: ['upper_chest', 'latissimus'], secondary: [], stabilizer: [] } });
  near(f1({ [toKey(new Date(at27))]: day(at27, [twoGroupIso]) }, asOf).muscles.upper_chest.load, 2 * 2 ** (-1),
    'movementPattern=isolation 时跨肌群也按 ' + ISOLATION + ' 小时衰减');
  const fly = move('蝴蝶机夹胸', '胸', [group(2), group(2)], {
    mappingStatus: 'suggested', mappingVersion: 1, trainingType: 'resistance', exerciseId: 'pec_deck_fly',
    muscles: { primary: ['upper_chest', 'sternocostal_chest'], secondary: ['front_deltoid'], stabilizer: [] } });
  near(f1({ [toKey(new Date(at27))]: day(at27, [fly]) }, asOf).muscles.upper_chest.load, 2 * 2 ** (-1),
    '缺 movementPattern 的已知孤立动作按 ' + ISOLATION + ' 小时衰减');
  const old = f1({ [t.dk(-20)]: day(0, [bench(10)]) }, asOf);
  t.ok(old.overall.load > 0, '超过 10 天仍按指数衰减');
  t.eq(old.quality.precision.dateOnly, 1, '旧记录无结束时间走日期级参考');
  const empty = f1({}, asOf);
  t.eq(empty.overall.load, 0, '空历史的已记录负荷为 0');
  t.eq(empty.quality.mapping.weighted.coverage, null, '空历史映射覆盖率为 null');
  t.eq(empty.quality.rir.raw.coverage, null, '空历史标准 RIR 覆盖率为 null');

  const rdl = move('罗马尼亚硬拉', '腿', reps(3));
  let model = single(rdl);
  for (const [id, n] of Object.entries({ hamstrings: 3, gluteus_maximus: 3, hip_adductors: 1.5, erector_spinae: 0.75, forearm: 0.75 })) {
    near(model.muscles[id].load, n, 'RDL 角色权重 ' + id);
  }
  near(model.overall.load, 3, '整体直接按三个原始组');
  near(model.overall.scenarios.roleHigh, 3, '局部角色情景不影响整体');
  near(model.muscles.erector_spinae.scenarios.roleHigh, 1.5, '稳定角色高间接情景');
  near(model.muscles.erector_spinae.scenarios.roleConservative, 0.3, '稳定角色保守情景');
  near(model.muscles.erector_spinae.roles.stabilizer, 0.75, '保留稳定贡献');
  const leg = single(move('腿屈伸', '腿', reps(3)));
  near(leg.groups.腿.max, 3, '大腿摘要取最大值');
  jsonEq(leg.groups.腿.ids, ['rectus_femoris', 'vasti'], '并列肌群保留');
  t.eq(leg.groups.臀.ids.length, 0, '臀不继承腿部负荷');
  t.eq(leg.groups.小腿.ids.length, 0, '小腿不继承腿部负荷');

  const mixed = move('上斜卧推', '胸', [group(0), group(2), group(null), group(0, false), group(0, true, true)]);
  model = single(mixed);
  near(model.overall.load, 3.25, 'RIR 0、2、缺失合计 3.25，排除计划和热身');
  near(model.overall.scenarios.missingLow, 2.75, '缺失 RIR 较低参考');
  near(model.overall.scenarios.missingHigh, 3.5, '缺失 RIR 较高参考');
  t.ok(model.muscles.upper_chest.scenarios.missingLow <= model.muscles.upper_chest.load &&
    model.muscles.upper_chest.load <= model.muscles.upper_chest.scenarios.missingHigh, '基准处于缺失 RIR 条件情景范围内');
  near(model.quality.rir.raw.coverage, 2 / 3, '0 是有效记录，null 缺失');
  near(model.muscles.sternocostal_chest.rirCoverage, 2 / 3, '肌群以相同角色权重计算分母和分子');
  near(single(move('卧推', '胸', [0, 1, 3, 4, 5, 6, 10].map((r) => group(r)))).overall.load, 5.75,
    '全部 RIR 区间端点遵循规定分箱');
  const timed = move('上斜卧推', '胸', [group(0)], { unit: '秒' });
  const conflict = move('辅助引体向上', '背', [group(0)], { assist: false });
  const snapshot = { mappingStatus: 'suggested', mappingVersion: 1, trainingType: 'resistance',
    variant: { countingMode: 'composite' }, muscles: { primary: ['obliques'], secondary: [], stabilizer: [] } };
  const composite = move('复合重复测试', '核心', [group(10)], snapshot);
  model = single(mixed, timed, conflict, composite);
  near(model.overall.load, 6.25, '三种特殊计量组统一加 1');
  t.eq(model.quality.special, 3, '计数特殊组');
  t.eq(model.quality.conflicts, 1, '计量冲突保留标记');
  t.eq(model.quality.rir.raw.total, 3, '特殊组排除标准 RIR 分母');
  near(model.overall.scenarios.missingLow, 5.75, '缺失 RIR 情景不改变特殊组');
  t.eq(model.quality.specialActions.size, 3, '特殊计量按动作保留');
  const oldD1 = calculateTrainingDose([{ items: [rdl, timed] }]);
  t.eq(oldD1.globalRir.rir0, 1, '原 D1 继续保留既有 RIR 语义');
  t.eq(oldD1.muscles.erector_spinae.dose, 0, 'D1 稳定权重未修改');

  const row = move('坐姿器械划船', '背', reps(3));
  const pull = move('哑铃仰卧上拉', '胸', reps(2));
  model = single(row, pull);
  near(model.muscles.elbow_flexors.load, 1.5, '未分类器械划船保留已知次要贡献');
  t.eq(model.muscles.latissimus.load, 0, '未分类不会虚构背阔负荷');
  near(model.pending.load, 5, '待细分残余输入全局去重');
  near(model.pending.byPart.背.load, 5, '背部关联两个待细分动作');
  near(model.pending.byPart.胸.load, 2, '胸部关联候选动作');
  t.eq(model.groups.胸.ids.length, 0, '待细分和已分类零区分');
  const staleAt = asOf - 36 * hour;
  const qualityArchive = { [toKey(new Date(staleAt))]: day(staleAt, [move('坐姿器械划船', '背', [group()])]),
    [today]: day(asOf, [bench(1)]) };
  model = f1(qualityArchive, asOf);
  near(model.quality.mapping.raw.coverage, 0.5, '映射全档覆盖率按组');
  near(model.quality.mapping.weighted.coverage, 2 / 3, '映射覆盖率按衰减且不乘努力');
  near(model.quality.rir.weighted.coverage, 2 / 3, '标准 RIR 加权覆盖率');
  near(model.overall.scenarios.half24, 1 + 2 ** (-36 / 24), '24 小时半衰期对照');
  near(model.overall.scenarios.half48, 1 + 2 ** (-36 / 48), '48 小时半衰期对照');
  near(single(move('卧推', '胸', [group(6)])).overall.scenarios.rirHigh, 0.30, '高差异情景可得到更小值');
  t.ok(Object.isFrozen(FATIGUE_MODEL.effort) && FATIGUE_MODEL.localHalfLifeHours === 36, '正式参数保持不可变');

  const started = asOf - hour;
  const phase = (fields) => f1({ [today]: day(0, [bench(1)], fields) }, asOf);
  t.eq(phase({ startAt: started }).quality.precision.active, 1, '今日真正启动的会话使用临时输入');
  t.eq(phase({ startAt: started, pausedAt: asOf - 5 }).muscles.upper_chest.last.paused, true, '暂停仍保留临时输入');
  t.eq(phase({ startAt: started, endAt: asOf }).quality.precision.exact, 1, '结束后改用实际时间');
  t.eq(phase({ startAt: started, endAt: asOf, est: true }).quality.precision.estimated, 1, '估算结束时间单独计数');
  t.eq(phase({ startAt: started, endAt: asOf + hour }).quality.future, 1, '未来结束不能提前注入');
  t.eq(phase({ startAt: started, endAt: started - hour }).quality.invalid, 1, '矛盾时间回退并报告');
  t.eq(phase({ endAt: -50 }).quality.invalid, 1, '坏时间回退并报告');
  t.eq(phase({}).muscles.upper_chest.last.time, asOf, '同日中午参考限制在查询时刻');
  t.eq(f1({ [t.dk(1)]: day(asOf, [bench(2)]) }, asOf).overall.load, 0, '未来日期优先排除');
  t.eq(f1({ [t.dk(-1)]: day(0, [bench(2)], { startAt: asOf - 24 * hour }) }, asOf).quality.precision.dateOnly, 1,
    '旧日只填开始时间不算进行中');
  const year = new Date().getFullYear();
  const cross = new Date(year, 0, 1, 10).getTime();
  const lastYear = (year - 1) + '-12-31';
  t.eq(fatigueTime(lastYear, { updatedAt: cross + hour }, cross, year + '-01-01').time,
    new Date(year - 1, 11, 31, 12).getTime(), '跨日月年使用当地日期，中午参考不受更新时间影响');
  const live = { [lastYear]: day(0, [bench(1)], { startAt: new Date(year - 1, 11, 31, 23, 55).getTime() }) };
  t.eq(f1(live, cross, { activeDate: lastYear }).quality.precision.active, 1, '跨午夜的已知会话仍按当前计时状态');
  t.eq(f1(live, cross).quality.precision.dateOnly, 1, '没有当前状态证据的前一日开始时间按日期处理');

  const plank = move('平板支撑', '核心', [group(null, true, false, 30)], { unit: '秒' });
  const cardio = move('跑步机', '有氧', [group(null, true, false, 2)], { unit: '分' });
  const jump = move('跳绳', '有氧', reps(1));
  const pallof = move('Pallof Press（复合计数版本）', '核心', [group(null, true, false, 19)], { note: '原始计数' });
  const edges = Object.fromEntries([24, 72, 168].map((h) => {
    const at = asOf - h * hour;
    return [toKey(new Date(at)), day(at, [plank, cardio, jump, pallof])];
  }));
  model = f1(edges, asOf);
  near(model.overall.load, 0, '稳定和有氧不进入 F1');
  for (const [index, h] of [24, 72, 168].entries()) {
    const c = model.channels[h];
    const n = index + 1;
    t.eq(c.stats.types.stability, 2 * n, 'S0 稳定窗口边界 ' + h);
    t.eq(c.stats.durations.stability, 30 * n, 'S0 单独计时 ' + h);
    t.eq(c.stats.durations.cardio, 120 * n, 'S0 有氧分钟换秒 ' + h);
    t.eq(c.cardioWithoutDuration, n, '原始次数有氧无时长 ' + h);
  }
  t.eq(f1(edges, asOf + 1).channels[24].stats.types.stability, 0, '窗口经过时间超出 1 毫秒则排除');
  t.eq(model.channels[24].stats.actions.find((a) => a.name === pallof.name).compositeRecords[0].value, 19,
    'S0 Pallof 保留复合计数');
  t.eq(model.channels[24].stats.stabilityMuscles.rectus_abdominis.primary, 1, 'S0 保留稳定训练角色');

  const feedback = (pre, post, prePains, postPains) => ({
    pre: { fatigue: pre, painRecorded: prePains !== undefined, pains: prePains || [] },
    post: { fatigue: post, painRecorded: postPains !== undefined, pains: postPains || [], muscleFeedback: { 胸: 0 } },
    updatedAt: asOf + 999999,
  });
  const observations = Object.fromEntries([-28, -7, -6, -5, -4, -3, -1].map((off) =>
    [t.dk(off), day(0, [], { feedback: feedback(0, 8) })]));
  observations[today] = day(0, [], { feedback: feedback(0, 4, [{ site: '左膝', score: 1 }, { site: '肩', score: null }],
    [{ site: '左膝', score: 3 }, { site: '右膝', score: 0 }]) });
  observations[t.dk(-29)] = day(0, [], { feedback: feedback(10, 7) });
  const before = JSON.stringify(observations);
  model = f1(observations, asOf);
  t.eq(model.feedback.latest.pair.delta, 4, '同次疲劳显式 0 到 4');
  t.eq(model.feedback.baseline.count, 7, '此前 28 日包含第 28 天且排除自身及之前');
  t.eq(model.feedback.baseline.median, 0, '零基线中位数');
  t.eq(model.feedback.baseline.mad, 0, 'MAD 0 保留，无除法');
  t.eq(model.feedback.baseline.delta, 0, '当前与中位数显式零差值');
  t.eq(model.feedback.latest.muscles.胸.score, 0, '一级肌群零反馈保留');
  t.eq(model.feedback.latest.muscles.upper_chest, undefined, '一级反馈不拆分');
  const comparisons = model.feedback.latest.pain.comparisons;
  t.eq(comparisons.find((p) => p.site === '左膝').delta, 2, '同部位有效评分相减');
  t.eq(comparisons.find((p) => p.site === '右膝').delta, null, '不同部位不推断前值为 0');
  t.eq(comparisons.find((p) => p.site === '右膝').post, 0, '新部位显式 0 保留');
  t.eq(comparisons.find((p) => p.site === '肩').preRecorded, true, '部位缺评分与未记录区分');
  t.eq(model.overall.load, 0, '反馈独立于 F1 输入');
  t.eq(JSON.stringify(observations), before, '计算不会改变输入反馈和更新时间');
  delete observations[t.dk(-28)];
  t.eq(f1(observations, asOf).feedback.baseline.median, null, '6 个样本不足');
  delete observations[today];
  const latest = f1(observations, asOf).feedback.latest;
  t.eq(latest.pre.date, t.dk(-1), '未来更新戳不赋予历史反馈当前语义');
  const lack = single(bench(1)).overall.load;
  model = f1({ [today]: day(asOf, [bench(1)], { feedback: feedback(null, 4, []) }) }, asOf);
  t.eq(model.feedback.latest.pair.delta, null, '任一缺失则变化未知');
  t.eq(model.feedback.latest.pain.pre.painRecorded, true, '明确无痛');
  t.eq(model.feedback.latest.pain.post.painRecorded, false, '缺失疼痛记录');
  near(model.overall.load, lack, '同次反馈也不改变 F1');
  t.eq(app.errors.length, 0, '纯计算边界无运行错误');
  app.close();
};
