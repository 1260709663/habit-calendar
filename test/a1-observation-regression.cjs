'use strict';
// Isolated A1 regression; uses current HTML source, no copied production logic.
// Usage: node a1-observation-regression.cjs [path/to/habit-calendar.html]
// Synthetic records only; no DOM, storage or network writes.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
process.env.TZ = 'Asia/Shanghai';
const htmlPath = process.argv[2] || path.resolve('habit-calendar.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const segments = [
  [
    "  const LEGACY_TKEY =",
    "  const MIGRATIONS ="
  ],
  [
    "  function weekRange(",
    "  function renderHead("
  ],
  [
    "  const workSets =",
    "  const warmTag ="
  ],
  [
    "  const setVol =",
    "\n"
  ],
  [
    "  function performanceSets(",
    "  function performanceHistory("
  ],
  [
    "  const DOSE_MODEL =",
    "  const muscleParticipation ="
  ],
  [
    "  const F_PARTS =",
    "\n"
  ],
  [
    "  function feedbackScoreDelta(",
    "  function calculateFatigueState("
  ],
  [
    "  function a1Canonical(",
    "  function a1CompareScenarios("
  ],
  [
    "  function a1TemplateSource(",
    "  function previewAdaptiveChange("
  ],
  [
    "  function a1WithRecord(",
    "  function checkAdaptiveWrite("
  ]
];
const source = segments.map(([start, end]) => {
  const i = html.indexOf(start);
  assert.ok(i >= 0, 'Missing start marker: ' + start);
  const j = html.indexOf(end, i + start.length);
  assert.ok(j > i, 'Missing end marker: ' + end);
  return html.slice(i, j);
}).join('\n');
const tests = "\nconst assert = require('node:assert/strict');\nconst date='2026-11-23';\nconst time=(d,h=10)=>Date.parse(d+'T'+String(h).padStart(2,'0')+':00:00+08:00');\nconst item=(n=3,done=n)=>({name:'杠铃平板卧推',part:'胸',unit:'次',assist:false,also:[],note:'',sets:Array.from({length:n},(_,i)=>[50,8,1,i<done,false])});\nconst session=(d,n=3,done=n,started=true)=>({type:'push',ab:'A',startAt:started?time(d,9):0,endAt:started?time(d,10):0,pausedAt:0,pausedMs:0,items:[item(n,done)],feedback:normalizeFeedback()});\nconst ctx={date,asOf:time(date,8)};\nconst history=['2026-11-02','2026-11-09','2026-11-16'];\nlet archive={schemaVersion:6,abOn:true,adaptive:adaptiveEmpty(),templates:{},sessions:Object.fromEntries(history.map(d=>[d,session(d)]))};\narchive.sessions[date]=session(date,3,0,false);\nconst identity=adaptiveIdentity(archive.sessions[date].items[0]);\nconsole.log('identity:',identity.key,'mapping:',identity.mapping.muscles.primary);\narchive=a1SaveConfiguration(archive,'profile',null,{goal:'hypertrophy',musclePriorities:Object.fromEntries(identity.mapping.muscles.primary.map(id=>[id,'priority']))},ctx.asOf);\narchive=a1SaveConfiguration(archive,'exerciseTargets',identity.key,{groups:3,reps:[6,10],rir:[1,2],method:'double',step:2.5,goal:'develop',comparable:true,planReviewed:true},ctx.asOf);\narchive=a1SaveConfiguration(archive,'restrictions',identity.key,{tolerance:'clear',blocked:false,sites:['肩部'],checkedOn:'2026-11-01'},ctx.asOf);\nfor(const d of history) archive=a1SaveConfiguration(archive,'weekConfirmations',d,{status:'complete',fingerprint:a1Week(archive,d).fingerprint},ctx.asOf);\nconst advice=calculateAdaptiveAdvice(archive,ctx).advice;\nconst proposal=advice.find(x=>x.type==='add_set_candidate');\nconsole.log('advice:',advice.map(x=>[x.type,x.reason,x.canApply]));\nassert.ok(proposal?.canApply,'genuine production add-set candidate');\nconst accepted=a1Accept(archive,proposal,'accepted',ctx);\nassert.equal(workSets(accepted.sessions[date].items[0]).length,3);\nconst result=applyAdaptiveDecision(accepted,proposal.id,ctx);\nassert.equal(result.applied,true);\nconst applied=result.state;\nassert.equal(workSets(applied.sessions[date].items[0]).length,4);\nconst id=proposal.id;\nconst get=(a)=>a.adaptive.decisions[id];\nconst clone=a=>JSON.parse(JSON.stringify(a));\nconst complete=(a,n=4)=>{const next=clone(a);const sess=next.sessions[date];sess.startAt=time(date,9);sess.endAt=time(date,10);sess.items[0].sets.forEach((set,i)=>set[3]=i<n);return next;};\nconst partial=complete(applied,3);\nassert.throws(()=>a1Lifecycle(partial,id,'executed',{asOf:time(date,11),executionDate:date}),/实际组/);\nlet clean=complete(applied);\nconst painful=clone(clean);\npainful.sessions[date].feedback=normalizeFeedback({pre:{painRecorded:true,pains:[{site:'肩部',score:1}]},post:{painRecorded:true,pains:[{site:'肩部',score:4}]}},time(date,10));\nconst execute=a=>a1Lifecycle(a,id,'executed',{asOf:time(date,11),executionDate:date});\nclean=execute(clean);const hurt=execute(painful);\nconst obs=(a,t)=>a1Observation(a,get(a),t);\nconst check=(name,fn)=>{try{fn();console.log('PASS',name);}catch(e){console.log('FAIL',name,e.message);process.exitCode=1;}};\nconsole.log('same-day pain',JSON.stringify(obs(hurt,time(date,11))));\ncheck('1 same-day not follow-up',()=>assert.equal(obs(hurt,time(date,11)).comparable,0));\ncheck('2 same-day pain adverse',()=>assert.equal(obs(hurt,time(date,11)).adverse,true));\ncheck('3 early review',()=>{const r=a1Lifecycle(hurt,id,'reviewed',{asOf:time(date,11)});assert.equal(get(r).status,'reviewed');assert.equal(get(r).review.early,true);});\ncheck('4 clean insufficient days',()=>{assert.equal(obs(clean,time('2026-12-06')).ready,false);assert.throws(()=>a1Lifecycle(clean,id,'reviewed',{asOf:time('2026-12-06')}),/证据不足/);});\nconst one=clone(clean);one.sessions['2026-11-30']=session('2026-11-30',4);\ncheck('5 day14 only one follow-up',()=>{const o=obs(one,time('2026-12-07',12));console.log('one follow',JSON.stringify(o));assert.equal(o.days,14);assert.equal(o.comparable,1);assert.equal(o.ready,false);});\nconst future=clone(one);future.sessions['2026-12-07']=session('2026-12-07',4);future.sessions['2026-12-07'].startAt=time('2026-12-07',15);future.sessions['2026-12-07'].endAt=0;\ncheck('6 future start excluded',()=>{const o=obs(future,time('2026-12-07',12));console.log('future start',JSON.stringify(o));assert.equal(o.comparable,1);assert.equal(o.ready,false);});\nconst two=clone(one);two.sessions['2026-12-06']=session('2026-12-06',4);\ncheck('7 normal review day14 and two; no replay; evidence invalidated',()=>{\n assert.equal(obs(two,time('2026-12-06',12)).ready,false);\n const o=obs(two,time('2026-12-07',12));assert.equal(o.ready,true);assert.equal(o.comparable,2);\n const reviewed=a1Lifecycle(two,id,'reviewed',{asOf:time('2026-12-07',12)});\n assert.equal(get(reviewed).review.early,false);\n assert.throws(()=>applyAdaptiveDecision(applied,id,ctx),/可应用/);\n const edited=clone(two);edited.sessions[date].items[0].sets[0][1]=7;\n assert.equal(obs(edited,time('2026-12-07',12)).supported,false);\n assert.equal(obs(edited,time('2026-12-07',12)).ready,false);\n});\n";
new Function('require', 'process', source + '\n' + tests)(require, process);
