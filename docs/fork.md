# About this fork

A fork of [h-mergel/vibetribe](https://github.com/h-mergel/vibetribe) by Heinrich Mergel (version 2.0), made for a **Stream Deck +** and Claude Code in **WSL2 behind NAT**.

The author of the original is welcome to take over any of these changes (same MIT license).

<p align="center">
  <img src="readme/dials.gif" alt="Animated Stream Deck + with invented sessions: turning dial 1 goes through the sessions on the touch strip and a push opens one, turning dial 2 shows the forecast for the 5-hour and the weekly limit" width="760">
</p>

## What is different

| Change | Details |
|---|---|
| **WSL behind NAT works:** hooks send their events through Windows' `curl.exe`, so sessions in WSL show `Done` | [ADR 0024](adr/0024-wsl-posts-through-windows-curl.md) |
| **Running time:** a working session shows how long it has been running, counting seconds in its first minute | [ADR 0023](adr/0023-running-time-from-the-turn-start.md), [ADR 0026](adr/0026-running-time-ticks-every-second.md) |
| **Stream Deck +:** its own profile with sessions, limits, extra usage and status on the touch strip; by [IamYip](https://github.com/IamYip/vibetribe_streamdeckplus), carried over to 2.0 | [ADR 0025](adr/0025-stream-deck-plus-as-a-second-device.md), [guide](guide.md#stream-deck-) |
| **Limit forecast:** turning the Limits dial shows when the 5-hour or weekly limit runs out at the current speed, or that it lasts | [ADR 0027](adr/0027-limits-dial-pages-through-views.md), [ADR 0028](adr/0028-limit-forecast-from-the-trail-of-readings.md), [guide](guide.md#stream-deck-) |
| **Sessions dial:** turning dial 1 goes through all sessions, the most urgent first; a push opens the one shown. Design by [IamYip](https://github.com/IamYip/vibetribe_streamdeckplus), built here | [ADR 0029](adr/0029-sessions-dial-returns-to-the-most-urgent.md), [guide](guide.md#stream-deck-) |

## Versions

The fourth number counts the builds of this fork on top of the original's 2.0.0.

| Version | Date | What changed |
|---|---|---|
| 2.0.0.7 | 2026-12-31 | The Sessions dial goes through all sessions and opens the one shown; a profile installed before needs it placed on dial 1 by hand |
| 2.0.0.6 | 2026-12-31 | Turning the Limits dial shows a forecast for the 5-hour and the weekly limit; each dial keeps its view |
| 2.0.0.5 | 2026-12-31 | The running time ticks every second in its first minute, like the waiting time |
| 2.0.0.4 | 2026-12-30 | The running time survives a restart and keeps moving while other keys breathe; hooks no longer wait for a hub that is not running |
| 2.0.0.3 | 2026-12-30 | Hooks in WSL send their events through Windows' `curl.exe` |
| 2.0.0.2 | 2026-12-30 | A working session shows how long it has been running |
| 2.0.0.1 | 2026-12-30 | Stream Deck + support carried over to VibeTribe 2.0 |

## Install and update

[Build the branch `fork` from source](development.md#install-from-source). Then open the settings of any VibeTribe key and click **Set up** or **Update**, and for WSL **Set up in WSL** or **Update in WSL**.

The fork has the same plugin id as the Marketplace version, so a newer version from there can replace it. To prevent that, turn off automatic updates for VibeTribe in the Stream Deck app.

## Following the original

`main` is an exact copy of the original, `fork` adds the changes above. To take over a new version (`upstream` is the original's repository):

```bash
git fetch upstream
git switch main && git merge --ff-only upstream/main && git push
git switch fork && git merge main
```

Then run `pnpm check`, build, and update this page.
