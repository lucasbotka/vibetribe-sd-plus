# 0027: The limits dial pages through views; each dial keeps its own

- Status: accepted (2026-12-31)

## Context
- A touch strip segment holds one 200 × 100 image. The limits dial fills it with both windows; a forecast per window (0028) needs room of its own.
- A Stream Deck + has four dials. Sessions, limits, extra usage and status already claim them.
- Turning a dial did nothing so far (0025).

## Decision
- Turning the limits dial steps through its views: limits, 5-hour forecast, weekly forecast. One step per rotation event, wrapping around.
- The view belongs to the placed action, not to the plugin: it is kept in that action's settings. The same action on two dials shows two views, and each survives a restart.
- Push, tap and hold do the same on every view.

## Alternatives
- **A separate forecast action:** costs a dial of its own, and a user with one free dial has to choose between limits and forecast. Rejected.
- **One view for all limits dials, kept by the plugin:** less code, but limits and forecast could never show side by side. Rejected.
- **A choice in the property inspector:** a second place for what the dial already does. Rejected.

## Consequences
- `DialSurface` gets a way to write an action's settings; the SDK adapter passes rotation and the saved settings on.
- The bundled profile is unchanged: its limits dial starts on the limits view.
- Other dials can page the same way later.
