// Browser adapter for the Sprint Lab. It receives the page's signed-in supabase-js client (no admin keys).
// The database decides every access rule (migration 20261219130000_sprint_lab.sql); this file only shapes data.
// build.mjs strips the `export` keywords so the same code runs inside the single-file page.
export const BUCKET = 'sprint-clips'
export const MAX_BYTES = 50 * 1024 * 1024
export const TYPES = Object.freeze({mp4: 'video/mp4', mov: 'video/quicktime'})
const columns = 'id,athlete_id,test_date,distance,fps,playback_fps,object_key,marks,feedback,status,reviewer,reviewed_at,created_at,revision,expires_at'
const testColumns = 'id,athlete_id,test_date,split10,split20,split30,f40'

async function unwrap(query) {
  const {data, error} = await query
  if (error) throw error
  return data
}

// Saved marks. The stopwatch reference is saved as entered. An official linked reference is never saved here.
function changes(run) {
  const steps = (run.steps ?? [])
    .map(({foot, contact, off, yd}) => ({foot, contact, off: off ?? null, yd: yd ?? null}))
    .sort((a, b) => a.contact - b.contact)
  return {
    distance: run.distance, fps: run.fps, playback_fps: run.playbackFps,
    marks: {
      start: run.start ?? null, splits: run.splits ?? {}, steps,
      frames: run.frames || undefined, approx: !!run.approx, method: run.method ?? 'manual',
      gates: run.gates ?? [], angles: (run.angles ?? []).map(({frame, points, deg}) => ({frame, points, deg})),
      reference: run.stopwatchReference ?? {}, refType: run.stopwatchRefType ?? ''
    },
    feedback: run.feedback ?? '',
    ...(run.notes == null ? {} : {notes: run.notes})
  }
}

function mapRow(row) {
  const marks = row.marks ?? {}
  const stopwatch = marks.reference ?? {}
  return {
    id: row.id, athleteId: row.athlete_id, date: row.test_date, createdAt: row.created_at,
    distance: row.distance, fps: Number(row.fps), playbackFps: Number(row.playback_fps),
    start: marks.start ?? null, splits: marks.splits ?? {}, steps: marks.steps ?? [],
    frames: marks.frames, approx: !!marks.approx, method: marks.method ?? 'manual',
    gates: marks.gates ?? [], angles: marks.angles ?? [],
    stopwatchReference: stopwatch, stopwatchRefType: marks.refType ?? '',
    reference: stopwatch, refType: marks.refType ?? '', linkedTest: false,
    feedback: row.feedback ?? '', status: row.status, reviewer: row.reviewer,
    reviewedAt: row.reviewed_at, revision: row.revision, expiresAt: row.expires_at,
    objectKey: row.object_key
  }
}

export function sprintRepository(client) {
  const runs = () => client.from('sprint_runs')
  const rpc = (name, args) => unwrap(client.rpc('sprint_' + name, args))
  const storage = client.storage.from(BUCKET)
  const requestDeletion = id => rpc('request_delete', {r: id})

  // Opens one run: notes (staff only), and the official linked reference when a test is linked.
  async function details(id) {
    const row = await unwrap(runs().select(columns).eq('id', id).single())
    const [notes, official] = await Promise.all([rpc('notes', {r: id}), rpc('reference', {r: id})])
    const run = {...mapRow(row), notes: notes ?? ''}
    return official == null ? run
      : {...run, linkedTest: true, officialReference: official, reference: official, refType: 'Linked test'}
  }

  return {
    athletes: () => rpc('roster'),
    isStaff: () => unwrap(client.rpc('is_admin')),
    recordPermission: (athleteId, purpose, granted, date, evidenceRef) =>
      rpc('permission', {a: athleteId, p: purpose, g: granted, d: date, ref: evidenceRef}),
    withdraw: (athleteId, purpose) => rpc('withdraw', {a: athleteId, p: purpose}),
    setGoals: (athleteId, goals) => rpc('set_goals', {a: athleteId, g: goals}),
    linkTest: (runId, testId) => rpc('link_test', {r: runId, t: testId}),
    unlinkTest: runId => rpc('unlink_test', {r: runId}),
    officialTests: athleteId => unwrap(client.from('test_results').select(testColumns)
      .eq('athlete_id', athleteId).order('test_date', {ascending: false}).order('id')),
    bests: () => rpc('bests'),
    requestDeletion,
    details,
    async history(athleteId, offset = 0, size = 50) {
      const rows = await unwrap(runs().select(columns).eq('athlete_id', athleteId)
        .order('test_date', {ascending: false}).order('created_at', {ascending: false})
        .order('id').range(offset, offset + size - 1))
      return rows.map(mapRow)
    },
    // Creates the draft row first, then stores the file. A failed upload removes the draft.
    async upload(run, file) {
      const ext = /\.(mp4|mov)$/i.exec(file?.name ?? '')?.[1].toLowerCase()
      if (!ext || (file.type && file.type !== TYPES[ext]) ||
          !Number.isSafeInteger(file.size) || file.size <= 0 || file.size > MAX_BYTES) {
        throw new Error('Select an MP4 or MOV clip up to 50 MiB with matching file type.')
      }
      const row = await unwrap(runs().insert({
        athlete_id: run.athleteId, test_date: run.date, extension: ext, ...changes(run)
      }).select(columns).single())
      try {
        // Slice keeps the source filename out of the request and normalizes an empty MIME type.
        const blob = file.slice(0, file.size, TYPES[ext])
        await unwrap(storage.upload(row.object_key, blob, {
          upsert: false, cacheControl: '0', contentType: TYPES[ext]
        }))
      } catch (failure) {
        try { await requestDeletion(row.id) } catch (cleanup) {
          throw new AggregateError([failure, cleanup], 'Check draft ' + row.id + ' before retrying the upload.')
        }
        throw failure
      }
      return {...mapRow(row), notes: run.notes ?? ''}
    },
    // Saves only when the revision still matches. The server stamps reviewer and review time.
    async save(run, status = 'draft') {
      if (!Number.isInteger(run.revision) || !['draft', 'reviewed'].includes(status))
        throw new Error('Reload the run before editing.')
      const row = await unwrap(runs().update({...changes(run), status})
        .eq('id', run.id).eq('revision', run.revision).select(columns).maybeSingle())
      if (!row) throw new Error('The run changed or access ended. Reload before saving.')
      return {...mapRow(row), notes: run.notes ?? ''}
    },
    async film(id) {
      const row = await unwrap(runs().select('object_key').eq('id', id).single())
      return unwrap(storage.download(row.object_key))
    }
  }
}
