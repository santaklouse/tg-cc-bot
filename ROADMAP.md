# Roadmap

## Phase 0 — Cleanup & Foundations (complete)

### 0.1 Remove legacy
- [x] **Delete `src/nassh-relay.js` completely**
- [x] Remove any mentions of nassh-relay from `Procfile`, `package.json`, and README
- [x] Remove unused dependencies that only existed for the relay

### 0.2 Modernize the outdated stack
- [x] Target Node.js 20 LTS / 22
- [x] Remove Babel 6 if possible (prefer native ESM or modern tooling)
- [x] Replace `node-telegram-bot-api` with a dependency-free native Telegram Bot API client
- [x] Fully remove old `ipfs@0.62` and deprecated libp2p modules
- [x] Decide: external IPFS daemon + HTTP API (temporarily disable the embedded IPFS node)

### 0.3 Security & basic hygiene
- [x] Add `ALLOWED_USER_IDS` whitelist
- [x] Remove global echo of all messages
- [x] Implement graceful shutdown
- [x] Add proper logging

### 0.4 Integrate go-p2p-netcat
- [x] Call the external `p2p-nc` / `pnc` binary
- [ ] Add bot commands to manage tunnels:
  - [x] start listener
  - [x] connect to a PeerId
  - [x] show active sessions
  - [x] stop sessions
- [x] Document how the bot interacts with `go-p2p-netcat`

## Phase 1 — Minimum viable product

- [ ] Stable `/ipfs *` commands on the new stack
- [x] Basic `/p2p *` commands for go-p2p-netcat
- [x] Working user whitelist
- [x] README matches reality
- [ ] Docker support (optional but desirable)

## Phase 2 — Usability

- [ ] Persistent reminders
- [x] Richer status for P2P sessions
- [x] Telegram interactive PTY console through `/p2p shell`
- [x] Strip terminal control sequences from interactive PTY output
- [ ] Ability to pass files / CIDs through the bot
- [ ] Single clear configuration approach

## Phase 3 — Production-ready (optional)

- [ ] CI
- [ ] Health checks
- [ ] Rate limiting
- [ ] Metrics

## Explicitly out of scope for now

- Do not try to “fix” the old nassh-relay
- Do not preserve compatibility with the old IPFS API at all costs
- No web UI