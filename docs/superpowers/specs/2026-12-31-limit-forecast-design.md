# VibeTribe: limit forecast on the limits dial (design)

- **Status:** 2026-12-31, revision 2 (after review: readings with pauses, the first day of a week, the login warning, repeats of a reading). Revision 1 was approved by the fork's owner on an interactive preview.
- **Builds on:** [Stream Deck + design](2026-12-17-stream-deck-plus-design.md) §4 to §6, [design spec v1](2026-10-10-vibetribe-design.md) §5 (image budget) and §7 (limits); ADR 0003, 0025, 0027, 0028.
- **Marks:** **[Owner]** decided by the owner. **[Builder]** left to the builder within the stated rule.

## 1. Why

The limits strip says how much of a window is used and whether that is ahead of an even pace. It does not say what happens at the current speed: whether the limit runs out before it resets, and when. **[Owner]**

## 2. Goals and non-goals

**Goals**

1. A forecast view per window (5-hour and weekly): the current speed, and either the time the limit runs out or that it lasts until the reset.
2. Turning the limits dial pages through three views: limits (as before), 5-hour forecast, weekly forecast.
3. The Limits action can sit on several dials; each one keeps its own view, also over restarts. So limits and a forecast can show side by side. **[Owner]**

**Non-goals**

- A forecast on keys (Stream Deck MK.2). The 5h and Week keys stay as they are.
- A separate forecast action, page dots, or a settings page for the view. Turning the dial is the setting. **[Owner]**
- Turning any other dial. Dial 1 stays empty; extra usage stays on dial 3.
- Reading token counts or transcripts. The forecast uses only the percentages the hub already receives.

## 3. What the user sees

| View | Strip (200 × 100) |
|---|---|
| 1 Limits | unchanged |
| 2 5h forecast | label `5h`; right of it the statement; below, a graph of the window |
| 3 Weekly forecast | the same for `Week` |

**Statement**

| Text | When | Colour |
|---|---|---|
| `Out 16:05` | at the current speed the limit is used up before the reset; the clock time it happens | amber |
| `Thu 14:00` | the same for the week: weekday and clock time, without the word, which does not fit next to `Week` | amber |
| `Lasts` | the limit lasts until the reset | ink |
| `Used up` | the limit is at 100 % | amber |
| none | no forecast yet (§4) | |

A note of the limits view (`Sign in`, `As of 14:32`, `No window`, `No data`, `New window`) takes the statement's place, styled as there; the graph is then dimmed or empty. The login warning (`Login 2d`) hides nothing: it takes the place of the speed text, in amber, and the forecast stays.

**Graph**

- Full width of the segment, the window from its start (left edge) to its reset (right edge), 0 % at the bottom, 100 % at the top.
- The use so far as a line in the level colour of the limit (neutral, amber from 60 %, red from 85 %) over a faint area, ending in a dot at the last reading. The dot stays inside the strip's safe area.
- From the dot a dashed line to where the forecast ends: the point where 100 % is reached, or the projected use at the reset.
- From the point where the limit runs out to the reset, an amber band: the time without the limit.
- The speed as a 12 px side text in a corner of the graph the curve leaves free: `24 %/h` for the 5-hour window, `19 %/day` for the week; `<1 %/h` below half a percent.

**Dial**

| Gesture | Effect |
|---|---|
| Turn | one view forward or back per event, whatever the number of ticks; wraps around |
| Push, tap, hold | as before on every view: reload both limits, or sign in |

The view of a dial is kept in that dial's action settings. A dial without a saved view shows view 1.

## 4. How the forecast is computed

- **Readings:** every reading the limits store accepts (usage endpoint about every 5 minutes, statuslines of terminal sessions in between). The percentages are whole numbers.
- **Restore:** a saved trail is checked against the current time: points from the future are dropped, and so is a trail whose reset time lies further ahead than its window is long.
- **Trail:** per window, each percentage (a new point when the rounded percentage changes) with the time it was first and last read. Between the last reading of one percentage and the first of the next the use is taken to rise evenly, so a rise found after a pause in readings is spread over the pause. A reading for a later reset time starts a new trail, one for an earlier reset time is ignored; a window without a reset time has none.
- **As of:** the forecast is computed at the time of the last reading, not at the current time, so it changes only when a reading arrives.
- **Speed:** the rise over the last 30 minutes (5-hour window) or 24 hours (week) before the last reading. While the trail is younger than that, the average since the window began (`resetsAt` minus the window length). Never negative.
- **No forecast:** no reset time, or the window began less than 15 minutes (5-hour window) or 24 hours (week) before the last reading: an average over part of a first working day is no daily speed.
- **Out:** `last reading + (100 − used) / speed`, if that is before the reset. Otherwise the limit lasts and the projected use at the reset is `used + speed × time left`, capped at 100.
- **Stale:** a window whose last reading is older than 15 minutes shows `As of …` instead of a statement, as the limits view does.

The trail survives restarts in `usage-trail.json` in the hub's data folder (times and percentages only). A trail whose window has ended is dropped on load.

## 5. Architecture

- **`core`:** the trail and the forecast are pure domain next to `LimitsStore`: no clock, no I/O. `LimitsStore` feeds the trail where it accepts a reading.
- **`hub`:** `HubState.limits.forecast` carries the forecast of both windows. The trail file is kept with `keepFile`, like the other kept files, and restored before the first reading.
- **`render`:** one new strip tile (`forecast`), drawn from a model that `fromCore` builds; no knowledge of dials.
- **`plugin-code`:** the view per dial is deck state, initialised from the action settings and written back through the surface when the dial turns. `stripFor` picks the tile by view. The SDK adapter passes dial rotation on.
- **Manifest:** the Limits action names the rotation in its `TriggerDescription`.

## 6. Image budget

A forecast image depends only on readings and notes, never on the current time alone. A repeat of an unchanged reading moves the time of the last reading, so positions along the window are rounded to half a percent of its length and projected percentages to whole numbers: the image is redrawn only when something visible changes. The time in an `Out` statement and the speed text still move with repeats, while the span moves over older rises (measured with one repeat a second: 2 images a minute at a steady speed, up to 11 over a steep rise). A turn is a state frame.

## 7. Errors

- Settings without a valid view (missing, not 0 to 2, not an integer) mean view 1.
- A failed write of the settings is logged; the dial shows the new view until it next appears (a page switch or a restart), then the saved one.
- An unreadable trail file is ignored and logged once, as with the other kept files.

## 8. Tests

- `core`: speed from the span and from the window average, the start of each window (15 minutes, 24 hours), a rise found after a pause in readings, out before and after the reset, 100 %, a falling percentage, fractions of a percent, readings out of order, a later and an earlier reset time, a window without a reset time, restore of an ended window.
- `hub`: the forecast in the state after endpoint and statusline readings; the trail file is written on a change and restored before the first reading; unreadable content.
- `render`: file snapshots of the forecast tile (out, lasts, used up, no forecast, each note, both windows, the widest texts); `pnpm tiles:measure` covers them. Repeats of one reading give the same image.
- `plugin-code`: unchanged readings repeated every second send no image to a forecast dial that shows `Lasts` and only a few a minute to one that shows an `Out` time; a turn changes only the turned dial; wrap-around in both directions; several ticks are one step; the saved view on appear; invalid settings; the settings write; press on a forecast view; a turn of another role does nothing.

## 9. Left to the builder

- Names and cuts of new files and functions within §5.
- The exact geometry of the graph within §3 and the strip contract (Stream Deck + design §6).
- The rule that picks the corner for the speed text.
