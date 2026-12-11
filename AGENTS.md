# AGENTS.md

You are continuing development of the **tg-cc-bot** repository.

Author: Alex Nevpryaga (@santaklouse)  
Related project: https://github.com/santaklouse/go-p2p-netcat

## Current top priority

1. **Completely remove `nassh-relay.js` and everything related to it**
2. **Update / remove the entire outdated stack** (Babel 6, ipfs@0.62, old libp2p-*, Node 14)
3. **Integrate [go-p2p-netcat](https://github.com/santaklouse/go-p2p-netcat)** as the replacement for the old relay

Everything else is secondary.

## Hard rules

- Always read `ROADMAP.md` and this file first.
- Do **not** spend time fixing `nassh-relay.js`. It must be **deleted**.
- Do not keep deprecated dependencies “just in case”.
- Do not add new features until Phase 0 is done.
- Prefer small, atomic changes.
- Update the README when behavior changes.
- Write clear commit messages.

## Definition of done for Phase 0

- `src/nassh-relay.js` no longer exists
- No `relay:` entry in `Procfile`
- Project builds and at least starts on modern Node (20+)
- User whitelist is implemented
- Global message echo is removed
- Clear plan (or first working steps) for integrating `p2p-nc` / `pnc` from go-p2p-netcat

## Integrating go-p2p-netcat

`go-p2p-netcat` is a full P2P netcat (PeerId + logical port) with:

- TCP/UDP forwarding
- PTY sessions
- SOCKS
- pairing tokens
- Circuit Relay, WebRTC, QUIC, etc.

The bot should **control** this tool (start processes, check status, stop them),  
**not** re-implement P2P networking.

Preferred approach:
- invoke the installed `p2p-nc` / `pnc` binary
- later, optionally use a library API if one becomes convenient

Do **not** copy go-p2p-netcat source code into this repository.

## Required work order

1. Delete nassh-relay and all traces of it
2. Clean up `package.json` / dependencies (remove dead ones)
3. Add whitelist + remove message echo
4. Decide the fate of the IPFS part (Helia / external daemon / temporarily disable)
5. Start adding commands for go-p2p-netcat

## Code style

- Prefer simple and readable code
- Do not pull in heavy frameworks without a clear need
- Prefer ESM when it does not break everything
- Comments only where they actually help

## Do not

- Leave `nassh-relay.js` “for later”
- Try to keep the old IPFS API alive at any cost
- Add a web UI
- Make huge changes in one session without intermediate working states
- Commit secrets or `.env` files

## After Phase 0

Update this file and `ROADMAP.md`, mark completed items, and only then move to Phase 1.