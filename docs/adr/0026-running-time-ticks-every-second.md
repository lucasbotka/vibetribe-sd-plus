# 0026: The running time ticks every second in its first minute

- Status: accepted (2026-12-30); supersedes 0023 in part (the 10 s steps)

## Context
A waiting key counts its first minute in seconds. The running time of a working key (0023) moved in 10 s steps there, so two clocks on one deck behaved differently and the running time looked late. 0023 rejected a tick every second because of the budget of 10 images per second.

## Decision
The running time is a clock like the wait clock: in its first minute it ticks every second, then it shows minutes. One function computes both.

The budget guard answers 0023's objection. A working key whose running time is under one minute and drawn counts as a second clock, and still as a working key: its dot steps and its seconds are not aligned. Over the budget the dots stop first, then all second clocks, running times included, move in 2 s steps. A running time whose place the background jobs take (`comfortable`) costs nothing and is not counted.

## Alternatives
- Keep the 10 s steps: cheap, but unlike the wait clock.
- Tick every second without the budget guard: 0023's rejected alternative; fresh turns would take images from breathing keys.

## Consequences
- Up to one more image per second for every working key in the first minute of its turn.
- Over the budget these keys step by 2 s, and when breathing keys leave only one clock image per second, the clocks share it: measured with two breathing keys, four fresh turns and the inbox clock, each running time moves every 4 to 6 s.
- The working dots stand still sooner, on every working key: a fresh turn beside two breathing keys is enough, or four beside one, or seven without any. It ends with the turn's first minute or the breathing.
- The rest of 0023 stands: where the start comes from, the priority of a clock frame, the job count in the clock's place.
