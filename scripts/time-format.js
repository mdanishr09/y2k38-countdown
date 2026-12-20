/* =============================================================
   time-format.js
   Pure helper functions for turning times into readable text and for
   parsing the timestamps returned by time servers. No DOM access and
   no state, so everything here is easy to test (see selftest.js).
   ============================================================= */
(function (ns) {
  'use strict';

  // Singular unit names, in the order returned by calendarDiff().
  const UNITS = ['year', 'month', 'day', 'hour', 'minute', 'second'];

  // Two-digit zero padding: 7 -> "07".
  const pad = (n) => String(n).padStart(2, '0');

  // "1 second", "2 seconds".
  const plural = (n, unit) => n + ' ' + unit + (n === 1 ? '' : 's');

  // Rounds a millisecond gap to one friendly unit: "40 seconds", "3 minutes", "5 hours", "4 days".
  // Used for the "your device clock is X fast/slow" warning.
  function humanize(ms) {
    const s = Math.round(ms / 1000);
    if (s < 60) return plural(s, 'second');
    const m = Math.round(s / 60);
    if (m < 60) return plural(m, 'minute');
    const h = Math.round(m / 60);
    return h < 48 ? plural(h, 'hour') : plural(Math.round(h / 24), 'day');
  }

  // Relative age of an event: "just now", "30 seconds ago", "5 minutes ago", "2 hours ago".
  function ago(ms) {
    const s = Math.floor(ms / 1000);
    if (s < 10) return 'just now';
    if (s < 60) return s + ' seconds ago';
    const m = Math.floor(s / 60);
    return (m < 60 ? plural(m, 'minute') : plural(Math.floor(m / 60), 'hour')) + ' ago';
  }

  // Fixed-format UTC string, e.g. "1901-12-13 20:45:52 UTC". Used as a fallback and in tests.
  const fmtUTC = (d) =>
    d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) + ' ' +
    pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ':' + pad(d.getUTCSeconds()) + ' UTC';

  // Friendly date with weekday and zone: "Tue 19 Jan 2038, 03:14:08 UTC".
  // utc = true  -> shown in UTC
  // utc = false -> shown in the visitor's own time zone (e.g. "... 14:14:08 GMT+11")
  function fmt(d, utc) {
    try {
      const p = {};
      new Intl.DateTimeFormat('en-US', {
        timeZone: utc ? 'UTC' : undefined,
        weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
        hourCycle: 'h23', timeZoneName: 'short'
      }).formatToParts(d).forEach((x) => { p[x.type] = x.value; });
      return p.weekday + ' ' + p.day + ' ' + p.month + ' ' + p.year + ', ' +
             p.hour + ':' + p.minute + ':' + p.second + ' ' + p.timeZoneName;
    } catch (e) {
      return fmtUTC(d);   // very old browser without Intl.formatToParts
    }
  }

  // Calendar difference between two instants as [years, months, days, hours, minutes, seconds].
  // Works in UTC so daylight-saving changes never distort the countdown.
  // Returns all zeros once `now` has reached `t`.
  function calendarDiff(now, t) {
    if (now >= t) return [0, 0, 0, 0, 0, 0];
    let y = t.getUTCFullYear() - now.getUTCFullYear(),
        mo = t.getUTCMonth() - now.getUTCMonth(),
        d = t.getUTCDate() - now.getUTCDate(),
        h = t.getUTCHours() - now.getUTCHours(),
        mi = t.getUTCMinutes() - now.getUTCMinutes(),
        s = t.getUTCSeconds() - now.getUTCSeconds();
    // Borrow from the next larger unit wherever a field went negative.
    if (s < 0) { s += 60; mi--; }
    if (mi < 0) { mi += 60; h--; }
    if (h < 0) { h += 24; d--; }
    // Borrow whole months using the real length of the preceding months.
    for (let k = 0; d < 0; k++) {
      d += new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - k, 0)).getUTCDate();
      mo--;
    }
    if (mo < 0) { mo += 12; y--; }
    return [y, mo, d, h, mi, s];
  }

  // Shortens a calendarDiff() result to its two largest non-zero units: "11 years, 3 months".
  function span(parts) {
    const out = [];
    for (let i = 0; i < 6 && out.length < 2; i++) if (parts[i]) out.push(plural(parts[i], UNITS[i]));
    return out.join(', ') || 'under a second';
  }

  // Parses the date strings returned by the time APIs into epoch milliseconds (UTC).
  // Different services format them differently, so normalise first:
  //   timeapi.io      "2026-12-20T10:15:30.1234567"   (7 fraction digits, no zone)
  //   worldtimeapi    "2026-12-20T10:15:30.123456+00:00"
  function parseUTC(str) {
    if (typeof str !== 'string') throw new Error('no time string in response');
    // Exactly 3 fraction digits: Safari rejects other lengths.
    let t = str.replace(/\.(\d+)/, (m, f) => '.' + (f + '00').slice(0, 3));
    // A string with no zone designator is treated as UTC (timeapi.io omits it).
    if (!/(Z|[+-]\d\d:?\d\d)$/.test(t)) t += 'Z';
    const ms = Date.parse(t);
    if (isNaN(ms)) throw new Error('unparseable time');
    return ms;
  }

  ns.timefmt = { UNITS, pad, plural, humanize, ago, fmt, fmtUTC, calendarDiff, span, parseUTC };
})(window.Y2K38 = window.Y2K38 || {});
