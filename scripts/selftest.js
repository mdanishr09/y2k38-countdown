/* =============================================================
   selftest.js
   Tiny built-in checks for the date maths. They only run when the page is
   opened with #selftest in the URL, and report through console.assert:
   no output means every check passed.
   ============================================================= */
(function (ns) {
  'use strict';
  if (location.hash !== '#selftest') return;

  const { INT32_MAX, INT32_MIN, TARGET } = ns.constants;
  const { calendarDiff, fmtUTC, parseUTC } = ns.timefmt;
  const eq = (a, b, msg) => console.assert(JSON.stringify(a) === JSON.stringify(b), msg, a, b);

  // Countdown maths around the overflow instant
  eq(calendarDiff(new Date('2038-01-19T03:14:07Z'), TARGET), [0, 0, 0, 0, 0, 1], 'one second left');
  eq(calendarDiff(new Date('2037-12-31T23:59:59Z'), TARGET), [0, 0, 18, 3, 14, 9], 'year boundary');
  eq(calendarDiff(TARGET, TARGET), [0, 0, 0, 0, 0, 0], 'zero at target');

  // The wrap itself
  eq((INT32_MAX + 1) | 0, INT32_MIN, 'int32 wrap');
  eq(fmtUTC(new Date(INT32_MIN * 1000)), '1901-12-13 20:45:52 UTC', 'wrapped date');

  // Time-server response formats
  eq(parseUTC('2026-12-20T10:15:30.1234567'), Date.UTC(2026, 11, 20, 10, 15, 30, 123), 'timeapi.io format (7 digits, no zone)');
  eq(parseUTC('2026-12-20T10:15:30.123456+00:00'), Date.UTC(2026, 11, 20, 10, 15, 30, 123), 'worldtimeapi format (offset)');
  eq(parseUTC('2026-12-20T10:15:30Z'), Date.UTC(2026, 11, 20, 10, 15, 30), 'plain Z');

  console.log('y2k38 self-test finished (no assertion output above means all passed)');
})(window.Y2K38 = window.Y2K38 || {});
