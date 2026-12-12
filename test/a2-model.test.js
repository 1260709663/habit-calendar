const { fixture:{ setup,inspect,session,move,set,target } } = require('./a1-model.test');

const access = inspect+', a2ApplySelection, a2TargetKey, a2Target, a2Structure, a2History, a2Comparison, normalize, workSets';
function scenario(t) {
  const fixture = setup(t,{ inspect:access });
  const { f,base,asOf,date,ctx } = fixture;
  const save = (data,kind,key,value) => f.a1SaveConfiguration(data,kind,key,value,asOf);
  const build = (items,config = {},prior = items) => {
    const plans = items.map((it) => ({...it,sets:it.sets.map(([w,r,,,warm]) => set(w,r,null,false,warm))}));
    let data = {...base,sessions:{
      [date]:session(plans),[t.dk(-1)]:session(items),[t.dk(-4)]:session(prior),
    }};
    for (const it of plans) {
      const key = f.adaptiveIdentity(it).key;
      data = save(data,'exerciseTargets',key,{...target,follow:true,...config});
      data = save(data,'restrictions',key,{ tolerance:'clear',sites:[],blocked:false,checkedOn:t.dk(-10) });
    }
    return data;
  };
  const rows = (data) => f.calculateAdaptiveAdvice(data,ctx).advice;
  const first = (data) => rows(data)[0];
  return { ...fixture,build,rows,first,save };
}
module.exports.scenario = scenario;

