# 0024: Hooks in WSL post through Windows' curl.exe

- Status: accepted (2026-12-30); extends 0007 and 0018

## Context
- The hub listens on Windows' `127.0.0.1` only. WSL shares that address only with `networkingMode=mirrored`; with NAT, WSL's default, every event from WSL was lost without a message, and sessions never showed `Done`.
- A Windows program started from WSL runs on Windows, whatever WSL's network is. Measured on WSL 2.6.3 with NAT: a hook takes 44–49 ms through `curl.exe` (41 ms for a direct post that arrives), and it also works in a network namespace without any network. Mirrored networking itself was not measured.

## Decision
- Setup in WSL records Windows' `curl.exe` in `~/.vibetribe/config.json` (`windowsCurl`). Hooks, statusline and the opencode plugin in WSL post through it.
- The request goes to `curl.exe` on stdin, so the token is not in the process list. It starts in its own folder (the session's may be deleted) and without a `WSL_INTEROP` whose terminal is gone.
- Only when `curl.exe` does not run (interop switched off or broken) the reporter posts directly. After an answer or a timeout it does not try again: the event may have arrived.
- `curl.exe` gets 300 ms to connect. Windows takes 2 s to refuse a closed port, and `curl.exe` before 8.22 waits for that: with Stream Deck closed, every statusline refresh would take a second.
- An explicit `hubUrl` is always posted to directly.

## Alternatives
- **Direct first, `curl.exe` when refused:** 20 ms slower with NAT, and another program on the same port inside WSL would swallow the events. Rejected.
- **Requiring mirrored networking:** a setting for all of WSL, needs a restart of WSL and reserves ports on Windows (0007). Rejected.
- **A relay service in WSL:** works, but is one more process to install and watch. Rejected.
- **Hub on WSL's virtual network adapter:** opens a port beyond loopback. Rejected.

## Consequences
- The reporter bundle changes: all users see "Update" once, and **Update in WSL** is what records `curl.exe`; without it hooks keep posting directly.
- A post may take up to 1.5 s when Windows does not answer (hook timeout 2 s); the statusline waits for it.
- Events sent within a few milliseconds of each other can arrive in the other order, as with direct posts.
