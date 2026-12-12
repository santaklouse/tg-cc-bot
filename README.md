# tg-cc-bot

Telegram bot for controlling P2P tunnels through [go-p2p-netcat](https://github.com/santaklouse/go-p2p-netcat).

> **Status:** Phase 0 modernization. The old IPFS/libp2p stack and `nassh-relay` are being removed.

## Goal

The bot controls the external `p2p-nc`/`pnc` process and does not implement P2P networking itself.

## Current state (legacy)

- Node.js 20+ and native ESM
- Telegram user whitelist
- External `p2p-nc` process sessions
- HTTP `/health` endpoint
- Graceful shutdown
- Structured JSON logging
- The legacy IPFS API is temporarily disabled

## Target state

- Stable external-IPFS or modern-IPFS integration
- Full [go-p2p-netcat](https://github.com/santaklouse/go-p2p-netcat) command management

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

## Telegram commands

```text
/help
/pnc status
/pnc list
/pnc start <arguments>
/pnc connect <arguments>
/pnc listen <arguments>
/pnc stop <session-id>
```

The arguments after `start`, `connect`, or `listen` are passed directly to the configured `p2p-nc`/`pnc` binary. Session IDs are created by the bot and used only for stopping sessions.