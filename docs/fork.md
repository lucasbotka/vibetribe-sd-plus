# About this fork

This is a fork of [h-mergel/vibetribe](https://github.com/h-mergel/vibetribe) by Heinrich Mergel, at the state of version 2.0 (commit `82a375d`). It exists because its owner uses VibeTribe on a **Stream Deck +**, with Claude Code running in **WSL2 behind NAT**, and missed three things. Everything else is the original, unchanged.

<p align="center">
  <img src="readme/stream-deck-plus.png" alt="The Stream Deck + profile, drawn with invented sessions: Back, Inbox and six session keys above a touch strip with limits, extra usage and status, and four dials" width="600">
</p>

## What is different

| Change | Why | How | Details |
|---|---|---|---|
| **Sessions in WSL reach the deck with any network mode** | The hub listens on Windows' `127.0.0.1`. WSL shares that address only with mirrored networking; with NAT, the default, every event was lost without a message and sessions never showed `Done` | In WSL the hooks hand each event to Windows' own `curl.exe`. No setting, no extra service | [ADR 0024](adr/0024-wsl-posts-through-windows-curl.md) |
| **Working sessions show how long they have been running** | A working key showed no time, so a stuck session looked like a busy one | The start of the turn comes from the prompt event, or from Claude's session file after a restart and without hooks. While background jobs run, their number stands there, as in the original | [ADR 0023](adr/0023-running-time-from-the-turn-start.md) |
| **Stream Deck +** | Its dials and touch strip were unused, and the live key refused the device | A second ready-made profile; limits, extra usage and status move into the touch strip, so eight keys hold six sessions | [ADR 0025](adr/0025-stream-deck-plus-as-a-second-device.md), [spec](superpowers/specs/2026-12-17-stream-deck-plus-design.md) (German), [guide](guide.md#stream-deck-) |

The Stream Deck + support was written by [IamYip](https://github.com/IamYip/vibetribe_streamdeckplus) for version 1.3; here it is carried over to 2.0. The bundled MK.2 profile and VibeTribe CI are the same as in the original.

## Known gaps

- **Dial 1 is empty and turning a dial does nothing.** The spec plans a session browser there.
- **Not measured:** WSL with mirrored networking. The path through `curl.exe` does not use WSL's network, so it should not matter. The dials were checked on a Stream Deck +; the MK.2 and macOS are covered by tests only.
- **opencode:** after a restart of the plugin, its running turns count from the restart.
- WSL must be allowed to start Windows programs (its default). Otherwise the hooks post directly, as in the original.

## Install and update

There is no package: [build it from source](development.md#install-from-source). Then click **Update** and, for WSL, **Update in WSL** in the settings of any VibeTribe key; only the latter tells the hooks in WSL where `curl.exe` is.

- **Same plugin id as the Marketplace version** (`dev.h2k.vibetribe`), so your keys and settings stay, but the two can't be installed side by side, and a newer version from the Marketplace replaces this one.
- **Version numbers:** `2.0.0.N` means the original's 2.0.0 plus build N of this fork.

## How the fork follows the original

| Branch | Content |
|---|---|
| `main` | an exact copy of the original's `main`; nothing is committed here |
| `fork` | what runs on the owner's deck: the original plus the changes above |
| `plus-1.3.3`, `plus-2.0`, `working-time`, `wsl-via-windows` | the steps on the way, kept for reference |

`upstream` is the original's repository (`git remote add upstream https://github.com/h-mergel/vibetribe.git`). When it moves on: update `main`, merge it into `fork`, run `pnpm check`, build, and update this page. Merging rather than rebasing keeps published history intact.

```bash
git fetch upstream
git switch main && git merge --ff-only upstream/main && git push
git switch fork && git merge main
```

Every change follows the original's rules ([AGENTS.md](../AGENTS.md)): a test first, an ADR for each decision, and the spec, guide and rules updated with the code.

## For the maintainer of the original

You are welcome to take any of this (same MIT license). If you are interested, it fits best as an issue first and then separate pull requests on your current `main`, in the order of use to others:

1. **WSL through `curl.exe`** – small, independent of the rest, and fixes a silent failure in WSL's default network mode.
2. **Running time** – independent of the dials.
3. **Stream Deck +** – the largest part, and IamYip's work, so it should be agreed with them and keep their name.

Not meant for you: this page, the note in the README, the version numbers and the commit history. The ADR numbers 0023–0025 are free to change.

One thing in the original itself: the **5h** key is redrawn about every second, as a state change, although nothing visible happens (121 images in 2 minutes without any event). The pace marker is drawn to a hundredth of a pixel, and `pacePct` is part of `contentSignature` (`packages/plugin-code/src/deck/frame.ts`). This fork avoids it on the touch strip and leaves your key as it is.
