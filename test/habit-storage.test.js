const { STORE_KEY } = require('./helpers');
const KEY='habit-calendar-v2', LEGACY='habit-calendar-v1';

module.exports.run=async (t)=>{
  const today=t.dk(0), yesterday=t.dk(-1);
  const v1=JSON.stringify({habits:[{id:'legacy',name:'原习惯',days:{[yesterday]:1},updatedAt:10}]});
  const inspect='habitApp, trainingHabitEvidence, prepareImport';
  const bytes=(a,k=KEY)=>a.win.localStorage.getItem(k);
  const stored=(a)=>JSON.parse(bytes(a));
  const offer=async(a,data,entry='#importFile')=>{
    const el=a.$(entry);
    Object.defineProperty(el,'files',{configurable:true,value:[{text:async()=>JSON.stringify(data)}]});
    el.dispatchEvent(new a.win.Event('change',{bubbles:true}));
    await new Promise(setImmediate);
  };
  const afterWait=()=>new Promise(r=>setTimeout(r,12));
  const app=t.boot({habitV1Raw:v1,inspect});
  const api=app.win.inspection.habitApp;
  const click=(sel)=>app.click(app.$(sel));
  t.eq(stored(app).habitSchemaVersion,2,'旧键成功迁移至独立 Schema 2');
  t.eq(bytes(app,LEGACY),v1,'原始旧键逐字节保留');
  t.eq(stored(app).habits[0].coverageFrom,today,'覆盖从首次迁移的本地自然日开始');
  t.eq(stored(app).habits[0].days[yesterday].at,null,'旧日期修改时间未知');
  const original=bytes(app);
  app.win.localStorage.setItem(LEGACY,JSON.stringify({habits:[]}));
  t.eq(bytes(app),original,'旧客户端改写旧键不覆盖 V2');
  const reopened=t.boot({habitRaw:original,habitV1Raw:bytes(app,LEGACY)});
  t.eq(stored(reopened).habits[0].name,'原习惯','重开优先 V2');
  reopened.close();

  click('#hToday .check');
  t.eq(stored(app).habits[0].days[today].done,true,'单击记录完成');
  click('#hToday .check');
  const undone=stored(app);
  t.eq(undone.habits[0].days[today].done,false,'撤销有显式日期标记');
  const imported=api.migrate([{id:'legacy',name:'旧名',days:{[today]:1}}]);
  t.eq(api.merge(undone,imported).archive.habits[0].days[today].done,false,'已知撤销优先于旧完成');
  t.eq(api.merge(undone,imported).archive.habits[0].name,'原习惯','配置冲突保留本机');
  const tied=JSON.parse(JSON.stringify(undone));
  tied.habits[0].days[today].done=true;
  t.eq(api.merge(undone,tied).dateConflicts,1,'同版本冲突有提示数据');
  t.eq(api.merge(undone,tied).archive.habits[0].days[today].done,false,'同版本保留本机');
  tied.habits[0].days[today].at++;
  t.eq(api.merge(undone,tied).archive.habits[0].days[today].done,true,'较新显式日期覆盖旧值');
  const b=bytes(app);
  const storage=app.win.Storage.prototype, native=storage.setItem;
  storage.setItem=function(k,v){if(k===KEY)throw Error('模拟习惯失败');return native.call(this,k,v);};
  click('#hToday .check');
  t.eq(bytes(app),b,'普通保存失败原存档不变');
  t.eq(app.$('#hToday .check').getAttribute('aria-pressed'),'false','失败界面不假报完成');
  t.contains(app.$('#warn').textContent,'模拟习惯失败','普通保存失败提供原因');
  storage.setItem=native;
  click('[data-h-view="stats"]');
  t.eq(app.$$('.hheat button').length,Number(today.slice(0,4))%4===0?366:365,'年度图绘制该年日期');
  click('.hheat button');
  t.eq(bytes(app),b,'统计与热图选择零写入');
  click('[data-h-view="manage"]');
  click('[data-h-action="activity"]');
  t.eq(stored(app).habits[0].activityHistory.at(-1).active,false,'原习惯当天归档');
  click('[data-h-action="activity"]');
  t.eq(stored(app).habits[0].activityHistory.at(-1).active,true,'同日恢复不会产生两条冲突记录');
  click('[data-h-action="edit"]');
  const saveEdit=(mode,target,source)=>{
    const f=app.$('#hEditForm');f.elements.mode.value=mode;f.elements.target.value=target;f.elements.source.value=source;
    f.dispatchEvent(new app.win.Event('submit',{bubbles:true,cancelable:true}));
  };
  saveEdit('weeklyCount',3,'resistance');
  click('[data-h-action="edit"]');
  saveEdit('weeklyCount',4,'resistance');
  const configured=stored(app).habits[0];
  t.eq(configured.rules.length,2,'同周多次编辑只写一个待生效规则');
  t.eq(configured.rules[1].from,api.dateKey(api.monday(api.num(today))+7),'频率下周一生效');
  t.eq(configured.rules[1].target,4,'保留最新的待生效目标');
  t.eq(configured.sourceHistory[1].from,t.dk(1),'绑定次日生效');
  t.eq(api.dayInfo(configured,today,today).bound,'manual','今日仍手动');
  click('[data-h-action="edit"]');
  click('[data-h-action="delete"]');
  t.eq(stored(app).habits.length,0,'二次确认删除习惯');
  t.eq(stored(app).deletedHabits[0].id,'legacy','持久化最小删除标识');
  t.eq(api.merge(stored(app),undone).archive.habits.length,0,'普通合并不复活删除对象');
  await offer(app,{backupFormatVersion:2,habitArchive:undone});
  click('#impReplace');await afterWait();
  t.eq(stored(app).habits[0].id,'legacy','明确覆盖可以恢复备份里原对象');
  t.eq(stored(app).deletedHabits.length,0,'覆盖真实替换删除标识');
  app.close();

  const failedMigration=t.boot({habitV1Raw:v1,beforeParse(w){
    const write=w.Storage.prototype.setItem;
    w.Storage.prototype.setItem=function(k,v){if(k===KEY)throw Error('迁移写入失败');return write.call(this,k,v);};
  }});
  t.eq(bytes(failedMigration),null,'迁移失败不启动 V2 存档');
  t.eq(bytes(failedMigration,LEGACY),v1,'迁移失败保留旧原件');
  t.contains(failedMigration.$('#warn').textContent,'迁移写入失败','迁移错误明确显示');
  failedMigration.close();
  for (const input of ['{"habitSchemaVersion":2,',JSON.stringify({habitSchemaVersion:3,habits:[]})]) {
    const damaged=t.boot({habitRaw:input,habitV1Raw:v1});
    damaged.click(damaged.$('#chips .chip'));
    t.eq(bytes(damaged),input,'损坏或未来版本不退回旧键');
    t.eq(damaged.$('#habitRaw').hidden,false,'可导出原始字节');
    t.contains(damaged.$('#warn').textContent,'暂停写入','读取异常保护明确提示');
    await offer(damaged,{habitArchive:undone});
    if (input.includes(':3')) {
      t.eq(damaged.$('#impReplace').hidden,true,'较新 Schema 禁止主动恢复覆盖');
      t.eq(bytes(damaged),input,'较新原件未动');
    } else {
      damaged.click(damaged.$('#impReplace'));await afterWait();
      t.eq(bytes(damaged,KEY+'-quarantine'),input,'先隔离损坏原件');
      t.eq(stored(damaged).habits[0].name,'原习惯','有效备份恢复正常');
      t.eq(damaged.$('#warn').hidden,true,'恢复成功解除习惯保护');
    }
    damaged.close();
  }

  const train=(sets)=>({type:'push',items:[{name:'卧推',part:'胸',unit:'次',sets}]});
  const trainSeed={schemaVersion:6,sessions:{[today]:train([[20,5,null,true,true],[40,8,null,false,false]])}};
  const bound={...undone,habits:undone.habits.map(h=>({...h,sourceHistory:[{from:h.coverageFrom,source:'resistance'}]}))};
  const linked=t.boot({seed:trainSeed,habitRaw:JSON.stringify(bound),inspect});
  const bridge=linked.win.inspection.trainingHabitEvidence;
  t.eq(bridge(today,'resistance'),'notRecorded','仅热身及未完成训练不计联动');
  t.eq(linked.$('#hToday .check'),null,'绑定习惯不显示普通打卡');
  linked.ensureOpen();
  linked.click(linked.checks(0)[1]);
  t.eq(bridge(today,'resistance'),'completed','保存后的完成工作组作为训练证据');
  t.eq(bridge(today,'cardio'),'notRecorded','训练类型准确匹配');
  t.eq(bytes(linked),JSON.stringify(bound),'训练联动不写手动记录');
  linked.click(linked.checks(0)[1]);
  t.eq(bridge(today,'any'),'notRecorded','撤销完成后证据改变');
  linked.win.localStorage.setItem(STORE_KEY,'{"sessions":');
  t.eq(bridge(today,'any'),'unknown','训练损坏保留未知');
  linked.win.localStorage.setItem(STORE_KEY,JSON.stringify({schemaVersion:6,sessions:{[today]:{...train([]),items:[{name:'卧推',sets:'异常'}]}}}));
  t.eq(bridge(today,'any'),'unknown','训练日期内异常保持未知');
  linked.win.localStorage.setItem(STORE_KEY,JSON.stringify({schemaVersion:6,sessions:{[today]:train([[40,8,0,'true',false]])}}));
  t.eq(bridge(today,'any'),'unknown','非法完成标记不能降级成未完成');
  linked.close();

  const combo=t.boot({seed:trainSeed,habitRaw:JSON.stringify(undone)});
  let blob;
  combo.win.Blob=Blob;
  combo.win.HTMLAnchorElement.prototype.click=()=>{};
  combo.win.URL.createObjectURL=(b)=>{blob=b;return 'blob:local';};
  combo.win.URL.revokeObjectURL=()=>{};
  combo.click(combo.$('#tExport'));
  const exported=JSON.parse(await blob.text());
  t.eq(exported.backupFormatVersion,2,'组合备份格式独立版本');
  t.eq(exported.habitArchive.habits[0].days[today].done,false,'组合导出包含日期撤销');
  t.eq('habits' in exported,false,'组合导出只保留一份习惯权威对象');
  await offer(combo,exported,'#tImport');
  const rawTrain=bytes(combo,STORE_KEY),external=JSON.stringify({...undone,habits:[]});
  combo.win.localStorage.setItem(KEY,external);
  combo.click(combo.$('#impReplace'));
  await afterWait();
  t.eq(bytes(combo,STORE_KEY),rawTrain,'习惯预览失效时不写训练键');
  t.eq(bytes(combo),external,'跨标签变化不被旧预览覆盖');
  t.ok(combo.errors.some(e=>e.includes('习惯存档已更新')),'提示重新预览');
  combo.close();

  const externalTrain=JSON.stringify({ ...trainSeed,external:true });
  const changedDuringConfirm=t.boot({seed:trainSeed,habitRaw:JSON.stringify(undone),
    confirm:(_,win)=>{win.localStorage.setItem(STORE_KEY,externalTrain);return true;}});
  const beforeHabits=bytes(changedDuringConfirm);
  await offer(changedDuringConfirm,exported);
  changedDuringConfirm.click(changedDuringConfirm.$('#impReplace'));await afterWait();
  t.eq(bytes(changedDuringConfirm),beforeHabits,'确认框中训练键变化时不写习惯');
  t.eq(bytes(changedDuringConfirm,STORE_KEY),externalTrain,'确认后保留其他页面新训练原件');
  changedDuringConfirm.close();

  const partial=t.boot({seed:trainSeed,habitRaw:JSON.stringify(undone)});
  const prior=bytes(partial);
  await offer(partial,{backupFormatVersion:2, habitArchive:{habitSchemaVersion:2,habits:'异常'},
    training:{schemaVersion:6,sessions:{[today]:train([[100,8,0,true,false]]),[yesterday]:train([[20,8,0,true,false]])}}});
  t.contains(partial.$('#impInfo').textContent,'习惯部分不可导入','分别说明异常习惯部分');
  t.eq(partial.$('#impReplace').disabled,true,'组合有异常时禁整体覆盖');
  partial.click(partial.$('#impMerge'));
  t.eq(bytes(partial),prior,'有效训练部分合并不动本机习惯');
  t.eq(partial.stored().sessions[today].items[0].sets[1][0],40,'异常组合只追加训练，不覆盖冲突日期');
  t.eq(partial.stored().sessions[yesterday].items[0].sets[0][0],20,'有效新日期仍可明确追加');
  partial.close();

  let wall=new Date(today+'T23:50:00').getTime();
  const rollover=t.boot({habits:[{id:'clock',name:'跨午夜'}],now:()=>wall});
  t.eq(rollover.$('#hToday .check').dataset.date,today,'初始日期正确');
  wall=new Date(t.dk(1)+'T00:10:00').getTime();
  Object.defineProperty(rollover.win.document,'hidden',{value:false});
  rollover.win.document.dispatchEvent(new rollover.win.Event('visibilitychange'));
  t.eq(rollover.$('#hToday .check').dataset.date,t.dk(1),'恢复可见后使用新的本地日期');
  rollover.click(rollover.$('#hToday .check'));
  t.eq(stored(rollover).habits[0].days[t.dk(1)].done,true,'跨午夜之后打卡写新日期');
  rollover.close();

  /* ---- 删除合并提示与事务保护 ---- */
  const model=t.boot({inspect:'habitApp'});
  const base=model.win.inspection.habitApp.migrate([
    {id:'read',name:'阅读',days:{[t.dk(-1)]:1,[t.dk(-2)]:1,[t.dk(-3)]:1}},
    {id:'water',name:'喝水',days:{[t.dk(-1)]:1}},
  ]);
  model.close();
  const localRaw=JSON.stringify(base);
  const removedBackup=JSON.parse(JSON.stringify(base));
  removedBackup.habits=removedBackup.habits.filter(h=>h.id!=='read');
  removedBackup.habits[0].days[today]={done:true,at:Date.now()};
  removedBackup.deletedHabits=[{id:'read',at:Date.now()}];
  const tombstoneOnly=JSON.parse(JSON.stringify(base));
  tombstoneOnly.habits=tombstoneOnly.habits.filter(h=>h.id!=='read');
  tombstoneOnly.deletedHabits=[{id:'read',at:1750000000000}];

  // 1) 预览按实际合并结果统计，确认后仍按原规则合并
  const removeApp=t.boot({habitRaw:localRaw,seed:trainSeed});
  await offer(removeApp,{backupFormatVersion:2,habitArchive:removedBackup});
  t.contains(removeApp.$('#impInfo').textContent,'移除本机 1 项习惯','预览给出删除习惯数');
  t.contains(removeApp.$('#impInfo').textContent,'共 3 条完成记录','预览给出待移除完成记录数');
  t.contains(removeApp.$('#impInfo').textContent,'阅读（3 条）','预览给出习惯名与逐项记录数');
  t.eq(removeApp.$('#impMerge').textContent,'合并并接受1项删除','合并按钮标出删除项数');
  removeApp.click(removeApp.$('#impMerge'));await afterWait();
  t.eq(stored(removeApp).habits.length,1,'确认后按删除标识移除习惯');
  t.eq(stored(removeApp).habits[0].id,'water','保留未被删除的习惯');
  t.eq(stored(removeApp).habits[0].days[today].done,true,'未受影响的日期仍按原规则合并');
  t.eq(stored(removeApp).deletedHabits[0].id,'read','删除标识随合并保留');
  t.eq(removeApp.win.localStorage.getItem(STORE_KEY),JSON.stringify(trainSeed),'只合并习惯不写训练存档');
  removeApp.close();

  // 2) 取消删除确认后两个业务存档均不变
  const cancelApp=t.boot({habitRaw:localRaw,seed:trainSeed,confirm:false});
  const cancelBefore=[bytes(cancelApp),cancelApp.win.localStorage.getItem(STORE_KEY)];
  await offer(cancelApp,{backupFormatVersion:2,habitArchive:removedBackup});
  cancelApp.click(cancelApp.$('#impMerge'));await afterWait();
  t.eq(JSON.stringify([bytes(cancelApp),cancelApp.win.localStorage.getItem(STORE_KEY)]),
    JSON.stringify(cancelBefore),'取消删除确认后习惯与训练存档零写入');
  t.ok(cancelApp.errors.length===0,'取消确认不报错误');
  cancelApp.close();

  // 3) 确认期间存档版本变化使旧预览失效
  const driftArchive=JSON.parse(JSON.stringify(base));
  driftArchive.habits[0].name='另外命名';
  const drift=t.boot({habitRaw:localRaw,seed:trainSeed,
    confirm:(_,w)=>{w.localStorage.setItem(KEY,JSON.stringify(driftArchive));return true;}});
  await offer(drift,{backupFormatVersion:2,habitArchive:removedBackup});
  drift.click(drift.$('#impMerge'));await afterWait();
  t.eq(bytes(drift),JSON.stringify(driftArchive),'确认后版本变化不写入旧预览结果');
  t.eq(drift.win.localStorage.getItem(STORE_KEY),JSON.stringify(trainSeed),'版本变化时训练键也不写');
  t.ok(drift.errors.some(e=>e.includes('习惯存档已更新')),'提示旧预览失效');
  drift.close();

  // 3b) 确认后同时复核训练版本
  const driftTrain=t.boot({habitRaw:localRaw,seed:trainSeed,
    confirm:(_,w)=>{w.localStorage.setItem(STORE_KEY,JSON.stringify({...trainSeed,external:true}));return true;}});
  await offer(driftTrain,{backupFormatVersion:2,habitArchive:removedBackup,training:trainSeed});
  driftTrain.click(driftTrain.$('#impMerge'));await afterWait();
  t.eq(bytes(driftTrain),localRaw,'训练版本变化时习惯键不写');
  t.ok(driftTrain.errors.some(e=>e.includes('训练存档已在另一个页面更新')),'确认后重新核对训练版本');
  driftTrain.close();

  // 3c) 组合导入与独立习惯导入共用同一份删除预览
  const comboPreview=t.boot({habitRaw:localRaw,seed:trainSeed});
  await offer(comboPreview,{backupFormatVersion:2,habitArchive:removedBackup,training:trainSeed},'#tImport');
  t.eq(comboPreview.$('#impMerge').textContent,'合并并接受1项删除','组合导入共用删除预览与按钮');
  t.contains(comboPreview.$('#impInfo').textContent,'移除本机 1 项习惯','组合导入同样给出删除影响');
  comboPreview.close();

  // 4) 覆盖恢复后再次合并旧删除标识仍需确认
  let confirmCalls=0;
  const restore=t.boot({habitRaw:JSON.stringify(tombstoneOnly),confirm:()=>++confirmCalls<=1});
  await offer(restore,{backupFormatVersion:2,habitArchive:base});
  restore.click(restore.$('#impReplace'));await afterWait();
  t.eq(stored(restore).habits.length,2,'明确覆盖恢复已删除习惯');
  t.eq(stored(restore).deletedHabits.length,0,'覆盖真实替换删除标识');
  const restoredRaw=bytes(restore);
  await offer(restore,{backupFormatVersion:2,habitArchive:tombstoneOnly});
  t.contains(restore.$('#impMerge').textContent,'合并并接受1项删除','恢复后旧删除标识仍需确认');
  restore.click(restore.$('#impMerge'));await afterWait();
  t.eq(bytes(restore),restoredRaw,'取消后不按旧删除标识移除刚恢复的习惯');
  t.eq(stored(restore).habits.length,2,'刚恢复的习惯仍在');
  restore.close();

  // 5) 无实际删除影响时不增加确认
  let plainCalls=0;
  const plain=t.boot({habitRaw:localRaw,seed:trainSeed,confirm:()=>{plainCalls+=1;return true;}});
  const plainBackup=JSON.parse(JSON.stringify(base));
  plainBackup.habits[1].days[today]={done:true,at:Date.now()};
  await offer(plain,{backupFormatVersion:2,habitArchive:plainBackup});
  t.eq(plain.$('#impMerge').textContent,'合并：保留两边记录','无删除影响保持普通合并文案');
  plain.click(plain.$('#impMerge'));await afterWait();
  t.eq(plainCalls,0,'无删除影响不弹出额外确认');
  t.eq(stored(plain).habits.length,2,'普通合并仍生效');
  t.eq(stored(plain).habits[1].days[today].done,true,'普通合并仍写入新日期');
  plain.close();

  // 6) 回滚失败后暂停相关写入并提示
  const rollFailed=t.boot({habitRaw:localRaw,seed:trainSeed});
  const storage2=rollFailed.win.Storage.prototype, native2=storage2.setItem;
  let trainWrites=0;
  storage2.setItem=function(k,v){
    if(k===KEY) throw Error('模拟习惯键失败');
    if(k===STORE_KEY&&trainWrites>0) throw Error('模拟拒绝恢复');
    if(k===STORE_KEY) trainWrites+=1;
    return native2.call(this,k,v);
  };
  await offer(rollFailed,{backupFormatVersion:2,habitArchive:base,
    training:{schemaVersion:6,sessions:{[t.dk(-1)]:train([[60,8,0,true,false]])}}});
  rollFailed.click(rollFailed.$('#impReplace'));await afterWait();
  storage2.setItem=native2;
  t.contains(rollFailed.$('#tDataWarn').textContent,'已暂停训练写入','回滚失败暂停训练写入');
  t.ok(rollFailed.errors.some(e=>e.includes('部分回滚失败')),'回滚失败明确警告');
  t.eq(bytes(rollFailed),localRaw,'习惯键未被部分写入');
  rollFailed.close();

  // 7) 条件回滚不覆盖其他标签后来写入的数据
  const conditional=t.boot({habitRaw:localRaw,seed:trainSeed});
  const storage3=conditional.win.Storage.prototype, native3=storage3.setItem;
  const foreignTrain=JSON.stringify({...trainSeed,external:true});
  let flipped=false;
  storage3.setItem=function(k,v){
    if(k===KEY&&!flipped){
      flipped=true;
      native3.call(this,STORE_KEY,foreignTrain);
      throw Error('模拟习惯键失败');
    }
    return native3.call(this,k,v);
  };
  await offer(conditional,{backupFormatVersion:2,habitArchive:base,
    training:{schemaVersion:6,sessions:{[t.dk(-1)]:train([[60,8,0,true,false]])}}});
  conditional.click(conditional.$('#impReplace'));await afterWait();
  storage3.setItem=native3;
  t.eq(conditional.win.localStorage.getItem(STORE_KEY),foreignTrain,'条件回滚保留其他标签写入的训练原件');
  t.eq(bytes(conditional),localRaw,'条件回滚不改动未被本次写入覆盖的习惯键');
  conditional.close();
};
