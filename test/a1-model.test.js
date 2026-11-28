const { isDeepStrictEqual } = require('node:util');

const inspect = 'adaptiveEmpty, adaptiveIdentity, a1SaveConfiguration, calculateAdaptiveAdvice, adaptiveBaseline, ' +
  'previewAdaptiveChange, a1ManualDeload, a1CompareScenarios, a1Accept, applyAdaptiveDecision, a1Lifecycle, ' +
  'a1Observation, a1Week, weekRange, fromDayNum, dayNum, commitAdaptive, validateAdaptive, mergeAdaptive, ' +
  'prepareImport, state, calculateTrainingDose, calculateFatigueState';
const set = (weight = 40, reps = 10, rir = 2, done = true, warm = false) => [weight,reps,rir,done,warm];
const move = (name = '卧推', part = '胸', sets = [set(),set(),set()], extra = {}) =>
  ({ name, part, unit:'次', assist:false, note:'', also:[], sets, ...extra });
const session = (items, extra = {}) => ({ type:'push', ab:'A', startAt:0, endAt:0, pausedAt:0, items, ...extra });
const target = { groups:3, reps:[6,10], rir:[2,4], method:'double', step:1, goal:'develop', comparable:true, planReviewed:true };
function setup(t, options = {}) {
  const date = t.dk(0), asOf = new Date(date + 'T12:00:00').getTime(), ctx = { date, asOf };
  const app = t.boot({ inspect, ...options });
  const f = app.win.inspection;
  const planned = move('卧推','胸',[set(20,8,null,false,true), ...Array.from({length:3},()=>set(40,8,null,false))]);
  const history = { [t.dk(-1)]:session([move()]), [t.dk(-4)]:session([move()]) };
  const base = { ...f.state, sessions:{ ...history, [date]:session([planned]) }, templates:{ push:{ items:[planned], updatedAt:111 } } };
  const get = (archive, index = 0) => f.calculateAdaptiveAdvice(archive,ctx).advice.find((r)=>r.index===index);
  const key = f.adaptiveIdentity(planned).key;
  const config = (archive, value = target, tolerance = 'clear') => {
    let out = f.a1SaveConfiguration(archive,'exerciseTargets',key,value,asOf);
    out = f.a1SaveConfiguration(out,'restrictions',key,{ tolerance,blocked:false,sites:[],checkedOn:t.dk(-20) },asOf);
    return out;
  };
  return { app, f, ctx, date, asOf, planned, key, base, config, get };
}
module.exports.fixture = { inspect, set, move, session, target, setup };

