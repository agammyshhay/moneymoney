// [CUSTOM-TIMEZONE-START]
// Israeli banks report dates in Israel time, and the scrapers parse them in the process's local time zone.
// israeli-bank-scrapers-core pins Israel time itself via moment-timezone, but that only works while it shares a
// single `moment` copy with moment-timezone (a duplicate copy broke it in 6.13.3 for users abroad).
// Pin the whole main process too, so a computer set to another zone produces the same dates and hashes.
// Must be the first import in index.ts.
process.env.TZ = 'Asia/Jerusalem';
// [CUSTOM-TIMEZONE-END]
