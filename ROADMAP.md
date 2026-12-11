# Roadmap

## Phase 0 — Cleanup & Foundations (current priority)

### 0.1 Remove legacy
- [ ] **Delete `src/nassh-relay.js` completely**
- [ ] Remove any mentions of nassh-relay from `Procfile`, `package.json`, and README
- [ ] Remove unused dependencies that only existed for the relay

### 0.2 Modernize the outdated stack
- [ ] Target Node.js 20 LTS / 22
- [ ] Remove Babel 6 if possible (prefer native ESM or modern tooling)
- [ ] Keep or replace `node-telegram-bot-api` — clean it up either way
- [ ] Fully remove old `ipfs@0.62` and deprecated libp2p modules
- [ ] Decide: Helia + modern libp2p **or** external IPFS daemon + HTTP API

### 0.3 Security & basic hygiene
- [ ] Add `ALLOWED_USER_IDS` whitelist
- [ ] Remove global echo of all messages
- [ ] Implement graceful shutdown
- [ ] Add proper logging

### 0.4 Integrate go-p2p-netcat
- [ ] Call the external `p2p-nc` / `pnc` binary
- [ ] Add bot commands to manage tunnels:
  - start listener
  - connect to a PeerId
  - show active sessions
  - stop sessions
- [ ] Document how the bot interacts with `go-p2p-netcat`

## Phase 1 — Minimum viable product

- [ ] Stable `/ipfs *` commands on the new stack
- [ ] Basic `/p2p *` commands for go-p2p-netcat
- [ ] Working user whitelist
- [ ] README matches reality
- [ ] Docker support (optional but desirable)

## Phase 2 — Usability

- [ ] Persistent reminders
- [ ] Richer status for IPFS and P2P sessions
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