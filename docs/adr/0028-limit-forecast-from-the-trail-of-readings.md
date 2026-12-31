# 0028: The limit forecast comes from the trail of readings

- Status: accepted (2026-12-31)

## Context
- The limits show the use and an even pace. Whether the limit runs out before its reset at the current speed is not shown.
- The hub receives whole percentages: from the usage endpoint about every 5 minutes (0003) and from statuslines of terminal sessions.
- Token counts exist only in transcripts, which the plugin never reads.

## Decision
- `core` keeps, per window, each percentage with the time it was first and last read; between two percentages the use is taken to rise evenly. The speed is the rise over the last 30 minutes (5-hour window) or 24 hours (week) before the last reading; while the trail is younger, the average since the window began.
- The forecast is computed as of the last reading, so it only changes when a reading arrives.
- No forecast in the first 15 minutes of a 5-hour window and in the first day of a week: one percent after two minutes is not a speed, and part of a first working day is not a daily one.
- The trail survives restarts in `usage-trail.json` in the hub's data folder.

## Alternatives
- **Average since the window began only:** needs no trail, but a burst in the first hour keeps warning for the rest of the window. Rejected as the only source; kept as the fallback.
- **Tokens per minute from transcripts:** finer, but reads conversation files. Rejected.
- **Only the readings at which the percentage changed:** smaller, but a rise found after a pause in readings (the PC asleep while the account is used elsewhere) would count as if it happened within the span, a false alarm. Rejected.
- **A setting for the span:** nothing to tune yet. Left out.

## Consequences
- With whole percentages a new percent raises the 5-hour speed by 2 % per hour and the weekly one by 1 % per day; between readings the speed falls evenly.
- After a pause the forecast returns to "lasts" within the span.
- One more kept file; it holds times and percentages only.
