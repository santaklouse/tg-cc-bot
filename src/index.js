import 'dotenv/config';
import http from 'node:http';
import bot from './tg-bot.js';
import { log } from './logger.js';
import { isAllowedUser } from './config.js';
import { hasInteractiveFlag, PncManager } from './pnc-manager.js';

const pnc = new PncManager(process.env.PNC_BIN || 'p2p-nc');
const port = Number(process.env.PORT || 3000);
const interactiveByChat = new Map();
const outputTimers = new Map();

function sendOutput(chatId, session, stream, text) {
    const key = `${chatId}:${session.id}`;
    const value = outputTimers.get(key);
    if (value) {
        value.text += text;
        return;
    }

    const pending = { text };
    outputTimers.set(key, pending);
    setTimeout(() => {
        outputTimers.delete(key);
        const output = pending.text.trim();
        if (output) bot?.sendMessage(chatId, `[session ${session.id} ${stream}] ${output}`);
    }, 100);
}

if (bot) {
    bot.onText(/^\/start(?:@\S+)?$/, (msg) => {
        if (!isAllowedUser(msg.from?.id)) return;
        bot.sendMessage(msg.chat.id, 'Bot is ready. Use /help or /p2p status.');
    });

    bot.onText(/^\/help(?:@\S+)?$/, (msg) => {
        if (!isAllowedUser(msg.from?.id)) return;
        bot.sendMessage(msg.chat.id, [
            '/p2p status',
            '/p2p id',
            '/p2p list',
            '/p2p output <session-id>',
            '/p2p listen <logical-port> [p2p-nc options]',
            '/p2p connect <PeerId|/multiaddr> <logical-port> [p2p-nc options]',
            '/p2p shell <PeerId|/multiaddr> <logical-port> [p2p-nc options]',
            '/p2p token <logical-port> [p2p-nc options]',
            '/p2p use <session-id>',
            '/p2p send <text>',
            '/p2p ctrl-c',
            '/p2p detach',
            '/p2p stop <session-id>',
            '/p2p start <p2p-nc arguments>',
            '/pnc commands are also supported.'
        ].join('\n'));
    });

    bot.onText(/^\/(?:pnc|p2p)(?:@\S+)?(?: (.*))?$/, async (msg, match) => {
        if (!isAllowedUser(msg.from?.id)) return;
        const chatId = msg.chat.id;
        const parts = (match[1] || '').trim().split(/\s+/).filter(Boolean);
        const action = parts.shift();

        if (!action || action === 'status') {
            bot.sendMessage(chatId, await pnc.status());
            return;
        }
        if (action === 'list') {
            bot.sendMessage(chatId, pnc.list() || 'No active sessions.');
            return;
        }
        if (action === 'id' || action === 'peerid') {
            bot.sendMessage(chatId, await pnc.peerId());
            return;
        }
        if (action === 'output') {
            bot.sendMessage(chatId, pnc.output(parts[0]));
            return;
        }
        if (action === 'use') {
            const sessionId = parts[0];
            const session = pnc.sessions.get(sessionId);
            if (!session || !session.interactive) {
                bot.sendMessage(chatId, 'Interactive session not found.');
                return;
            }
            if (!pnc.isRunning(sessionId)) {
                bot.sendMessage(chatId, 'Interactive session has exited.');
                return;
            }
            interactiveByChat.set(chatId, sessionId);
            bot.sendMessage(chatId, `Sending plain messages to session ${sessionId}. Use /p2p detach to exit.`);
            return;
        }
        if (action === 'detach') {
            interactiveByChat.delete(chatId);
            bot.sendMessage(chatId, 'Interactive input detached.');
            return;
        }
        if (action === 'send') {
            const sessionId = interactiveByChat.get(chatId);
            if (!sessionId) {
                bot.sendMessage(chatId, 'No interactive session selected. Use /p2p shell or /p2p use.');
                return;
            }
            const text = parts.join(' ');
            if (!text) {
                bot.sendMessage(chatId, 'Usage: /p2p send <text>');
                return;
            }
            const result = pnc.write(sessionId, text);
            if (result) bot.sendMessage(chatId, result);
            return;
        }
        if (action === 'ctrl-c') {
            const sessionId = interactiveByChat.get(chatId);
            if (!sessionId) {
                bot.sendMessage(chatId, 'No interactive session selected.');
                return;
            }
            bot.sendMessage(chatId, pnc.signal(sessionId, 'SIGINT'));
            return;
        }
        if (action === 'stop') {
            const sessionId = parts[0];
            if (interactiveByChat.get(chatId) === sessionId) interactiveByChat.delete(chatId);
            bot.sendMessage(chatId, pnc.stop(sessionId));
            return;
        }
        if (action === 'listen') {
            if (!parts.length) {
                bot.sendMessage(chatId, 'Usage: /p2p listen <logical-port> [p2p-nc options]');
                return;
            }
            const portNumber = Number(parts[0]);
            if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
                bot.sendMessage(chatId, 'Logical port must be an integer between 1 and 65535.');
                return;
            }
            const session = pnc.start(['-l', '-k', '--json', String(portNumber), ...parts.slice(1)], {
                chatId,
                onOutput: (item, stream, text) => sendOutput(chatId, item, stream, text),
                onExit: (item, code, signal) => {
                    if (interactiveByChat.get(chatId) === item.id) interactiveByChat.delete(chatId);
                    bot.sendMessage(chatId, `[session ${item.id}] exited${code !== null ? ` with code ${code}` : ''}${signal ? ` (${signal})` : ''}.`);
                }
            });
            bot.sendMessage(chatId, session ? `Started p2p-nc session ${session.id} (PID ${session.pid ?? 'unknown'}).` : 'Failed to start p2p-nc.');
            return;
        }
        if (action === 'connect' || action === 'shell') {
            if (parts.length < 2) {
                bot.sendMessage(chatId, `Usage: /p2p ${action} <PeerId|/multiaddr> <logical-port> [p2p-nc options]`);
                return;
            }
            const portNumber = Number(parts[1]);
            if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
                bot.sendMessage(chatId, 'Logical port must be an integer between 1 and 65535.');
                return;
            }
            const options = parts.slice(2);
            const interactive = action === 'shell' || hasInteractiveFlag(options);
            const args = [
                ...(action === 'shell' && !hasInteractiveFlag(options) ? ['-i'] : []),
                '--json',
                parts[0],
                String(portNumber),
                ...options
            ];
            const session = pnc.start(args, {
                interactive,
                chatId,
                onOutput: (item, stream, text) => sendOutput(chatId, item, stream, text),
                onExit: (item, code, signal) => {
                    if (interactiveByChat.get(chatId) === item.id) interactiveByChat.delete(chatId);
                    bot.sendMessage(chatId, `[session ${item.id}] exited${code !== null ? ` with code ${code}` : ''}${signal ? ` (${signal})` : ''}.`);
                }
            });
            if (!session) {
                bot.sendMessage(chatId, `Failed to start p2p-nc: ${pnc.lastStartError || 'unknown error'}`);
                return;
            }
            if (interactive) {
                interactiveByChat.set(chatId, session.id);
                bot.sendMessage(chatId, `Interactive session ${session.id} started (PID ${session.pid ?? 'unknown'}). Plain messages now become console input.`);
            } else {
                bot.sendMessage(chatId, `Started p2p-nc session ${session.id} (PID ${session.pid ?? 'unknown'}).`);
            }
            return;
        }
        if (action === 'token') {
            if (!parts.length) {
                bot.sendMessage(chatId, 'Usage: /p2p token <logical-port> [p2p-nc options]');
                return;
            }
            const portNumber = Number(parts[0]);
            if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
                bot.sendMessage(chatId, 'Logical port must be an integer between 1 and 65535.');
                return;
            }
            const result = await pnc.run(['token', String(portNumber), ...parts.slice(1)]);
            if (result.error) bot.sendMessage(chatId, `p2p-nc unavailable: ${result.error}`);
            else if (result.code !== 0) bot.sendMessage(chatId, result.stderr.trim() || `Exit code: ${result.code}`);
            else bot.sendMessage(chatId, `Pairing token:\n${result.stdout.trim()}`);
            return;
        }
        if (action === 'start') {
            if (!parts.length) {
                bot.sendMessage(chatId, 'Usage: /p2p start <p2p-nc arguments>');
                return;
            }
            const session = pnc.start(parts, {
                chatId,
                onOutput: (item, stream, text) => sendOutput(chatId, item, stream, text),
                onExit: (item, code, signal) => {
                    bot.sendMessage(chatId, `[session ${item.id}] exited${code !== null ? ` with code ${code}` : ''}${signal ? ` (${signal})` : ''}.`);
                }
            });
            bot.sendMessage(chatId, session ? `Started p2p-nc session ${session.id} (PID ${session.pid ?? 'unknown'}).` : 'Failed to start p2p-nc.');
            return;
        }
        bot.sendMessage(chatId, 'Unknown /p2p command. Use /help.');
    });

    bot.on('message', (msg) => {
        if (!isAllowedUser(msg.from?.id)) {
            log.warn('Ignored message from unauthorized Telegram user', { userId: msg.from?.id });
            return;
        }
        if (typeof msg.text !== 'string' || msg.text.startsWith('/')) return;
        const sessionId = interactiveByChat.get(msg.chat.id);
        if (!sessionId) return;
        const result = pnc.write(sessionId, msg.text);
        if (result) bot.sendMessage(msg.chat.id, result);
    });

    bot.on('polling_error', (error) => log.error('Telegram polling error', { message: error.message }));
    bot.on('webhook_error', (error) => log.error('Telegram webhook error', { message: error.message }));
}

const server = http.createServer((request, response) => {
    if (request.method === 'POST' && bot && request.url === `/bot${process.env.TELEGRAM_TOKEN}`) {
        let body = '';
        request.on('data', (chunk) => { body += chunk; });
        request.on('end', () => {
            try {
                bot.handleUpdate(JSON.parse(body));
                response.writeHead(200);
                response.end('OK');
            } catch (error) {
                log.error('Invalid Telegram webhook update', { message: error.message });
                response.writeHead(400);
                response.end();
            }
        });
        return;
    }
    if (request.url === '/health') {
        response.writeHead(200, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ ok: true, pnc: pnc.statusSync() }));
        return;
    }
    response.writeHead(404);
    response.end();
});

server.listen(port, '0.0.0.0', () => log.info('Server listening', { port }));

let shuttingDown = false;
async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    log.info('Shutdown requested', { signal });
    pnc.stopAll();
    if (bot?.isPolling?.()) await bot.stopPolling();
    server.close(() => process.exit(0));
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));
