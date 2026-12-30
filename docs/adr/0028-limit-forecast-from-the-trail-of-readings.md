# 0028: The limit forecast comes from the trail of readings

- Status: accepted (2026-12-31)

## Context
- The limits show the use and an even pace. Whether the limit runs out before its reset at the current speed is not shown.
- The hub receives whole percentages: from the usage endpoint about every 5 minutes (0003) and from statuslines of terminal sessions.
- Token counts exist only in transcripts, which the plugin never reads.

## Decision
- `core` keeps, per window, the readings at which the percentage changed. The speed is the rise over the last 30 minutes (5-hour window) or 24 hours (week) before the last reading; while the trail is younger, the average since the window began.
- The forecast is computed as of the last reading, so it only changes when a reading arrives.
- No forecast in the first 15 minutes of a window that has no older trail: one percent after two minutes is not a speed.
- The trail survives restarts in `usage-trail.json` in the hub's data folder.

## Alternatives
- **Average since the window began only:** needs no trail, but a burst in the first hour keeps warning for the rest of the window. Rejected as the only source; kept as the fallback.
- **Tokens per minute from transcripts:** finer, but reads conversation files. Rejected.
- **A setting for the span:** nothing to tune yet. Left out.

## Consequences
- With whole percentages and a 5-minute poll the 5-hour speed moves in steps of about 2 % per hour, the weekly one in steps of 1 % per day.
- After a pause the forecast returns to "lasts" within the span.
- One more kept file; it holds times and percentages only.
