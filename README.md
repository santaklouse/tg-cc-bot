# tg-cc-bot

Telegram bot for controlling P2P tunnels through [go-p2p-netcat](https://github.com/santaklouse/go-p2p-netcat).

> **Status:** Phase 0 is complete; Phase 1 is in progress. The old IPFS/libp2p stack and `nassh-relay` have been removed.

## Goal

The bot controls the external `p2p-nc`/`pnc` process and does not implement P2P networking itself.

## Current state

- Node.js 20+ and native ESM
- Telegram user whitelist
- External `p2p-nc` process sessions
- HTTP `/health` endpoint
- Graceful shutdown
- Structured JSON logging
- The legacy IPFS API is temporarily disabled
- Interactive PTY output is stripped of terminal control sequences before being sent to Telegram

## Target state

- Stable external-IPFS or modern-IPFS integration
- Expanded [go-p2p-netcat](https://github.com/santaklouse/go-p2p-netcat) command management

## Quick start

```bash
git clone https://github.com/santaklouse/tg-cc-bot.git
cd tg-cc-bot
cp .env_example .env
# Set TELEGRAM_TOKEN and ALLOWED_USER_IDS
npm install
npm start
```

Node.js 20 or newer is required.

Set `PNC_BIN` to `p2p-nc` or `pnc`. The binary must be installed and available in `PATH`.

## Docker

The Docker image includes Node.js and pinned `p2p-nc v0.7.0` for Linux amd64/arm64.

```bash
cp .env_example .env
# Set TELEGRAM_TOKEN and ALLOWED_USER_IDS
docker compose up --build -d
curl -fsS http://localhost:3000/health
```

The `tg-cc-bot-p2p` named volume persists `/config`, including the `p2p-nc` identity. Docker Compose forwards the HTTP health port and sets `PNC_BIN=/usr/local/bin/p2p-nc`.

When polling is enabled (`DEV_MODE=1`), a temporary network failure connecting to Telegram is retried automatically with a backoff of 2 seconds up to 1 minute. Such interruptions are logged as warnings with the underlying network cause; a `Telegram polling recovered` log confirms reconnection. If the warning repeats continuously, check that the runtime can reach `api.telegram.org` and inspect the logged cause code.

## Telegram commands

```text
/help
/p2p status
/p2p id
/p2p list
/p2p output <session-id>
/p2p listen <logical-port> [p2p-nc options]
/p2p connect <PeerId|/multiaddr> <logical-port> [p2p-nc options]
/p2p shell <PeerId|/multiaddr> <logical-port> [p2p-nc options]
/p2p token <logical-port> [p2p-nc options]
/p2p use <session-id>
/p2p send <text>
/p2p ctrl-c
/p2p detach
/p2p stop <session-id>
/pnc start <arguments>
```

Examples:

```text
/p2p listen 8080
/p2p connect 12D3KooW... 8080
/p2p shell 12D3KooW... 2222
/p2p id
/p2p token 8080
/pnc start --help
```

`/pnc` is an alias for `/p2p`; `/pnc start <arguments>` remains available for direct argument forwarding. `/p2p shell` starts `p2p-nc -i --json <target> <logical-port>` inside a local pseudo-terminal (provided by `node-pty`, not a pipe) and connects ordinary Telegram text messages to the remote PTY stdin. PTY control sequences (colors, terminal titles, and shell-integration metadata) are removed before output is sent to Telegram. `/p2p connect ... -i` also allocates a PTY. On macOS, the bot restores the executable bit on `node-pty`'s `spawn-helper` before starting an interactive session. Use `/p2p send <text>` for explicit input, `/p2p ctrl-c` to send Ctrl-C, `/p2p detach` to stop forwarding chat text, and `/p2p stop <session-id>` to end the process. `/p2p use <session-id>` can select an earlier interactive session.
