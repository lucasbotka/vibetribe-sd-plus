# 0029: The sessions dial returns to the most urgent session

- Status: accepted (2026-12-31); completes 0025

## Context
- A Stream Deck + has six slot keys. With more sessions, the calm ones without a key can't be seen or opened.
- 0025 planned a session browser on dial 1; dial 1 was empty so far.

## Decision
- Turning steps through all sessions by severity, one per rotation event, and stops at both ends. Pushing opens the shown session, holding marks it as seen, both like a slot key.
- The selection follows the session, not its position. 15 s after the last turn or press it ends, and the strip shows the most urgent session again.
- The selection lives in memory per placed dial and is not saved.
- A press acts on the session of the last accepted image, as on a slot key. For a push that is the one shown when the dial went down: the strip can change by itself during a hold, and a request nobody saw would count as seen.
- The strip does not breathe: motion stays with the keys.

## Alternatives
- **Keeping the selection until the next turn:** the strip would show an old choice while another session waits. Rejected.
- **Wrapping around like the limits dial (0027):** the list has a meaning, most urgent first; its end should be felt. Rejected.
- **Only the sessions without a key:** the list would change with every slot swap. Rejected.

## Consequences
- Every session can be reached from the deck, whatever the number of slots.
- The bundled Stream Deck + profile changes; a profile already installed keeps its empty dial until the user places the action **Sessions** there.
