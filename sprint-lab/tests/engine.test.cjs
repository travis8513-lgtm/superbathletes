'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('../src/engine.js');
const { analyze, compare, goals, coach } = globalThis.SprintEngine;

const sample = {
  id: 'run', athleteId: 'a', date: '2026-01-10', distance: 40, fps: 120, start: 0,
  splits: {10: 240, 20: 384, 30: 504, 40: 612},
  steps: [
    {foot: 'R', contact: 300, off: 312, yd: 14},
    {foot: 'L', contact: 270, off: 288, yd: 12},
    {foot: 'L', contact: 330, off: 342, yd: 16}
  ],
  reference: {10: 2.01, 40: 5.08}
};
const build = (overrides = {}) => ({...sample, ...overrides});
const close = (actual, expected) => assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) < 1e-9, String(actual) + ' ≠ ' + expected);
const timed = (id, frames, date, changes = {}) => build({id, date, fps:100, steps:[], splits:{40:frames}, ...changes});

test('frame zero, capture time, speeds, reference sign and profile', () => {
  const a = analyze(sample);
  assert.deepEqual(a.issues, []);
  close(a.frameMs, 1000 / 120);
  close(a.time, 5.1);
  close(a.avgMph, (40 / 1760) / (5.1 / 3600));
  close(a.peakMph, (10 / 1760) / (0.9 / 3600));
  assert.equal(a.peakYd, 40);
  assert.deepEqual(a.splits.map(x => x.segment), [2,1.2,1,0.9]);
  close(a.splits[0].error, -0.01);
  close(a.referenceError, 0.02);
  assert.equal(a.splits[1].error, null);
  assert.equal(a.archetype, 'Building speed');
});

test('sorting preserves original records, links each flight to the preceding stance', () => {
  const copy = structuredClone(sample);
  const a = analyze(sample);
  assert.deepEqual(copy, sample);
  assert.deepEqual(a.steps.map(x => x.sourceIndex), [1,0,2]);
  assert.deepEqual(a.steps.map(x => x.index), [1,2,3]);
  assert.deepEqual(a.steps.map(x => x.contactMs), [150,100,100]);
  assert.deepEqual(a.steps.map(x => x.flightMs), [100,150,null]);
  assert.deepEqual(a.steps.map(x => x.lengthYd), [null,2,2]);
  close(a.steps[0].time, 2.25);
  close(a.contactMs, 350/3);
  close(a.flightMs, 125);
  close(a.cadence, 4);
  close(a.leftMs, 125);
  close(a.rightMs, 100);
  close(a.peakStepMph, 8 * 3600 / 1760);
  assert.equal(a.peakStepIndex, 2);
  assert.equal(a.stepLengthEstimated, false);
});

test('no extrapolation or measured peak from implied positions', () => {
  const a = analyze(build({splits:{10:240, 30:480}, steps:[
    {foot:'L',contact:300}, {foot:'R',contact:330}, {foot:'L',contact:360,yd:20},
    {foot:'R',contact:390,yd:22}, {foot:'L',contact:490}
  ]}));
  assert.deepEqual(a.steps.map(x => x.yd), [15,17.5,20,22,null]);
  assert.deepEqual(a.steps.map(x => x.estimated), [true,true,true,false,false]);
  assert.equal(a.stepLengthEstimated, true);
  close(a.peakStepMph, 8 * 3600 / 1760);
  assert.equal(a.peakStepIndex, 4);
  assert.equal(a.steps[4].mph, null);
  assert.equal(a.contactMs, null);
  assert.equal(a.flightMs, null);
  assert.equal(a.time, null);
  assert.equal(a.splits[2].segment, null);
  assert.equal(a.splits[2].time, 4);
});

test('independent markers support foot timing and adjacent sections without a start', () => {
  const a = analyze(build({start:null}));
  assert.equal(a.time, null);
  assert.equal(a.avgMph, null);
  assert.equal(a.steps[0].time, null);
  close(a.flightMs, 125);
  assert.equal(a.splits[0].segment, null);
  close(a.splits[1].segment, 1.2);
  assert.equal(a.archetype, 'Incomplete');
  assert.ok(a.issues.length);
});

test('conflicting interior marks cannot produce speeds and leave endpoints usable', () => {
  const a = analyze(build({splits:{10:240,20:540,30:500,40:612},reference:{10:3,20:2}}));
  close(a.time, 5.1);
  assert.deepEqual(a.splits.map(x => x.segment), [2,null,null,null]);
  assert.equal(a.splits[0].error, null);
  assert.equal(a.splits[1].error, null);
  assert.equal(a.issues.length, 2);
  assert.equal(analyze(build({start:612})).time, null);
  assert.equal(analyze(build({splits:{20:615,40:612}})).splits[1].time, null);
});

test('duplicate contacts, out-of-run contacts, invalid toe-offs and same foot', () => {
  const a = analyze(build({start:30,steps:[
    {foot:'L',contact:25}, {foot:'L',contact:40,off:61}, {foot:'R',contact:60,off:60},
    {foot:'R',contact:90,off:100}, {foot:'L',contact:110}, {foot:'R',contact:110},
    {foot:'R',contact:700}, {foot:'L',contact:null}
  ]}));
  assert.equal(a.stepCount,3);
  assert.equal(a.contactCount,1);
  close(a.contactMs,1000/12);
  assert.equal(a.flightMs,null);
  assert.equal(a.steps[3].interval,null);
  close(a.cadence,6);
  assert.ok(a.issues.length >= 6);
});

