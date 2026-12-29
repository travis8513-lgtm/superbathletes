// Performance graphs for Super Bathletes. Plain SVG, no libraries.
// The numbers come from the database function performance_report. This file only draws them.
// It never sees other athletes' numbers, nor the percentile points behind a percentile.
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SBPerformance = api;
})(typeof window !== "undefined" ? window : this, function () {
  "use strict";

  var DASH = "\u2014";
  var DOT = "\u00b7";

  // The ten measures. Keys match the keys in the report from performance_report.
  var METRICS = [
    { key: "max_velocity_mph", label: "Max velocity", unit: "MPH", decimals: 2, higherIsBetter: true },
    { key: "split_10yd", label: "10-yard time", unit: "sec", decimals: 2, higherIsBetter: false },
    { key: "split_15yd", label: "15-yard time", unit: "sec", decimals: 2, higherIsBetter: false },
    { key: "split_20yd", label: "20-yard split", unit: "sec", decimals: 2, higherIsBetter: false },
    { key: "split_30yd", label: "30-yard split", unit: "sec", decimals: 2, higherIsBetter: false },
    { key: "f40", label: "40-yard time", unit: "sec", decimals: 2, higherIsBetter: false },
    { key: "ldrill", label: "L-drill", unit: "sec", decimals: 2, higherIsBetter: false },
    { key: "shuttle", label: "5-10-5 shuttle run", unit: "sec", decimals: 2, higherIsBetter: false },
    { key: "broad_in", label: "Broad jump", unit: "in", decimals: 1, higherIsBetter: true },
    { key: "vertical_in", label: "Vertical jump", unit: "in", decimals: 1, higherIsBetter: true }
  ];

  // The four categories. Each averages the percentiles of its measures that have a result.
  // The 40-yard time stands alone: it is in no category and not in the overall.
  // start/end/corner place each category on the wheel and the radar.
  var CATEGORIES = [
    { key: "max_velocity", label: "Max Velocity", metrics: ["max_velocity_mph"], start: 180, end: 270, corner: 225 },
    { key: "acceleration", label: "Acceleration", metrics: ["split_10yd", "split_15yd", "split_20yd", "split_30yd"], start: 270, end: 360, corner: 315 },
    { key: "change_of_direction", label: "Change of Direction", metrics: ["ldrill", "shuttle"], start: 0, end: 90, corner: 45 },
    { key: "power", label: "Power", metrics: ["broad_in", "vertical_in"], start: 90, end: 180, corner: 135 }
  ];

  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var STEPS = [0.01, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 20, 25, 50, 100];

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }

  // 1st, 2nd, 3rd, 4th ... 11th, 12th, 13th ... 21st
  function ordinal(n) {
    var r = Math.round(n);
    var tens = r % 100;
    if (tens >= 11 && tens <= 13) return r + "th";
    switch (r % 10) {
      case 1: return r + "st";
      case 2: return r + "nd";
      case 3: return r + "rd";
      default: return r + "th";
    }
  }

  function avg(list) {
    return list.reduce(function (s, x) { return s + x; }, 0) / list.length;
  }

  // Every percentile shown is rounded to the nearest 5, and kept between 5 and 95. Same rule as the database.
  function round5(p) {
    if (p == null || isNaN(p)) return null;
    return Math.min(95, Math.max(5, Math.round(p / 5) * 5));
  }

  function metricByKey(key) {
    for (var i = 0; i < METRICS.length; i++) if (METRICS[i].key === key) return METRICS[i];
    return null;
  }

  // "2026-12-05" -> "Dec 5 '26". Anything else is shown as it came.
  function shortDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
    if (!m) return esc(iso || "");
    return MONTHS[Number(m[2]) - 1] + " " + Number(m[3]) + " '" + m[1].slice(2);
  }

  function fmtValue(v, metric) {
    return v == null ? DASH : Number(v).toFixed(metric.decimals) + " " + metric.unit;
  }

  // Scores for one test, from its percentiles. Same rules as the approved review copy:
  // a category is the average of its measures that have a percentile; the overall is the average of the categories.
  function scoreFromPercentiles(percentiles) {
    var p = percentiles || {};
    var metrics = {};
    METRICS.forEach(function (m) {
      metrics[m.key] = p[m.key] == null ? null : Number(p[m.key]);
    });
    var categories = {};
    var raw = {};
    CATEGORIES.forEach(function (c) {
      var parts = c.metrics.map(function (k) { return metrics[k]; }).filter(function (x) { return x != null; });
      raw[c.key] = parts.length ? avg(parts) : null;
      categories[c.key] = round5(raw[c.key]);
    });
    var filled = CATEGORIES.map(function (c) { return raw[c.key]; }).filter(function (x) { return x != null; });
    return { metrics: metrics, categories: categories, overall: filled.length ? round5(avg(filled)) : null };
  }

  // A point on a circle: centre (cx, cy), radius R times f, at an angle in degrees.
  function pointOn(cx, cy, R, deg, f) {
    var a = deg * Math.PI / 180;
    return [cx + R * f * Math.cos(a), cy + R * f * Math.sin(a)];
  }

  function ringSVG(value, label) {
    var r = 54;
    var c = 2 * Math.PI * r;
    var fraction = value == null ? 0 : Math.max(0, Math.min(100, value)) / 100;
    var text = value == null ? DASH : String(Math.round(value));
    return '<svg class="perf-ring" viewBox="0 0 140 140" role="img" aria-label="' + esc(label) + ": " + esc(text) + '">' +
      '<circle cx="70" cy="70" r="' + r + '" class="perf-ring-track"/>' +
      '<circle cx="70" cy="70" r="' + r + '" class="perf-ring-value" stroke-dasharray="' + (c * fraction).toFixed(2) + " " + c.toFixed(2) + '" transform="rotate(-90 70 70)"/>' +
      '<text x="70" y="74" text-anchor="middle" class="perf-ring-num">' + esc(text) + "</text>" +
      '<text x="70" y="96" text-anchor="middle" class="perf-ring-sub">' + esc(label) + "</text></svg>";
  }

  function tilesHTML(scores) {
    return '<div class="perf-tiles">' + CATEGORIES.map(function (c) {
      var v = scores.categories[c.key];
      return '<div class="perf-tile"><div class="perf-tile-label">' + esc(c.label) + '</div>' +
        '<div class="perf-tile-value">' + (v == null ? DASH : ordinal(v)) + "</div>" +
        '<div class="perf-bar" aria-hidden="true"><span style="width:' + (v == null ? 0 : Math.round(v)) + '%"></span></div></div>';
    }).join("") + "</div>";
  }

  // Radar: one corner per category, in the same place as its quarter on the wheel.
  function radarSVG(scores) {
    var W = 540, H = 360, cx = 270, cy = 180, R = 115;
    var pt = function (deg, f) { return pointOn(cx, cy, R, deg, f); };
    var s = '<svg class="perf-radar" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Category shape, four categories">';
    [0.25, 0.5, 0.75, 1].forEach(function (f) {
      s += '<polygon class="perf-radar-ring" points="' + CATEGORIES.map(function (c) { return pt(c.corner, f).join(","); }).join(" ") + '"/>';
    });
    CATEGORIES.forEach(function (c) {
      var edge = pt(c.corner, 1);
      s += '<line class="perf-radar-axis" x1="' + cx + '" y1="' + cy + '" x2="' + edge[0] + '" y2="' + edge[1] + '"/>';
    });
    var dataPts = CATEGORIES.map(function (c) {
      var v = scores.categories[c.key];
      return pt(c.corner, v == null ? 0 : Math.max(0, Math.min(100, Math.round(v))) / 100);
    });
    s += '<polygon class="perf-radar-area" points="' + dataPts.map(function (p) { return p.join(","); }).join(" ") + '"/>';
    CATEGORIES.forEach(function (c, i) {
      var v = scores.categories[c.key];
      s += '<circle class="perf-radar-dot" cx="' + dataPts[i][0] + '" cy="' + dataPts[i][1] + '" r="4.5"><title>' +
        esc(c.label) + ": " + (v == null ? "not scored yet" : ordinal(v)) + "</title></circle>";
    });
    CATEGORIES.forEach(function (c) {
      var p = pt(c.corner, 1.22);
      var side = Math.cos(c.corner * Math.PI / 180);
      var anchor = side < -0.2 ? "end" : side > 0.2 ? "start" : "middle";
      s += '<text class="perf-radar-label" x="' + p[0] + '" y="' + p[1] + '" text-anchor="' + anchor + '">' + esc(c.label) + "</text>";
    });
    [0.25, 0.5, 0.75, 1].forEach(function (f) {
      var p = pt(270, f);
      s += '<text class="perf-radar-scale" x="' + (p[0] + 6) + '" y="' + (p[1] - 4) + '">' + Math.round(f * 100) + "</text>";
    });
    return s + "</svg>";
  }

  // Circular wheel: one quarter per category, sized by its percentile. The centre is the overall.
  function wheelSVG(scores) {
    var CX = 200, CY = 200, R = 150;
    var point = function (deg, r) { return pointOn(CX, CY, r, deg, 1); };
    var f2 = function (n) { return n.toFixed(2); };
    var wedge = function (start, end, r) {
      var p1 = point(start, r);
      var p2 = point(end, r);
      return "M " + CX + " " + CY + " L " + f2(p1[0]) + " " + f2(p1[1]) + " A " + f2(r) + " " + f2(r) + " 0 0 1 " + f2(p2[0]) + " " + f2(p2[1]) + " Z";
    };
    var s = '<svg class="perf-polar" viewBox="-110 -30 620 460" role="img" aria-label="Category percentiles, one quarter per category">';
    [0.25, 0.5, 0.75, 1].forEach(function (k) {
      s += '<circle cx="' + CX + '" cy="' + CY + '" r="' + (R * k) + '" class="perf-polar-ring"/>';
    });
    CATEGORIES.forEach(function (c) {
      var mid = (c.start + c.end) / 2;
      var lp = point(mid, R + 40);
      var side = Math.cos(mid * Math.PI / 180);
      var anchor = side < -0.2 ? "end" : side > 0.2 ? "start" : "middle";
      var v = scores.categories[c.key];
      var radius = v == null ? R : R * (Math.max(1, Math.min(99, v)) / 100);
      s += '<path d="' + wedge(c.start, c.end, radius) + '" class="' + (v == null ? "perf-polar-empty" : "perf-polar-sector") + '"/>';
      s += '<text x="' + lp[0] + '" y="' + (lp[1] - 2) + '" text-anchor="' + anchor + '" class="perf-polar-label">' + esc(c.label) + "</text>";
      s += '<text x="' + lp[0] + '" y="' + (lp[1] + 26) + '" text-anchor="' + anchor + '" class="perf-polar-value">' + (v == null ? DASH : ordinal(v)) + "</text>";
    });
    [0, 90, 180, 270].forEach(function (d) {
      var p = point(d, R);
      s += '<line x1="' + CX + '" y1="' + CY + '" x2="' + p[0] + '" y2="' + p[1] + '" class="perf-polar-divider"/>';
    });
    s += '<circle cx="' + CX + '" cy="' + CY + '" r="50" class="perf-polar-center"/>';
    s += '<text x="' + CX + '" y="' + (CY + 4) + '" text-anchor="middle" class="perf-polar-center-num">' +
      (scores.overall == null ? DASH : Math.round(scores.overall)) + "</text>";
    s += '<text x="' + CX + '" y="' + (CY + 24) + '" text-anchor="middle" class="perf-polar-center-sub">OVERALL</text>';
    return s + "</svg>";
  }

  // Picks a readable range and tick marks, so one result does not give an odd axis.
  function yScale(points, unit) {
    var values = points.map(function (p) { return p.value; });
    var lo = Math.min.apply(null, values);
    var hi = Math.max.apply(null, values);
    var spread = hi - lo;
    var pad = unit === "pct" ? Math.max(3, spread * 0.2) : Math.max(spread * 0.2, Math.abs(hi) * 0.02, 0.01);
    var low = lo - pad;
    var high = hi + pad;
    if (unit === "pct") {
      low = Math.max(0, low);
      high = Math.min(100, high);
    }
    var width = high - low;
    var step = STEPS.find(function (s) { return width / s <= 6; }) || STEPS[STEPS.length - 1];
    var decimals = (String(step).split(".")[1] || "").length;
    var first = Math.floor(low / step) * step;
    var last = Math.ceil(high / step) * step;
    var ticks = [];
    for (var i = 0; first + i * step <= last + step / 2; i++) {
      ticks.push(Number((first + i * step).toFixed(decimals)));
    }
    return { domain: [ticks[0], ticks[ticks.length - 1]], ticks: ticks };
  }

  // points: [{ date, value }], one per test, oldest first. unit "pct" draws percentiles.
  function lineSVG(points, label, unit, decimals) {
    if (!points.length) return '<p class="note">No results for ' + esc(label.toLowerCase()) + " yet.</p>";
    var sc = yScale(points, unit);
    // Narrower drawing area than before, so the text stays readable when the chart shrinks to a phone's width.
    var W = 600, H = 300, padL = 60, padR = 24, padT = 24, padB = 52;
    var iw = W - padL - padR;
    var ih = H - padT - padB;
    var d0 = sc.domain[0];
    var d1 = sc.domain[1];
    var yOf = function (v) { return padT + ih * (1 - (v - d0) / ((d1 - d0) || 1)); };
    var n = points.length;
    var xOf = function (i) { return n === 1 ? padL + iw / 2 : padL + iw * i / (n - 1); };
    var fmt = function (v) { return unit === "pct" ? ordinal(v) : Number(v).toFixed(decimals) + " " + unit; };
    var s = '<svg class="perf-line-chart" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(label) + ' over time">';
    sc.ticks.forEach(function (t) {
      var y = yOf(t);
      s += '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y + '" y2="' + y + '" class="perf-grid-line"/>';
      s += '<text x="' + (padL - 10) + '" y="' + (y + 4) + '" text-anchor="end" class="perf-axis">' + t + "</text>";
    });
    // At most about five date labels, counted back from the newest test so the last one is always shown.
    var every = Math.ceil(n / 5);
    points.forEach(function (p, i) {
      if ((n - 1 - i) % every !== 0) return;
      s += '<text x="' + xOf(i) + '" y="' + (H - padB + 22) + '" text-anchor="middle" class="perf-axis">' + shortDate(p.date) + "</text>";
    });
    var path = points.map(function (p, i) { return (i ? "L" : "M") + " " + xOf(i).toFixed(1) + " " + yOf(p.value).toFixed(1); }).join(" ");
    s += '<path d="' + path + '" class="perf-line-path"/>';
    points.forEach(function (p, i) {
      var x = xOf(i);
      var y = yOf(p.value);
      s += '<circle cx="' + x + '" cy="' + y + '" r="6" class="perf-line-dot"><title>' + shortDate(p.date) + ": " + esc(fmt(p.value)) + "</title></circle>";
      s += '<text x="' + x + '" y="' + (y - 13) + '" text-anchor="middle" class="perf-dot-label">' +
        (unit === "pct" ? ordinal(p.value) : Number(p.value).toFixed(decimals)) + "</text>";
    });
    return s + "</svg>";
  }

  // One series for the progress chart: the overall percentile, or one measure's results.
  function progressSeries(tests, key) {
    if (key === "overall") {
      return tests.filter(function (t) { return t.percentiles && Object.keys(t.percentiles).length; })
        .map(function (t) { return { date: t.test_date, value: scoreFromPercentiles(t.percentiles).overall }; })
        .filter(function (p) { return p.value != null; });
    }
    return tests.filter(function (t) { return t.values && t.values[key] != null; })
      .map(function (t) { return { date: t.test_date, value: Number(t.values[key]) }; });
  }

  function reasonText(reason, isCoach) {
    if (reason === "comparison_off") {
      return isCoach
        ? "Comparison is off for this athlete. The family turns it on under My athletes. The numbers and progress still show."
        : "Comparison is off. Turn it on under My athletes to compare this athlete with others of the same gender and age group. The numbers and progress still show.";
    }
    if (reason === "gender_not_set") {
      return isCoach
        ? "Gender is not set. Choose one above so this athlete can be compared with the same gender. The numbers and progress still show."
        : "Choose Male or Female above to compare this athlete with others of the same gender. The numbers and progress still show.";
    }
    if (reason === "age_group_not_compared") return "This age group is not compared yet. The numbers and progress still show.";
    return "";
  }

  function headHTML(report) {
    var gender = report.gender === "M" ? "Male" : report.gender === "F" ? "Female" : "Gender not set";
    var group = report.group ? "Age group " + report.group : "Age group not compared";
    var html = '<h3>Performance graphs</h3><p class="perf-sub">' + esc(gender) + " " + DOT + " " + esc(group) + "</p>";
    if (report.comparison_on) {
      html += '<p class="perf-sub">Compared with ' + Number(report.group_size || 0) +
        (report.group_size === 1 ? " athlete" : " athletes") + " in the same gender and age group, in any town. Only results from the last 12 months are compared. Percentiles are rounded to the nearest 5.</p>";
    }
    return '<div class="perf-head">' + html + "</div>";
  }

  // ----- Published reference: standing broad jump -----
  // Ordinary school kids, not trained athletes. Source: Tomkinson and colleagues, British Journal of Sports Medicine, 2018
  // (464,900 jumps from 29 European countries). Centimetres converted to inches in the reference sheet "Speed Testing
  // Percentile Reference" (27 Dec 2026). This is the only measure with solid, age-specific published numbers.
  // Each row is the jump in inches at each percentile point, lowest to highest.
  var REF_POINTS = [5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 95];
  var REF_BROAD_JUMP = {
    M: {
      11: [45, 49, 52, 55, 58, 60, 62, 64, 67, 71, 74],
      12: [48, 52, 56, 58, 61, 63, 66, 68, 71, 75, 78],
      13: [51, 55, 59, 62, 64, 67, 69, 72, 75, 79, 83],
      14: [55, 58, 63, 66, 69, 71, 74, 77, 80, 84, 88],
      15: [58, 62, 67, 70, 73, 76, 79, 82, 85, 90, 94],
      16: [61, 65, 70, 73, 76, 79, 82, 85, 88, 93, 97],
      17: [62, 66, 71, 75, 78, 81, 84, 87, 91, 96, 100]
    },
    F: {
      11: [42, 45, 48, 51, 53, 55, 57, 60, 62, 66, 69],
      12: [44, 47, 51, 53, 56, 58, 60, 62, 65, 69, 72],
      13: [45, 48, 52, 55, 57, 59, 61, 64, 67, 71, 74],
      14: [46, 49, 53, 55, 58, 60, 62, 65, 68, 72, 75],
      15: [46, 49, 53, 56, 58, 61, 63, 65, 68, 72, 75],
      16: [46, 49, 53, 56, 59, 61, 63, 66, 68, 72, 76],
      17: [47, 50, 54, 57, 59, 62, 64, 66, 69, 73, 77]
    }
  };
  // The app keeps an age group, not an exact age. Each group lists every single age it covers.
  var REF_AGES = { "11-13": [11, 12, 13], "12U": [11, 12, 13], "14-16": [14, 15, 16], "14U": [14, 15, 16], "16U": [14, 15, 16], "17-19": [17], "18U": [17] };
  // Groups with no published numbers yet. The text is shown in place of the percentiles.
  var REF_NO_UNDER_11 = "The published numbers start at age 11, so there are none for ages 10 and under yet.";
  var REF_NONE = {
    "10 & under": REF_NO_UNDER_11, "8U": REF_NO_UNDER_11, "10U": REF_NO_UNDER_11,
    "Adult": "The published numbers stop at age 17, so there are none for adults yet."
  };
  // Groups where only some of the ages have published numbers. Their ages are shown from REF_AGES, with this note under them.
  var REF_PARTIAL = {
    "17-19": "The published numbers stop at age 17, so there are none for ages 18 and up yet.",
    "18U": "The published numbers stop at age 17, so there are none for ages 18 and up yet."
  };

  // Where one result sits in one published row: between two points it is worked out as a straight line;
  // outside the row it is below the 5th or above the 95th.
  // points gives the percentile for each value in the row (default: the broad jump points).
  function refPlace(row, x, points) {
    var pts = points || REF_POINTS;
    if (x < row[0]) return { below: true };
    if (x > row[row.length - 1]) return { above: true };
    for (var i = 0; i < row.length - 1; i++) {
      if (x === row[i]) return { pct: pts[i] };
      if (x < row[i + 1]) {
        return { pct: pts[i] + (x - row[i]) / (row[i + 1] - row[i]) * (pts[i + 1] - pts[i]) };
      }
    }
    return { pct: pts[row.length - 1] };
  }

  // The published numbers for this athlete's newest standing broad jump (value, in inches, or null).
  // Returns { text } when there is nothing to show; otherwise { gender, ages: [{ age, place }] }, one entry per single age in the group.
  function publishedBroadJump(report, value) {
    var gender = report.gender === "M" || report.gender === "F" ? report.gender : null;
    if (!gender) return { text: "Set the athlete's gender to see the published numbers for this athlete." };
    var ages = REF_AGES[report.group];
    if (!ages) return { text: REF_NONE[report.group] || "There are no published numbers for this athlete's age group yet." };
    if (value == null || isNaN(Number(value))) return { text: "No broad jump result yet." };
    var x = Number(value);
    return {
      gender: gender,
      ages: ages.map(function (age) { return { age: age, place: refPlace(REF_BROAD_JUMP[gender][age], x) }; }),
      note: REF_PARTIAL[report.group] || null
    };
  }

  // The published-reference panel for the standing broad jump. value is the newest result in inches, or null.
  function publishedBroadJumpHTML(report, value) {
    var head = '<h3>Published reference: standing broad jump</h3>' +
      '<p class="perf-sub">These numbers come from ordinary school kids, not trained athletes (Tomkinson and colleagues, British Journal of Sports Medicine, 2018). They are a general guide, not a score.</p>';
    var pb = publishedBroadJump(report, value);
    if (!pb.ages) return '<div class="perf-panel published-ref">' + head + '<p class="note">' + esc(pb.text) + "</p></div>";
    var lines = pb.ages.map(function (a) {
      var pl = a.place;
      var text = pl.below ? "below the 5th percentile" : pl.above ? "above the 95th percentile" :
        "about the " + ordinal(round5(pl.pct)) + " percentile";
      return "<li>Age " + a.age + ": " + text + "</li>";
    }).join("");
    var rows = REF_POINTS.map(function (p, i) {
      return "<tr><td>" + ordinal(p) + "</td>" + pb.ages.map(function (a) {
        return "<td>" + REF_BROAD_JUMP[pb.gender][a.age][i] + " in</td>";
      }).join("") + "</tr>";
    }).join("");
    return '<div class="perf-panel published-ref">' + head +
      "<p><strong>Newest result:</strong> " + esc(fmtValue(value, metricByKey("broad_in"))) + "</p>" +
      '<ul class="published-ages">' + lines + "</ul>" + (pb.note ? '<p class="perf-sub">' + esc(pb.note) + "</p>" : "") +
      '<p class="perf-sub">The app keeps an age group, not an exact age, so every age in the group is shown. Use the line for this athlete\'s age.</p>' +
      '<details><summary>See the reference numbers</summary><div style="overflow-x:auto"><table class="perf-table"><tr><th>Percentile</th>' +
      pb.ages.map(function (a) { return "<th>Age " + a.age + "</th>"; }).join("") + "</tr>" + rows + "</table></div></details></div>";
  }

  // ----- Estimates for comparison only: boys, ages 14 to 18 -----
  // The ESTIMATE rows of the reference sheet's high school section, for the measures this app records. The sheet worked each
  // band out from a published average and spread, assuming a bell curve; the papers do not print them. Source: Gillen and
  // colleagues, International Journal of Exercise Science, 2019: about 7,000 boys at 12 football recruiting combines, mostly
  // freshmen through juniors, laser timed. Left out on purpose: the college rows (college football players, by position) and
  // the top speed rows (a different measure from this app's max velocity). Each row runs from its lowest value to its
  // highest. For times the lowest value is the fastest, which is the 90th percentile.
  var EST_TIMED_POINTS = [90, 75, 50, 25, 10];
  var EST_DISTANCE_POINTS = [10, 25, 50, 75, 90];
  var EST_BOYS_14_18 = [
    { key: "split_10yd", label: "10-yard time", unit: "sec", decimals: 2, timed: true,
      values: [1.64, 1.77, 1.90, 2.03, 2.16], points: EST_TIMED_POINTS },
    { key: "shuttle", label: "5-10-5 shuttle run", unit: "sec", decimals: 2, timed: true,
      values: [4.22, 4.40, 4.60, 4.80, 4.98], points: EST_TIMED_POINTS },
    { key: "broad_in", label: "Broad jump", unit: "in", decimals: 1, timed: false,
      values: [83, 90, 97, 104, 110], points: EST_DISTANCE_POINTS }
  ];
  var EST_IN_BAND = "All of ages 14 to 16 fall inside the sheet's band, which is ages 14 to 18.";
  var EST_PART_BAND = "The sheet's band is ages 14 to 18. Ages 17 and 18 are inside it. Age 19 is not, so it has no estimate.";
  var EST_UNDER_14 = "The estimates used here start at age 14, so there are none for ages 10 and under.";
  var EST_MIDDLE = "The estimates used here have no numbers for ages 11 to 13 on these measures. The sheet's sprint and agility numbers for that age are placeholders only.";
  var EST_ADULT = "The estimates used here cover ages 14 to 18, so there are none for adults.";
  // The groups that have a band, and the note under each. Other groups get the text in EST_NO_BAND instead.
  var EST_BAND_NOTE = {
    "14-16": EST_IN_BAND, "14U": EST_IN_BAND, "16U": EST_IN_BAND,
    "17-19": EST_PART_BAND, "18U": EST_PART_BAND
  };
  var EST_NO_BAND = {
    "10 & under": EST_UNDER_14, "8U": EST_UNDER_14, "10U": EST_UNDER_14,
    "11-13": EST_MIDDLE, "12U": EST_MIDDLE,
    "Adult": EST_ADULT
  };
  var EST_BOYS_ONLY = "The sheet's sprint and agility estimates are for boys only, so none are shown for girls.";
  var EST_NO_GENDER = "Set the athlete's gender to see the estimates for this athlete.";

  // The estimates for this athlete's newest results. Returns { text } when none apply; otherwise { note, measures }.
  function publishedEstimates(report, curVals) {
    var gender = report.gender === "M" || report.gender === "F" ? report.gender : null;
    if (!gender) return { text: EST_NO_GENDER };
    if (gender === "F") return { text: EST_BOYS_ONLY };
    if (!EST_BAND_NOTE[report.group]) return { text: EST_NO_BAND[report.group] || "There are no estimates for this age group." };
    return {
      note: EST_BAND_NOTE[report.group],
      measures: EST_BOYS_14_18.map(function (m) {
        var v = curVals[m.key];
        var value = v == null || isNaN(Number(v)) ? null : Number(v);
        return { m: m, value: value, place: value == null ? null : refPlace(m.values, value, m.points) };
      })
    };
  }

  // One line per measure: the newest result, and where it falls in the sheet's row.
  function estimateLine(item) {
    var m = item.m;
    var name = "<strong>" + esc(m.label) + "</strong>";
    if (item.value == null) return "<li>" + name + ": no result yet</li>";
    var pl = item.place;
    var text = pl.below ? (m.timed ? "faster than the 90th percentile" : "below the 10th percentile") :
      pl.above ? (m.timed ? "slower than the 10th percentile" : "above the 90th percentile") :
      "about the " + ordinal(round5(pl.pct)) + " percentile";
    return "<li>" + name + " (" + esc(fmtValue(item.value, m)) + "): " + text + "</li>";
  }

  // The estimates panel. curVals is the newest value of each measure, as render() uses it.
  function publishedEstimatesHTML(report, curVals) {
    var head = '<h3>Estimates for comparison only (not published norms)</h3>' +
      '<p class="perf-sub">The speed sheet marks these ESTIMATE. Each one is worked out from a published average and spread, assuming a bell curve. They come from boys at football recruiting combines (Gillen and colleagues, International Journal of Exercise Science, 2019). Those boys run faster than a typical high school team. Combine sprints start from a three-point stance and the clock starts on first movement. Only compare times taken the same way.</p>';
    var e = publishedEstimates(report, curVals);
    if (!e.measures) return '<div class="perf-panel published-ref estimate-ref">' + head + '<p class="note">' + esc(e.text) + "</p></div>";
    var rows = [10, 25, 50, 75, 90].map(function (p) {
      return "<tr><td>" + ordinal(p) + "</td>" + e.measures.map(function (it) {
        var v = it.m.values[it.m.points.indexOf(p)];
        return "<td>" + (it.m.timed ? Number(v).toFixed(2) + " sec" : v + " in") + "</td>";
      }).join("") + "</tr>";
    }).join("");
    return '<div class="perf-panel published-ref estimate-ref">' + head +
      '<ul class="published-ages">' + e.measures.map(estimateLine).join("") + "</ul>" +
      '<p class="perf-sub">' + esc(e.note) + " For times, the 90th percentile is the fastest.</p>" +
      '<details><summary>See the estimate numbers</summary><div style="overflow-x:auto"><table class="perf-table"><tr><th>Percentile</th>' +
      e.measures.map(function (it) { return "<th>" + esc(it.m.label) + "</th>"; }).join("") + "</tr>" + rows + "</table></div></details></div>";
  }

  // The whole report for one athlete. el is the element to fill; report is what performance_report returned.
  // options.role is "coach" or "family" (only changes the wording of the notes).
  function render(el, report, options) {
    if (!el) return;
    if (!report) { el.innerHTML = ""; return; }
    var isCoach = !!(options && options.role === "coach");
    var compared = !!report.comparison_on;
    var minGroup = report.min_group || 2;
    var smallGroup = compared && report.group_size != null && report.group_size < minGroup;
    var few = fewText(report.group_size);
    var tests = (report.tests || []).slice().sort(function (a, b) {
      return String(a.test_date).localeCompare(String(b.test_date));
    });
    var out = ['<div class="perf-report">', headHTML(report)];

    if (!tests.length) {
      out.push('<p class="note">No tests yet. The graphs appear after the first test.</p></div>');
      el.innerHTML = out.join("");
      return;
    }

    var latest = tests[tests.length - 1];
    // The newest value of each measure, from report.current (the database). A report without that block falls back to the newest test row.
    var cur = report.current && report.current.values ? report.current : null;
    var curVals = cur ? cur.values : (latest.values || {});
    var curDates = cur ? (cur.dates || {}) : null;
    var curPct = cur ? (cur.percentiles || {}) : (latest.percentiles || {});
    var latestPct = !!Object.keys(curPct).length;
    var scores = latestPct ? scoreFromPercentiles(curPct) : null;

    if (!compared) out.push('<p class="note">' + esc(reasonText(report.reason, isCoach)) + "</p>");
    if (smallGroup) {
      out.push('<p class="note">' + (report.group_size === 1
        ? "Only one athlete in this gender and age group so far. A percentile needs at least " + minGroup + " athletes to compare with."
        : "Not enough athletes yet. A measure needs at least " + minGroup + " athletes in this gender and age group before it can be compared.") + "</p>");
    }
    if (compared && !smallGroup && !latestPct && (!cur || !Object.keys(cur.values || {}).length)) {
      out.push('<p class="note">The latest test (' + shortDate(latest.test_date) +
        ") is older than 12 months, so it is not compared. Add a newer test to see the graphs.</p>");
    }

    if (scores) {
      out.push('<div class="perf-split"><div class="perf-panel">' + ringSVG(scores.overall, "OVERALL") +
        '<p class="perf-sub" style="text-align:center">Overall percentile</p></div>');
      out.push('<div class="perf-panel"><h3>Categories</h3>' + tilesHTML(scores) +
        '<p class="perf-sub">Each category is the average of its measures. The 40-yard time stands alone.</p></div></div>');
      out.push('<div class="perf-grid"><div class="perf-panel"><h3>Category shape</h3>' + radarSVG(scores) +
        '</div><div class="perf-panel"><h3>Percentile wheel</h3>' + wheelSVG(scores) + "</div></div>");
    }

    out.push(publishedBroadJumpHTML(report, curVals.broad_in == null ? null : Number(curVals.broad_in)));
    out.push(publishedEstimatesHTML(report, curVals));

    var lineFor = function (key) {
      if (key === "overall") return lineSVG(progressSeries(tests, "overall"), "Overall percentile", "pct", 0);
      var m = metricByKey(key);
      return lineSVG(progressSeries(tests, key), m.label, m.unit, m.decimals);
    };
    var picks = [];
    if (compared && progressSeries(tests, "overall").length) picks.push({ key: "overall", label: "Overall percentile" });
    METRICS.forEach(function (m) {
      if (progressSeries(tests, m.key).length) picks.push({ key: m.key, label: m.label + " (" + m.unit + ")" });
    });
    if (picks.length) {
      out.push('<div class="perf-panel"><h3>Progress over time</h3><label>Show<select data-perf-pick>' +
        picks.map(function (p) { return '<option value="' + esc(p.key) + '">' + esc(p.label) + "</option>"; }).join("") +
        '</select></label><div data-perf-line>' + lineFor(picks[0].key) + "</div></div>");
    }

    var latestRows = METRICS.map(function (m) {
      var v = curVals[m.key];
      var taken = v == null ? DASH : shortDate(curDates && curDates[m.key] ? curDates[m.key] : latest.test_date);
      var pct;
      if (!compared) pct = DASH;
      else if (v == null) pct = cur ? "No result in the last 12 months" : DASH;
      else if (!latestPct) pct = smallGroup || cur ? few : "Older than 12 months";
      else if (curPct[m.key] == null) pct = few;
      else pct = ordinal(curPct[m.key]);
      return "<tr><td>" + esc(m.label) + (m.key === "f40" ? " *" : "") + "</td><td>" +
        esc(fmtValue(v, m)) + "</td><td>" + esc(taken) + "</td><td>" + esc(pct) + "</td></tr>";
    }).join("");

    var allRows = tests.slice().reverse().map(function (t) {
      var sc = t.percentiles && Object.keys(t.percentiles).length ? scoreFromPercentiles(t.percentiles) : null;
      var cells = "<td style='white-space:nowrap'>" + shortDate(t.test_date) + "</td><td>" + (sc && sc.overall != null ? ordinal(sc.overall) : DASH) + "</td>";
      METRICS.forEach(function (m) {
        cells += "<td>" + (t.values && t.values[m.key] != null ? esc(Number(t.values[m.key]).toFixed(m.decimals)) : DASH) + "</td>";
      });
      return "<tr>" + cells + "</tr>";
    }).join("");

    out.push('<div class="perf-grid details-only"><div class="perf-panel"><h3>' + (cur ? "Latest results" : "Latest test: " + shortDate(latest.test_date)) + "</h3>" +
      (cur ? '<p class="perf-sub">Each measure shows its own newest result from the last 12 months, with the date it was taken.</p>' : "") +
      '<table class="perf-table"><tr><th>Measure</th><th>Result</th><th>Taken</th><th>Percentile</th></tr>' + latestRows + "</table>" +
      '<p class="perf-sub">* The 40-yard time stands alone: it is not in a category or the overall.</p></div>');
    out.push('<div class="perf-panel"><h3>All tests</h3><div style="overflow-x:auto"><table class="perf-table"><tr><th>Date</th><th>Overall</th>' +
      METRICS.map(function (m) { return "<th>" + esc(m.label) + "</th>"; }).join("") + "</tr>" + allRows + "</table></div></div></div>");
    out.push("</div>");

    el.innerHTML = out.join("");
    var pick = el.querySelector("[data-perf-pick]");
    if (pick && pick.addEventListener) {
      pick.addEventListener("change", function () {
        var box = el.querySelector("[data-perf-line]");
        if (box) box.innerHTML = lineFor(pick.value);
      });
    }
  }

  // ----- Public leaderboard and the coach's test preview -----

  // One row per athlete on the leaderboard, ranked by the overall or by one measure.
  // rows are what performance_leaderboard returned: display_name, gender, comparison_group, test_date, percentiles.
  // An athlete with no score for the chosen ranking is left out.
  function boardRows(rows, rankKey) {
    var list = (rows || []).map(function (r) {
      var scores = scoreFromPercentiles(r.percentiles);
      var score = rankKey === "overall" ? scores.overall : scores.metrics[rankKey];
      return {
        name: String(r.display_name || ""),
        gender: r.gender || "",
        group: r.comparison_group || "",
        date: r.test_date,
        scores: scores,
        score: score
      };
    }).filter(function (x) { return x.score != null; });
    list.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return a.name.localeCompare(b.name);
    });
    return list;
  }

  function boardHTML(rows, rankKey) {
    var list = boardRows(rows, rankKey);
    if (!list.length) {
      return '<p class="perf-sub">Nobody to show for these choices yet. An athlete appears here when the family has turned on the leaderboard and comparison, and the group has at least 2 athletes.</p>';
    }
    var rankName = rankKey === "overall" ? "Overall" : metricByKey(rankKey).label;
    var head = "<tr><th>#</th><th>Athlete</th><th>Gender " + DOT + " group</th><th>Latest test</th><th>" + esc(rankName) + "</th>" +
      CATEGORIES.map(function (c) { return "<th>" + esc(c.label) + "</th>"; }).join("") + "</tr>";
    var body = list.map(function (x, i) {
      var cats = CATEGORIES.map(function (c) {
        var v = x.scores.categories[c.key];
        return "<td>" + (v == null ? DASH : ordinal(v)) + "</td>";
      }).join("");
      return "<tr><td>" + (i + 1) + "</td><td>" + esc(x.name) + "</td><td>" + esc(x.gender) + " " + DOT + " " + esc(x.group) + "</td>" +
        "<td style='white-space:nowrap'>" + shortDate(x.date) + "</td><td><strong>" + ordinal(x.score) + "</strong></td>" + cats + "</tr>";
    }).join("");
    return '<p class="perf-sub">Percentiles are rounded to the nearest 5. The 40-yard time stands alone: it is not in a category or the overall.</p>' +
      '<div style="overflow-x:auto"><table class="perf-table">' + head + body + "</table></div>";
  }

  // Wording for a group too small to show a percentile. One athlete is shown as "one athlete so far".
  function fewText(size) {
    return size === 1 ? "One athlete so far" : "Not enough athletes yet";
  }

  // The coach's preview: the typed numbers and the database's percentiles for them. Nothing is saved here.
  // values: the numbers typed in, keyed by measure. response: what performance_preview returned, or null.
  // hint (optional): why there are no percentiles yet. It replaces the note at the bottom; the three sections still draw.
  // One athlete in the group gives 95 (better than that athlete), 50 (the same) or 5 (worse); the note at the bottom says so. Athletes count whether or not comparison is on.
  function previewHTML(values, response, hint) {
    var vals = values || {};
    var size = response && response.group_size != null ? Number(response.group_size) : null;
    var scores = scoreFromPercentiles(response && response.percentiles);
    var rows = METRICS.map(function (m) {
      var typed = vals[m.key];
      var p = scores.metrics[m.key];
      var text = typed == null || hint ? DASH : p == null ? fewText(size) : ordinal(p);
      return "<tr><td>" + esc(m.label) + "</td><td>" + esc(typed == null ? DASH : fmtValue(typed, m)) + "</td><td>" + esc(text) + "</td></tr>";
    }).join("");
    var note = hint || (size === 1
      ? "Only one athlete in this gender and age group so far. A percentile here only says whether the test is better than that athlete (95th), the same (50th) or worse (5th). This counts athletes whether or not comparison is on. Nothing is saved here."
      : size != null
      ? "Compared with " + size + " athletes in this gender and age group, using results from the last 12 months. This counts athletes whether or not comparison is on. Nothing is saved here."
      : "Not enough athletes yet. No athlete in this gender and age group has a result in the last 12 months, so there is nothing to compare with. Nothing is saved here.");
    return '<div class="perf-split"><div class="perf-panel">' + ringSVG(scores.overall, "OVERALL") +
      '<p class="perf-sub" style="text-align:center">Overall percentile</p></div>' +
      '<div class="perf-panel"><h3>Categories</h3>' + tilesHTML(scores) + "</div></div>" +
      '<div class="perf-grid"><div class="perf-panel"><h3>Category shape</h3>' + radarSVG(scores) +
      '</div><div class="perf-panel"><h3>Percentile wheel</h3>' + wheelSVG(scores) + "</div></div>" +
      '<div class="perf-panel"><h3>Measures</h3><table class="perf-table"><tr><th>Measure</th><th>Result</th><th>Percentile</th></tr>' + rows + "</table>" +
      '<p class="perf-sub">' + esc(note) + "</p></div>";
  }

  return {
    METRICS: METRICS,
    CATEGORIES: CATEGORIES,
    ordinal: ordinal,
    round5: round5,
    scoreFromPercentiles: scoreFromPercentiles,
    progressSeries: progressSeries,
    ringSVG: ringSVG,
    tilesHTML: tilesHTML,
    radarSVG: radarSVG,
    wheelSVG: wheelSVG,
    yScale: yScale,
    lineSVG: lineSVG,
    render: render,
    publishedBroadJump: publishedBroadJump,
    publishedBroadJumpHTML: publishedBroadJumpHTML,
    publishedEstimates: publishedEstimates,
    publishedEstimatesHTML: publishedEstimatesHTML,
    EST_BOYS_14_18: EST_BOYS_14_18,
    refPlace: refPlace,
    REF_POINTS: REF_POINTS,
    REF_BROAD_JUMP: REF_BROAD_JUMP,
    boardRows: boardRows,
    boardHTML: boardHTML,
    previewHTML: previewHTML
  };
});
