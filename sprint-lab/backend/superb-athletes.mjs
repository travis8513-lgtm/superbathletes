// Integration helpers for the current Superb Athletes app. No calls on import.
// Use only rows fetched from the existing authenticated app. Verify ID types before deployment.
import {sprintRepository} from './supabase.mjs'

export function athleteLabel(row) {
  return [row.first_name, row.last_initial].filter(Boolean).join(' ').trim()
}
export function referenceFor(run, test) {
  if (!test || !test.id || !run.id || !run.athleteId ||
      String(test.athlete_id)!==String(run.athleteId) ||
      !run.date || run.date!==test.test_date || ![10,20,30,40].includes(run.distance) ||
      run.approx || run.practice || run.demo)
    throw new Error('Select the matching athlete, measured course, date and attempt.')
  const reference_times={}
  let last=0
  for (const [yd,col] of [[10,'split10'],[20,'split20'],[30,'split30'],[40,'f40']]) {
    if(yd>run.distance || test[col]==null || String(test[col]).trim()==='') continue
    const value=Number(test[col])
    if(!Number.isFinite(value)||value<=last) throw new Error('Verify the cumulative times in seconds.')
    reference_times[yd]=last=value
  }
  if(!reference_times[run.distance]) throw new Error('Check the official finish time for the selected distance.')
  return {test_id:String(test.id),athlete_id:run.athleteId,run_id:run.id,reference_times}
}

// Never send a service key to this function. RLS is the actual access boundary.
export async function openSprintWorkspace(sb, athleteId) {
  const {data:auth,error}=await sb.auth.getUser()
  if(error || !auth?.user) throw new Error('Sign in before opening film.')
  const repository=sprintRepository(sb)
  const roster=await repository.athletes()
  const athlete=roster.find(a=>a.id===athleteId)
  if(!athlete) throw new Error('No access to this athlete.')
  const runs=await repository.history(athlete.id)
  return {athlete,runs,repository}
}