test('a toe-off and next landing on the same frame yield zero visible flight', () => {
  const a = analyze(build({steps:[{foot:'R',contact:10,off:25,yd:1},{foot:'L',contact:25,off:35,yd:0}]}));
  assert.equal(a.flightMs,0);
  assert.equal(a.stepLengthYd,null);
  assert.equal(a.peakStepMph,null);
  assert.ok(a.issues.some(x => x.includes('farther')));
});

test('missing and malformed data never become zero times', () => {
  for (const fps of [undefined, null, '', -1, 0, false, Infinity, NaN]) {
    const a = analyze(build({fps}));
    for (const key of ['time','avgMph','frameMs','peakMph','peakStepMph','cadence','contactMs','flightMs']) assert.equal(a[key],null);
    assert.ok(a.issues.length);
  }
  for (const start of [undefined, null, '', -1, 1.5, true]) assert.equal(analyze(build({start})).time,null);
  assert.equal(analyze(build({distance:35})).time,null);
  assert.equal(analyze().time,null);
  close(analyze(build({fps:'59.94'})).time,612 / 59.94);
});

test('profile tolerance and short distances', () => {
  assert.equal(analyze(build({distance:10})).archetype,'Short sprint');
  assert.equal(analyze(build({splits:{10:240,20:384,30:504,40:628}})).archetype,'Early peak');
  assert.equal(analyze(build({splits:{10:240,20:384,30:504,40:627}})).archetype,'Steady finish');
});

test('comparison subtracts other from current and matches only shared distances', () => {
  const other = build({splits:{10:245,20:390,30:510,40:620}});
  close(compare(sample,other).time,-8/120);
  close(compare(sample,other).splits[1].segment,-1/120);
  const shorter = compare(sample,{...other,distance:10});
  assert.equal(shorter.time,null);
  close(shorter.splits[0].time,-5/120);
  assert.equal(shorter.splits[1].time,null);
});

const first = timed('1',500,'2026-01-01');
const second = timed('2',497,'2026-01-02');
const third = timed('3',495,'2026-01-03');
const fourth = timed('4',503,'2026-01-04');
test('athlete and distance isolation, date filtering, deduplication, stable goals', () => {
  const history = [third,second,first,first,timed('5',450,'2026-01-01',{athleteId:'b'}),
    timed('6',225,'2026-01-01',{distance:10,splits:{10:225}}),timed('7',null,'2026-01-01')];
  const g = goals(second,history);
  assert.equal(g.sampleSize,2);
  assert.equal(g.best,4.97);
  assert.equal(g.previous,5);
  assert.equal(g.baseline,5);
  assert.equal(g.target,4.95);
  assert.equal(g.progress,60);
  close(g.delta,-0.03);
  close(g.remaining,0.02);
  const advanced = goals(third,history);
  assert.equal(advanced.justMet,true);
  assert.equal(advanced.achievedTarget,4.95);
  assert.equal(advanced.target,4.9);
  assert.equal(goals(fourth,history).target,4.9);
  assert.equal(goals(fourth,history).best,4.95);
  assert.equal(goals({...second,athleteId:null},history).sampleSize,1);
});

test('manual target achievement, next recommendation and incomplete runs', () => {
  const g = goals(third,[first,second],{40:4.96});
  assert.equal(g.target,4.96);
  assert.equal(g.met,true);
  assert.equal(g.justMet,true);
  assert.equal(g.progress,100);
  assert.equal(g.nextTarget,4.90);
  assert.equal(goals(fourth,[first,second,third],4.96).justMet,false);
  const empty = goals(build({start:null}));
  assert.equal(empty.target,null);
  assert.equal(empty.baseline,null);
  assert.equal(empty.sampleSize,0);
  const slowCamera = goals(timed('1',60,'2026-01-01',{fps:30}));
  assert.ok(slowCamera.target <= 2 - 1/30);
});

test('coaching reacts to timing gaps, segment differences and goals', () => {
  assert.ok(coach({})[0].title.includes('timing'));
  assert.ok(coach(third,[first,second]).some(c => c.title === 'Goal reached'));
  const prior = build({id:'old',date:'2026-01-01',splits:{10:240,20:370,30:504,40:612}});
  assert.ok(coach(sample,[prior]).some(c => c.title.includes('10–20 yd')));
});

test('optional clip frame count excludes markers outside the video', () => {
  const a = analyze(build({frames:612}));
  assert.equal(a.time,null);
  const b = analyze(build({frames:613,steps:[{foot:'L',contact:610,off:615}]}));
  close(b.time,5.1);
  assert.equal(b.contactMs,null);
  assert.ok(b.issues.some(x => x.includes('clip')));
  const c = analyze(build({frames:620,steps:[{foot:'L',contact:610,off:615}]}));
  close(c.contactMs,5000 / 120);
});
