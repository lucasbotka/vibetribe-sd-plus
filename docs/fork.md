# About this fork

A fork of [h-mergel/vibetribe](https://github.com/h-mergel/vibetribe) by Heinrich Mergel (version 2.0), made for a **Stream Deck +** and Claude Code in **WSL2 behind NAT**.

The author of the original is welcome to take over any of these changes (same MIT license).

<p align="center">
  <img src="readme/stream-deck-plus.png" alt="The Stream Deck + profile, drawn with invented sessions: Back, Inbox and six session keys above a touch strip with limits, extra usage and status, and four dials" width="600">
</p>

## What is different

| Change | Details |
|---|---|
| **WSL behind NAT works:** hooks send their events through Windows' `curl.exe`, so sessions in WSL show `Done` | [ADR 0024](adr/0024-wsl-posts-through-windows-curl.md) |
| **Running time:** a working session shows how long it has been running | [ADR 0023](adr/0023-running-time-from-the-turn-start.md) |
| **Stream Deck +:** its own profile with limits, extra usage and status on the touch strip; by [IamYip](https://github.com/IamYip/vibetribe_streamdeckplus), carried over to 2.0 | [ADR 0025](adr/0025-stream-deck-plus-as-a-second-device.md), [guide](guide.md#stream-deck-) |

Not done yet: dial 1 is empty and turning a dial does nothing.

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
