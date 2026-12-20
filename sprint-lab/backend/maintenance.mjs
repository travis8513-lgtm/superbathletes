// Server only. Use a separate service client that has no end-user session. Never ship that key to the page.
// Schedule pruneBatch outside this package and alert on failures. The migration already creates the bucket.
import {BUCKET} from './supabase.mjs'

async function unwrap(query) {
  const {data, error} = await query
  if (error) throw error
  return data
}

// Removes expired, withdrawn and abandoned clips. A row is deleted only after its file is gone.
export async function pruneBatch(admin) {
  const items = await unwrap(admin.rpc('sprint_pending'))
  const failures = []
  let removed = 0
  for (const {run_id, path, has_object} of items) {
    const label = run_id ?? path
    try {
      if (has_object) await unwrap(admin.storage.from(BUCKET).remove([path]))
      // A clip with no sprint row (its athlete was deleted) is released by name.
      const done = run_id == null
        ? await unwrap(admin.rpc('sprint_forget_orphan', {k: path}))
        : await unwrap(admin.rpc('sprint_finish', {r: run_id}))
      if (!done) throw new Error('Cleanup pending for ' + label)
      removed++
    } catch (cause) {
      failures.push(new Error('Check cleanup for ' + label, {cause}))
    }
  }
  if (failures.length) throw new AggregateError(failures, 'Retry the failed removals.')
  return {removed, batchFull: items.length === 100}
}
