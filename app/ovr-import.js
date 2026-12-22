/*
 * OVR Connect import for the Super Bathletes admin (Admin > Athletes).
 *
 * Staff pick the CSV file that OVR Connect exports. This script reads it in the browser,
 * matches each athlete to an athlete in the app, and shows a preview. Nothing is saved
 * until staff press "Save checked results", and then only the rows that are ticked are
 * saved. The file is never uploaded or kept.
 *
 * Rules:
 *  - Athletes are matched on first name and last initial, because the app stores only those.
 *    If two athletes match a name, staff pick the right one. Nothing is guessed.
 *  - If an athlete has several runs on the same day, the fastest 40-yard run is used.
 *  - A run with an unreadable or implausible time is not used. Its line is listed.
 *  - An athlete who already has a result on that day is not saved again.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.OVRImport = api;
  }
})(typeof window !== "undefined" ? window : this, function () {
  "use strict";

  var FIELDS = ["f40", "split10", "split20", "split30"];
  var LABELS = {
    name: "Athlete name", date: "Date", f40: "40-yard time",
    split10: "10-yard split", split20: "20-yard split", split30: "30-yard split"
  };
  // Plausible times, in seconds. A value outside its range is listed for a look, not saved.
  var RANGES = { f40: [3.5, 10], split10: [0.5, 7], split20: [0.5, 7], split30: [0.5, 7] };
  var STATUS_TEXT = { ready: "Ready to save", pick: "Pick an athlete", exists: "Not saved", look: "Needs a look" };

  function pad(n) { return n < 10 ? "0" + n : String(n); }

  function norm(s) {
    return String(s == null ? "" : s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function fmt(v) { return v == null ? "-" : Number(v).toFixed(2); }

  // ---------- CSV ----------

  // Reads CSV text into { delimiter, headers, rows }. Handles quotes, commas or
  // semicolons or tabs as separators, Windows and Mac line ends, and a byte-order mark.
  function parseCsv(text) {
    var s = String(text == null ? "" : text);
    if (s.charCodeAt(0) === 0xFEFF) { s = s.slice(1); }

    var firstLine = s.split(/\r\n|\n|\r/)[0] || "";
    var counts = { ",": 0, ";": 0, "\t": 0 };
    Object.keys(counts).forEach(function (d) { counts[d] = firstLine.split(d).length - 1; });
    var delim = ",";
    if (counts[";"] > counts[delim]) { delim = ";"; }
    if (counts["\t"] > counts[delim]) { delim = "\t"; }

    var rows = [], row = [], field = "", inQuotes = false, i = 0;
    while (i < s.length) {
      var ch = s.charAt(i);
      if (inQuotes) {
        if (ch === '"') {
          if (s.charAt(i + 1) === '"') { field += '"'; i += 2; }
          else { inQuotes = false; i += 1; }
        } else {
          field += ch; i += 1;
        }
      } else if (ch === '"') {
        inQuotes = true; i += 1;
      } else if (ch === delim) {
        row.push(field); field = ""; i += 1;
      } else if (ch === "\r" || ch === "\n") {
        row.push(field); rows.push(row); row = []; field = "";
        i += (ch === "\r" && s.charAt(i + 1) === "\n") ? 2 : 1;
      } else {
        field += ch; i += 1;
      }
    }
    row.push(field);
    rows.push(row);

    rows = rows
      .map(function (r) { return r.map(function (c) { return String(c).trim(); }); })
      .filter(function (r) { return r.some(function (c) { return c !== ""; }); });
    if (rows.length === 0) { return { delimiter: delim, headers: [], rows: [] }; }
    return { delimiter: delim, headers: rows[0], rows: rows.slice(1) };
  }

  // ---------- Finding the columns ----------

  // True when the normalized header names a distance, such as "10 yd split" or "Split 20".
  function findDistance(n, d) {
    var re = new RegExp("(^|\\s)(split\\s*)?" + d + "(\\s*(yd|yds|yard|yards|split|splits))?(\\s|$)");
    return re.test(n) && /(split|yd|yard)/.test(n);
  }

  // Suggests which column holds each value. Staff can change every choice on screen.
  function guessColumns(headers) {
    var map = { name: -1, date: -1, f40: -1, split10: -1, split20: -1, split30: -1 };
    var used = {}, i, n;
    function take(key, idx) { map[key] = idx; used[idx] = true; }

    var exactNames = ["athlete", "athlete name", "name", "full name", "player", "swimmer"];
    for (i = 0; i < headers.length && map.name < 0; i++) {
      if (exactNames.indexOf(norm(headers[i])) >= 0) { take("name", i); }
    }
    for (i = 0; i < headers.length && map.name < 0; i++) {
      n = norm(headers[i]);
      if (/\b(athlete|name|player|swimmer)\b/.test(n) &&
          !/\b(team|coach|user|device|file|session|sheet|label|note|group|id|time|date)\b/.test(n)) {
        take("name", i);
      }
    }
    for (i = 0; i < headers.length && map.date < 0; i++) {
      n = norm(headers[i]);
      if (!used[i] && /\b(date|day)\b/.test(n)) { take("date", i); }
    }
    for (i = 0; i < headers.length; i++) {
      if (used[i]) { continue; }
      n = norm(headers[i]);
      if (map.f40 < 0 && /(^|\s)(40|forty)(\s*(yd|yds|yard|yards|sec|secs|sprint|time|times))?(\s|$)/.test(n)) {
        take("f40", i);
      } else if (map.split10 < 0 && findDistance(n, "10")) {
        take("split10", i);
      } else if (map.split20 < 0 && findDistance(n, "20")) {
        take("split20", i);
      } else if (map.split30 < 0 && findDistance(n, "30")) {
        take("split30", i);
      }
    }
    return map;
  }

  // ---------- Reading values ----------

  // Returns "YYYY-MM-DD", or null when the text is not a real date. US month-first order.
  function parseDate(text) {
    var s = String(text == null ? "" : text).trim();
    if (!s) { return null; }
    var y, m, d, mt;
    if ((mt = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s))) {
      y = +mt[1]; m = +mt[2]; d = +mt[3];
    } else if ((mt = /^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})(?!\d)/.exec(s))) {
      m = +mt[1]; d = +mt[2]; y = +mt[3];
      if (mt[3].length === 2) { y += 2000; }
    } else {
      if (!/\d{4}/.test(s)) { return null; }
      var t = new Date(s);
      if (isNaN(t.getTime())) { return null; }
      y = t.getFullYear(); m = t.getMonth() + 1; d = t.getDate();
    }
    if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) { return null; }
    var check = new Date(Date.UTC(y, m - 1, d));
    if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) { return null; }
    return y + "-" + pad(m) + "-" + pad(d);
  }

  // Returns the time in seconds, or null when the text is not a positive number.
  function parseTime(text) {
    var s = String(text == null ? "" : text).trim().toLowerCase();
    s = s.replace(/\s*(seconds|second|secs|sec|s)$/, "");
    if (!/^\d+(\.\d+)?$/.test(s)) { return null; }
    var v = parseFloat(s);
    return v > 0 ? v : null;
  }

  // ---------- Matching athletes ----------

  // "Ann Tester" -> first "ann", last initial "T".  "Tester, Ann" -> the same.
  function splitName(raw) {
    var s = String(raw == null ? "" : raw).replace(/\s+/g, " ").trim();
    var first = "", lastInitial = "";
    if (s.indexOf(",") >= 0) {
      var parts = s.split(",");
      lastInitial = (parts[0].trim().charAt(0) || "").toUpperCase();
      first = (parts.slice(1).join(" ").trim().split(" ")[0]) || "";
    } else {
      var tokens = s.split(" ");
      first = tokens[0] || "";
      if (tokens.length > 1) { lastInitial = (tokens[tokens.length - 1].charAt(0) || "").toUpperCase(); }
    }
    return { first: first.toLowerCase(), lastInitial: lastInitial };
  }

  // status: "matched" (one athlete), "ambiguous" (several), or "none".
  function matchAthlete(name, athletes) {
    var p = splitName(name);
    if (!p.first) { return { status: "none", candidates: [] }; }
    var cands = (athletes || []).filter(function (a) {
      var af = String(a.first_name || "").trim().toLowerCase();
      var al = String(a.last_initial || "").trim().toUpperCase();
      return af === p.first && (p.lastInitial === "" || al === p.lastInitial);
    });
    if (cands.length === 1) { return { status: "matched", athleteId: cands[0].id, candidates: cands }; }
    if (cands.length > 1) { return { status: "ambiguous", candidates: cands }; }
    return { status: "none", candidates: [] };
  }

  // ---------- Deciding what to save ----------

  // The fastest 40-yard run wins. With no 40-yard time, the first usable run is used.
  function pickBest(runs) {
    var withForty = runs.filter(function (r) { return r.times.f40 != null; });
    if (withForty.length) {
      return withForty.reduce(function (a, b) { return b.times.f40 < a.times.f40 ? b : a; });
    }
    return runs.length ? runs[0] : null;
  }

  function hasResult(existing, athleteId, testDate) {
    return (existing || []).some(function (e) {
      return e.athlete_id === athleteId && e.test_date === testDate;
    });
  }

  function classify(g, existing) {
    if (!g.testDate) {
      g.status = "look"; g.reason = "The date is missing or not understood.";
    } else if (!g.best) {
      g.status = "look"; g.reason = "No run on this day has a usable time. See the notes.";
    } else if (!g.athleteId) {
      g.status = "pick";
      g.reason = g.match === "ambiguous"
        ? "Two or more athletes match this name."
        : "No athlete matches this name.";
    } else if (hasResult(existing, g.athleteId, g.testDate)) {
      g.status = "exists"; g.reason = "This athlete already has a result for that day, so it is not saved again.";
    } else {
      g.status = "ready"; g.reason = "";
    }
    return g;
  }

  // Sets each group's status. A second row for the same athlete and day is not saved twice.
  function finalize(groups, existing) {
    groups.forEach(function (g) { classify(g, existing); });
    var seen = {};
    groups.forEach(function (g) {
      if (g.status !== "ready") { return; }
      var key = g.athleteId + "|" + g.testDate;
      if (seen[key]) {
        g.status = "exists";
        g.reason = "Another row in this file is for the same athlete and day, so this one is not saved twice.";
      } else {
        seen[key] = true;
      }
    });
    return groups;
  }

  // Reads the file rows with the chosen columns and works out what would be saved.
  // parsed: output of parseCsv. mapping: column numbers (-1 = not in the file).
  // athletes: [{ id, first_name, last_initial }]. existing: [{ athlete_id, test_date }].
  function buildImport(parsed, mapping, athletes, existing) {
    if (mapping.name < 0) { return { error: "Choose the column that holds the athlete's name." }; }
    if (mapping.date < 0) { return { error: "Choose the column that holds the date." }; }
    if (FIELDS.every(function (f) { return mapping[f] < 0; })) {
      return { error: "Choose at least one time column (40-yard or a split)." };
    }

    var runs = [], noTimes = 0;
    parsed.rows.forEach(function (cells, i) {
      var rowNo = i + 2; // the header is line 1 of the file
      var cell = function (idx) { return idx >= 0 && idx < cells.length ? cells[idx] : ""; };
      var nameText = cell(mapping.name);
      var dateText = cell(mapping.date);
      var testDate = parseDate(dateText);
      var problems = [], times = {}, anyTime = false;
      if (!nameText) { problems.push("no athlete name"); }
      if (!testDate) { problems.push(dateText ? "date not understood (" + dateText + ")" : "no date"); }
      FIELDS.forEach(function (f) {
        times[f] = null;
        var raw = cell(mapping[f]);
        if (raw === "") { return; }
        var v = parseTime(raw);
        if (v === null) { problems.push(LABELS[f] + " is not a number (" + raw + ")"); return; }
        if (v < RANGES[f][0] || v > RANGES[f][1]) { problems.push(LABELS[f] + " looks wrong (" + raw + ")"); return; }
        times[f] = v;
        anyTime = true;
      });
      if (!anyTime && problems.length === 0) { noTimes += 1; return; }
      runs.push({ rowNo: rowNo, nameText: nameText, testDate: testDate, times: times, problems: problems });
    });

    // One group per name and day.
    var byKey = {}, order = [];
    runs.forEach(function (r) {
      var key = norm(r.nameText) + "|" + (r.testDate || "no-date");
      if (!byKey[key]) {
        byKey[key] = { key: key, nameText: r.nameText, testDate: r.testDate, runs: [] };
        order.push(key);
      }
      byKey[key].runs.push(r);
    });

    var matchByName = {};
    var groups = order.map(function (k) {
      var src = byKey[k];
      var nk = norm(src.nameText);
      if (!matchByName[nk]) { matchByName[nk] = matchAthlete(src.nameText, athletes); }
      var m = matchByName[nk];
      var usable = src.runs.filter(function (r) { return r.problems.length === 0; });
      var best = pickBest(usable);
      var notes = [];
      src.runs.forEach(function (r) {
        r.problems.forEach(function (p) { notes.push("Line " + r.rowNo + ": " + p + "."); });
      });
      return {
        key: k, nameText: src.nameText, testDate: src.testDate,
        athleteId: m.status === "matched" ? m.athleteId : null,
        match: m.status, candidates: m.candidates,
        runCount: src.runs.length,
        best: best ? best.times : null, bestLine: best ? best.rowNo : null,
        notes: notes, status: "", reason: "", skip: false
      };
    });
    finalize(groups, existing || []);

    return { error: null, groups: groups, runCount: runs.length, noTimes: noTimes };
  }

  // Staff picked an athlete for a row. Returns the updated groups.
  function setGroupAthlete(groups, g, athleteId, existing) {
    g.athleteId = athleteId || null;
    if (athleteId) { g.match = "picked"; g.skip = false; }
    return finalize(groups, existing || []);
  }

  // The rows that would be saved: ready, ticked, with a known athlete and a best run.
  function toInsertRows(groups) {
    return groups
      .filter(function (g) { return g.status === "ready" && !g.skip && g.athleteId && g.testDate && g.best; })
      .map(function (g) {
        return {
          athlete_id: g.athleteId, test_date: g.testDate,
          f40: g.best.f40, split10: g.best.split10, split20: g.best.split20, split30: g.best.split30
        };
      });
  }

  // ---------- The panel on the admin Athletes page ----------

  // deps.sb is the app's Supabase client. It is used only to read athletes and existing
  // results, and to save the checked rows when staff press the button.
  function mount(deps) {
    var sb = deps.sb;
    var SEL = {
      name: "ovr-col-name", date: "ovr-col-date", f40: "ovr-col-f40",
      split10: "ovr-col-10", split20: "ovr-col-20", split30: "ovr-col-30"
    };
    var state = { parsed: null, athletes: [], existing: [], groups: [], runCount: 0, noTimes: 0 };

    function el(id) { return document.getElementById(id); }
    function say(text, ok) {
      var m = el("ovr-msg");
      m.textContent = text;
      m.className = ok ? "msg good" : "msg bad";
    }
    function selectHtml(key, label) {
      return '<div><label>' + escapeHtml(label) + '</label><select id="' + SEL[key] + '"></select></div>';
    }

    var card = document.createElement("div");
    card.className = "card";
    card.id = "ovr-import-card";
    card.setAttribute("data-apptab", "athletes");
    card.innerHTML =
      '<h2>Import OVR Connect times</h2>' +
      '<p class="note">Choose the CSV file exported from OVR Connect. The file is read in this browser only. ' +
      'Nothing is saved until you press <b>Save checked results</b>, and only the ticked rows are saved. ' +
      'If an athlete has several runs on one day, the fastest 40-yard run is used.</p>' +
      '<div class="row"><div><label>CSV file</label><input type="file" id="ovr-file" accept=".csv,text/csv"></div></div>' +
      '<div class="row" id="ovr-map" style="display:none">' +
        selectHtml("name", "Athlete name column") +
        selectHtml("date", "Date column") +
        selectHtml("f40", "40-yard column") +
        selectHtml("split10", "10-yard split column") +
        selectHtml("split20", "20-yard split column") +
        selectHtml("split30", "30-yard split column") +
      '</div>' +
      '<button class="btn" id="ovr-check" style="display:none">Check file</button>' +
      '<div class="msg" id="ovr-msg"></div>' +
      '<div class="note" id="ovr-summary"></div>' +
      '<div style="overflow-x:auto"><table id="ovr-preview" style="width:100%"></table></div>' +
      '<button class="btn" id="ovr-save" style="display:none">Save checked results</button>';

    var table = document.getElementById("admin-athletes");
    var athletesCard = table && table.closest ? table.closest(".card") : null;
    if (athletesCard && athletesCard.parentNode) {
      athletesCard.parentNode.insertBefore(card, athletesCard);
    } else if (el("page-admin")) {
      el("page-admin").appendChild(card);
    } else {
      return;
    }

    function fillSelect(key, selected) {
      var html = '<option value="-1">(not in the file)</option>';
      state.parsed.headers.forEach(function (h, i) {
        html += '<option value="' + i + '"' + (i === selected ? ' selected' : '') + '>' +
          escapeHtml(h || "(no heading)") + '</option>';
      });
      el(SEL[key]).innerHTML = html;
    }

    function readMapping() {
      var m = {};
      Object.keys(SEL).forEach(function (key) { m[key] = parseInt(el(SEL[key]).value, 10); });
      return m;
    }

    function athleteLabel(id) {
      var a = state.athletes.filter(function (x) { return x.id === id; })[0];
      return a ? a.first_name + " " + (a.last_initial || "") : "(athlete)";
    }

    function rowHtml(g, i) {
      var box = g.status === "ready"
        ? '<input type="checkbox" data-kind="check" data-idx="' + i + '"' + (g.skip ? "" : " checked") + ">"
        : '<input type="checkbox" disabled>';
      var athleteCell;
      if (g.status === "pick") {
        athleteCell = '<select data-kind="pick" data-idx="' + i + '"><option value="">Choose an athlete...</option>' +
          state.athletes.map(function (a) {
            return '<option value="' + escapeHtml(a.id) + '">' +
              escapeHtml(a.first_name + " " + (a.last_initial || "")) + '</option>';
          }).join("") + '</select>';
      } else {
        athleteCell = g.athleteId ? escapeHtml(athleteLabel(g.athleteId)) : "-";
      }
      var runs = g.runCount > 1 ? " (" + g.runCount + " runs; fastest used)" : "";
      var status = STATUS_TEXT[g.status] + (g.reason ? ". " + g.reason : "");
      var notes = g.notes.length
        ? '<div class="note">' + g.notes.map(function (n) { return escapeHtml(n); }).join("<br>") + '</div>'
        : "";
      return '<tr>' +
        '<td>' + box + '</td>' +
        '<td>' + escapeHtml(g.nameText || "(no name)") + escapeHtml(runs) + '</td>' +
        '<td>' + athleteCell + '</td>' +
        '<td style="white-space:nowrap">' + escapeHtml(g.testDate || "-") + '</td>' +
        '<td style="white-space:nowrap">' + fmt(g.best && g.best.f40) + '</td>' +
        '<td style="white-space:nowrap">' + fmt(g.best && g.best.split10) + '</td>' +
        '<td style="white-space:nowrap">' + fmt(g.best && g.best.split20) + '</td>' +
        '<td style="white-space:nowrap">' + fmt(g.best && g.best.split30) + '</td>' +
        '<td>' + escapeHtml(status) + notes + '</td>' +
        '</tr>';
    }

    function render() {
      var groups = state.groups;
      var sum = { ready: 0, pick: 0, exists: 0, look: 0 };
      groups.forEach(function (g) { sum[g.status] += 1; });
      el("ovr-summary").textContent =
        "Runs read: " + state.runCount + ". Athlete-days found: " + groups.length +
        ". Ready to save: " + sum.ready + ". Need an athlete picked: " + sum.pick +
        ". Not saved (already has that day, or a duplicate): " + sum.exists +
        ". Need a look: " + sum.look + ". Rows with no times (skipped): " + state.noTimes + ".";
      el("ovr-preview").innerHTML =
        '<thead><tr><th>Save</th><th>In the file</th><th>Athlete in the app</th><th>Date</th>' +
        '<th>40-yd</th><th>10-yd</th><th>20-yd</th><th>30-yd</th><th>Status</th></tr></thead>' +
        '<tbody>' + groups.map(function (g, i) { return rowHtml(g, i); }).join("") + '</tbody>';
      el("ovr-save").style.display = sum.ready > 0 ? "" : "none";
      if (sum.ready > 0) {
        say("Tick the rows you want saved, then press Save checked results.", true);
      } else {
        say("Nothing is ready to save yet. See the status column.", false);
      }
    }

    // Reads the athletes and existing results, then builds the preview. Picks and unticked
    // rows that still apply are kept.
    async function runCheck() {
      if (!state.parsed) { return; }
      var mapping = readMapping();
      var probe = buildImport(state.parsed, mapping, [], []);
      if (probe.error) { say(probe.error, false); return; }
      say("Checking the file...", true);

      var a = await sb.from("athletes").select("id, first_name, last_initial");
      if (a.error) { say("Could not load the athletes: " + a.error.message, false); return; }
      state.athletes = a.data || [];

      var dates = probe.groups.map(function (g) { return g.testDate; }).filter(Boolean).sort();
      state.existing = [];
      if (dates.length) {
        var ex = await sb.from("test_results").select("athlete_id, test_date")
          .gte("test_date", dates[0]).lte("test_date", dates[dates.length - 1]);
        if (ex.error) { say("Could not check existing results: " + ex.error.message, false); return; }
        if ((ex.data || []).length >= 1000) {
          say("Too many existing results in that date range to check safely. Split the file into smaller date ranges.", false);
          return;
        }
        state.existing = ex.data || [];
      }

      var built = buildImport(state.parsed, mapping, state.athletes, state.existing);
      if (built.error) { say(built.error, false); return; }
      var previous = {};
      state.groups.forEach(function (g) { previous[g.key] = g; });
      built.groups.forEach(function (g) {
        var p = previous[g.key];
        if (!p) { return; }
        if (p.athleteId && !g.athleteId) { g.athleteId = p.athleteId; g.match = "picked"; }
        g.skip = p.skip;
      });
      finalize(built.groups, state.existing);
      state.groups = built.groups;
      state.runCount = built.runCount;
      state.noTimes = built.noTimes;
      render();
    }

    el("ovr-file").addEventListener("change", function () {
      var file = el("ovr-file").files && el("ovr-file").files[0];
      if (!file) { return; }
      var reader = new FileReader();
      reader.onload = function () {
        state.parsed = parseCsv(reader.result);
        state.groups = [];
        el("ovr-preview").innerHTML = "";
        el("ovr-summary").textContent = "";
        el("ovr-save").style.display = "none";
        if (!state.parsed.headers.length) {
          el("ovr-map").style.display = "none";
          el("ovr-check").style.display = "none";
          say("That file looks empty.", false);
          return;
        }
        var guess = guessColumns(state.parsed.headers);
        Object.keys(SEL).forEach(function (key) { fillSelect(key, guess[key]); });
        el("ovr-map").style.display = "";
        el("ovr-check").style.display = "";
        say(state.parsed.rows.length + " rows read from " + file.name +
          ". Check the column choices, then press Check file.", true);
      };
      reader.onerror = function () { say("Could not read that file.", false); };
      reader.readAsText(file);
    });

    el("ovr-check").addEventListener("click", function () { runCheck(); });

    el("ovr-preview").addEventListener("change", function (e) {
      var t = e.target;
      var g = state.groups[parseInt(t.getAttribute("data-idx"), 10)];
      if (!g) { return; }
      if (t.getAttribute("data-kind") === "check") {
        g.skip = !t.checked;
      } else if (t.getAttribute("data-kind") === "pick") {
        setGroupAthlete(state.groups, g, t.value, state.existing);
      } else {
        return;
      }
      render();
    });

    el("ovr-save").addEventListener("click", async function () {
      var rows = toInsertRows(state.groups);
      if (!rows.length) { say("Nothing is ticked to save.", false); return; }
      if (!window.confirm("Save " + rows.length + " results to the athletes' records? " +
          "This cannot be undone from this page.")) { return; }
      var btn = el("ovr-save");
      btn.disabled = true;
      var r = await sb.from("test_results").insert(rows);
      btn.disabled = false;
      if (r.error) { say("Not saved: " + r.error.message, false); return; }
      await runCheck();
      say("Saved " + rows.length + " results.", true);
      if (window.sbResultsSaved) window.sbResultsSaved();
    });
  }

  return {
    parseCsv: parseCsv,
    guessColumns: guessColumns,
    parseDate: parseDate,
    parseTime: parseTime,
    splitName: splitName,
    matchAthlete: matchAthlete,
    buildImport: buildImport,
    setGroupAthlete: setGroupAthlete,
    toInsertRows: toInsertRows,
    mount: mount
  };
});