module.exports.run = (t) => {
  const { app,f,date,key,asOf,ctx,build,save,first,rows } = scenario(t);
  const same = (actual,expected,msg) => t.eq(JSON.stringify(actual),JSON.stringify(expected),msg);
  const rejected = (fn,msg) => {
    let thrown = false;
    try { fn(); } catch { thrown = true; }
    t.ok(thrown,msg);
  };
  const press = (sets) => move('卧推','胸',sets);
  const planned = (a) => a.sessions[date].items[0];
  const goals = (a) => first(a).changes[0]?.goals;
  const reps = (a) => goals(a).sets.map((x) => x[1]);
  const warm = set(20,5,4,true,true);
  const series = press([warm,set(40,8,3),set(40,8,5),set(40,9,4)]);
  const simple = build([series]);
  same(reps(simple),[8,9,10],'默认两次，余量越大越优先');
  same(reps(save(simple,'profile',null,{ pace:1 })),[8,9,9],'保守每项一次');
  same(reps(save(simple,'profile',null,{ pace:3 })),[9,9,10],'积极上限三次，每组至多一次');
  same(reps(save(simple,'exerciseTargets',key,{...target,pace:1})),[8,9,9],'动作进阶上限可以单独覆盖');
  same(reps(build([press([set(40,10,4),set(40,9,2),set(40,8,3)])])),[10,9,9],'次数上限与 RIR 下限不增加');
  t.eq(first(build([press([set(40,8,null)])])).canApply,false,'缺 RIR 不生成精确进阶');
  t.eq(first(build([press([set(40,9,3,false)])])).canApply,false,'未完成组不提供证据');
  const all = build([move()]);
  same(goals(all).sets,[[41,6],[41,6],[41,6]],'连续两次达标后加一个档位并回到次数下限');
  const single = structuredClone(all);
  delete single.sessions[t.dk(-4)];
  t.eq(first(single).type,'hold','只有一次达标时保持重量');
  const round = structuredClone(simple);
  round.sessions[date].ab = 'B';
  const dayKey = f.a2TargetKey(key,round.sessions[date],'day');
  const roundKey = f.a2TargetKey(key,round.sessions[date],'round');
  const scoped = save(save(round,'exerciseTargets',dayKey,{reps:[6,12]}),'exerciseTargets',roundKey,
    {reps:[6,15],rir:[1,2],plannedWeight:40,groups:2,follow:false});
  t.eq(first(scoped).evidence.length,0,'B 轮排除 A 轮');
  same(first(scoped).targetReps,[6,15],'轮次目标优先');
  same(first(scoped).targetRir,[1,2],'轮次 RIR 优先');
  t.contains(first(scoped).reason,'组数','固定组数差异需要核查');
  const off = {...scoped,abOn:false};
  same(first(off).targetReps,[6,12],'关闭轮转时按训练日继承');
  t.eq(first(off).targetConfig.groups,3,'跟随当天计划排除热身');
  const legacy = structuredClone(off);
  legacy.sessions[t.dk(-1)].ab = 'B';
  t.eq(first(legacy).evidence.length,0,'关闭轮转后不合并旧版 A 和 B 轮历史');
  legacy.sessions[t.dk(-1)].rotation = false;
  legacy.sessions[t.dk(-4)].rotation = false;
  t.eq(first(legacy).evidence.length,2,'明确单轮记录不要求 A/B 标签');
  same(first({...off,abOn:true}).targetReps,[6,15],'再次开启轮转仍保留设置');
  const other = structuredClone(simple);
  other.sessions[t.dk(-1)].type = 'legs';
  other.sessions[t.dk(-4)].rotation = false;
  t.eq(first(other).evidence.length,0,'排除其他训练日及明确单轮旧记录');
  const blocked = save(scoped,'restrictions',key,{tolerance:'clear',blocked:true,sites:[],checkedOn:date});
  t.eq(first(blocked).type,'review_tolerance','全局限制可跨轮次生效');
  const top = press([set(80,7,2),set(80,7,2),set(70,10,3),set(70,9,3)]);
  const blocks = [{groups:2,reps:[5,7],step:2.5},{groups:2,reps:[8,10],step:1}];
  const split = build([top],{structure:'top',blocks});
  same(goals(split).sets,[[82.5,5],[82.5,5],[70,10],[70,9]],'顶组加重时回退组维持');
  const independent = build([top],{structure:'top',reps:null,rir:null,method:null,
    blocks:blocks.map((b,i)=>({...b,method:'double',rir:i ? [3,4] : [1,2]}))});
  same(goals(independent).ranges,[[1,2],[1,2],[3,4],[3,4]],'独立的分段目标不强制重复填写动作默认值');
  t.eq(first(build([top])).canApply,false,'未确认分段时只提醒');
  const inconsistent = structuredClone(split);
  inconsistent.sessions[t.dk(-1)].items[0].sets[2][0] = 65;
  t.eq(first(inconsistent).canApply,false,'临时变化不覆盖原结构');
  const uneven = build([press([set(80),set(75),set(80)])],{structure:'top',blocks});
  t.eq(first(uneven).type,'review_load','不规则混合重量人工核查');
  const partial = structuredClone(split);
  partial.sessions[t.dk(-1)].items[0].sets[1][3] = false;
  t.eq(first(partial).canApply,false,'分段证据必须完整');
  const pull = (weights,assist,extra = {}) => move(assist ? '辅助引体向上' : '引体向上','背',
    weights.map((w) => set(w)),{ assist,...extra });
  const ladder = { ladder:true,levels:[0,5,10,15],extraStep:2.5 };
  t.eq(first(build([pull([0,0],true)],ladder)).canApply,false,'零辅助不能直接解释成外加重量');
  same(goals(build([pull([10,10],true)],ladder)).sets,[[5,6],[5,6]],'有相邻档位时不直接转自重');
  t.eq(first(build([pull([5,5],true)],{...ladder,levels:[5,10]})).canApply,false,'未确认零档不可转自重');
  t.eq(first(build([pull([0,0],false)],ladder,[pull([0,5],true)])).canApply,false,'新阶段单次达标不沿用旧阶段记录');
  t.eq(first(build([pull([0,0],false)],{...ladder,method:'manual'})).canApply,false,'人工进阶不自动转换');
  const assistance = build([pull([0,0,10],true)],{...ladder,structure:'assisted',blocks:[{groups:2},{groups:1}]});
  same(goals(assistance).sets,[[0,10],[0,10],[5,6]],'自重两组保持，辅助只下降一档');
  const stage = (weights,assist,output,extra = {}) => {
    const a = build([pull(weights,assist,extra)],ladder);
    const row = first(a);
    t.eq(row.type,'transition','主动确认阶段变化 '+weights);
    const edited = f.a2ApplySelection(a,[row],ctx);
    same(planned(edited).sets.map((s) => s[0]),output,'每次只转换一组 '+weights);
    t.ok(planned(edited).sets.every((s) => !s[3]),'转换不会自动勾选');
    t.eq(planned(edited).assist,assist && output.some(Boolean),'转换后辅助与自重计量分离');
    same(f.normalize(structuredClone(edited)).sessions[date].items[0].a2Target,planned(edited).a2Target,'阶段快照可刷新恢复');
    return edited;
  };
  stage([5,5,5],true,[0,5,5]);
  stage([0,0,5],true,[0,0,0],{pullStage:true});
  stage([0,0,0],false,[2.5,0,0]);
  stage([2.5,0,0],false,[2.5,2.5,0],{pullStage:true});
  stage([2.5,2.5,0],false,[2.5,2.5,2.5],{pullStage:true});
  const self = build([pull([0,0,0],false)],ladder);
  const weighted = f.adaptiveIdentity(pull([2.5,0,0],false)).key;
  const restricted = save(self,'restrictions',weighted,{blocked:true,sites:[],tolerance:'clear',checkedOn:date});
  t.eq(first(restricted).canApply,false,'不能通过阶段转换绕过新计量身份的限制');
  const differentRanges = build([pull([0,0,5],true)],{...ladder,structure:'assisted',
    blocks:[{groups:2,reps:[5,8]},{groups:1,reps:[8,10]}]});
  same(goals(differentRanges).sets,[[0,10],[0,10],[0,5]],'转入自重组使用自重段次数下限');
  t.eq(first(build([pull([0,0],false)],{ladder:true})).canApply,false,'未确认首次外加重量时不能转换');
  const two = build([series,move('弯举','臂',[set(10),set(10)])]);
  const before = JSON.stringify(two);
  const selected = rows(two);
  const out = f.a2ApplySelection(two,selected,ctx);
  t.eq(JSON.stringify(two),before,'候选计算与采用不修改输入存档');
  same(planned(out).sets[0],planned(two).sets[0],'热身原样保留');
  t.eq(Object.keys(out.adaptive.decisions).length,2,'两条应用记录一起提交');
  same(out.templates,two.templates,'不更新长期模板');
  same(out.sessions[t.dk(-1)],two.sessions[t.dk(-1)],'历史会话不变');
  rejected(() => f.a2ApplySelection(out,selected,ctx),'拒绝重放');
  rejected(() => f.a2ApplySelection(two,[selected[0],selected[0]],ctx),'同一动作禁止重复选择');
  const modified = structuredClone(two);
  modified.sessions[date].items[1].sets[0][3] = true;
  rejected(() => f.a2ApplySelection(modified,selected,ctx),'已经完成的组阻止采用');
  const stale = save(two,'profile',null,{pace:1});
  rejected(() => f.a2ApplySelection(stale,selected,ctx),'设置变化使整批预览失效');
  const migrated = f.prepareImport({training:JSON.parse(JSON.stringify(out))});
  t.eq(migrated.partial,false,'新存档导入通过完整性校验');
  same(planned(migrated.training).a2Target,planned(out).a2Target,'导入保留目标');
  const damaged = JSON.parse(JSON.stringify(out));
  planned(damaged).a2Target.sets[0][1] = -1;
  t.eq(f.prepareImport({training:damaged}).partial,true,'异常快照触发只追加保护');
  const invalidRound = JSON.parse(JSON.stringify(out));
  invalidRound.sessions[date].rotation = 'false';
  t.eq(f.prepareImport({training:invalidRound}).partial,true,'异常轮转标记不当作完整存档');
  const item = planned(out);
  const snapshot = JSON.stringify(item.a2Target);
  item.sets.slice(1).forEach((s) => { s[3] = true; });
  item.sets[1][1]--;
  t.contains(f.a2Comparison(item),'+1 次','同结构按实际完成数比较');
  item.sets[1][0]--;
  t.contains(f.a2Comparison(item),'暂不比较','临时改重不计算虚假进步');
  t.eq(JSON.stringify(item.a2Target),snapshot,'实际编辑不污染快照');
  t.eq(app.errors.length,0,'模型无运行错误');
  app.close();
};
