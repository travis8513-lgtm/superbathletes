(function (root) {
  'use strict';

  const distances = [10, 20, 30, 40];
  const supplied = x => x != null && String(x).trim() !== '';
  const number = x => (typeof x === 'number' || typeof x === 'string') &&
    supplied(x) && Number.isFinite(Number(x)) ? Number(x) : null;
  const positive = x => number(x) > 0 ? number(x) : null;
  const frame = x => Number.isSafeInteger(number(x)) && number(x) >= 0 ? number(x) : null;
  function clipFrame(run, value) {
    const count = frame(run.frames);
    const f = frame(value);
    return count && f >= count ? null : f;
  }
  const difference = (a, b) => a == null || b == null ? null : a - b;
  const speed = (yards, seconds) => yards > 0 && seconds > 0 ? yards * (3600 / 1760) / seconds : null;
  function mean(values) {
    const valid = values.filter(Number.isFinite);
    return valid.length ? valid.reduce((sum, x) => sum + x, 0) / valid.length : null;
  }
  function fastest(rows) {
    return rows.reduce((best, row) => row.mph > (best?.mph ?? 0) ? row : best, null);
  }

  // Start and finish anchor the overall result. Quarantine conflicting interior marks.
  function timing(run, issues) {
    const fps = positive(run.fps);
    const distance = distances.includes(number(run.distance)) ? number(run.distance) : null;
    const start = clipFrame(run, run.start);
    if (!fps) issues.push('Enter a positive capture frame rate.');
    if (!distance) issues.push('Choose 10, 20, 30 or 40 yards.');
    if (start == null) issues.push(supplied(run.start) ? 'Check the start frame.' : 'Mark the start.');
    const lines = distances.filter(yd => yd <= distance);
    const marks = {0: start};
    const references = {};
    for (const yd of lines) {
      const mark = run.splits?.[yd];
      marks[yd] = clipFrame(run, mark);
      if (marks[yd] == null) {
        if (supplied(mark)) issues.push('Check the ' + yd + ' yd frame.');
        else issues.push('Mark the ' + yd + ' yd ' + (yd === distance ? 'finish.' : 'split.'));
      } else if (start != null && marks[yd] <= start) {
        issues.push('The ' + yd + ' yd frame must follow the start.');
        marks[yd] = null;
      }
      const ref = run.reference?.[yd];
      references[yd] = positive(ref);
      if (supplied(ref) && references[yd] == null) issues.push('Check the ' + yd + ' yd reference time.');
    }
    const finish = marks[distance] ?? null;
    for (const yd of lines.slice(0, -1)) {
      if (finish != null && marks[yd] != null && marks[yd] >= finish) {
        issues.push('The ' + yd + ' yd frame must precede the finish.');
        marks[yd] = null;
      }
    }
    function checkOrder(values, label) {
      const conflicts = new Set();
      for (const yd of lines) for (const later of lines) {
        if (yd < later && values[yd] != null && values[later] != null && values[yd] >= values[later]) {
          conflicts.add(yd);
          conflicts.add(later);
        }
      }
      if (conflicts.size) {
        issues.push('Check the order of the ' + [...conflicts].sort((a,b) => a-b).join(' and ') + ' yd ' + label + '.');
        for (const yd of conflicts) values[yd] = null;
      }
    }
    checkOrder(marks, 'frames');
    checkOrder(references, 'reference times');
    const elapsed = (a, b) => fps && a != null && b != null && b >= a ? (b - a) / fps : null;
    const splits = lines.map(yd => {
      const time = elapsed(start, marks[yd]);
      const segment = elapsed(marks[yd - 10], marks[yd]);
      return {yd, frame: marks[yd], time, segment, mph: speed(10, segment),
        reference: references[yd], error: difference(time, references[yd])};
    });
    return {fps, distance, start, finish, splits, elapsed};
  }

  function profile(splits, frameMs) {
    if (!splits.length || splits.some(s => s.segment == null)) {
      return ['Incomplete', 'Mark the start and each 10 yd line to see how speed changed.'];
    }
    if (splits.length === 1) return ['Short sprint', 'One 10 yd average is available. Compare this start with another 10 yd run.'];
    const last = splits.at(-1);
    const prior = fastest(splits.slice(0, -1));
    const margin = Math.max(2 * frameMs / 1000, prior.segment * 0.03);
    const label = s => (s.yd - 10) + '–' + s.yd + ' yd';
    if (last.segment - prior.segment > margin + 1e-9) {
      return ['Early peak', label(prior) + ' was faster than the final 10 yd.'];
    }
    if (prior.segment - last.segment > margin + 1e-9) {
      return ['Building speed', label(last) + ' was the fastest section by a clear margin.'];
    }
    return ['Steady finish', 'The final 10 yd was close to the fastest earlier section.'];
  }

  function footfalls(run, clock, issues) {
    const {fps, start, finish, distance, splits, elapsed} = clock;
    const gates = [{yd: 0, frame: start}, ...splits].filter(x => x.frame != null);
    function estimate(f) {
      for (let i = 0; i < gates.length; i++) {
        const b = gates[i], a = gates[i - 1];
        if (f === b.frame) return b.yd;
        if (a && f > a.frame && f < b.frame) return a.yd + (b.yd - a.yd) * (f - a.frame) / (b.frame - a.frame);
      }
      return null;
    }
    const rows = (Array.isArray(run.steps) ? run.steps : []).map((raw, sourceIndex) => ({
      ...raw, sourceIndex, contact: clipFrame(run, raw?.contact), off: clipFrame(run, raw?.off),
      rawYd: raw?.yd ?? null, yd: null, estimated: false, positionEstimated: false,
      time: null, contactMs: null, flightMs: null, lengthYd: null, mph: null, interval: null,
      valid: false
    })).sort((a, b) => (a.contact ?? Infinity) - (b.contact ?? Infinity));
    const counted = new Set();
    const duplicates = new Set();
    for (const s of rows) {
      if (s.contact != null && counted.has(s.contact)) duplicates.add(s.contact);
      counted.add(s.contact);
    }
    const footKnown = s => s.foot === 'L' || s.foot === 'R';
    const label = s => 'Step ' + s.index;
    let missingOff = 0;
    rows.forEach((s, i) => {
      s.index = i + 1;
      const f = s.contact;
      if (f == null) return issues.push(label(s) + ' needs a valid contact frame.');
      if (duplicates.has(f)) {
        if (rows[i - 1]?.contact !== f) issues.push('Resolve multiple contacts at frame ' + f + '.');
        return;
      }
      if ((start != null && f < start) || (finish != null && f > finish)) {
        return issues.push(label(s) + ' falls outside the run.');
      }
      s.valid = true;
      s.time = elapsed(start, f);
      if (!footKnown(s)) issues.push('Choose the foot for step ' + s.index + '.');
      if (supplied(s.rawYd)) {
        const yd = number(s.rawYd);
        if (yd == null || yd < 0 || (distance && yd > distance)) issues.push('Check the position for step ' + s.index + '.');
        else s.yd = yd;
      } else {
        s.yd = estimate(f);
        s.estimated = s.positionEstimated = s.yd != null;
      }
      const nextFrame = rows[i + 1]?.contact;
      if (s.off == null && !supplied(run.steps[s.sourceIndex]?.off)) missingOff++;
      else if (s.off == null) issues.push(label(s) + ' needs a valid toe-off frame inside the clip.');
      else if (s.off <= f || (nextFrame != null && s.off > nextFrame)) {
        issues.push(label(s) + ' needs a toe-off after contact and no later than the next contact.');
      } else if (fps) s.contactMs = elapsed(f, s.off) * 1000;
    });
    if (missingOff) issues.push('Add toe-off frames for ' + missingOff + (missingOff === 1 ? ' contact.' : ' contacts.'));
    let lastMeasured = null;
    for (const s of rows) {
      if (s.yd == null || s.positionEstimated) continue;
      if (lastMeasured && s.yd <= lastMeasured.yd) {
        issues.push(label(s) + ' must be farther down the track than step ' + lastMeasured.index + '.');
        s.yd = null;
      } else lastMeasured = s;
    }
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1], b = rows[i];
      if (!a.valid || !b.valid || !footKnown(a) || !footKnown(b)) continue;
      if (a.foot === b.foot) {
        issues.push('Check for a missing contact between steps ' + a.index + ' and ' + b.index + '.');
        continue;
      }
      b.interval = elapsed(a.contact, b.contact);
      if (a.contactMs != null) a.flightMs = elapsed(a.off, b.contact) * 1000;
      if (a.yd == null || b.yd == null) continue;
      if (b.yd <= a.yd) {
        issues.push('Check positions and split frames near step ' + b.index + '.');
        continue;
      }
      b.lengthYd = b.yd - a.yd;
      b.estimated = a.positionEstimated || b.positionEstimated;
      b.mph = speed(b.lengthYd, b.interval);
    }
    const avg = (key, foot) => mean(rows.filter(s => !foot || s.foot === foot).map(s => s[key]));
    const fastestStep = fastest(rows.filter(s => !s.estimated));
    const interval = avg('interval');
    return {
      steps: rows, stepCount: rows.filter(s => s.valid).length,
      contactMs: avg('contactMs'), flightMs: avg('flightMs'), leftMs: avg('contactMs', 'L'),
      rightMs: avg('contactMs', 'R'), cadence: interval ? 1 / interval : null,
      contactCount: rows.filter(s => s.contactMs != null).length,
      flightCount: rows.filter(s => s.flightMs != null).length,
      stepLengthYd: avg('lengthYd'), stepLengthEstimated: rows.some(s => s.lengthYd != null && s.estimated),
      peakStepMph: fastestStep?.mph ?? null, peakStepIndex: fastestStep?.index ?? null
    };
  }

  function analyze(run = {}) {
    run = run || {};
    const issues = [];
    const clock = timing(run, issues);
    const {fps, distance, splits} = clock;
    const frameMs = fps ? 1000 / fps : null;
    const time = splits.at(-1)?.time ?? null;
    const peak = fastest(splits);
    const [archetype, profileReason] = profile(splits, frameMs);
    return {time, distance, fps, frameMs, avgMph: speed(distance, time), peakMph: peak?.mph ?? null,
      peakYd: peak?.yd ?? null, peakLabel: 'Fastest 10 yd average',
      referenceError: splits.at(-1)?.error ?? null, splits, archetype, profileReason, issues,
      ...footfalls(run, clock, issues)};
  }

  function compare(run, otherRun) {
    const a = analyze(run), b = analyze(otherRun);
    const same = a.distance != null && a.distance === b.distance;
    const changes = {sameDistance: same, splits: a.splits.map((s, i) => {
      const t = b.splits[i];
      return {yd: s.yd, time: difference(s.time, t?.time), segment: difference(s.segment, t?.segment),
        mph: difference(s.mph, t?.mph)};
    })};
    for (const key of ['time','avgMph','peakMph','peakStepMph','contactMs','flightMs','cadence','stepLengthYd']) {
      changes[key] = same ? difference(a[key], b[key]) : null;
    }
    return changes;
  }

  function priorRuns(run, history) {
    if (!supplied(run.athleteId) || !Array.isArray(history)) return [];
    const byDate = (a,b) => String(a.date || '').localeCompare(String(b.date || '')) ||
      (a.createdAt && b.createdAt ? String(a.createdAt).localeCompare(String(b.createdAt), 'en', {numeric:true}) : 0);
    const seen = new Set();
    return history.filter(h => {
      if (!h || h === run || h.athleteId !== run.athleteId || number(h.distance) !== number(run.distance)) return false;
      if (run.date && byDate(h, run) > 0) return false;
      if (supplied(h.id)) {
        if (h.id === run.id || seen.has(h.id)) return false;
        seen.add(h.id);
      }
      return true;
    }).sort(byDate).map(h => ({...analyze(h), run:h})).filter(h => h.time != null);
  }

  // A suggested improvement is at least one capture frame. Times stay in seconds.
  function nextGoal(result) {
    const step = Math.max(0.01 * result.time, 1 / result.fps);
    const target = Math.floor((result.time - step) * 100 + 1e-8) / 100;
    return target > 0 ? target : null;
  }
  function progression(run, prior, current, manual) {
    const chosen = positive(typeof manual === 'object' ? manual?.[current.distance] : manual);
    const data = current.time == null ? prior : [...prior, current];
    const baseline = data[0]?.time ?? null;
    const previous = prior.at(-1)?.time ?? null;
    let best = null, autoTarget = null, achievedTarget = null, anchor = null;
    const earned = [];
    for (const result of data) {
      if (best == null || result.time < best) best = result.time;
      if (!anchor || (autoTarget != null && result.time <= autoTarget)) {
        if (autoTarget != null) {
          earned.push(autoTarget);
          if (result === current) achievedTarget = autoTarget;
        }
        anchor = result;
        autoTarget = nextGoal(result);
      }
    }
    const target = chosen ?? autoTarget;
    const met = target != null && best != null && best <= target;
    if (chosen != null) achievedTarget = met && !prior.some(x => x.time <= chosen) ? chosen : null;
    const nextTarget = chosen && met ? autoTarget : target;
    const remaining = target != null && best != null ? Math.max(0, best - target) : null;
    const progress = baseline == null || target == null ? 0 : met ? 100 :
      Math.max(0, Math.min(99, Math.round(100 * (baseline - best) / (baseline - target))));
    const stages = [];
    if (baseline != null) stages.push({label:'Baseline', time:baseline, met:true});
    if (!chosen) for (const time of earned.slice(-2)) stages.push({label:'Reached', time, met:true});
    if (target != null) stages.push({label:chosen ? 'Your goal' : 'Next goal', time:target, met});
    if (met && autoTarget != null) stages.push({label:'Next goal', time:autoTarget, met:false});
    const note = baseline == null ? 'Mark a start and finish to set a baseline.' :
      met ? 'Personal goal reached. The next suggestion uses your own times.' :
      chosen ? 'Your goal stays in place until you change it.' :
      !autoTarget ? 'Check the frame rate and timing marks before setting a goal.' :
      achievedTarget ? 'Goal reached. Your new suggestion starts from this run.' :
      'Aim for about 1% faster, with at least one frame of improvement.';
    return {baseline, best, previous, delta:difference(current.time, previous), target, autoTarget,
      nextTarget, manual:chosen != null, remaining, met, progress, sampleSize:data.length, stages,
      justMet:achievedTarget != null, achievedTarget, note};
  }
  function goals(run = {}, history = [], manual = {}) {
    return progression(run, priorRuns(run, history), analyze(run), manual);
  }

  function coach(run = {}, history = [], manual = {}) {
    const a = analyze(run), prior = priorRuns(run, history);
    const g = progression(run, prior, a, manual);
    const cards = [];
    const add = (title, detail) => cards.push({title, detail});
    if (a.time == null) {
      add('Set the timing marks', !a.fps || !a.distance || clipFrame(run, run.start) == null ? a.issues[0] : 'Mark the ' + a.distance + ' yd finish after the start.');
      add('Use the same start cue', 'Pick one event, such as first movement. Use that event on every run you compare.');
      return cards;
    }
    const last = prior.at(-1);
    const margin = last && (a.frameMs + last.frameMs) / 1000;
    const loss = last && a.splits.map((s,i) => ({yd:s.yd, change:difference(s.segment, last.splits[i].segment)}))
      .filter(x => x.change != null && x.change > margin).sort((x,y) => y.change - x.change)[0];
    if (loss) add('Review ' + (loss.yd - 10) + '–' + loss.yd + ' yd',
      'This section took ' + loss.change.toFixed(2) + ' s longer than last time. Check both line crossings side by side before changing technique.');
    else if (last && Math.abs(g.delta) <= margin) add('Check the timing marks',
      'These finishes are within a few frames. Compare the start cue and the body point used at the line.');
    if (a.archetype === 'Early peak' || (loss && loss.yd === a.distance && a.distance > 10)) {
      add('Carry speed through the line', 'Keep your arms moving freely through the finish. Compare the final 10 yd on the next run.');
    } else if (a.distance === 10 || loss?.yd === 10 || a.archetype === 'Incomplete') {
      add('Focus on the first steps', 'Try pushing the ground back as the opposite arm swings forward. Compare your first 10 yd with the same start cue.');
    } else {
      add('Keep a relaxed rhythm', 'Try quick, loose arm swings as you build speed. Check the last 10 yd while keeping the same start.');
    }
    if (a.splits.some(s => s.time == null)) add('Fill in the splits', 'Mark each 10 yd crossing to compare sections of this sprint.');
    else if (a.stepCount < 2 || a.contactCount < a.stepCount) add('Review the footwork',
      'Mark consecutive landings and the first frame each foot leaves the ground. Replay the sequence to check the rhythm.');
    else if (a.stepLengthEstimated) add('Check step length', 'Add measured positions at consecutive landings to replace the estimates for that interval.');
    if (g.nextTarget != null) add(g.justMet || g.met ? 'Goal reached' : 'Next time goal',
      'Aim for ' + g.nextTarget.toFixed(2) + ' s over ' + a.distance + ' yd. Try one cue at a time and compare runs under similar conditions.');
    return cards;
  }

  root.SprintEngine = Object.freeze({analyze, compare, goals, coach});
})(globalThis);
