/* =============================================================
   main.js
   The user interface. Reads the trusted clock once per second and updates:
     - the countdown and its caption,
     - the "inside the 32-bit counter" panel (readouts, bit register, progress bar),
     - the clock-trust notices (time source, device-clock warning).
   Time maths lives in time-format.js, time sourcing in trusted-clock.js.
   ============================================================= */
(function (ns) {
  'use strict';
  const { INT32_MAX, INT32_MIN, TARGET } = ns.constants;
  const { UNITS, pad, plural, humanize, ago, fmt, calendarDiff, span } = ns.timefmt;
  const clock = ns.clock;

  const SKEW_WARN_MS = 5000;   // warn when the device clock is off by more than 5 s

  // ---------- Element lookups ----------
  const $ = (id) => document.getElementById(id);
  const cd = ['Years', 'Months', 'Days', 'Hours', 'Minutes', 'Seconds'].map((k) => $('cd' + k));   // countdown numbers
  const lbl = cd.map((n) => n.nextElementSibling);                                                  // their unit labels
  const el = {
    dec: $('epochDec'), hex: $('epochHex'), date: $('epochDate'), local: $('epochLocal'),
    rem: $('remaining'), remNote: $('remainingNote'),
    pct: $('pct'), fill: $('fill'), banner: $('banner'), status: $('statusText'),
    cap: $('cdCap'), age: $('age'), reg: $('register'), bits: $('regBits')
  };

  // Screen-reader announcements (polite live region)
  const announce = $('announce');
  const say = (m) => { announce.textContent = m; };

  // ---------- Text for each clock state ----------
  const STATUS = {
    live: 'Live',
    limit: 'Simulating the last valid second',
    overflow: 'Simulating one second after overflow'
  };
  const CAP = {
    live: 'Time left until the counter overflows',
    limit: 'Time left at the last valid second',
    overflow: 'Counter overflowed: no time left'
  };

  // Which of the three states is selected: 'live' | 'limit' | 'overflow'
  const checkedRadio = document.querySelector('input[name="mode"]:checked');
  let mode = checkedRadio ? checkedRadio.value : 'live';
  if (mode !== 'live') document.body.dataset.mode = '';   // let render() apply a restored selection

  // ---------- Bit register: 4 bytes x 8 bits, most significant bit first ----------
  const cells = [];
  for (let b = 0; b < 4; b++) {
    const byte = document.createElement('div');
    byte.className = 'byte';
    byte.setAttribute('aria-hidden', 'true');   // the same information is spoken via #regBits
    for (let j = 0; j < 8; j++) {
      const i = 31 - (b * 8 + j);               // bit number, 31 down to 0
      const c = document.createElement('div');
      c.className = 'bit' + (i === 31 ? ' sign' : '');
      const digit = document.createElement('span'); digit.textContent = '0';
      const idx = document.createElement('i'); idx.textContent = i;
      c.append(digit, idx);
      byte.appendChild(c);
      cells.push(c);
    }
    el.reg.appendChild(byte);
  }

  // ---------- Overflow moment, in UTC and on the visitor's own clock ----------
  (function showTarget() {
    const u = fmt(TARGET, true), l = fmt(TARGET, false);
    // Only the numbers/text from Intl go in here, never user input.
    $('target').innerHTML = 'Overflow at <b>' + u + '</b>' +
      (l !== u ? '<span class="t">On your clock: <b>' + l + '</b></span>' : '');
  })();

  // ---------- Clock-trust notices ----------
  function showSync() {
    const i = clock.info();
    $('sync').dataset.trust = i.trust;
    $('src').textContent = i.sourceLabel;
    const skew = $('skew');
    const off = i.trust !== 'device' && Math.abs(i.skewMs) > SKEW_WARN_MS;
    skew.hidden = !off;
    if (off) {
      const msg = 'Your device clock is ' + humanize(Math.abs(i.skewMs)) +
        (i.skewMs > 0 ? ' fast' : ' slow') + '. This page shows the corrected time.';
      if (skew.textContent !== msg) { skew.textContent = msg; say(msg); }
    }
  }

  // ---------- Main render, once per second ----------
  function render() {
    const info = clock.info();
    if (!info.ready) return;
    const now = clock.now();
    const real = Math.floor(now.getTime() / 1000);   // real Unix time in seconds

    // The value a signed 32-bit time_t would hold. `| 0` wraps exactly like real hardware once real > INT32_MAX.
    const value = mode === 'limit' ? INT32_MAX : mode === 'overflow' ? INT32_MIN : (real | 0);
    const wrapped = mode === 'overflow' || (mode === 'live' && real > INT32_MAX);
    const view = wrapped ? 'overflow' : mode === 'limit' ? 'limit' : 'live';

    // Only touch mode-dependent UI when the visual state actually changes.
    if (document.body.dataset.mode !== view) {
      document.body.dataset.mode = view;
      el.banner.hidden = !wrapped;
      say(wrapped ? 'Signed integer overflow. The 32-bit counter wrapped to minus 2,147,483,648, which decodes to 13 December 1901.' : '');
      el.status.textContent = mode === 'live' && wrapped ? 'Live: the counter has wrapped' : STATUS[mode];
      el.cap.textContent = mode === 'live' && wrapped ? 'The counter has overflowed' : CAP[mode];
    }

    // Countdown
    const parts = mode === 'live' ? calendarDiff(now, TARGET)
                : mode === 'limit' ? calendarDiff(new Date(INT32_MAX * 1000), TARGET)   // exactly 1 second left
                : [0, 0, 0, 0, 0, 0];
    parts.forEach((v, i) => { cd[i].textContent = pad(v); lbl[i].textContent = UNITS[i] + (v === 1 ? '' : 's'); });

    // Readouts
    const u = value >>> 0;                                   // the raw 32 bits as an unsigned number
    const bin = u.toString(2).padStart(32, '0');
    el.dec.textContent = value.toLocaleString('en-US');
    el.hex.textContent = '0x' + u.toString(16).toUpperCase().padStart(8, '0');
    const when = new Date(value * 1000);
    el.date.textContent = fmt(when, true);
    const mine = fmt(when, false);
    el.local.textContent = mine === el.date.textContent ? '' : 'Your time: ' + mine;
    el.rem.textContent = wrapped ? 'Overflowed'
                       : mode === 'limit' ? '1'
                       : (INT32_MAX + 1 - real).toLocaleString('en-US');
    el.remNote.textContent = wrapped ? 'The deadline has passed'
                           : mode === 'limit' ? 'Exactly 1 second left'
                           : 'About ' + span(parts);
    el.age.textContent = info.haveTrusted && info.lastSync ? ' (checked ' + ago(performance.now() - info.lastSync) + ')' : '';
    [el.dec, el.hex, el.date, el.rem].forEach((n) => n.classList.toggle('is-wrapped', wrapped));

    // Bit register
    cells.forEach((c, i) => {
      c.firstChild.textContent = bin[i];
      c.classList.toggle('on', bin[i] === '1');
    });
    el.bits.textContent = 'Binary ' + bin.match(/.{8}/g).join(' ') + '. Sign bit is ' + bin[0] + '.';

    // Progress bar: how much of the positive 32-bit range has been used
    const live = mode === 'live' && !wrapped;
    const shown = live ? Math.min(100, Math.max(0, (real / INT32_MAX) * 100)) : 100;
    el.pct.textContent = shown.toFixed(live ? 8 : 2) + '%';
    el.fill.style.transform = 'scaleX(' + shown / 100 + ')';
  }

  // ---------- Wiring ----------
  // Switching state forces a full UI refresh on the next render.
  document.querySelectorAll('input[name="mode"]').forEach((r) =>
    r.addEventListener('change', () => {
      mode = r.value;
      document.body.dataset.mode = '';
      render();
    })
  );

  // The clock calls this after every sync and every second.
  clock.start(function () { showSync(); render(); });

  // Reaching this line means the page scripts loaded and ran; this cancels the CSS-only
  // "scripts did not load" notice (see .load-error in components.css).
  document.documentElement.classList.add('js-ready');
})(window.Y2K38 = window.Y2K38 || {});
