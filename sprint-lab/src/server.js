// Connects this page to the signed-in account. Nothing is kept in this browser. Every read and write goes through
// backend/supabase.mjs, and the database decides what this account may see or change.
const sbClient = window.supabase.createClient(SPRINT_CONFIG.url, SPRINT_CONFIG.key)
let repo = null, me = null
let saveChain = Promise.resolve(), saveCount = 0, saveError = '', savedAt = null

function saveLabel() {
  if (saveCount) return 'Saving…'
  if (saveError) return 'Not saved: ' + saveError
  if (savedAt) return 'Saved ' + savedAt.toLocaleTimeString('en-US', {hour: 'numeric', minute: '2-digit'})
  return ''
}
function updateSaveState() {
  const el = $('#savestate')
  if (el) el.textContent = saveLabel()
}
// The database stores the reviewer as the signed-in account, so the page shows "you" or "a coach", never an ID.
function reviewerLabel(x) {
  return x?.reviewer && x.reviewer === me ? 'you' : 'a coach'
}

// Every change calls save(). Saves run one at a time, so each one sends the revision that the last one left.
function save() {
  if (family || !r?.id) return true
  const target = r
  saveCount++
  saveError = ''
  updateSaveState()
  saveChain = saveChain.then(() => persistRun(target)).then(
    () => { savedAt = new Date() },
    error => { saveError = error.message || 'open the sprint again'; toast(saveError) }
  ).finally(() => { saveCount--; updateSaveState() })
  return true
}

async function persistRun(x) {
  const saved = await repo.save(x, x.status === 'reviewed' ? 'reviewed' : 'draft')
  // The server owns these fields. Edits made while a save is running stay in place.
  Object.assign(x, {revision: saved.revision, reviewer: saved.reviewer, reviewedAt: saved.reviewedAt,
    expiresAt: saved.expiresAt})
}

async function loadWorkspace() {
  const roster = await repo.athletes()
  db.athletes = roster.map(a => ({...a, goals: a.goals ?? {}}))
  const histories = await Promise.all(db.athletes.map(a => repo.history(a.id, 0, 200)))
  db.runs = histories.flat()
}

// Reloads the athlete list after a permission or goal change, and keeps the chosen athlete in view.
async function refreshRoster(selectId) {
  const roster = await repo.athletes()
  db.athletes = roster.map(a => ({...a, goals: a.goals ?? {}}))
  ath = db.athletes.find(a => a.id === (selectId ?? ath?.id)) ?? ath
}

async function showLatest() {
  const latest = [...db.runs].sort(byDate).at(-1)
  if (latest) return openRun(latest, db.athletes.find(a => a.id === latest.athleteId))
  r = null
  ath = db.athletes[0] ?? null
  page = 'analysis'
  modal.close()
  render()
}

function showSignIn() {
  family = true
  $('#top').innerHTML = logo
  $('#app').innerHTML = `<section class="panel empty"><h2>Sign in to open Sprint Lab</h2><p>Sprint Lab uses your Superb Athletes account. Sign in on the main app, then come back to this page.</p><p><a href="../">Open the Superb Athletes app</a></p></section>`
  $('#footer').innerHTML = `<span>${ic('lock', 15)} Not signed in</span>`
}

async function startWorkspace() {
  repo = sprintRepository(sbClient)
  const {data, error} = await sbClient.auth.getUser()
  if (error || !data?.user) return showSignIn()
  me = data.user.id
  family = !(await repo.isStaff())
  await loadWorkspace()
  // The main app can open one athlete with ?athlete=<id>. The id is checked against this account's roster first.
  const wanted = new URLSearchParams(location.search).get('athlete')
  if (wanted) {
    const {athlete} = await openSprintWorkspace(sbClient, wanted)
    return openAthlete(athlete.id)
  }
  await showLatest()
}
