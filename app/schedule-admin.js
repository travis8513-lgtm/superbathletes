/*
 * Training calendar for the Super Bathletes admin.
 * Shown as the "Training calendar" card on Admin > Athletes. See "index.html - training calendar.patch".
 *
 * Staff can:
 *  - see each week's sessions, who is booked, and how many pack sessions each athlete has left;
 *  - drag a booking onto another session, or use its "Move" list (the list also works on a phone);
 *  - book an athlete into a session, or remove a booking;
 *  - book a speed-test series: pick the athlete and the first session, check the planned dates, press the button.
 *
 * Pack sessions (the database enforces these; see "DRAFT - schedule credits and moves (NOT applied).sql"):
 *  - A booking uses one pack session if the athlete has one left. If none is left, the booking still goes
 *    through and the page says so. Nothing is blocked or charged.
 *  - Removing a booking gives its pack session back if its session has not started yet.
 *  - Moving a booking never changes its pack session.
 *
 * Nothing is saved until a button is pressed. Full names are shown to staff only.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.SBSchedule = api;
  }
})(typeof window !== "undefined" ? window : this, function () {
  "use strict";

  var DAY_MS = 86400000;
  var WINDOW_DAYS = 60;   // sessions and bookings from this many days back are loaded
  var SERIES_MONTHS = 3;  // a speed-test series repeats every 3 months
  var SERIES_EXTRA = 3;   // ...the first session plus 3 more
  var NEAR_DAYS = 14;     // a session this close to a target date can be used
  var MOVE_DAYS = 180;    // "Move to" lists sessions up to this far ahead
  var DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  var MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  var CSS = [
    "#sched-admin .sched-nav{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px 0}",
    "#sched-admin .sc-week{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px}",
    "#sched-admin .sc-day{border:1px solid rgba(128,128,128,.35);border-radius:8px;padding:6px;min-width:0}",
    "#sched-admin .sc-day h4{margin:0 0 6px;font-size:14px}",
    "#sched-admin .sc{border-left:4px solid #1b6ca8;background:rgba(27,108,168,.08);border-radius:6px;padding:6px 8px;margin-bottom:8px}",
    "#sched-admin .sc.past{opacity:.6}",
    "#sched-admin .sc.drop-ok{background:rgba(27,108,168,.25);outline:2px dashed #1b6ca8}",
    "#sched-admin .chip{display:flex;flex-wrap:wrap;align-items:center;gap:6px;border:1px solid rgba(128,128,128,.4);border-radius:14px;padding:4px 8px;margin:4px 0;font-size:13px}",
    "#sched-admin .chip[draggable=true]{cursor:grab}",
    "#sched-admin .left{font-size:12px;opacity:.85}",
    "#sched-admin .left.low{color:#c77700;font-weight:700;opacity:1}",
    "#sched-admin .left.zero{color:#d0021b;font-weight:700;opacity:1}",
    "#sched-admin details.mv{width:100%}",
    "#sched-admin details.mv select{width:100%;margin-top:4px}",
    "#sched-admin .sc-add{display:flex;gap:6px;flex-wrap:wrap;margin-top:4px}",
    "#sched-admin .sc-add select{flex:1;min-width:120px}",
    "#sched-admin table.sched-t{width:100%;border-collapse:collapse;font-size:14px;margin-top:8px}",
    "#sched-admin table.sched-t th,#sched-admin table.sched-t td{text-align:left;padding:6px;border-bottom:1px solid rgba(128,128,128,.3);vertical-align:top}"
  ].join("\n");

  var state = {
    api: null,
    el: null,
    weekStart: null,
    sessions: [],
    bookings: [],
    athletes: [],
    credits: {},
    series: { athleteId: "", sessionId: "" },
    seriesLines: [],
    drag: null,
    busy: false,
    msg: "",
    msgOk: true,
    loadError: ""
  };

  // ---------- helpers (pure) ----------

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function $(id) { return document.getElementById(id); }

  function startOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }

  function addDays(d, n) {
    var x = new Date(d.getTime());
    x.setDate(x.getDate() + n);
    return x;
  }

  // Monday of the week that contains d.
  function startOfWeek(d) {
    var x = startOfDay(d);
    return addDays(x, -((x.getDay() + 6) % 7));
  }

  // Same time of day, n months later. 31 Jan + 1 month is 28 or 29 Feb.
  function addMonths(d, n) {
    var y = d.getFullYear(), m = d.getMonth() + n;
    var last = new Date(y, m + 1, 0).getDate();
    return new Date(y, m, Math.min(d.getDate(), last), d.getHours(), d.getMinutes(), 0, 0);
  }

  function sameDay(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }

  function dayLabel(d) { return DAY_NAMES[d.getDay()] + " " + MONTH_NAMES[d.getMonth()] + " " + d.getDate(); }
  function timeLabel(d) { return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }); }
  function whenLabel(d) { return dayLabel(d) + ", " + timeLabel(d); }
  function plural(n, word) { return n + " " + word + (n === 1 ? "" : "s"); }

  // Adds a full stop unless the text already ends with one (a name like "Jordan S." already does).
  function endDot(s) { return /[.!?]$/.test(s) ? s : s + "."; }

  function lastInitialOf(v) {
    return String(v == null ? "" : v).replace(/[^A-Za-z]/g, "").charAt(0).toUpperCase();
  }

  // "Jordan S." (the app stores the last initial, sometimes with a dot).
  function displayName(first, last) {
    var li = lastInitialOf(last);
    return (String(first == null ? "" : first).trim() + (li ? " " + li + "." : "")).trim();
  }

  // Turns an error from the database into a sentence for staff.
  function explain(err) {
    var text = err ? String(err.message || err.details || err) : "";
    var code = err && err.code;
    if (code === "23505" || /duplicate key/i.test(text)) return "That athlete is already booked in that session.";
    if (/session is full/i.test(text)) return "That session is full.";
    if (/row-level security|permission denied/i.test(text)) return "Permission denied. Sign in as an admin and try again.";
    return text || "Something went wrong. Try again.";
  }

  // Can this booking move to that session? { ok, reason }. An empty reason means no message is needed.
  function checkMove(booking, fromSession, toSession, bookingsInTarget, now) {
    if (!booking) return { ok: false, reason: "That booking could not be found. Refresh the page." };
    if (!toSession) return { ok: false, reason: "That session could not be found. Refresh the page." };
    if (toSession.id === booking.sessionId) return { ok: false, reason: "" };
    if (fromSession && fromSession.startsAt <= now) {
      return { ok: false, reason: "That booking's session has already started, so it cannot be moved." };
    }
    if (toSession.startsAt <= now) return { ok: false, reason: "Pick a session that has not started yet." };
    var already = bookingsInTarget.some(function (b) { return b.athleteId === booking.athleteId; });
    if (already) {
      return { ok: false, reason: displayName(booking.firstName, booking.lastInitial) + " is already booked in that session." };
    }
    if (bookingsInTarget.length >= toSession.capacity) return { ok: false, reason: "That session is full." };
    return { ok: true, reason: "" };
  }

  // Can this athlete be booked into that session? { ok, reason }.
  function checkBook(session, athleteId, bookingsInSession, now) {
    if (!session) return { ok: false, reason: "Pick a session first." };
    if (session.startsAt <= now) return { ok: false, reason: "That session has already started." };
    if (bookingsInSession.some(function (b) { return b.athleteId === athleteId; })) {
      return { ok: false, reason: "That athlete is already booked in that session." };
    }
    if (bookingsInSession.length >= session.capacity) return { ok: false, reason: "That session is full." };
    return { ok: true, reason: "" };
  }

  // Plans a speed-test series. "first" is the session picked first; "takenIds" are sessions the athlete is already in.
  // Returns steps { step, target, session, status, note }. status "ready" means it will be booked.
  // Other statuses: "past", "already", "full", "none" (not booked; the note says why).
  function planSeries(first, sessions, takenIds, now) {
    if (!first) return [{ step: 1, target: null, session: null, status: "none", note: "Pick the first session." }];
    var taken = {};
    (takenIds || []).forEach(function (id) { taken[id] = true; });
    var steps = [];
    var status = "ready", note = "";
    if (first.startsAt <= now) { status = "past"; note = "That session has already started."; }
    else if (taken[first.id]) { status = "already"; note = "The athlete is already booked in that session."; }
    else if (first.bookedCount >= first.capacity) { status = "full"; note = "That session is full."; }
    if (status === "ready") taken[first.id] = true;
    steps.push({ step: 1, target: first.startsAt, session: first, status: status, note: note });

    var upcoming = sessions.filter(function (s) { return s.startsAt > now; });
    for (var k = 1; k <= SERIES_EXTRA; k++) {
      var target = addMonths(first.startsAt, SERIES_MONTHS * k);
      var best = null, bestGap = Infinity;
      upcoming.forEach(function (s) {
        var gap = Math.abs(s.startsAt.getTime() - target.getTime());
        if (gap > NEAR_DAYS * DAY_MS || taken[s.id] || s.bookedCount >= s.capacity) return;
        if (!best || gap < bestGap || (gap === bestGap && s.startsAt < best.startsAt)) { best = s; bestGap = gap; }
      });
      if (best) {
        taken[best.id] = true;
        steps.push({ step: k + 1, target: target, session: best, status: "ready", note: "" });
      } else {
        steps.push({
          step: k + 1, target: target, session: null, status: "none",
          note: "No open session within " + NEAR_DAYS + " days of " + dayLabel(target) + ". Add one under Schedule sessions, then come back."
        });
      }
    }
    return steps;
  }

  // Turns the rows from the database into the shapes this page uses.
  function indexData(raw) {
    var sessions = (raw.sessions || []).map(function (r) {
      return {
        id: r.id,
        title: r.title || "Session",
        startsAt: new Date(r.starts_at),
        location: r.location || "",
        capacity: Number(r.capacity) || 0,
        kind: r.kind || "session",
        priceCents: Number(r.price_cents) || 0,
        bookedCount: 0
      };
    }).sort(function (a, b) { return a.startsAt - b.startsAt; });
    var byId = {};
    sessions.forEach(function (s) { byId[s.id] = s; });

    var bookings = (raw.bookings || []).map(function (r) {
      var a = r.athletes || {};
      return {
        id: r.id,
        sessionId: r.session_id,
        athleteId: r.athlete_id,
        parentId: r.parent_id,
        attended: !!r.attended,
        creditUsed: !!r.credit_used,
        firstName: a.first_name || "",
        lastInitial: a.last_initial || ""
      };
    });
    bookings.forEach(function (b) { if (byId[b.sessionId]) byId[b.sessionId].bookedCount++; });

    var athletes = (raw.athletes || []).map(function (r) {
      return {
        id: r.id,
        parentId: r.parent_id,
        firstName: r.first_name || "",
        lastInitial: r.last_initial || "",
        name: displayName(r.first_name, r.last_initial)
      };
    }).sort(function (a, b) { return a.name.localeCompare(b.name); });

    var credits = {};
    (raw.credits || []).forEach(function (c) { credits[c.athlete_id] = Number(c.sessions_left) || 0; });

    state.sessions = sessions;
    state.bookings = bookings;
    state.athletes = athletes;
    state.credits = credits;
  }

  // ---------- database access ----------

  function supabaseApi(sb) {
    function ok(res) {
      if (res.error) throw res.error;
      return res.data;
    }
    return {
      load: async function (sinceIso) {
        var sessions = ok(await sb.from("sessions")
          .select("id, title, starts_at, ends_at, location, capacity, kind, price_cents")
          .gte("starts_at", sinceIso).order("starts_at"));
        var bookings = ok(await sb.from("bookings")
          .select("id, session_id, athlete_id, parent_id, attended, credit_used, athletes(first_name, last_initial), sessions!inner(starts_at)")
          .gte("sessions.starts_at", sinceIso));
        var athletes = ok(await sb.from("athletes")
          .select("id, first_name, last_initial, parent_id")
          .not("parent_id", "is", null).order("first_name"));
        var credits = ok(await sb.from("pack_credits").select("athlete_id, sessions_left"));
        return { sessions: sessions || [], bookings: bookings || [], athletes: athletes || [], credits: credits || [] };
      },
      book: async function (row) {
        ok(await sb.from("bookings").insert({ session_id: row.sessionId, athlete_id: row.athleteId, parent_id: row.parentId }));
      },
      move: async function (bookingId, sessionId) {
        ok(await sb.from("bookings").update({ session_id: sessionId }).eq("id", bookingId));
      },
      cancel: async function (bookingId) {
        ok(await sb.from("bookings").delete().eq("id", bookingId));
      }
    };
  }

  async function load() {
    var since = startOfDay(addDays(new Date(), -WINDOW_DAYS)).toISOString();
    indexData(await state.api.load(since));
  }

  async function reload() {
    try {
      await load();
      state.loadError = "";
    } catch (err) {
      state.loadError = "The calendar could not be loaded. " + explain(err);
    }
    render();
  }

  // ---------- state lookups ----------

  function findSession(id) {
    for (var i = 0; i < state.sessions.length; i++) if (state.sessions[i].id === id) return state.sessions[i];
    return null;
  }
  function findBooking(id) {
    for (var i = 0; i < state.bookings.length; i++) if (state.bookings[i].id === id) return state.bookings[i];
    return null;
  }
  function findAthlete(id) {
    for (var i = 0; i < state.athletes.length; i++) if (state.athletes[i].id === id) return state.athletes[i];
    return null;
  }
  function bookingsIn(sessionId) {
    return state.bookings.filter(function (b) { return b.sessionId === sessionId; });
  }
  function athleteSessionIds(athleteId) {
    return state.bookings.filter(function (b) { return b.athleteId === athleteId; }).map(function (b) { return b.sessionId; });
  }
  function leftFor(athleteId) { return state.credits[athleteId] || 0; }
  // A training session with a price is one-time: booking it uses no pack session. Camps are not changed.
  function oneTime(s) { return s.kind !== "camp" && s.priceCents > 0; }
  function priceLabel(cents) { var d = cents / 100; return "$" + (d % 1 === 0 ? d.toFixed(0) : d.toFixed(2)); }
  function leftClass(n) { return n <= 0 ? "zero" : (n <= 2 ? "low" : ""); }

  // ---------- drawing ----------

  function setMsg(text, ok) {
    state.msg = text;
    state.msgOk = ok;
  }

  function renderMsg() {
    var el = $("sched-msg");
    var text = state.loadError || state.msg;
    var bad = !!state.loadError || !state.msgOk;
    el.textContent = text;
    el.className = "msg " + (bad ? "bad" : "good");
    el.style.display = text ? "" : "none";
  }

  function chipHtml(b, s, now) {
    var name = displayName(b.firstName, b.lastInitial);
    var left = leftFor(b.athleteId);
    var past = s.startsAt <= now;
    var leftText = oneTime(s) ? '<span class="left">one-time, no pack used</span>' : '<span class="left ' + leftClass(left) + '">' + left + ' left in pack</span>';
    if (past) {
      return '<div class="chip">' + esc(name) + ' ' + leftText + '</div>';
    }
    var limit = addDays(now, MOVE_DAYS);
    var options = state.sessions.filter(function (t) {
      return t.id !== s.id && t.startsAt > now && t.startsAt < limit;
    }).map(function (t) {
      return '<option value="' + esc(t.id) + '">' + esc(whenLabel(t.startsAt) + " - " + t.title) + '</option>';
    }).join("");
    return '<div class="chip" draggable="true" data-booking="' + esc(b.id) + '">' +
      '<span>' + esc(name) + '</span> ' + leftText +
      ' <button type="button" class="btn" data-remove="' + esc(b.id) + '" aria-label="Remove ' + esc(name) + ' from this session">Remove</button>' +
      '<details class="mv"><summary>Move</summary>' +
      '<select data-move="' + esc(b.id) + '" aria-label="Move ' + esc(name) + ' to"><option value="">Move to...</option>' + options + '</select>' +
      '</details></div>';
  }

  function sessionCardHtml(s, now) {
    var past = s.startsAt <= now;
    var list = bookingsIn(s.id);
    var full = list.length >= s.capacity;
    var athleteOptions = state.athletes.map(function (a) {
      return '<option value="' + esc(a.id) + '">' + esc(a.name) + '</option>';
    }).join("");
    var where = s.location ? esc(s.location) + " · " : "";
    return '<div class="sc' + (past ? " past" : "") + '" data-session="' + esc(s.id) + '">' +
      '<div><strong>' + esc(timeLabel(s.startsAt)) + '</strong> ' + esc(s.title) + (s.kind === "camp" ? " <em>(camp)</em>" : "") +
      (s.priceCents > 0 ? " <em>" + esc(priceLabel(s.priceCents)) + (oneTime(s) ? " one-time, no pack used" : "") + "</em>" : "") + '</div>' +
      '<div class="note">' + where + list.length + ' of ' + s.capacity + ' booked' + (full ? " · full" : "") + '</div>' +
      list.map(function (b) { return chipHtml(b, s, now); }).join("") +
      (past ? "" :
        '<div class="sc-add"><select data-add="1" aria-label="Athlete to book here"><option value="">Pick an athlete</option>' + athleteOptions + '</select>' +
        ' <button type="button" class="btn" data-book="' + esc(s.id) + '">Book</button></div>') +
      '</div>';
  }

  function renderWeek(now) {
    var days = [];
    for (var i = 0; i < 7; i++) days.push(addDays(state.weekStart, i));
    $("sched-week-label").textContent = dayLabel(days[0]) + " to " + dayLabel(days[6]) + ", " + days[6].getFullYear();
    var html = days.map(function (d) {
      var list = state.sessions.filter(function (s) { return sameDay(s.startsAt, d); });
      return '<div class="sc-day"><h4>' + esc(dayLabel(d)) + '</h4>' +
        (list.length ? list.map(function (s) { return sessionCardHtml(s, now); }).join("") : '<p class="note">No sessions</p>') +
        '</div>';
    }).join("");
    $("sched-week").innerHTML = '<div class="sc-week">' + html + '</div>';
  }

  function renderAthletes(now) {
    var byId = {};
    state.sessions.forEach(function (s) { byId[s.id] = s; });
    var ahead = {};
    state.bookings.forEach(function (b) {
      var s = byId[b.sessionId];
      if (s && s.startsAt > now) ahead[b.athleteId] = (ahead[b.athleteId] || 0) + 1;
    });
    var rows = state.athletes.map(function (a) {
      var left = leftFor(a.id);
      return '<tr><td>' + esc(a.name) + '</td>' +
        '<td><span class="left ' + leftClass(left) + '">' + left + '</span></td>' +
        '<td>' + (ahead[a.id] || 0) + '</td>' +
        '<td><button type="button" class="btn" data-series-pick="' + esc(a.id) + '">Speed tests</button></td></tr>';
    }).join("");
    $("sched-athletes").innerHTML = '<tr><th>Athlete</th><th>Pack sessions left</th><th>Booked ahead</th><th></th></tr>' +
      (rows || '<tr><td colspan="4">No athletes with a family login yet.</td></tr>');
  }

  function renderSeries(now) {
    var upcoming = state.sessions.filter(function (s) { return s.startsAt > now; });
    var athleteOptions = '<option value="">Pick an athlete</option>' + state.athletes.map(function (a) {
      return '<option value="' + esc(a.id) + '"' + (a.id === state.series.athleteId ? " selected" : "") + '>' + esc(a.name) + '</option>';
    }).join("");
    var sessionOptions = '<option value="">Pick the first session</option>' + upcoming.map(function (s) {
      var open = Math.max(0, s.capacity - s.bookedCount);
      return '<option value="' + esc(s.id) + '"' + (s.id === state.series.sessionId ? " selected" : "") + '>' +
        esc(whenLabel(s.startsAt) + " - " + s.title + " (" + open + " open)") + '</option>';
    }).join("");
    var html = '<div class="row"><div><label>Athlete</label><select id="sched-series-athlete">' + athleteOptions + '</select></div>' +
      '<div><label>First session</label><select id="sched-series-session">' + sessionOptions + '</select></div></div>';

    var a = findAthlete(state.series.athleteId);
    var first = findSession(state.series.sessionId);
    if (a && first) {
      var steps = planSeries(first, state.sessions, athleteSessionIds(a.id), now);
      var ready = steps.filter(function (x) { return x.status === "ready"; });
      var left = leftFor(a.id);
      html += '<table class="sched-t"><tr><th>When</th><th>Session</th><th>Status</th></tr>' +
        steps.map(function (x) {
          var label = x.step === 1 ? "First session" : "About " + (SERIES_MONTHS * (x.step - 1)) + " months later";
          var what = x.session ? whenLabel(x.session.startsAt) + " - " + x.session.title : (x.target ? "Target " + dayLabel(x.target) : "-");
          var status = x.status === "ready" ? "Ready" : x.note;
          return '<tr><td>' + esc(label) + '</td><td>' + esc(what) + '</td><td>' + esc(status) + '</td></tr>';
        }).join("") + '</table>';
      if (ready.length) {
        var packReady = ready.filter(function (x) { return !(x.session && oneTime(x.session)); }).length;
        var seriesNote = "";
        if (packReady) seriesNote += "This books " + plural(packReady, "pack session") + ". " + esc(a.firstName) +
          " has " + left + " left." + (left < packReady ? " Not enough pack sessions: the bookings still go through." : "");
        if (ready.length > packReady) {
          var oneTimeCount = ready.length - packReady;
          seriesNote += " " + plural(oneTimeCount, "one-time session") + (oneTimeCount === 1 ? " uses" : " use") + " no pack session.";
        }
        html += '<p class="note">' + seriesNote + '</p>' +
          '<button type="button" class="btn" data-series-book="1">Book these ' + ready.length + '</button>';
      }
    }
    if (state.seriesLines.length) {
      html += '<ul class="note">' + state.seriesLines.map(function (l) { return "<li>" + esc(l) + "</li>"; }).join("") + '</ul>';
    }
    $("sched-series").innerHTML = html;
  }

  function render() {
    if (!state.el || !$("sched-week")) return;
    var now = new Date();
    renderMsg();
    renderWeek(now);
    renderAthletes(now);
    renderSeries(now);
  }

  function shellHtml() {
    return '<p class="note">Drag a name onto another session to move it, or use its Move list. ' +
      'Pack sessions count down when someone is booked, and come back if the booking is removed before its session starts. A training session with a price is one-time: booking it uses no pack session.</p>' +
      '<div class="sched-nav">' +
        '<button type="button" class="btn" data-nav="-1">Earlier week</button>' +
        '<button type="button" class="btn" data-nav="0">This week</button>' +
        '<button type="button" class="btn" data-nav="1">Later week</button>' +
        '<span id="sched-week-label" class="note"></span>' +
      '</div>' +
      '<p class="msg" id="sched-msg" style="display:none"></p>' +
      '<div id="sched-week"></div>' +
      '<h3 style="margin:16px 0 6px">Athletes: pack sessions left</h3>' +
      '<div style="overflow-x:auto"><table class="sched-t" id="sched-athletes"></table></div>' +
      '<h3 style="margin:16px 0 6px">Speed-test series (every 3 months)</h3>' +
      '<div id="sched-series"></div>' +
      '<p class="note">To add a session, use Schedule sessions further down this page. Never put a child\'s name in a session title.</p>';
  }

  // ---------- actions ----------

  function navWeek(which) {
    if (which === "0") state.weekStart = startOfWeek(new Date());
    else state.weekStart = addDays(state.weekStart, Number(which) * 7);
    render();
  }

  async function moveBooking(bookingId, toSessionId) {
    if (state.busy) return;
    var b = findBooking(bookingId);
    if (!b) { setMsg("That booking could not be found. Refresh the page.", false); render(); return; }
    var from = findSession(b.sessionId), to = findSession(toSessionId);
    var check = checkMove(b, from, to, bookingsIn(toSessionId), new Date());
    if (!check.ok) {
      if (check.reason) setMsg(check.reason, false);
      render();
      return;
    }
    var name = displayName(b.firstName, b.lastInitial);
    state.busy = true;
    try {
      await state.api.move(bookingId, toSessionId);
      setMsg("Moved " + name + " to " + whenLabel(to.startsAt) + ".", true);
    } catch (err) {
      setMsg(explain(err), false);
    } finally {
      state.busy = false;
    }
    await reload();
  }

  async function removeBooking(bookingId) {
    if (state.busy) return;
    var b = findBooking(bookingId);
    if (!b) return;
    var s = findSession(b.sessionId);
    var name = displayName(b.firstName, b.lastInitial);
    var now = new Date();
    var note;
    if (!s || s.startsAt <= now) note = " The session has started, so no pack session goes back.";
    else if (b.creditUsed) note = " Their pack session goes back.";
    else note = " No pack session was used for this booking, so none goes back.";
    if (!window.confirm("Remove " + name + " from " + (s ? whenLabel(s.startsAt) : "this session") + "?" + note)) return;
    state.busy = true;
    try {
      await state.api.cancel(bookingId);
      setMsg(endDot("Removed " + name), true);
    } catch (err) {
      setMsg(explain(err), false);
    } finally {
      state.busy = false;
    }
    await reload();
  }

  async function bookAthlete(sessionId, athleteId) {
    if (state.busy) return;
    var a = findAthlete(athleteId);
    var s = findSession(sessionId);
    if (!a) { setMsg("Pick an athlete first.", false); render(); return; }
    var check = checkBook(s, a.id, bookingsIn(sessionId), new Date());
    if (!check.ok) { setMsg(check.reason, false); render(); return; }
    var before = leftFor(a.id);
    state.busy = true;
    try {
      await state.api.book({ sessionId: s.id, athleteId: a.id, parentId: a.parentId });
      var text = "Booked " + a.name + " into " + whenLabel(s.startsAt) + ".";
      if (oneTime(s)) text += " One-time session: no pack session was used.";
      else if (before <= 0) text += " " + a.firstName + " has no pack sessions left, so this booking did not use one.";
      setMsg(text, true);
    } catch (err) {
      setMsg(explain(err), false);
    } finally {
      state.busy = false;
    }
    await reload();
  }

  async function bookSeries() {
    if (state.busy) return;
    var a = findAthlete(state.series.athleteId);
    var first = findSession(state.series.sessionId);
    if (!a || !first) { setMsg("Pick an athlete and a first session.", false); render(); return; }
    var steps = planSeries(first, state.sessions, athleteSessionIds(a.id), new Date()).filter(function (x) {
      return x.status === "ready";
    });
    if (!steps.length) { setMsg("Nothing to book. Pick another first session.", false); render(); return; }
    var lines = [], failed = 0;
    state.busy = true;
    try {
      for (var i = 0; i < steps.length; i++) {
        var st = steps[i];
        try {
          await state.api.book({ sessionId: st.session.id, athleteId: a.id, parentId: a.parentId });
          lines.push("Booked " + whenLabel(st.session.startsAt) + ".");
        } catch (err) {
          failed++;
          lines.push("Not booked (" + whenLabel(st.session.startsAt) + "): " + explain(err));
        }
      }
    } finally {
      state.busy = false;
    }
    state.seriesLines = lines;
    if (failed) setMsg(failed + " of " + steps.length + " could not be booked. See the list under Speed-test series.", false);
    else setMsg(endDot("Booked " + plural(steps.length, "session") + " for " + a.name), true);
    await reload();
  }

  // ---------- drag and drop (desktop); the Move lists cover touch screens ----------

  function clearDropMarks() {
    if (!state.el) return;
    var marked = state.el.querySelectorAll(".sc.drop-ok");
    for (var i = 0; i < marked.length; i++) marked[i].classList.remove("drop-ok");
  }

  function dropCardFor(e) {
    var card = e.target && e.target.closest ? e.target.closest(".sc[data-session]") : null;
    if (!card || !state.drag || card.classList.contains("past")) return null;
    var b = findBooking(state.drag);
    if (!b || b.sessionId === card.dataset.session) return null;
    return card;
  }

  function onDragStart(e) {
    var chip = e.target && e.target.closest ? e.target.closest(".chip[data-booking]") : null;
    if (!chip) return;
    state.drag = chip.dataset.booking;
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", state.drag);
    }
  }

  function onDragOver(e) {
    var card = dropCardFor(e);
    if (!card) return;
    e.preventDefault();
    clearDropMarks();
    card.classList.add("drop-ok");
    if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
  }

  function onDrop(e) {
    var card = dropCardFor(e);
    clearDropMarks();
    if (!card) return;
    e.preventDefault();
    var id = state.drag;
    state.drag = null;
    moveBooking(id, card.dataset.session);
  }

  function onDragEnd() {
    state.drag = null;
    clearDropMarks();
  }

  // ---------- clicks and choices ----------

  function onClick(e) {
    var btn = e.target && e.target.closest ? e.target.closest("button") : null;
    if (!btn || !state.el.contains(btn)) return;
    if (btn.dataset.nav !== undefined) { navWeek(btn.dataset.nav); return; }
    if (btn.dataset.book) {
      var card = btn.closest(".sc");
      var sel = card ? card.querySelector("select[data-add]") : null;
      bookAthlete(btn.dataset.book, sel ? sel.value : "");
      return;
    }
    if (btn.dataset.remove) { removeBooking(btn.dataset.remove); return; }
    if (btn.dataset.seriesPick) {
      state.series = { athleteId: btn.dataset.seriesPick, sessionId: "" };
      state.seriesLines = [];
      render();
      var box = $("sched-series");
      if (box && box.scrollIntoView) box.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (btn.dataset.seriesBook !== undefined) { bookSeries(); return; }
  }

  function onChange(e) {
    var t = e.target;
    if (t.dataset && t.dataset.move) {
      if (t.value) moveBooking(t.dataset.move, t.value);
      return;
    }
    if (t.id === "sched-series-athlete") {
      state.series.athleteId = t.value;
      state.seriesLines = [];
      renderSeries(new Date());
    } else if (t.id === "sched-series-session") {
      state.series.sessionId = t.value;
      state.seriesLines = [];
      renderSeries(new Date());
    }
  }

  // ---------- start-up ----------

  function injectStyle() {
    if ($("sched-admin-style")) return;
    var st = document.createElement("style");
    st.id = "sched-admin-style";
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function mount(opts) {
    opts = opts || {};
    var el = document.getElementById(opts.card || "sched-admin");
    if (!el) throw new Error("Training calendar: the page has no element with that id.");
    state.el = el;
    state.api = opts.api || supabaseApi(opts.sb);
    state.weekStart = startOfWeek(new Date());
    injectStyle();
    el.innerHTML = shellHtml();
    el.onclick = onClick;
    el.onchange = onChange;
    el.ondragstart = onDragStart;
    el.ondragover = onDragOver;
    el.ondrop = onDrop;
    el.ondragend = onDragEnd;
    render();
    return pub;
  }

  // Loads the data. The admin page calls this when the admin tab opens.
  async function refresh() {
    if (!state.el) return;
    await reload();
  }

  var pub = {
    mount: mount,
    refresh: refresh,
    _test: {
      addMonths: addMonths,
      startOfWeek: startOfWeek,
      planSeries: planSeries,
      checkMove: checkMove,
      checkBook: checkBook,
      displayName: displayName,
      explain: explain,
      indexData: indexData,
      state: state,
      NEAR_DAYS: NEAR_DAYS,
      SERIES_EXTRA: SERIES_EXTRA,
      SERIES_MONTHS: SERIES_MONTHS
    }
  };
  return pub;
});
