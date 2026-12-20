import test from 'node:test'
import assert from 'node:assert/strict'
import {sprintRepository, BUCKET} from './supabase.mjs'
import {pruneBatch} from './maintenance.mjs'

// Fake client. It records calls and returns canned results, so the adapter's request shapes are checked.
function fixture({failure, conflict = false, rpcData = {}} = {}) {
  const log = []
  const tables = []
  let row
  const query = {
    insert(values) {
      log.push(['insert', values])
      row = {...values, id: 'run1', revision: 1, status: 'draft', object_key: 'athlete/run1.mov'}
      return this
    },
    update(changes) { log.push(['update', changes]); row = {...row, ...changes, revision: 2}; return this },
    select() { return this },
    order(field, options) { log.push(['order', field, options?.ascending ?? true]); return this },
    range(from, to) { log.push(['range', from, to]); return this },
    eq(field, value) { log.push([field, value]); return this },
    single() { return {data: row, error: null} },
    maybeSingle() { return {data: conflict ? null : row, error: null} },
    then(resolve) { return resolve({data: row ? [row] : [], error: null}) }
  }
  const client = {
    from(table) { tables.push(table); return query },
    rpc(name, args) {
      log.push([name, args])
      return {data: rpcData[name] ?? null, error: null}
    },
    storage: {from(bucket) {
      assert.equal(bucket, BUCKET)
      return {
        upload(path, blob, options) { log.push(['upload', path, blob.type, options]); return {error: failure ?? null} },
        download(path) { return {data: path, error: null} }
      }
    }}
  }
  return {repo: sprintRepository(client), log, tables}
}

const clip = new File(['synthetic bytes'], 'sample.MOV')
const source = {
  athleteId: 'athlete', date: '2026-06-01', distance: 10, fps: 120, playbackFps: 30, frames: 300,
  method: 'manual', gates: [0.2, 0.9], angles: [{frame: 105, points: [[0, 0], [0, 1], [1, 1]], deg: 90}],
  steps: [{contact: 152, foot: 'R'}, {contact: 120, foot: 'L'}], start: 10, splits: {10: 240},
  stopwatchReference: {10: 2.4}, stopwatchRefType: 'Stopwatch',
  id: 'untrusted', status: 'reviewed', reviewer: 'untrusted', reviewedAt: 'untrusted', objectKey: 'untrusted'
}

test('reserve a draft, keep the server as the only writer of reviewer and review time', async () => {
  const {repo, log} = fixture({rpcData: {sprint_reference: {10: 1.92}}})
  const run = await repo.upload(source, clip)
  assert.equal(run.status, 'draft')
  assert.equal(run.id, 'run1')
  for (const field of ['id', 'status', 'reviewer', 'reviewed_at', 'object_key']) assert.ok(!(field in log[0][1]))
  assert.equal(log[1][2], 'video/quicktime')
  assert.equal(log[1][3].upsert, false)
  assert.deepEqual(run.steps.map(x => x.contact), [120, 152])
  assert.deepEqual(run.angles, source.angles)
  assert.equal(await repo.film(run.id), 'athlete/run1.mov')

  // Linked official times are read for display. The stopwatch times stay as entered.
  const linked = await repo.details(run.id)
  assert.equal(linked.linkedTest, true)
  assert.equal(linked.reference[10], 1.92)
  assert.equal(linked.stopwatchReference[10], 2.4)
  assert.equal(linked.refType, 'Linked test')
  await repo.save(linked, 'reviewed')
  const saved = log.find(x => x[0] === 'update')[1]
  assert.deepEqual(saved.marks.reference, {10: 2.4}, 'official time must not be written into marks')
  assert.equal(saved.marks.refType, 'Stopwatch')
  assert.equal(saved.status, 'reviewed')
  assert.deepEqual(log.at(-1), ['revision', 1])
})

test('reject a mismatched file type before any write; a failed upload removes the draft', async () => {
  const {repo, log} = fixture({failure: Error('upload failed')})
  await assert.rejects(repo.upload(source, new File(['x'], 'clip.mov', {type: 'video/mp4'})))
  assert.equal(log.length, 0)
  await assert.rejects(repo.upload(source, clip), /upload failed/)
  assert.deepEqual(log.at(-1), ['sprint_request_delete', {r: 'run1'}])
})

test('zero updated rows signal a conflict or revoked access', async () => {
  const {repo} = fixture({conflict: true})
  const draft = await repo.upload(source, clip)
  await assert.rejects(repo.save(draft), /Reload/)
})

test('review, goals, consent and test-link calls use the reviewed database functions', async () => {
  const {repo, log} = fixture()
  await repo.linkTest('run1', 'test1')
  await repo.unlinkTest('run1')
  await repo.setGoals('athlete', {'40': 5.1})
  await repo.withdraw('athlete', 'video')
  await repo.recordPermission('athlete', 'results', true, '2026-06-01', 'FORM-7')
  assert.deepEqual(log, [
    ['sprint_link_test', {r: 'run1', t: 'test1'}],
    ['sprint_unlink_test', {r: 'run1'}],
    ['sprint_set_goals', {a: 'athlete', g: {'40': 5.1}}],
    ['sprint_withdraw', {a: 'athlete', p: 'video'}],
    ['sprint_permission', {a: 'athlete', p: 'results', g: true, d: '2026-06-01', ref: 'FORM-7'}]
  ])
})

test('official tests come only from the test_results table, for one athlete', async () => {
  const {repo, log, tables} = fixture()
  await repo.officialTests('athlete')
  assert.deepEqual(tables, ['test_results'])
  assert.deepEqual(log, [
    ['athlete_id', 'athlete'],
    ['order', 'test_date', false],
    ['order', 'id', true]
  ])
})

test('history reads one athlete newest first, with the page range', async () => {
  const {repo, log} = fixture()
  await repo.history('athlete', 50, 25)
  assert.deepEqual(log.slice(0, 1), [['athlete_id', 'athlete']])
  assert.deepEqual(log.find(x => x[0] === 'range'), ['range', 50, 74])
})

test('cleanup keeps failed files queued, finishes rows whose files are gone, and releases orphans by name', async () => {
  const finished = []
  const released = []
  const admin = {
    storage: {
      from() { return {remove: ([path]) => ({error: path === 'bad' ? Error('network') : null})} }
    },
    rpc(name, args) {
      if (name === 'sprint_pending') return {data: [
        {run_id: 1, path: 'bad', has_object: true},
        {run_id: 2, path: 'ok', has_object: true},
        {run_id: 3, path: 'bad', has_object: false},
        {run_id: null, path: 'orphan', has_object: true}]}
      if (name === 'sprint_finish') { finished.push(args.r); return {data: true} }
      if (name === 'sprint_forget_orphan') { released.push(args.k); return {data: true} }
      throw new Error('unexpected call ' + name)
    }
  }
  await assert.rejects(pruneBatch(admin), AggregateError)
  assert.deepEqual(finished, [2, 3])
  assert.deepEqual(released, ['orphan'])
})
