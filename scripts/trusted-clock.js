/* =============================================================
   trusted-clock.js
   A UTC clock that does not trust the visitor's device.

   A wrong device clock would make the countdown wrong, so the page:
     1. asks this site's own web server for the time (HTTP Date header),
     2. otherwise asks public time APIs (timeapi.io, worldtimeapi.org, time.now),
     3. as a last resort shows the device clock and labels it "unverified".

   The verified time is stored as an anchor (a UTC moment plus the matching
   performance.now() reading). performance.now() is monotonic, so changing the
   system clock while the page is open cannot move the display.

   Public API (window.Y2K38.clock):
     start(onChange)  begin syncing; onChange() is called after every sync and every second
     now()            current trusted time as a Date
     info()           { ready, trust, sourceLabel, skewMs, haveTrusted, lastSync }
   ============================================================= */
(function (ns) {
  'use strict';
  const parseUTC = ns.timefmt.parseUTC;

  const RESYNC_MS = 10 * 60 * 1000;   // re-verify every 10 minutes
  const TIMEOUT_MS = 3000;            // give up on a single request after 3 s
  const MAX_RTT_MS = 1500;            // a sample slower than this is only a fallback
  const PROVISIONAL_MS = 1500;        // show the device clock if the first sync takes longer than this

  // Testing aid: ?now=2038-01-19T03:14:00Z starts the clock at that instant, with no network.
  const SIM = Date.parse(new URLSearchParams(location.search).get('now') || '');

  // ---------- State ----------
  let anchorMs = Date.now(), anchorPerf = performance.now();   // the anchor (see header)
  let ready = false;          // true once there is something sensible to display
  let syncing = false;        // a sync is in flight
  let haveTrusted = false;    // at least one verified sync has succeeded
  let lastSync = 0;           // performance.now() of the last attempt
  let failures = 0;           // consecutive failures, drives the backoff
  let nextAllowed = 0;        // earliest time a non-forced sync may start
  let retryTimer = 0;
  let trust = 'pending';      // 'pending' | 'server' | 'api' | 'device'
  let sourceLabel = 'syncing…';
  let skewMs = 0;             // device clock minus trusted clock
  let onChange = function () {};

  const trustedNow = () => new Date(anchorMs + (performance.now() - anchorPerf));

  // ---------- Network helpers ----------
  // fetch() with a timeout, no caching and no referrer. `ext` is an outer AbortSignal
  // so slower requests can be cancelled once a faster source has answered.
  function timedFetch(url, opts, ext) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    if (ext) { if (ext.aborted) ctl.abort(); else ext.addEventListener('abort', () => ctl.abort(), { once: true }); }
    return fetch(url, Object.assign({}, opts, { cache: 'no-store', referrerPolicy: 'no-referrer', signal: ctl.signal }))
      .finally(() => clearTimeout(timer));
  }

  // ---------- Time sources ----------
  // Each source resolves { ms, perf, rtt, label, trust }: the true UTC `ms` at the moment `perf`.
  // `perf` is the midpoint of the request, which cancels out symmetric network latency.

  // Source 1: this site's own server, read from the HTTP Date header of a HEAD request.
  async function fromOwnServer(sig) {
    if (!/^https?:$/.test(location.protocol)) throw new Error('not served over http');
    // A local or LAN server usually shares the device's clock, so it is not independent. Skip it.
    const h = location.hostname;
    if (/^(localhost|\[?::1\]?|0\.0\.0\.0)$/.test(h) || /\.(local|lan|internal)$/.test(h) ||
        /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) {
      throw new Error('local server is not an independent time source');
    }
    const t0 = performance.now();
    const r = await timedFetch(location.pathname + '?_=' + Math.random().toString(36).slice(2), { method: 'HEAD' }, sig);
    const t1 = performance.now();
    const header = r.headers.get('Date');
    const sec = header ? Date.parse(header) : NaN;
    if (!r.ok || isNaN(sec)) throw new Error('no usable Date header');
    // The Date header is truncated to whole seconds, so the true time averages +500 ms.
    // CDN-cached responses carry an old Date, corrected by the Age header.
    const age = parseInt(r.headers.get('Age') || '0', 10) || 0;
    return { ms: sec + 500 + age * 1000, perf: (t0 + t1) / 2, rtt: t1 - t0, label: 'this site’s server', trust: 'server' };
  }

  // Sources 2-4: public JSON time APIs, all asked for UTC.
  async function fromTimeApi(sig) {
    const t0 = performance.now();
    const r = await timedFetch('https://timeapi.io/api/time/current/zone?timeZone=UTC', undefined, sig);
    const t1 = performance.now();
    if (!r.ok) throw new Error('timeapi.io ' + r.status);
    const j = await r.json();
    return { ms: parseUTC(j.dateTime), perf: (t0 + t1) / 2, rtt: t1 - t0, label: 'timeapi.io', trust: 'api' };
  }
  async function fromWorldTimeApi(sig) {
    const t0 = performance.now();
    const r = await timedFetch('https://worldtimeapi.org/api/timezone/Etc/UTC', undefined, sig);
    const t1 = performance.now();
    if (!r.ok) throw new Error('worldtimeapi.org ' + r.status);
    const j = await r.json();
    return { ms: parseUTC(j.utc_datetime), perf: (t0 + t1) / 2, rtt: t1 - t0, label: 'worldtimeapi.org', trust: 'api' };
  }
  async function fromTimeNow(sig) {
    const t0 = performance.now();
    const r = await timedFetch('https://time.now/developer/api/timezone/Etc/UTC', undefined, sig);
    const t1 = performance.now();
    if (!r.ok) throw new Error('time.now ' + r.status);
    const j = await r.json();
    return { ms: parseUTC(j.utc_datetime || j.datetime), perf: (t0 + t1) / 2, rtt: t1 - t0, label: 'time.now', trust: 'api' };
  }

  // Takes up to n samples from one source and keeps the one with the lowest round-trip time
  // (the same idea as NTP's clock filter). The first request to a host pays for DNS and TLS,
  // so it is often slow; a slow sample is still usable (error <= half its round trip).
  async function sample(fn, sig, n = 3) {
    let best = null;
    for (let i = 0; i < n && !sig.aborted; i++) {
      const s = await fn(sig);
      if (!best || s.rtt < best.rtt) best = s;
      if (best.rtt < 150 || (best.rtt <= MAX_RTT_MS && i >= 1)) break;
    }
    if (!best) throw new Error('aborted');
    return best;
  }

  // Promise.any with a fallback for older browsers (Safari < 14, old Android WebViews).
  function firstOf(promises) {
    if (Promise.any) return Promise.any(promises);
    return new Promise((resolve, reject) => {
      let left = promises.length;
      promises.forEach((p) => p.then(resolve, () => { if (--left === 0) reject(new Error('all sources failed')); }));
    });
  }

  // ---------- Sync ----------
  async function sync(force) {
    if (syncing) return;

    // Simulation mode: no network, the clock just starts at the requested instant.
    if (!isNaN(SIM)) {
      if (!ready) {
        anchorMs = SIM; anchorPerf = performance.now();
        trust = 'device'; sourceLabel = 'simulated time (from ?now=)';
        ready = true; onChange();
      }
      return;
    }
    if (!force && performance.now() < nextAllowed) return;   // still backing off after a failure

    syncing = true;
    clearTimeout(retryTimer);
    let s = null;
    const ctl = new AbortController();
    const why = [];   // failure reasons, logged to the console
    const note = (name) => (e) => { why.push(name + ': ' + (e && e.name === 'AbortError' ? 'timed out' : (e && e.message) || 'failed')); throw e; };

    // Own server first; only if that fails race the three public APIs.
    try { s = await sample(fromOwnServer, ctl.signal); }
    catch (e) {
      why.push('this site: ' + ((e && e.message) || 'failed'));
      try {
        s = await firstOf([
          sample(fromTimeApi, ctl.signal).catch(note('timeapi.io')),
          sample(fromWorldTimeApi, ctl.signal).catch(note('worldtimeapi.org')),
          sample(fromTimeNow, ctl.signal).catch(note('time.now'))
        ]);
      } catch (e2) { /* every source failed; handled below */ }
    }
    ctl.abort();   // cancel any slower request still in flight

    if (s) {
      failures = 0; nextAllowed = 0;
      const fresh = s.ms + (performance.now() - s.perf);
      // Ignore corrections under 250 ms so the seconds don't jitter on every re-sync.
      if (!haveTrusted || Math.abs(fresh - trustedNow().getTime()) >= 250) { anchorMs = s.ms; anchorPerf = s.perf; }
      haveTrusted = true; trust = s.trust;
      sourceLabel = 'verified with ' + s.label;
      skewMs = Date.now() - trustedNow().getTime();
    } else {
      // Exponential backoff: retry after 5 s, 10 s, 20 s ... up to the normal re-sync interval.
      const delay = Math.min(RESYNC_MS, 5000 * Math.pow(2, failures++));
      nextAllowed = performance.now() + delay;
      retryTimer = setTimeout(() => sync(true), delay);
      if (window.console && console.warn) console.warn('y2k38: time sync failed;', why.join('; '));
      if (!haveTrusted) {
        // Last resort: nothing trusted reachable and none ever succeeded.
        anchorMs = Date.now(); anchorPerf = performance.now();
        trust = 'device'; sourceLabel = 'your device clock (unverified: no time server reachable, retrying)'; skewMs = 0;
      } else if (!/re-sync failed/.test(sourceLabel)) {
        sourceLabel += ' (re-sync failed, using last good sync)';
      }
    }
    lastSync = performance.now();
    ready = true; syncing = false;
    onChange();
  }

  // ---------- Start-up and scheduling ----------
  function start(cb) {
    onChange = cb || onChange;

    // If the first sync is slow, don't leave the page blank: show the device clock,
    // labelled as provisional, and correct it as soon as a trusted source answers.
    setTimeout(() => {
      if (ready || !isNaN(SIM)) return;
      anchorMs = Date.now(); anchorPerf = performance.now();
      trust = 'pending'; sourceLabel = 'syncing… (showing your device clock for now)';
      ready = true; onChange();
    }, PROVISIONAL_MS);

    // Tick once per second, aligned to the trusted clock's second boundary.
    // If the device clock and the monotonic clock disagree (system clock edited,
    // or the machine slept), re-sync immediately.
    let lastDev = Date.now(), lastPerf = performance.now();
    (function loop() {
      const d = Date.now(), p = performance.now();
      if (Math.abs((d - lastDev) - (p - lastPerf)) > 2000) sync();
      lastDev = d; lastPerf = p;
      onChange();
      setTimeout(loop, 1000 - (trustedNow().getTime() % 1000) + 5);
    })();

    // Periodic and event-driven re-verification.
    setInterval(() => sync(), RESYNC_MS);
    window.addEventListener('online', () => sync(true));
    window.addEventListener('pageshow', (e) => { if (e.persisted) sync(true); });   // restored from back/forward cache
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      if (performance.now() - lastSync > 60000) sync(); else onChange();
    });
    sync();
  }

  ns.clock = {
    start,
    now: trustedNow,
    info: () => ({ ready, trust, sourceLabel, skewMs, haveTrusted, lastSync })
  };
})(window.Y2K38 = window.Y2K38 || {});
