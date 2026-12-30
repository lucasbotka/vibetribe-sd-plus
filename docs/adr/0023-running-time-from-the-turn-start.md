# 0023: The running time counts from the start of the turn

- Status: accepted (2026-12-30); extends 0004 and 0021; partly superseded by 0026 (the 10 s steps)

## Context
A working key shows no time. The session file's `statusUpdatedAt` moves during a turn, so it does not say how long the turn runs. Without hooks (WSL behind NAT) the session file is the only source, and after a restart the hub first sees a turn in its middle.

## Decision
`core` keeps the start of the running turn (`SessionView.workingSince`): the `prompt_submit` event. Without that event (no hooks, or the hub just started) it is the session file's `promptedAt`: at the first sighting, and whenever the file names a newer prompt; never later than now and never for remote hosts, whose clock is another one. Without either it is the scan or tool call that first shows the turn. An open request does not restart it, also across a restart of the hub; the end of the turn clears it.

The key shows it where a waiting key shows its clock: in 10 s steps in the first minute, then in minutes. A new time is a clock frame, not a state change. While background jobs run, their number takes the place: the word "Working", a clock and the number never fit together, and the number says more.

## Alternatives
- `statusUpdatedAt`: restarts within a turn.
- Tick every second: up to one image per second and key, against the budget of 10.

## Consequences
- Without hooks and without `promptedAt` the start is late by up to one scan.
- opencode does not tell when a turn began: after a restart of the plugin its running turns count from the restart.
- WSL's clock counts as this computer's (against 0004): a drift shows as a slightly wrong time until the next prompt with hooks.
- After a restart, a turn Claude started by itself (background report, loop) counts from the user's last prompt until it ends.
- `compact`: the clock takes the place of the tool name when the title needs two lines.
