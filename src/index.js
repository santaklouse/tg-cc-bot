import 'dotenv/config';
import http from 'node:http';
import bot from './tg-bot.js';
import { log } from './logger.js';
import { isAllowedUser } from './config.js';
import { PncManager } from './pnc-manager.js';

const pnc = new PncManager(process.env.PNC_BIN || 'p2p-nc');
const port = Number(process.env.PORT || 3000);

if (bot) {
    bot.onText(/^\/start(?:@\S+)?$/, (msg) => {
        if (!isAllowedUser(msg.from?.id)) return;
        bot.sendMessage(msg.chat.id, 'Bot is ready. Use /help or /pnc status.');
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
            '/p2p token <logical-port> [p2p-nc options]',
            '/p2p stop <session-id>',
            '/pnc start <arguments>',
            'Aliases: /pnc commands are also supported.'
        ].join('\n'));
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
        if (action === 'stop') {
            bot.sendMessage(chatId, pnc.stop(parts[0]) || 'Session not found.');
            return;
        }
        if (action === 'listen') {
            if (!parts.length) {
                bot.sendMessage(chatId, 'Usage: /pnc listen <logical-port> [p2p-nc options]');
                return;
            }
            const portNumber = Number(parts[0]);
            if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
                bot.sendMessage(chatId, 'Logical port must be an integer between 1 and 65535.');
                return;
            }
            const args = ['-l', '-k', '--json', String(portNumber), ...parts.slice(1)];
            const result = pnc.start(args, (session, stream, text) => {
                bot.sendMessage(chatId, `[session ${session.id} ${stream}] ${text.trim()}`);
            });
            bot.sendMessage(chatId, result);
            return;
        }
        if (action === 'connect') {
            if (parts.length < 2) {
                bot.sendMessage(chatId, 'Usage: /pnc connect <PeerId|/multiaddr> <logical-port> [p2p-nc options]');
                return;
            }
            const portNumber = Number(parts[1]);
            if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
                bot.sendMessage(chatId, 'Logical port must be an integer between 1 and 65535.');
                return;
            }
            const args = ['--json', parts[0], String(portNumber), ...parts.slice(2)];
            const result = pnc.start(args, (session, stream, text) => {
                bot.sendMessage(chatId, `[session ${session.id} ${stream}] ${text.trim()}`);
            });
            bot.sendMessage(chatId, result);
            return;
        }
        if (action === 'token') {
            if (!parts.length) {
                bot.sendMessage(chatId, 'Usage: /pnc token <logical-port> [p2p-nc options]');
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
                bot.sendMessage(chatId, 'Usage: /pnc start <arguments>');
                return;
            }
            bot.sendMessage(chatId, pnc.start(parts));
            return;
        }
            return;
        }
        bot.sendMessage(chatId, 'Unknown /pnc command. Use /help.');
    });

    bot.on('message', (msg) => {
        if (!isAllowedUser(msg.from?.id)) {
            log.warn('Ignored message from unauthorized Telegram user', { userId: msg.from?.id });
        }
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
