# Integrate Sprint Lab into Superb Athletes

Work in a separate branch and an isolated staging Supabase project. Keep the current website, sign-in, existing test entry, workout assignments and leaderboard intact. The owner wants a private coach workspace with per-athlete video review and an authenticated, read-only family view. Use the tested standalone dashboard as the visual and functional reference. First run the practice test in [README.md](README.md). See [the rollout plan](docs/DELIVERY.md) before enabling family access.

## What to connect

The public app source at [app/index.html](https://github.com/travis8513-lgtm/superbathletes/blob/main/app/index.html) suggested a plain JavaScript frontend, a Supabase client called `sb`, an admin tab bar and existing `athletes` and `test_results` records. Confirm the owner's current branch and actual schema first. No private schema, storage, guardian identities or live permissions were inspected.

1. Add a **Sprint Lab** action to the staff dashboard and each accessible athlete. Resolve the active athlete in the signed-in session. Use `sb.auth.getUser()` and the existing role system. An admin-tab visibility check cannot grant access. Treat URL IDs as untrusted.
2. Use a dedicated route under the existing app base path, such as `app/sprint/`. Scope CSS, DOM IDs and video event listeners to that page. Keep existing service-worker routes working. Exclude authenticated requests, media, reports, user data and API responses from caches. Never commit video, raw exports or credentials. If using a strict Content Security Policy, externalize scripts/styles at build time.
3. Use [backend setup](docs/BACKEND.md) in staging. Review `backend/001_sprint.sql` with the schema owner. The mock SQL and tests are for disposable local databases only. Configure one private bucket, a trusted maintenance process, verified ownership and per-athlete assignments. This package assumes one facility. No school/team isolation is implied.
4. Reuse the signed-in Supabase client. Import `openSprintWorkspace` from `backend/superb-athletes.mjs` and call `await openSprintWorkspace(sb, athleteId)` for trusted roster and history reads. Map `athletes.id` through a stable UUID mapping if needed, display `first_name` and `last_initial`, and copy sport if available. Verify guardian authority and minor status from the actual roster. Never infer guardianship from a display name. Ensure family accounts have separate verified assignments.
5. Replace the preview bootstrap and local persistence in `src/ui.js`, `forms.js`, `review.js` and `actions.js`. Remove demo injection, practice imports, localStorage, IndexedDB retention and the simulated family switch from authenticated builds. Bind the controls to `backend/supabase.mjs`. Translate server records to the engine model explicitly. Use reviewed timestamps from the database, authenticated reviewer IDs, permission evidence references, clear separation of staff notes from family feedback, and revision-aware saves. Recalculate results on receipt. Invalidate reviewed status on edits. Never place a privileged key in the client.
6. Tie uploads and playback to current authorization. Staff create and review attempts. Verified families read only reviewed runs for their own athlete. If families will submit video later, implement a separate private pending queue with staff approval, upload-only policies and abuse limits. This is outside the supplied staff upload path. Keep the results-only opt-in separate from filming permission and the public leaderboard. No film should appear on the public site.
7. Link an existing official result using `referenceFor(run,test)` and `backend/link-existing-test.example.sql` in trusted code. Confirm the athlete, attempt, date, course and cumulative seconds from `split10`, `split20`, `split30` and `f40`. A date alone is ambiguous. Never insert a second official result when saving analysis. Do not overwrite stopwatch times. Keep estimated courses and incomplete trials out of official scores and goals. Decide whether verified official history should outlive expired film under the owner's policy. The supplied server retention job deletes associated sprint rows. Long-term approved metrics need a separately governed snapshot or the official test record.
8. Keep coach control over targets and feedback. Review the rules in `src/engine.js` and display text in `src/ui.js`. Use distance-specific goals. Treat labels as descriptions of one attempt. A suggested time should never act as a return-to-play instruction, ranking or promise of improvement. Route changes to training cues through a coach. Show source, uncertainty and stopwatch comparison beside results.
9. Verify phone files before upload. `prepare_clip.py` uses local FFmpeg and FFprobe to produce a silent H.264 copy and check frame timing. Run `python prepare_clip.py input.mov output.mp4`. Keep the original private. Reject media that changes the sequence. See [video](docs/VIDEO.md), [motion scanning](docs/VISION.md) and [optional pose inference](pose/README.md). Never auto-approve detected events.

## Build and acceptance

Use a modern Node runtime with FFmpeg and FFprobe on PATH. The browser app needs no package installation. Optional pose inference has its own Python environment.

```sh
node build.mjs
node --test tests/*.cjs tests/*.mjs backend/adapter.test.mjs
(cd pose && python -B -m unittest -q test_signals)
```

Re-test with the owner-approved phone, a second reviewer and cross-account staging checks in [BACKEND.md](docs/BACKEND.md). Do not publish any identifiable test footage. Return a change list, migration and rollback procedure, role-test evidence, measured errors, unresolved items and a preview for owner approval before production.
