// Compare two exported analyses of the SAME anonymous test clip. Run locally.
import {readFileSync} from 'node:fs'
import './src/engine.js'
const read=path=>JSON.parse(readFileSync(path,'utf8')).run
const [refPath,trialPath]=process.argv.slice(2)
if(!refPath||!trialPath)throw Error('Use node validate.mjs reference.json trial.json')
const x=read(refPath),y=read(trialPath)
if(x.frames!==y.frames||x.fps!==y.fps||x.distance!==y.distance||x.playbackFps!==y.playbackFps||x.approx||y.approx)
 throw Error('Use the same measured course and original recording at the same frame rates.')
const a=SprintEngine.analyze(x),b=SprintEngine.analyze(y)
if(a.issues.length||b.issues.length)console.warn('Review missing labels before interpreting data.',a.issues,b.issues)
const pairs=[],unused=new Set(b.steps),threshold=Math.max(2,Math.round(.05*x.fps))
for(const s of a.steps) {
 const diff=t=>Math.abs(t.contact-s.contact)
 const t=[...unused].filter(t=>t.foot===s.foot&&diff(t)<=threshold).sort((i,j)=>diff(i)-diff(j))[0]
 if(t){unused.delete(t);pairs.push([s,t])}
}
function summary(pairs,key) {
 const v=pairs.filter(([s,t])=>Number.isFinite(s[key])&&Number.isFinite(t[key])).map(([s,t])=>t[key]-s[key])
 if(!v.length)return {n:0}
 const avg=a=>a.reduce((m,k)=>m+k,0)/a.length
 return {n:v.length,meanDifference:avg(v),meanAbsoluteError:avg(v.map(Math.abs)),maxAbsoluteError:Math.max(...v.map(Math.abs))}
}
console.log(JSON.stringify({
 convention:'trial minus reference. Agreement only. Confirm same clip manually.',
 thresholdFrames:threshold, missed:a.steps.length-pairs.length,extra:unused.size,
 elapsedSeconds:summary([[a,b]],'time'),cumulativeSplits:a.splits.map((s,i)=>({yd:s.yd,...summary([[s,b.splits[i]]],'time')})),
 segmentMph:summary(a.splits.map((s,i)=>[s,b.splits[i]]),'mph'),
 contactFrame:summary(pairs,'contact'),toeOffFrame:summary(pairs,'off'),
 contactMs:summary(pairs,'contactMs'),flightMs:summary(pairs.filter(([s,t],i)=>pairs[i+1]?.[0].index===s.index+1&&pairs[i+1]?.[1].index===t.index+1),'flightMs'),
 measuredStepMph:summary(pairs.filter(([s,t],i)=>!s.estimated&&!t.estimated&&pairs[i-1]?.[0].index===s.index-1&&pairs[i-1]?.[1].index===t.index-1),'mph')
},null,2))