module.exports.run = (t) => {
  const { app,f,ctx,date,asOf,planned,key,base,config,get } = setup(t);
  const near = (a,b,msg) => t.ok(Math.abs(a-b)<1e-8,msg);
  let a = config(base);
  const snapshot = JSON.stringify(a);
  let p = get(a);
  t.eq(p.type,'progress_load','同负重连续两次达到次数及 RIR');
  t.eq(p.changes[0].value,41,'只使用已确认增量');
  t.ok(p.canApply,'耐受已核查且有明确工作组');
  const prediction = f.previewAdaptiveChange(a,p,ctx);
  t.eq(prediction.robustness,'模型不可区分','重量改变本身不改变 D1 或 F1');
  t.eq(prediction.before.dose.types.resistance,3,'预测只纳入计划工作组');
  t.eq(prediction.after.dose.types.resistance,3,'加重量保持组数');
  t.eq(prediction.rirRange.length,2,'跨 RIR 箱提供两端情景');
  t.eq(JSON.stringify(a),snapshot,'计算和预览不改变原始记录及设置');
  t.eq(app.win.localStorage.getItem('gym-log-v4'),null,'只读计算零写入');
  const latest = (sets, extra) => ({ ...a, sessions:{ ...a.sessions,[t.dk(-1)]:session([move('卧推','胸',sets,extra)]) } });
  const groups = (n,w=40,r=10,q=2) => Array.from({length:n},()=>set(w,r,q));
  t.eq(get({ ...a, sessions:{ [date]:a.sessions[date], [t.dk(-1)]:a.sessions[t.dk(-1)] } }).type,'hold','只有一次达标');
  t.contains(get(latest(groups(3,40,10,null))).reason,'缺失 RIR','最新缺失不跳到更旧记录');
  t.eq(get(latest([set(),set(42),set()])).type,'review_load','最新混合负重需复核');
  t.contains(get(latest(groups(3,42))).reason,'负重','两次负重需一致');
  t.contains(get(latest(groups(2))).reason,'组数','不同实际组数不可直接进阶');
  t.contains(get(latest([set(),set(),set(40,10,2,false)])).reason,'未完成','最近部分执行不会跳过');
  t.eq(get(latest(groups(3,40,9,3))).type,'progress_reps','优先次数进阶');
  t.eq(get(config(base,{...target,goal:'maintain'})).type,'hold','维持目标阻止自动进阶');
  t.eq(get(config(base,{...target,step:null})).type,'review_load','缺档位不猜测固定步长');
  t.eq(get(config(base,target,'unknown')).type,'review_tolerance','未知耐受拦截精确进阶');
  let restricted = f.a1SaveConfiguration(a,'restrictions',key,{ tolerance:'clear',blocked:true,sites:[],checkedOn:t.dk(-2) },asOf);
  t.eq(get(restricted).type,'review_tolerance','明确限制优先');
  const harder = latest(groups(3,40,5,0));
  t.eq(get(harder).type,'review_load','低于下限且 RIR 0 复核难度');
  t.eq(get(config(harder,{...target,levels:[35,40,42]})).changes[0].value,35,'使用已确认的降重档位');
  const zeroTarget = config(base,{ ...target,rir:[0,2] });
  const zeroHistory = Object.fromEntries(Object.entries(zeroTarget.sessions).map(([d,s])=>[d,d===date?s:
    session([move('卧推','胸',groups(3,40,10,0))])]));
  t.eq(get({...zeroTarget,sessions:zeroHistory}).type,'progress_load','0 是有效 RIR');
  const duplicate = { ...a,sessions:{...a.sessions,[t.dk(-1)]:session([move(),move()])} };
  t.contains(get(duplicate).reason,'歧义','同日重复记录不会合并');
  const futureTimestamp = { ...a,sessions:{...a.sessions,[t.dk(-1)]:session([move()],{endAt:asOf+1})} };
  t.eq(get(futureTimestamp).type,'hold','未来结束记录排除');
  const unplannedToday = { ...a,sessions:{...a.sessions,[date]:session([move()])} };
  t.eq(get(unplannedToday).canApply,false,'当天已经完成的组不能被应用候选改动');
  t.eq(get(unplannedToday).evidence.some((r)=>r.date===date),false,'训练前不使用查询日的最终结果');
  const variant = { mappingVersion:1, mappingStatus:'suggested', trainingType:'resistance',
    muscles:{primary:['upper_chest'],secondary:[],stabilizer:[]},variant:{equipment:'machine',angle:'incline'} };
  t.ok(f.adaptiveIdentity({...planned,...variant}).key!==key,'计量身份区分已登记变式');

  const other = (name,part,params,levels,weight=40) => {
    const item = move(name,part,groups(3,weight),params);
    const plan = move(name,part,groups(3,weight).map((x)=>[x[0],8,null,false,false]),params);
    const id = f.adaptiveIdentity(plan).key;
    let x = { ...base, sessions:{ [date]:session([plan]), [t.dk(-1)]:session([item]), [t.dk(-4)]:session([item]) } };
    x = f.a1SaveConfiguration(x,'exerciseTargets',id,{ ...target,levels },asOf);
    return f.a1SaveConfiguration(x,'restrictions',id,{ tolerance:'clear',blocked:false,sites:[],checkedOn:t.dk(-5) },asOf);
  };
  t.eq(get(other('辅助引体向上','背',{assist:true},[0,20,40])).changes[0].value,20,'辅助选择更低相邻档位');
  t.eq(get(other('辅助引体向上','背',{assist:true},[0,40])).changes[0].value,0,'明确可用 0 辅助才允许选取');
  t.eq(get(other('辅助引体向上','背',{assist:true},[],1)).type,'review_load','步长不会假设 0 辅助可用');
  t.eq(get(other('辅助引体向上','背',{assist:true},[0,20],0)).canApply,false,'0 辅助不自动转外加负重');
  t.eq(get(other('卧推','胸',{unit:'秒'},[])).type,'hold','计时可看历史而保持专用语义');
  t.eq(get(other('器械推胸','胸',{},[40,41])).type,'progress_load','未分细肌群不阻止动作级历史比较');
  t.eq(get(other('未知动作','胸',{},[],0)).type,'insufficient_data','未明确的零负重模式不猜自重');

  const monday = f.dayNum(f.weekRange(date)[0]);
  const past = (n) => f.fromDayNum(monday+n);
  const rdlPlan = move('罗马尼亚硬拉','腿',groups(3,40,9,null).map((x)=>[x[0],x[1],x[2],false,false]));
  const rdlDone = move('罗马尼亚硬拉','腿',groups(3,40,9,2));
  const rdlKey = f.adaptiveIdentity(rdlPlan).key;
  let volume = { ...base, sessions:{ [date]:session([rdlPlan]), [past(-2)]:session([rdlDone]),
    [past(-9)]:session([rdlDone]), [past(-16)]:session([rdlDone]) } };
  volume = f.a1SaveConfiguration(volume,'exerciseTargets',rdlKey,target,asOf);
  volume = f.a1SaveConfiguration(volume,'restrictions',rdlKey,{tolerance:'clear',blocked:false,sites:[],checkedOn:past(-30)},asOf);
  volume = f.a1SaveConfiguration(volume,'profile',null,{goal:'hypertrophy',musclePriorities:{hamstrings:'priority'}},asOf);
  const unconfirmed = f.adaptiveBaseline(volume,date);
  t.eq(unconfirmed.weeks.length,4,'四个完整自然周');
  t.eq(unconfirmed.weeks.at(-1).sunday,past(-1),'当前周排除');
  t.eq(JSON.stringify(unconfirmed.muscles.hamstrings.sequence),JSON.stringify([null,3,3,3]),'缺记录周为未知');
  t.eq(unconfirmed.muscles.hamstrings.median,3,'三个有记录的周可建立中位数');
  t.eq(get(volume).type,'review_volume','完成周未核查时不能增组');
  const review = (x,week) => f.a1SaveConfiguration(x,'weekConfirmations',week.monday,
    { status:week.stats.total?'complete':'rest',fingerprint:week.fingerprint },asOf);
  volume = unconfirmed.weeks.reduce(review,volume);
  const confirmed = f.adaptiveBaseline(volume,date);
  t.eq(confirmed.muscles.hamstrings.sequence[0],0,'明确休息周按零');
  t.eq(confirmed.muscles.hamstrings.mad,0,'即使 MAD 为零，原始序列仍有波动');
  t.eq(confirmed.muscles.hamstrings.min,0,'保留真实序列范围');
  p = get(volume);
  t.eq(p.type,'add_set_candidate','确认三周及14天可比停滞后最小增组');
  t.eq(p.changes[0].value,1,'只增一组');
  const delta = f.previewAdaptiveChange(volume,p,{...ctx,endAt:asOf,evaluateAt:asOf});
  near(delta.muscles.hamstrings.doseDelta,1,'增加一组的腿后侧主要 D1');
  near(delta.groups.腿.doseDelta,1,'腿部 D1 按最大角色');
  near(delta.muscles.hip_adductors.doseDelta,0.5,'髋内收次要 D1');
  near(delta.muscles.erector_spinae.doseDelta,0,'稳定不计 D1');
  near(delta.muscles.erector_spinae.fatigue.base,0.25,'稳定仍有 F1 输入');
  near(delta.overall.base,1,'整体 F1 逐组一次');
  near(delta.groups.腿.fatigue.base,1,'一级 F1 取细分最大值之差');
  t.eq(delta.robustness,'情景一致（严格同向）','固定候选的情景比较');
  const later = f.previewAdaptiveChange(volume,p,{...ctx,endAt:asOf,evaluateAt:asOf+36*3600000});
  near(later.overall.base,0.5,'基准半衰期衰减');
  near(later.overall.half24,2**(-36/24),'候选比较按相同 24h 情景');
  t.ok(Math.abs(later.before.fatigue.overall.scenarios.half24-later.before.fatigue.overall.load)>0.01,
    '历史基准也按对应半衰期重算');
  const response = (h)=>10*2**(-48/h)-5*2**(-12/h);
  near(response(36),0,'交叉情景在 36h 并列');
  t.eq(f.a1CompareScenarios([24,36,48].map(response)),'情景敏感（方向反转）','识别顺序翻转');
  t.eq(f.a1CompareScenarios([0,1,2]),'情景一致（含并列）','区分并列');
  t.eq(f.a1CompareScenarios([]),'信息不足','空情景明确不足');
  const moreReps = {...volume,sessions:{...volume.sessions,[past(-2)]:session([move('罗马尼亚硬拉','腿',groups(3,40,10,2))])}};
  t.ok(get(moreReps).type!=='add_set_candidate','表现进步不自动增组');
  t.eq(f.adaptiveBaseline(moreReps,date).weeks.at(-1).status,'stale','历史修改使确认需要复核');
  const repsOpportunity = {...volume,sessions:{...volume.sessions,[past(-2)]:session([move('罗马尼亚硬拉','腿',groups(3,40,9,3))])}};
  t.eq(get(repsOpportunity).type,'progress_reps','合理次数进阶优先增组');
  const deload = f.a1ManualDeload(a,ctx);
  t.eq(deload.changes[0].value,1,'手动减量保留训练');
  t.eq(f.previewAdaptiveChange(a,deload,ctx).after.dose.types.resistance,2,'减量预览不会清空计划');
  const arm = move('弯举','臂',groups(3,20,8,2).map((x)=>[x[0],x[1],null,false,false]));
  const recentDates = [-1,-3,-5];
  const pressured = { ...a, sessions:{
    ...Object.fromEntries([-8,-9,-10,-11,-12,-13,-14,-15,-16,-17].map((n)=>
      [t.dk(n),session([],{feedback:{pre:{fatigue:1}}})])),
    ...Object.fromEntries(recentDates.map((n,i)=>[t.dk(n),session([
      move('卧推','胸',groups(3,40,7+i,2)), move('弯举','臂',groups(3,20,7+i,2)),
    ],{feedback:{pre:{fatigue:5}}})])),
    [date]:session([planned,arm]),
  } };
  const armKey=f.adaptiveIdentity(arm).key;
  let stressed=f.a1SaveConfiguration(pressured,'exerciseTargets',armKey,target,asOf);
  stressed=f.a1SaveConfiguration(stressed,'restrictions',armKey,{tolerance:'clear',blocked:false,sites:[],checkedOn:t.dk(-7)},asOf);
  const overallReview=f.calculateAdaptiveAdvice(stressed,ctx);
  t.ok(overallReview.advice.some(r=>r.type==='review_deload' && !r.canApply),'两序列持续下降和连续高于各自基线才联动整体复核');
  t.ok(overallReview.advice.some(r=>r.type==='remove_set_candidate'),'局部下降结合疲劳信号可产生最小减组');
  stressed={...stressed,sessions:{...stressed.sessions,...Object.fromEntries(recentDates.map(n=>
    [t.dk(n),{...stressed.sessions[t.dk(n)],feedback:undefined}]))}};
  t.ok(f.calculateFatigueState(stressed.sessions,asOf).overall.load>0,'有可计算的 F1 残余负荷');
  t.ok(!f.calculateAdaptiveAdvice(stressed,ctx).advice.some(r=>['review_deload','remove_set_candidate'].includes(r.type)),
    'F1 本身不会触发减量');
  t.eq(app.errors.length,0,'模型运行无异常');
  app.close();
};
