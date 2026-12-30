# 0023: The running time counts from the start of the turn

- Status: accepted (2026-12-30); extends 0004 and 0021

## Context
A working key shows no time. The session file's `statusUpdatedAt` moves during a turn, so it does not say how long the turn runs. Without hooks (WSL behind NAT) the session file is the only source, and after a restart the hub first sees a turn in its middle.

## Decision
`core` keeps the start of the running turn (`SessionView.workingSince`): the `prompt_submit` event, or the scan or tool call that first shows the turn. An open request does not restart it; the end of the turn clears it. Only a session first seen in the middle of a turn takes the file's `promptedAt`, never later than now and never for remote hosts, whose clock is another one.

The key shows it where a waiting key shows its clock: in 10 s steps in the first minute, then in minutes. A new time is a clock frame, not a state change.

## Alternatives
- `statusUpdatedAt`: restarts within a turn.
- Tick every second: up to one image per second and key, against the budget of 10.

## Consequences
- Without hooks the start is late by up to one scan.
- After a restart, a turn Claude started by itself (background report, loop) counts from the user's last prompt until it ends.
- The clock takes the place of the background job count when both do not fit; the count returns with the end of the turn.
