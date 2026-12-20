import {test} from 'node:test'
import assert from 'node:assert/strict'
import {athleteLabel,referenceFor} from '../backend/superb-athletes.mjs'
const run={id:'r',athleteId:'a',date:'2026-12-19',distance:40}
const testRow={id:1,athlete_id:'a',test_date:run.date,split10:'1.79',split20:2.9,split30:3.82,f40:4.73}
test('uses the existing Superb Athletes cumulative columns',()=>{
 assert.equal(athleteLabel({first_name:'Casey',last_initial:'R'}),'Casey R')
 assert.deepEqual(referenceFor(run,testRow).reference_times,{10:1.79,20:2.9,30:3.82,40:4.73})
 assert.deepEqual(referenceFor({...run,distance:10},testRow).reference_times,{10:1.79})
})
test('excludes mismatched, estimated and invalid test references',()=>{
 for(const patch of [{id:null},{athlete_id:'b'},{test_date:''},{split20:1.6},{f40:undefined}])assert.throws(()=>referenceFor(run,{...testRow,...patch}))
 for(const patch of [{demo:true},{practice:true},{approx:true}])assert.throws(()=>referenceFor({...run,...patch},testRow))
})

