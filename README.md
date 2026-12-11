# tg-cc-bot

Telegram bot for controlling an IPFS node and P2P tunnels.

> **Status:** legacy → modernization in progress  
> Originally created in 2018. Currently being modernized: removing the outdated stack and `nassh-relay`, integrating [go-p2p-netcat](https://github.com/santaklouse/go-p2p-netcat).

## Goal

Turn this old experimental bot into a practical tool that can:

1. Control an IPFS node via Telegram
2. Manage / launch P2P tunnels through `go-p2p-netcat` (`p2p-nc` / `pnc`)
3. Enforce basic security (user whitelist)
4. Run on a modern, maintainable stack

## Current state (legacy)

- Telegram bot based on `node-telegram-bot-api`
- Commands: `/ipfs status|id|peers|start|stop`
- Primitive in-memory reminders
- Very old IPFS + libp2p stack (2018–2020 era)
- `nassh-relay.js` — **to be removed**

## Target state

- Modern IPFS (Helia or current stack)
- Integration with [go-p2p-netcat](https://github.com/santaklouse/go-p2p-netcat)
- User whitelist
- Clean structure and documentation

## Quick start (current legacy version)

```bash
git clone https://github.com/santaklouse/tg-cc-bot.git
cd tg-cc-bot
cp .env_example .env
# Fill in TELEGRAM_TOKEN
npm install
npm run dev