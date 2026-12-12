const { STORE_KEY } = require('./helpers');
const { fixture: { setup, inspect, set, move, session, target } } = require('./a1-model.test');

module.exports.run = async (t) => {
  const { app,f,ctx,date,asOf,key,base,config,get } = setup(t);
  const same = (a,b,msg) => t.eq(JSON.stringify(a),JSON.stringify(b),msg);
  const fails = (fn,text,msg) => {
    let error = '';
    try { fn(); } catch (err) { error = err.message; }
    t.contains(error,text,msg);
  };
  for (const schemaVersion of [1,2,3,4,5,6,7]) {
    const old = { schemaVersion, sessions:{ [t.dk(-1)]:session([move()]) } };
    const result = f.prepareImport({ training:old });
    t.eq(result.training.schemaVersion,8,'旧版迁移至 8，源版本 ' + schemaVersion);
    t.eq(result.training.adaptive.profile,null,'不从旧数据推断目标，源版本 ' + schemaVersion);
    t.eq(result.training.sessions[t.dk(-1)].items[0].sets[0][3],true,'保留原完成标记，源版本 ' + schemaVersion);
  }
  const malicious = JSON.parse('{"version":1,"exerciseTargets":{"__proto__":{"value":null,"updatedAt":1,"revision":1}}}');
  fails(()=>f.validateAdaptive(malicious),'结构异常','避免特殊对象属性污染');
  fails(()=>f.validateAdaptive({ ...f.adaptiveEmpty(),restrictions:{ [key]:{value:{tolerance:'safety',blocked:false,sites:[],checkedOn:date},
    revision:1,updatedAt:asOf} } }),'结构异常','非法耐受结构不可静默丢失');
  const broken = t.boot({ raw:JSON.stringify({ schemaVersion:6,sessions:{},adaptive:malicious }), inspect });
  const originalBroken = broken.win.localStorage.getItem(STORE_KEY);
  broken.click(broken.$('#tDay [data-type="push"]'));
  t.eq(broken.win.localStorage.getItem(STORE_KEY),originalBroken,'保护异常 A1 原件');
  t.contains(broken.$('#tDataWarn').textContent,'暂停写入','明确报告保护状态');
  broken.close();

  const ready = config(base), p = get(ready);
  const rejected = f.a1Accept(ready,p,'rejected',ctx);
  same(rejected.sessions,ready.sessions,'拒绝不修改计划');
  t.eq(rejected.adaptive.decisions[p.id].status,'rejected','拒绝决定留痕');
  t.eq(get(rejected).canApply,false,'相同已拒绝草案不重复应用');
  const accepted = f.a1Accept(ready,p,'accepted',ctx);
  same(accepted.sessions,ready.sessions,'接受不修改计划');
  t.eq(get(accepted).type,'observe_pending_change','待应用调整阻止重新产生进阶');
  const changed = f.applyAdaptiveDecision(accepted,p.id,{...ctx,asOf:asOf+1});
  t.ok(changed.applied,'一次性计划成功写入候选');
  const write = changed.state;
  t.eq(write.sessions[date].items[0].sets[1][0],41,'变更正确的计划工作组');
  same(write.sessions[date].items[0].sets[0],ready.sessions[date].items[0].sets[0],'保留原热身');
  same(write.templates,ready.templates,'一次性修改不作用于永久模板');
  same(write.sessions[t.dk(-1)],ready.sessions[t.dk(-1)],'无关历史原对象相等');
  t.eq(write.adaptive.decisions[p.id].execution,undefined,'应用本身不启动观察');
  fails(()=>f.applyAdaptiveDecision(write,p.id,ctx),'没有可应用','重复点击拦截');
  const conflict = f.mergeAdaptive(write.adaptive,accepted.adaptive).decisions[p.id];
  t.ok(conflict.applied && conflict.conflict,'完整合并后保留已应用标记并报告同 ID 冲突');
  const silent = f.mergeAdaptive(ready.adaptive,f.adaptiveEmpty());
  same(silent.profile,ready.adaptive.profile,'旧版合并保留本机配置');
  same(silent.exerciseTargets,ready.adaptive.exerciseTargets,'旧版缺动作目标不清除本机');
  const tombstone = f.a1SaveConfiguration(ready,'exerciseTargets',key,null,asOf+2);
  t.eq(f.mergeAdaptive(tombstone.adaptive,ready.adaptive).exerciseTargets[key].value,null,'明确清除不会复活旧值');
  const tamper = { ...accepted, adaptive:{...accepted.adaptive,decisions:{ [p.id]:{ ...accepted.adaptive.decisions[p.id],
    changes:[{...p.changes[0],value:99}] } } } };
  t.eq(f.applyAdaptiveDecision(tamper,p.id,ctx).applied,false,'导入的同 ID 候选不能篡改已核查具体动作变化');
  const different = { ...accepted,sessions:{...accepted.sessions,[date]:session([move('卧推','胸',
    Array.from({length:5},()=>set(40,8,null,false)))])} };
  const stale = f.applyAdaptiveDecision(different,p.id,ctx);
  t.eq(stale.state.adaptive.decisions[p.id].status,'stale','原 3 组建议遇到 5 组计划失效');
  t.eq(stale.state.sessions[date].items[0].sets.length,5,'失效不会反向覆盖 5 组');
  const veto = f.a1SaveConfiguration(accepted,'restrictions',key,{tolerance:'concern',blocked:true,sites:[],checkedOn:date},asOf+2);
  t.eq(f.applyAdaptiveDecision(veto,p.id,ctx).applied,false,'新限制使旧建议失效');
  const planUpdated = f.a1SaveConfiguration(accepted,'exerciseTargets',key,{...target,step:2},asOf+2);
  t.eq(f.applyAdaptiveDecision(planUpdated,p.id,ctx).applied,false,'目标或档位更新使旧建议失效');
  const performed = {...accepted,sessions:{...accepted.sessions,[t.dk(-1)]:session([move('卧推','胸',[set(42),set(),set()])])}};
  t.eq(f.applyAdaptiveDecision(performed,p.id,ctx).applied,false,'最新表现变为混合负重使旧建议失效');
  for (const updates of [{startAt:asOf-100},{items:[move()]}]) {
    const bad = {...accepted,sessions:{...accepted.sessions,[date]:{...accepted.sessions[date],...updates}}};
    t.eq(f.applyAdaptiveDecision(bad,p.id,ctx).applied,false,'开始训练或完成组后拒绝修改');
  }
  const templateIntent = f.a1Accept(ready,p,'modified',ctx,'template');
  const templateApplied = f.applyAdaptiveDecision(templateIntent,p.id,{...ctx,asOf:asOf+1}).state;
  same(templateApplied.sessions,ready.sessions,'明确共享模板范围只改模板');
  t.eq(templateApplied.templates.push.items[0].sets[1][0],41,'共享模板局部修改成功');
  const targetIntent = f.a1Accept(ready,p,'modified',ctx,'target');
  const targetApplied = f.applyAdaptiveDecision(targetIntent,p.id,{...ctx,asOf:asOf+1}).state;
  same(targetApplied.sessions,ready.sessions,'长期目标配置只改目标');
  t.eq(targetApplied.adaptive.exerciseTargets[key].value.plannedWeight,41,'明确长期参考负重');

  const monday = f.dayNum(f.weekRange(date)[0]), past = (n) => f.fromDayNum(monday + n);
  const trip = (done) => Array.from({length:3},()=>set(40,9,2,done));
  let vol = config({...base, sessions:{ [date]:session([move('卧推','胸',trip(false))]),
    [past(-2)]:session([move('卧推','胸',trip(true))]),[past(-9)]:session([move('卧推','胸',trip(true))]),
    [past(-16)]:session([move('卧推','胸',trip(true))]) } });
  vol = f.a1SaveConfiguration(vol,'profile',null,{ goal:'hypertrophy', musclePriorities:{ upper_chest:'priority' } },asOf);
  for (const w of f.adaptiveBaseline(vol,date).weeks) vol = f.a1SaveConfiguration(vol,'weekConfirmations',w.monday,
    { status:w.stats.total?'complete':'rest',fingerprint:w.fingerprint },asOf);
  const inc = get(vol);
  const incAccepted = f.a1Accept(vol,inc,'accepted',ctx);
  const applied = f.applyAdaptiveDecision(incAccepted,inc.id,{...ctx,asOf:asOf+1}).state;
  t.eq(applied.sessions[date].items[0].sets.length,4,'3→4只加一组');
  fails(()=>f.applyAdaptiveDecision(applied,inc.id,ctx),'没有可应用','重复应用不会加到5组');
  t.eq(f.a1Observation(applied,applied.adaptive.decisions[inc.id],asOf+1),null,'未执行不启动增组观察期');
  const actual = (n) => move('卧推','胸',Array.from({length:4},(_,i)=>set(40,9,2,i<n)));
  const executedAt = asOf+3600000;
  const attempt = (n) => ({...applied,sessions:{...applied.sessions,[date]:session([actual(n)],{startAt:asOf+3000,endAt:executedAt})}});
  fails(()=>f.a1Lifecycle(attempt(3),inc.id,'executed',{...ctx,asOf:executedAt,executionDate:date}),
    '完整的实际组','只执行部分不算完整干预');
  let done = f.a1Lifecycle(attempt(4),inc.id,'executed',{...ctx,asOf:executedAt,executionDate:date});
  t.eq(done.adaptive.decisions[inc.id].status,'executed','明确确认及证据支持后标记执行');
  const follow = (n)=>f.fromDayNum(f.dayNum(date)+n);
  const near = (n)=>new Date(follow(n)+'T12:00:00').getTime();
  done = {...done,sessions:{...done.sessions,[follow(6)]:session([actual(4)]),[follow(9)]:session([actual(4)])}};
  t.eq(f.a1Observation(done,done.adaptive.decisions[inc.id],near(10)).ready,false,'两次后续训练但未满14天');
  const fewer = {...done,sessions:{...done.sessions}};
  delete fewer.sessions[follow(9)];
  t.eq(f.a1Observation(fewer,fewer.adaptive.decisions[inc.id],near(14)).ready,false,'14天但只有一次后续训练');
  t.ok(f.a1Observation(done,done.adaptive.decisions[inc.id],near(14)).ready,'两条件同时满足');
  t.eq(f.a1Lifecycle(done,inc.id,'reviewed',{...ctx,asOf:near(14)}).adaptive.decisions[inc.id].status,'reviewed','由用户结束复核');
  const adverse = f.a1SaveConfiguration(done,'restrictions',key,{tolerance:'concern',blocked:false,sites:[],checkedOn:follow(1)},asOf+1);
  t.eq(f.a1Lifecycle(adverse,inc.id,'reviewed',{...ctx,asOf:near(2)}).adaptive.decisions[inc.id].review.early,true,
    '相关不耐受允许提前复核');
  app.close();

  const uiRaw = JSON.parse(JSON.stringify(accepted));
  uiRaw.sessions[t.dk(-1)].archiveMeta = { keep: [1,{ custom:true }] };
  uiRaw.sessions[date].items[0].archiveMeta = { keep:'附加' };
  const ui = t.boot({ seed:uiRaw, inspect });
  const engine = ui.win.inspection;
  const bytes = () => ui.win.localStorage.getItem(STORE_KEY);
  const start = bytes();
  ui.click(ui.$('[data-tab="train"]'));
  ui.click(ui.$('#a1Open'));
  t.eq(bytes(),start,'查看建议和回顾不写存档');
  const store = ui.win.Storage.prototype, writeStorage = store.setItem;
  store.setItem = function(k,v) { if(k===STORE_KEY)throw new Error('模拟写入失败'); return writeStorage.call(this,k,v); };
  fails(()=>engine.commitAdaptive((x)=>engine.applyAdaptiveDecision(x,p.id,ctx)),'模拟写入失败','失败同步返回错误');
  t.eq(bytes(),start,'失败不留下半提交');
  t.eq(engine.state.adaptive.decisions[p.id].status,'accepted','失败不修改内存标记');
  store.setItem = writeStorage;
  const input = ui.$('#tImport');
  let finishFile;
  Object.defineProperty(input,'files',{configurable:true,value:[{text:()=>new Promise((r)=>{finishFile=r;})}]});
  input.dispatchEvent(new ui.win.Event('change',{bubbles:true}));
  fails(()=>engine.commitAdaptive((x)=>engine.applyAdaptiveDecision(x,p.id,ctx)),'处理备份导入','读取阶段拒绝写入');
  finishFile(JSON.stringify({training:{schemaVersion:5,sessions:{}}}));
  await new Promise(setImmediate);
  fails(()=>engine.commitAdaptive((x)=>engine.applyAdaptiveDecision(x,p.id,ctx)),'处理备份导入','预览阶段拒绝写入');
  ui.click(ui.$('#impCancel'));
  ui.ensureOpen();
  ui.setVal('#tDay [data-f="note"]','待保存备注');
  fails(()=>engine.commitAdaptive((x)=>engine.applyAdaptiveDecision(x,p.id,ctx)),'保存','防抖编辑等待时拒绝');
  t.eq(ui.$('#tDay [data-f="note"]').value,'待保存备注','不清除输入');
  t.eq(bytes(),start,'拒绝时本机原始字节不变');
  ui.win.dispatchEvent(new ui.win.Event('pagehide'));
  t.contains(bytes(),'待保存备注','普通保存流程仍运行');
  const stable = ui.stored();
  // 正常备注保存属于应用已有模型，本次比较此后稳定对象。
  const otherTab = JSON.stringify({...stable,otherTab:true});
  ui.win.localStorage.setItem(STORE_KEY,otherTab);
  fails(()=>engine.commitAdaptive((x)=>engine.applyAdaptiveDecision(x,p.id,ctx)),'另一个页面','跨标签旧版本阻止应用');
  t.eq(bytes(),otherTab,'保留其他页面已保存记录');
  ui.close();

  const clean = t.boot({ seed:uiRaw, inspect });
  const e = clean.win.inspection;
  const initialDay = clean.stored().sessions[date];
  e.commitAdaptive((x)=>e.a1SaveConfiguration(x,'weekConfirmations',e.weekRange(t.dk(-10))[0],null,asOf));
  same(clean.stored().sessions[date],initialDay,'保存配置不修改选中会话版本');
  e.commitAdaptive((x)=>e.applyAdaptiveDecision(x,p.id,ctx));
  const saved = clean.stored();
  same(saved.sessions[t.dk(-1)],uiRaw.sessions[t.dk(-1)],'事务保留无关会话及嵌套扩展');
  same(saved.sessions[date].items[0].archiveMeta,uiRaw.sessions[date].items[0].archiveMeta,'目标动作扩展也保留');
  t.eq(saved.adaptive.decisions[p.id].status,'applied','成功计划与应用标记同键落盘');
  const reloaded = t.boot({ seed:saved,inspect });
  fails(()=>reloaded.win.inspection.commitAdaptive((x)=>e.applyAdaptiveDecision(x,p.id,ctx)),'没有可应用','刷新后不能重复应用');
  let blob;
  clean.win.URL.createObjectURL = (value) => {blob=value;return 'blob:synthetic';};
  clean.win.URL.revokeObjectURL = () => {};
  clean.win.HTMLAnchorElement.prototype.click = () => {};
  clean.click(clean.$('#tExport'));
  const exported = await new Promise((resolve,reject)=>{
    const reader=new clean.win.FileReader();
    reader.onload=()=>resolve(JSON.parse(reader.result));
    reader.onerror=reject;
    reader.readAsText(blob);
  });
  const imported = reloaded.win.inspection.prepareImport(exported);
  same(imported.training.adaptive,saved.adaptive,'完整导入可恢复 A1 版本、配置及决策');
  const badBackup = reloaded.win.inspection.prepareImport({training:{
    schemaVersion:6,sessions:{[t.dk(-30)]:session([move()])},adaptive:malicious}});
  t.ok(badBackup.partial && badBackup.issues.adaptive,'异常 A1 备份只允许新增有效训练部分');
  clean.close();
  reloaded.close();

  const file = async (instance,data,action) => {
    const input = instance.$('#tImport');
    Object.defineProperty(input,'files',{configurable:true,value:[{text:async()=>JSON.stringify(data)}]});
    input.dispatchEvent(new instance.win.Event('change',{bubbles:true}));
    await new Promise(setImmediate);
    instance.click(instance.$(action));
  };
  const partial = t.boot({ seed:saved });
  const differentSettings = {...saved.adaptive, profile:{ revision:99, updatedAt:asOf, value:{ goal:'maintain' } }};
  await file(partial,{training:{schemaVersion:6,adaptive:differentSettings,sessions:{
    [t.dk(-30)]:session([move()]),[t.dk(-31)]:session([{ name:'无效',set:'invalid' }]),
  }}},'#impMerge');
  same(partial.stored().adaptive,saved.adaptive,'残缺备份追加时逐字段保留稳定本机 A1');
  t.ok(partial.stored().sessions[t.dk(-30)],'残缺备份仍追加有效会话');
  partial.close();

  const oldBackup = {training:{schemaVersion:5,sessions:{[t.dk(-30)]:session([move()])}}};
  const fullMerge = t.boot({seed:saved});
  await file(fullMerge,oldBackup,'#impMerge');
  same(fullMerge.stored().adaptive,saved.adaptive,'完整旧版通过导入界面合并仍保留 A1');
  fullMerge.close();
  const fullReplace = t.boot({seed:saved});
  await file(fullReplace,oldBackup,'#impReplace');
  t.contains(fullReplace.$('#impInfo').textContent,'覆盖也会替换 A1 配置和决策历史','覆盖前明确说明影响');
  t.eq(Object.keys(fullReplace.stored().adaptive.decisions).length,0,'明确覆盖采用导入档的决策历史');
  t.eq(Object.keys(fullReplace.stored().adaptive.exerciseTargets).length,0,'明确覆盖允许清除旧配置');
  fullReplace.close();
};
