module.exports.run = (t) => {
  const app=t.boot({inspect:'habitApp'});
  const api=app.win.inspection.habitApp;
  const monday=api.monday(api.num(t.dk(0)))-28, d=(n)=>api.dateKey(monday+n);
  const base={id:'main',name:'阅读',emoji:'📚',color:'#123456',order:0,revision:1,updatedAt:1,createdOn:d(0),
    coverageFrom:d(0),rules:[{from:d(0),mode:'daily'}],activityHistory:[{from:d(0),active:true}],
    sourceHistory:[{from:d(0),source:'manual'}],days:{}};
  const habit=(other)=>({...base,...other});
  const completed=(...offsets)=>Object.fromEntries(offsets.map(n=>[d(n),{done:true,at:1}]));
  const fixed=habit({rules:[{from:d(0),mode:'weekdays',weekdays:[1,3,5]}],days:completed(0,1,3,4)});
  const result=api.habitStats(fixed,d(0),d(7),d(7));
  t.eq(result.actual,4,'实际记录保留非计划日额外完成');
  t.eq(result.segments[0].expected,3,'指定星期的固定计划分母');
  t.eq(result.segments[0].done,2,'额外完成不抵消另一计划缺失');
  t.eq(result.segments[0].rate,2/3,'以已记录的固定计划计算达成率');
  t.eq(api.dayInfo(fixed,d(7),d(7)).status,'upcoming','今天未完成不判失败');
  t.eq(api.dayInfo(fixed,d(8),d(7)).status,'upcoming','未来日期未到期');
  t.eq(api.streaks(fixed,d(7)).current,1,'连续计划次数跳过非计划日，今天未结束不断档');
  t.eq(api.streaks({...fixed,days:completed(0,2,4,7)},d(7)).current,4,'今天完成可纳入当前连续');
  const daily=habit({days:completed(0,1,4,5),activityHistory:[{from:d(0),active:true},{from:d(2),active:false},{from:d(4),active:true}]});
  t.eq(api.habitStats(daily,d(0),d(6),d(6)).segments[0].known,4,'归档期间不产生固定分母');
  t.eq(api.streaks(daily,d(6)).current,4,'归档暂停连续且恢复不补算');
  t.eq(api.dayInfo(daily,d(3),d(6)).status,'archived','归档热力状态');
  const old=api.migrate([{id:'old',name:'旧记录',days:{[d(0)]:1},updatedAt:123}],d(5)).habits[0];
  t.eq(old.createdOn,null,'旧创建日缺失保留 null');
  t.eq(old.days[d(0)].at,null,'旧整体更新时间不充当日期版本');
  t.eq(api.habitStats(old,d(0),d(4),d(6)).segments.length,0,'覆盖前不捏造计划分母');
  t.eq(api.dayInfo(old,d(0),d(6)).done,true,'旧原始完成仍可查看');
  t.eq(api.dayInfo(old,d(1),d(6)).status,'unknown','覆盖前缺失是未知');

  const flex=habit({rules:[{from:d(0),mode:'weeklyCount',target:3}],days:completed(0,1,2,3,4,7,8)});
  let s=api.habitStats(flex,d(0),d(13),d(14)).segments[0];
  t.eq(s.expected,6,'两个完整已结束周各有独立目标');
  t.eq(s.done,5,'超额不会抵消另一周不足');
  t.eq(s.rate,5/6,'按每周目标封顶');
  t.eq(api.weekInfo(flex,monday,d(14)).actual,5,'同时保留实际五天');
  t.eq(api.dayInfo(flex,d(6),d(14)).status,'weekly','弹性周单日未完不标固定失败');
  t.eq(api.streaks(flex,d(12)).current,1,'未达标本周尚未结束不会中断上一周');
  t.eq(api.streaks({...flex,days:completed(0,1,2,7,8,9)},d(10)).current,2,'本周已达标可计入连续周');
  const incomplete=habit({...flex,createdOn:d(2),coverageFrom:d(2),rules:[{from:d(2),mode:'weeklyCount',target:3}],
    activityHistory:[{from:d(2),active:true}],sourceHistory:[{from:d(2),source:'manual'}]});
  t.eq(api.weekInfo(incomplete,monday,d(14)).full,false,'周中创建的周排除');
  t.eq(api.habitStats(incomplete,d(0),d(13),d(14)).segments[0].expected,3,'初周不折算半周');
  const partiallyArchived={...flex,activityHistory:[{from:d(0),active:true},{from:d(9),active:false},{from:d(11),active:true}]};
  t.eq(api.weekInfo(partiallyArchived,monday+7,d(14)).usable,false,'周中归档恢复不构成正式成功或失败');
  const changed={...flex,rules:[...flex.rules,{from:d(7),mode:'daily'}],days:completed(0,1,2,7,8)};
  t.eq(api.streaks(changed,d(9)).current,2,'频率改变开始新的连续区间');
  t.eq(api.streaks(changed,d(9)).longest.weeklyCount,1,'保留不同单位的最长纪录');
  t.eq(api.habitStats(changed,d(0),d(9),d(10)).segments.length,2,'分开呈现历史频率');
  const next=api.replaceAt(flex.rules,{from:d(7),mode:'weeklyCount',target:4},(a,b)=>a.mode===b.mode&&a.target===b.target);
  const edit=api.replaceAt(next,{from:d(7),mode:'weeklyCount',target:2},(a,b)=>a.mode===b.mode&&a.target===b.target);
  t.eq(edit.length,2,'同日未生效频率只有一个版本');
  t.eq(edit.at(-1).target,2,'未生效规则可更新');

  const janEnd='2024-01-29', monthHabit={...base,createdOn:janEnd,coverageFrom:janEnd,
    rules:[{from:janEnd,mode:'weeklyCount',target:2}],activityHistory:[{from:janEnd,active:true}],
    sourceHistory:[{from:janEnd,source:'manual'}],days:{[janEnd]:{done:true,at:1}}};
  t.eq(api.habitStats(monthHabit,'2024-01-01','2024-01-31','2024-02-05').segments.length,0,'跨月周不计入开始月');
  t.eq(api.habitStats(monthHabit,'2024-01-01','2024-01-31','2024-02-05').actual,1,'实际记录仍属于发生月');
  t.eq(api.habitStats(monthHabit,'2024-02-01','2024-02-29','2024-02-05').segments[0].expected,2,'跨月周按周日归属');
  t.ok(api.heatDays(2024).dates.includes('2024-02-29'),'闰年热力图包含二月二十九日');
  t.eq(api.heatDays(2024).dates.length,366,'闰年天数');
  t.eq(api.heatDays(2023).columns,53,'年初落在周日产生额外对齐列');
  t.eq(api.heatDays(2012).columns,54,'周日起始的闰年产生54个自然周列');

  const bound=habit({days:completed(0,2),sourceHistory:[{from:d(0),source:'manual'},{from:d(2),source:'resistance'},{from:d(5),source:'manual'}]});
  const evidence=(date)=>date===d(2)?'unknown':date===d(3)?'completed':'notRecorded';
  s=api.habitStats(bound,d(0),d(4),d(5),evidence).segments[0];
  t.eq(s.expected,5,'训练绑定沿用当前计划频率');
  t.eq(s.known,4,'训练异常每日保留未知');
  t.eq(s.done,2,'只纳入训练和手动各自日期');
  t.eq(s.coverage,4/5,'达成率与已知覆盖率分离');
  t.eq(api.dayInfo(bound,d(2),d(8),evidence).done,false,'绑定期不混用手动记录');
  t.eq(api.dayInfo(bound,d(5),d(8),evidence).bound,'manual','解除绑定只改变对应以后日期');
  t.eq(api.dayInfo(bound,d(3),d(8),evidence).done,true,'解除后绑定期历史仍派生');
  t.eq(app.errors.length,0,'模型运行无异常');
  app.close();
};
