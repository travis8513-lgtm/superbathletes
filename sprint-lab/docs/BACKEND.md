# Private film integration

The browser demo runs independently. This handoff supplies a migration and an adapter for a signed-in Supabase app. It has no production connection, scheduled jobs or live accounts. Start in a disposable staging project using synthetic athletes and clips.

## Map the app first

This design assumes **one facility per installation**. Owners can manage the whole roster. Assigned coaches manage individual athletes. A linked athlete or parent can view only that athlete's reviewed runs, film, marks, reference times and feedback. Staff notes and evidence references stay private. A person with multiple roles gets the combined permissions. Remove old assignments promptly. If the host is multi-tenant, scope every key, owner, policy, object and results query to the tenant before enabling the feature.

1. Inspect the existing user, roster, guardian, staff and timing-test tables. Reuse their verified keys and the app's Supabase session. Never trust a role toggle, display name or editable user metadata. Keep the new schema `sprint_private` outside all exposed API schemas. Inspect any broad existing policies, grants, RPCs, storage proxies and privileged app routes.
2. Apply **only** `backend/001_sprint.sql` once, with the migration role. It assumes Supabase Auth, RLS on Storage and `storage.allow_only_operation(text)`. It deliberately fails if that helper is absent. Keep these operation checks. Review the migration before deployment and back up the existing schema.
3. Call `provisionStorage(admin)` from `backend/maintenance.mjs` once on a trusted server with a separate Supabase service client. Never ship that client or its credentials in a browser build. Confirm the `sprint-clips` bucket is private and restricted to MP4 and QuickTime, 50 MiB maximum or the lower project limit. An existing bucket with this name requires manual review. Keep it private at all times.
4. Provision `sprint_private.roster` via trusted SQL or server sync. Use the canonical athlete UUID, name, minor flag and goals keyed by yard distance. For other ID types maintain a unique server-side mapping. Populate `owners(user_id)` and `assignments(athlete_id,user_id,member_role)` from verified Auth IDs. Allowed roles are `coach`, `parent` and `athlete`. Validate guardianship outside this package. Disable anonymous sign-ins for enrolled accounts. Keep all these tables inaccessible to client writes.
5. For a timing test, have the trusted sync look up the original row by its ID, confirm athlete, date, distance, units and attempt, then write `sprint_private.test_links(test_id, athlete_id, run_id, reference_times)`. Use cumulative seconds such as `{"10":1.78,"20":2.88}`. A unique test key and unique run key prevent duplicate links. A composite foreign key checks the run's athlete. Add a foreign key or join to the real test source once known. The adapter reads this snapshot in preference to manual references. Sync corrections. Do not create another official test or overwrite authoritative times.

## Replace local persistence

Inject a signed-in **supabase-js v2** client. Replace demo data and local persistence in the authenticated route. Disable the demo role switch. Resolve reviewer UUIDs through an approved staff directory. Always escape text and keep film, notes, identifiers and evidence out of analytics, caches and persistent browser storage.

```js
import { sprintRepository } from './backend/supabase.mjs'
const repo = sprintRepository(supabase)
const roster = await repo.athletes()
const history = await repo.history(athleteId, 0, 50)
const draft = await repo.upload({ athleteId, date, distance, fps, playbackFps, frames }, file)
const current = await repo.details(draft.id)
const saved = await repo.save({ ...current, start, splits, steps, notes, feedback })
const reviewed = await repo.save(saved, 'reviewed') // after explicit coach confirmation
const clip = await repo.film(reviewed.id)
const url = URL.createObjectURL(clip)
player.src = url
// On exit, switching athlete, sign-out or access change, clear the player and release the URL.
player.removeAttribute('src')
player.load()
URL.revokeObjectURL(url)
```

