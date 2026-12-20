# Y2K38: live countdown to the Unix 2038 overflow

A small, dependency-free website that counts down to **03:14:08 UTC on 19 January 2038**, the moment a signed 32-bit Unix clock runs out of numbers. It also shows, bit by bit, what happens inside the counter when it overflows.

> Live site: `https://<your-username>.github.io/<repository-name>/`

---

## Table of contents

1. [What are "Y2K problems"?](#1-what-are-y2k-problems)
2. [The Year 2038 problem in detail](#2-the-year-2038-problem-in-detail)
3. [Other time-counter deadlines](#3-other-time-counter-deadlines)
4. [About this website](#4-about-this-website)
5. [Project structure](#5-project-structure)
6. [Run it locally](#6-run-it-locally)
7. [Deploy to GitHub Pages](#7-deploy-to-github-pages)
8. [URL options and self-test](#8-url-options-and-self-test)
9. [Privacy](#9-privacy)
10. [Licence](#10-licence)

---

## 1. What are "Y2K problems"?

Computers store dates as numbers, and every storage format has a limit. A **"Y2K problem"** (short for "Year 2000 problem", with "K" meaning kilo, or thousand) is a bug that appears when a date or time passes the largest value its format can represent, or when software makes a wrong assumption about how dates are written.

### The original Y2K bug (the "Millennium Bug")

In the 1960s to 1980s, memory and disk space were expensive. Many programs stored the year as **two digits**: `1975` became `75`. That saved space and worked fine, as long as every year began with `19`.

On 1 January 2000 the two-digit year `99` was followed by `00`. Software could not tell whether `00` meant 1900 or 2000. The risks included:

- Age and interest calculations producing negative or absurd results (a person born in 1990 being "-90 years old").
- Records sorted in the wrong order, because `00` sorted before `99`.
- Expiry checks failing: a card valid until `01` looking as if it had expired in 1901.
- Embedded systems and date-triggered logic misbehaving.

Governments and companies spent years and an enormous amount of money auditing and patching code. Because of that effort, the turn of the millennium passed with relatively few visible failures. That led some people to believe the problem had been exaggerated, but the quiet outcome is generally credited to the work done beforehand.

### The general pattern

Y2K was not about the year 2000 specifically. It is one example of a general class of bug:

| Cause | Example |
| --- | --- |
| **Too few digits** to hold a value | Two-digit years (Y2K) |
| **A counter that wraps** at its maximum | 32-bit Unix time (Y2K38), 10-bit GPS week number |
| **A wrong assumption** about how dates are written | Treating `10` as hexadecimal or BCD in 2010 |
| **A field that overflows** when a new value is generated | A date-based version number that no longer fits in 32 bits |

The Year 2038 problem belongs to the second row, and it is the subject of this project.

---

## 2. The Year 2038 problem in detail

### 2.1 How Unix time works

Unix and Unix-like systems (Linux, macOS, BSD, Android, many embedded devices) measure time as a single number: the count of **seconds since 00:00:00 UTC on 1 January 1970**, called the **Unix epoch**. This number is also called a *Unix timestamp* or *epoch time*.

| Moment (UTC) | Unix timestamp |
| --- | ---: |
| 1970-01-01 00:00:00 | 0 |
| 2001-09-09 01:46:40 | 1,000,000,000 |
| 2038-01-19 03:14:07 | 2,147,483,647 |

Such a number is easy to store, compare and subtract, and it is independent of time zones and calendars. In C, it is stored in a type called `time_t`.

### 2.2 The 32-bit limit

For decades, `time_t` was defined as a **signed 32-bit integer** on most systems. "Signed" means one bit is reserved to say whether the number is positive or negative, using a scheme called **two's complement**:

- Bit 31 (the leftmost bit) is the **sign bit**: `0` means positive, `1` means negative.
- Bits 30 to 0 hold the value.

That leaves 31 bits for positive values, so the largest number is

```
2^31 - 1 = 2,147,483,647 = 0x7FFFFFFF
```

### 2.3 What happens one second later

At **03:14:07 UTC on 19 January 2038** the counter reaches `2,147,483,647`. Look at it in binary:

```
Last valid second   0111 1111 1111 1111 1111 1111 1111 1111   = +2,147,483,647   (0x7FFFFFFF)
+ 1 second          1000 0000 0000 0000 0000 0000 0000 0000   = -2,147,483,648   (0x80000000)
```

Adding one makes every `1` carry upward and flips the sign bit from `0` to `1`. The hardware has no error to raise; the bits simply now *mean* a large negative number. A negative timestamp counts backwards from 1970, so the clock jumps to:

```
-2,147,483,648  ->  Friday 13 December 1901, 20:45:52 UTC
```

Programs that treat the value as a date will suddenly believe it is 1901. In practice that means:

- **Wrong results:** durations become negative, "time since last update" is nonsense.
- **Crashes and hangs:** loops waiting for a time that never arrives, or timers that expire instantly.
- **Failed validation:** certificates, licences and tokens look "not yet valid" or "expired a century ago".
- **Corrupt or unreadable data:** files and records stamped with garbage times.

### 2.3.1 The same thing on this site

The page's interactive panel lets you step through exactly this: **Now**, **Last valid second** (`0x7FFFFFFF`), and **One second later** (`0x80000000`), with the 32-bit register shown bit by bit.

### 2.4 Why it is not only a 2038 problem

The bug is triggered when software *uses* a date, not when the date arrives. Any program that calculates into the future with a 32-bit time can fail today:

- A 30-year loan, lease or certificate created now ends after 2038.
- A cache, session or licence set to expire "in 20 years" can overflow when the expiry is computed.
- A well-known real-world example: in May 2006 the AOLserver web server began failing because a database timeout of one billion seconds, added to the current time, overflowed the 32-bit limit.

### 2.5 Which systems are affected?

| Area | Why it is at risk |
| --- | --- |
| **Embedded and IoT devices** | Routers, industrial controllers, medical devices, vehicle ECUs and smart meters often run frozen 32-bit firmware that will never be updated, and can stay in service for 20+ years. |
| **32-bit operating systems and libraries** | Software built with a 32-bit `time_t` (older Linux builds, many 32-bit Android and embedded Linux builds). |
| **File systems and file formats** | Formats with 32-bit time fields, such as ext2/ext3, NFS v2/v3, and many archive, image and document headers. |
| **Databases and schemas** | Columns that store 32-bit timestamps. For example MySQL's `TIMESTAMP` type is documented to end at 2038-01-19 03:14:07 UTC, while `DATETIME` does not have that limit. |
| **Network and file protocols** | Any protocol with a 32-bit seconds field. |
| **Legacy business software** | Old code and data that assumed 32-bit time and has outlived its authors. |

Systems that are **not** affected include those that already use a 64-bit `time_t`: current 64-bit Linux, macOS, iOS, 64-bit Android, Windows (which uses its own 64-bit time representation), and modern BSDs.

### 2.6 How it is being fixed

1. **Use 64-bit time.** A signed 64-bit `time_t` pushes the limit about **292 billion years** into the future, roughly 20 times the age of the universe.
2. **Operating systems and libraries.**
   - Linux 5.6 and later offers 64-bit time system calls on 32-bit architectures.
   - glibc 2.34 and later can use 64-bit time on 32-bit targets, enabled at build time with `-D_TIME_BITS=64` (together with `-D_FILE_OFFSET_BITS=64`). It is opt-in, not the default.
   - musl libc 1.2 and later, and the BSDs, moved to 64-bit time earlier.
3. **Change data formats.** Widen database columns, file-format fields and protocol messages to 64 bits, or use a different representation.
4. **Interim measure: unsigned 32-bit.** Reading the same 32 bits as *unsigned* moves the limit to **7 February 2106 06:28:15 UTC**. This buys time but breaks any need to represent dates before 1970.
5. **Test now.** Set a test machine's clock to a date after 2038 (for example with `libfaketime`), run the software, and look for failures. This site's `?now=` option does the same for the countdown (see [section 8](#8-url-options-and-self-test)).

#### Quick check in C

```c
#include <stdio.h>
#include <time.h>

int main(void) {
    printf("time_t is %zu bits\n", sizeof(time_t) * 8);   /* 64 = safe, 32 = at risk */
    return 0;
}
```

#### Things to search for in your own code

- Variables for time declared as `int`, `long` (32-bit on some platforms) or `int32_t` instead of `time_t` or `int64_t`.
- Database columns, JSON schemas and binary formats with 32-bit time fields.
- Hard-coded year limits and arithmetic like `now + 60*60*24*365*20`.

---

## 3. Other time-counter deadlines

Y2K38 is one of several date limits that have caused, or will cause, similar problems:

| Name | Date | What happens |
| --- | --- | --- |
| **Y2K** | 1 Jan 2000 | Two-digit years roll from `99` to `00`. |
| **GPS week rollover** | 21/22 Aug 1999, 6 Apr 2019; next 20 Nov 2038 | The GPS week number is a 10-bit field, so it wraps every 1,024 weeks (about 19.6 years). Receivers that assume a fixed range can report a date 1,024 weeks off. |
| **Y2K10** | 1 Jan 2010 | Some software mishandled the two-digit year `10` (for example decoding it as hexadecimal or BCD), which affected some bank cards and devices. |
| **Y2K22** | 1 Jan 2022 | An email server used a date-based version number (such as `2201010001`) stored in a signed 32-bit integer, which no longer fit. |
| **NTP era rollover** | 7 Feb 2036 | The Network Time Protocol's 32-bit seconds counter wraps (its epoch is 1900). Modern NTP handles this with era numbers. |
| **Y2K38** | 19 Jan 2038 | Signed 32-bit Unix time overflows. *The subject of this project.* |
| **Unsigned Unix time** | 7 Feb 2106 | Unsigned 32-bit Unix time overflows. |

---

## 4. About this website

- **Live countdown** in years, months, days, hours, minutes and seconds, with the overflow moment shown in both UTC and your local time.
- **Interactive 32-bit counter.** Choose *Now*, *Last valid second* or *One second later* and see the decimal value, the hexadecimal value, the decoded date and the 32 bits.
- **A clock that does not trust your device.** The page verifies the current time against its own server, or public time APIs, and warns you if your device clock is off. Changing your computer's clock while the page is open cannot move the display.
- **Accessible and responsive.** Works from phones to wide desktops, follows light/dark mode, respects reduced-motion settings, supports keyboard use and announces key changes to screen readers.
- **No build step and no dependencies.** Plain HTML, CSS and JavaScript.

### How the clock is verified

```
1. This site's own server (HTTP "Date" header)      -> labelled "this site's server"
2. timeapi.io / worldtimeapi.org / time.now (race)   -> labelled with the service name
3. Your device clock, marked "unverified"            -> last resort, retried with backoff
```

Each source is sampled up to three times and the fastest response is kept, so network delay has little effect. The result is re-checked every 10 minutes, and immediately if the device clock jumps or the browser comes back online.

---

## 5. Project structure

```
y2k38-countdown/
├── index.html                 Page structure and content
├── styles/
│   ├── tokens.css             Colours, fonts, spacing, light/dark themes
│   ├── base.css               Reset, page shell, typography, helpers
│   ├── components.css         Hero, countdown, counter panel, explainer, footer
│   ├── responsive.css         Wide-screen layouts, container queries, fallbacks, reduced motion
│   └── noscript.css           Loaded only when JavaScript is disabled
├── scripts/
│   ├── constants.js           INT32 limits and the overflow instant
│   ├── time-format.js         Date/duration formatting and parsing helpers (pure functions)
│   ├── trusted-clock.js       Verified UTC clock and time-source fallbacks
│   ├── selftest.js            Console checks, run with #selftest
│   └── main.js                Renders the UI from the clock
├── assets/
│   └── favicon.svg
├── .nojekyll                  Tells GitHub Pages to serve files as-is
├── .gitignore
├── LICENSE
└── README.md
```

Scripts are plain (non-module) files that share a `window.Y2K38` namespace and load with `defer` in dependency order. This means the site also works when `index.html` is opened directly from disk.

---

## 6. Run it locally

Opening `index.html` in a browser works, but the page then cannot use your own server as a time source and falls back to the public APIs. To mimic hosting, serve the folder:

```bash
# from the project folder
python3 -m http.server 8000
# then open http://localhost:8000
```

A local server shares your device's clock, so the page deliberately skips it as a time source and uses the public APIs instead.

---

## 7. Deploy to GitHub Pages

1. Create a new repository on GitHub (for example `y2k38-countdown`).
2. Upload the **contents** of this folder so that `index.html` sits at the repository root:

   ```bash
   cd y2k38-countdown
   git init
   git add .
   git commit -m "Initial commit: Y2K38 countdown site"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<repository-name>.git
   git push -u origin main
   ```

3. In the repository go to **Settings -> Pages**.
4. Under **Build and deployment**, set **Source** to **Deploy from a branch**, choose branch **main** and folder **/ (root)**, then **Save**.
5. After a minute the site is live at `https://<your-username>.github.io/<repository-name>/`.

All asset paths are relative, so the site works both at a project URL (`/<repository-name>/`) and on a custom domain. GitHub Pages sends a `Date` header with every response, which the page uses as its primary verified time source.

**Optional, once you know the final URL:** add `<link rel="canonical">`, `og:url`, an `og:image` and a 180x180 PNG `apple-touch-icon` to `index.html` (they need absolute URLs).

---

### Troubleshooting

- **Digits stay as `--` and the clock says "syncing…":** the JavaScript files did not load. After four seconds the page shows a red notice saying so. Open `/scripts/main.js` in your browser (for example `http://localhost:8080/scripts/main.js`); it should show source code. If it shows an error page, your server is not serving the `scripts` folder or is sending the files with the wrong content type. Use a standard static server such as `python3 -m http.server`.
- **Clock says "your device clock (unverified)":** no time server could be reached. This is normal offline and when serving from `localhost`, which is deliberately not used as a time source.

---

## 8. URL options and self-test

| Add to the URL | Effect |
| --- | --- |
| `?now=2038-01-19T03:14:00Z` | Starts the clock at that moment, with no network, so you can watch the overflow happen. |
| `#selftest` | Runs built-in checks of the date maths. Open the browser console; no assertion output means every check passed. |

Example: `index.html?now=2038-01-19T03:13:50Z`

---

## 9. Privacy

The site has no analytics, cookies or trackers. To verify the time it first contacts **its own server**. Only if that fails does it contact **timeapi.io**, **worldtimeapi.org** and **time.now**, which can see your IP address like any website you visit. Requests are sent without a referrer. A Content Security Policy in `index.html` limits the page to its own files and those three hosts.

---

## 10. Licence

Released under the MIT Licence; see [`LICENSE`](LICENSE). Replace the copyright holder in that file with your own name before publishing.
