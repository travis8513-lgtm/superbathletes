# Rollout, costs and accuracy

## What the owner can use now

The preview works on one device with no paid analysis API. It has local profiles, review, metrics, step replays, comparisons and reports. Coaching suggestions come from explicit rules and can be supplemented by a coach. The browser motion scanner and the separate optional pose helper offer draft events. Neither has been validated at this facility. The animated demo, numbered test video and software tests verify interactions and calculations only.

The private website integration is supplied as code for staging. Authentication, private object storage, roster sync, consent verification, automatic cleanup and family accounts still need to be connected and tested at the facility. No live accounts, paid services or database changes were made.

## Release milestones

| Stage | Owner and developer actions | Exit check |
| --- | --- | --- |
| Dry run | Use the numbered clip. Repeat the [six marks](../README.md) on phone and desktop. Open a second athlete, switch back and replay a step. | Confirm 1.733 s, 179 ms contact and 108 ms flight. |
| Internal manual pilot | With written permission, film two or three adult trials at the facility. Use the actual phone and stopwatch. Include a 10 yd sprint and the longest clear view. Allow at least one week for repeat review. | Compare times, verify the phone's export cadence, record all missed steps and explain differences. Repeat with the phone on both sides. |
| Staging | With owner approval create temporary test roles and synthetic profiles. Confirm authorized downloads only, cross-family denial, no access to drafts, consent withdrawal, expiry, failed uploads, reconnection, deletion, official test links and sign-out. | Complete [the backend checklist](BACKEND.md), document any privacy review and remove temporary accounts/data per owner direction. |
| Limited launch | Finalize written consent, retention notices and legal review before paid use. Review private reports with a coach before any family use. | Owner signs off on access, timing limitations, backup and incident procedures. |
| Assisted pilot | Collect a larger consented sample across relevant athletes, shoes, distances, light, direction and devices. Use separate clips for tuning and final evaluation. | Report false and missed events, signed bias and absolute error by condition. Set acceptance limits with the coach in advance. Keep uncertain events manual. |

### Measuring error

For each trial record the file identity, capture and playback rates, course geometry, timing definitions, reviewer, stopwatch time and video time. Use video minus reference in seconds. Display missing references as unavailable. Never fit a constant correction to two or three runs. A stopwatch is a coarse finish check, and cannot establish step accuracy.

Have two reviewers independently mark the same original file without seeing one another's answers. Export each analysis as JSON, then run `node validate.mjs reference.json trial.json` from the project root. Confirm both files describe the identical recording. The utility matches the closest unused same-foot contact within approximately 50 ms (minimum two frames). Check mispairings by eye. It reports unmatched steps, paired counts, signed mean difference, mean absolute error and largest absolute error where available. Repeat with the assisted draft. Store a summary of validation results with each released analysis version. Reviewer agreement cannot establish absolute biomechanical accuracy. For claims about foot timing, seek independent reference footage or a synchronized instrumented surface.

At 120 FPS a single frame covers 8.33 ms, and at 240 FPS it covers 4.17 ms. If each endpoint of an interval is off by a frame in opposite directions, the interval can shift by two frames. Blur, perspective and inconsistent landmarks add more uncertainty. Avoid presenting a small change as established improvement after a single effort.

## Planning allowances

These are preliminary owner budgeting scenarios at an illustrative $100 per engineering hour. They do not commit the owner to paying anyone. Actual labor depends on the app branch, existing policies, available footage and what the owner implements with Claude.

| Remaining phase | Scope | Illustrative labor | Example budget |
| --- | --- | ---: | ---: |
| Phase 1 | Integrate existing sign-in and roster, test policies, retention and reports, verify phone files and conduct manual pilot | 24–48 hours | $2,400–4,800 |
| Phase 2 | Integrate optional pose workflow, improve marker and contact detection on facility clips, validate against independent marks, package for staff | 60–120 additional hours | $6,000–12,000 |

Phase 2 assumes adaptation of the supplied model pipeline. Training a new model, building a hosted GPU service, professional legal review, new equipment and ongoing support are excluded. Staff review time can be budgeted separately. At 4 minutes per clip and 100 clips per week it is about 29 hours per month.

### Monthly hosting example

Assume 25 MB per processed file, 90 days of retention and two complete downloads per clip over its life. For W weekly clips, steady storage is W × 0.025 × 90 / 7 GB. Monthly uncached transfer is W × 0.025 × 52 / 12 × 2 GB. Use real file sizes and play counts once the phone is tested. Existing website use shares these allowances.

| Clips/week | Stored GB | Monthly transfer GB | Approximate Pro total for first project |
| ---: | ---: | ---: | ---: |
| 20 | 6.43 | 4.33 | $25.00 |
| 100 | 32.14 | 21.67 | $25.00 |
| 400 | 128.57 | 86.67 | $25.61 |

[Supabase posted pricing](https://supabase.com/pricing) lists 1 GB file storage and 5 GB egress on Free. Pro starts at $25/month with a first project, 100 GB file storage then $0.0213/GB, and 250 GB egress then $0.09/GB. Recheck current terms, spend caps, taxes, project count and headroom. The examples assume no other usage or add-ons. Existing Pro capacity can make the incremental charge zero. The current standard-upload integration sets a 50 MiB cap or the lower provider limit. If a typical clip is larger, plan shorter recordings or a separately tested upload path.

Browser review, local FFmpeg and the optional desktop model have no per-clip vendor charge. Local compute, operator time, server maintenance, backups, email and optional remote processing remain separate.