- Before recording, staff verify the adult's permission or a guardian's authorization for each minor. Record it with `repo.recordPermission(athleteId, 'video', true, date, evidenceRef)`. Use an ISO date and an opaque reference to a protected record. The server requires evidence and permission effective on or before the run date. It cannot authenticate a signature, confirm legal authority or recognize bystanders. Use single-athlete footage. Avoid uploading clips with other identifiable people.
- Opt-in results require a **separate** event with purpose `results` and an approved non-identifying `result_alias`. Leave aliases blank to disable. `repo.bests()` exposes alias, distance and best reviewed seconds to enrolled facility members. No film, dates, identities or commentary are included. Aliases can still be recognizable. Record a false event to withdraw. A new effective date excludes older performances.
- The database generates run IDs and object paths. Only the reserving staff user can upload within one hour. Uploads cannot overwrite. For a wrong athlete or clip, request removal and start again. A failed upload requests cleanup. Review uncertain network outcomes before retrying.
- Use `details(id)` for complete records. History omits staff notes and linked references. Frames are zero-based. Save capture and playback rates separately, normalized gate positions, three-point normalized angle measurements with optional degrees, source method, numeric manual references and reference type. Preserve original timing data. Validate decode, timebase, gate order, frame bounds, contact sequence and analysis warnings before review. Database checks cannot establish video accuracy. Reopen with `save(record,'draft')` before changing a review. Save the returned revision. Stale updates fail. Reopening hides the result and clears the active review stamp.
- MIME and extension checks cannot validate bytes or codec support. Add trusted media inspection and resource limits before production. This adapter uses standard uploads. For unreliable networks or larger files, test resumable uploads and corresponding narrowly scoped Storage operations separately. The current policies allow standard upload and authenticated download only. Never create public or signed playback URLs. Playback delivers bytes that recipients can retain.

## Removal and operating defaults

Staff call `repo.requestDeletion(runId)` after confirming a deletion request. For withdrawal, record a false video event with evidence. Queued runs immediately disappear from subsequent authorized queries and cannot be restored by a new grant. Already delivered files and in-flight requests require separate handling.

The proposed retention window is **90 days from reservation**, including analysis, film and the linked snapshot. Confirm the facility's policy before enabling. Expiry hides data even if cleanup is down. Schedule `pruneBatch(admin)` from the server module hourly, using one worker. Repeat while `batchFull` is true. Retry and alert on failures. The worker also clears empty reservations after two hours. It removes files through Storage and confirms object metadata is gone before deleting the run and link. Never delete Storage rows with SQL. Monitor retries and reconcile stray files against the roster and run table. Roster, permission history, source tests, logs, backups and exported files need their own retention and erasure procedures. Process verified family requests through staff.

## Verify before release

Run these commands **only in a fresh disposable plain PostgreSQL cluster**. The mock creates roles and fake Storage tables. Keep it and the tests out of Supabase migrations.

```sh
cd backend
psql -X -v ON_ERROR_STOP=1 -f mock_supabase.sql -f 001_sprint.sql -f test.sql
node --check supabase.mjs
node --check maintenance.mjs
node --test adapter.test.mjs
```

Four Node tests use a simulated client to exercise field mapping, upload failure, stale updates and cleanup retries. The SQL checks ran on PostgreSQL 16.2 with simulated JWT identities and Storage operations, including deliberately broad competing policies. They do not exercise a real Storage server, HTTP requests, Auth, PostgREST, network errors or a production schema.

In staging repeat with separate signed-in sessions. Verify missing permission blocks the reservation. Confirm draft playback by staff, family playback only after review, and denial for outsiders and another family even with the exact path. Check listing, signing, upload signing, copy, move, overwrite and direct deletion fail. Check role removal, revoked permission, stale edits, reviewer spoofing, duplicate links and opt-out. Force expiry, simulate a failed remove and verify retries clear both bytes and the database row before enabling real uploads.

## Supabase references

[Row security and private helpers](https://supabase.com/docs/guides/database/postgres/row-level-security) · [Function privileges](https://supabase.com/docs/guides/database/functions) · [Bucket limits](https://supabase.com/docs/guides/storage/buckets/creating-buckets) · [Operation names](https://supabase.com/docs/guides/storage/security/permissions) · [Operation checks](https://supabase.com/docs/guides/storage/schema/helper-functions) · [Storage schema and cleanup](https://supabase.com/docs/guides/storage/schema/design) · [Standard upload limits](https://supabase.com/docs/guides/storage/uploads/standard-uploads)
