/* =============================================================
   constants.js
   The fixed numbers the whole page is built around.
   Everything is attached to the shared window.Y2K38 namespace so the
   other scripts can use it without ES modules (the site therefore also
   works when index.html is opened straight from disk).
   ============================================================= */
(function (ns) {
  'use strict';

  ns.constants = Object.freeze({
    // Largest value a signed 32-bit integer can hold: 2^31 - 1 (0x7FFFFFFF).
    INT32_MAX: 2147483647,

    // Smallest signed 32-bit value: -2^31 (0x80000000 when read as raw bits).
    // This is what the counter "wraps" to one second after INT32_MAX.
    INT32_MIN: -2147483648,

    // The first second that no longer fits: 2038-01-19 03:14:08 UTC (INT32_MAX + 1).
    // The countdown runs to this instant.
    TARGET: new Date('2038-01-19T03:14:08Z')
  });
})(window.Y2K38 = window.Y2K38 || {});
