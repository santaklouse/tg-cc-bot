import 'dotenv/config';
import { log } from './logger.js';

const NETWORK_ERROR_CODES = new Set([
    'ECONNRESET',
    'ECONNREFUSED',
    'EHOSTUNREACH',
    'ENETUNREACH',
    'ENOTFOUND',
    'EAI_AGAIN',
    'ETIMEDOUT',
    'UND_ERR_CONNECT_TIMEOUT',
    'UND_ERR_SOCKET'
]);

export function isTransientNetworkError(error) {
    for (let current = error; current; current = current.cause) {
        if (NETWORK_ERROR_CODES.has(current.code)) return true;
    }
    return error instanceof TypeError && /fetch failed|network/i.test(error.message);
}

export function getTelegramErrorDetails(error) {
    const details = { name: error?.name, message: error?.message || String(error) };
    if (error?.cause) {
        details.cause = {
            name: error.cause.name,
            code: error.cause.code,
            message: error.cause.message
        };
    }
    return details;
}

export function pollingRetryDelay(failures) {
    return Math.min(2000 * (2 ** Math.max(0, failures - 1)), 60000);
}

export class TelegramBot {
    constructor(token, {
        fetchImpl = globalThis.fetch,
        autoAuthenticate = true,
        autoStart = process.env.DEV_MODE === '1',
        sleep = (delay) => new Promise((resolve) => setTimeout(resolve, delay))
    } = {}) {
        this.token = token;
        this.apiUrl = `https://api.telegram.org/bot${token}`;
        this.fetch = fetchImpl;
        this.sleep = sleep;
        this.handlers = new Map();
        this.textHandlers = [];
        this.polling = false;
        this.offset = 0;
        this.stopped = false;

        if (autoAuthenticate) {
            this.getMe()
                .then((me) => log.info('Telegram bot authenticated', { username: me.username }))
                .catch((error) => log.error('Telegram authentication failed', getTelegramErrorDetails(error)));
        }

        if (autoStart) this.startPolling();
        else if (process.env.APP_URL) this.setWebHook(`${process.env.APP_URL}/bot${token}`);
    }

    async api(method, params = {}) {
        const response = await this.fetch(`${this.apiUrl}/${method}`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(params)
        });
        const result = await response.json();
        if (!response.ok || !result.ok) throw new Error(result.description || `Telegram API ${method} failed`);
        return result.result;
    }

    getMe() {
        return this.api('getMe');
    }

    sendMessage(chatId, text) {
        const chunks = [];
        const value = String(text);
        for (let offset = 0; offset < value.length; offset += 4000) {
            chunks.push(value.slice(offset, offset + 4000));
        }
        if (!chunks.length) chunks.push('');
        return chunks.reduce(
            (promise, chunk) => promise.then(() => this.api('sendMessage', { chat_id: chatId, text: chunk })),
            Promise.resolve()
        );
    }

    setWebHook(url) {
        return this.api('setWebhook', { url })
            .then(() => log.info('Telegram webhook configured', { url }))
            .catch((error) => log.error('Telegram webhook configuration failed', { message: error.message }));
    }

    on(event, handler) {
        const handlers = this.handlers.get(event) || [];
        handlers.push(handler);
        this.handlers.set(event, handlers);
    }

    onText(pattern, handler) {
        this.textHandlers.push({ pattern, handler });
    }

    emit(event, payload) {
        for (const handler of this.handlers.get(event) || []) handler(payload);
    }

    handleUpdate(update) {
        const msg = update.message;
        if (!msg) return;
        this.emit('message', msg);
        for (const { pattern, handler } of this.textHandlers) {
            if (typeof msg.text !== 'string') continue;
            const match = msg.text.match(pattern);
            if (match) Promise.resolve(handler(msg, match)).catch((error) => {
                log.error('Telegram handler failed', { message: error.message });
            });
        }
    }

    async startPolling() {
        if (this.polling) return;
        this.polling = true;
        this.stopped = false;
        let failures = 0;
        while (!this.stopped) {
            try {
                const updates = await this.api('getUpdates', {
                    offset: this.offset,
                    timeout: 20,
                    allowed_updates: ['message']
                });
                if (failures > 0) log.info('Telegram polling recovered');
                failures = 0;
                for (const update of updates) {
                    this.offset = update.update_id + 1;
                    this.handleUpdate(update);
                }
            } catch (error) {
                failures += 1;
                const retryInMs = pollingRetryDelay(failures);
                const details = { ...getTelegramErrorDetails(error), retryInMs, failures };
                if (isTransientNetworkError(error)) {
                    log.warn('Telegram polling temporarily unavailable; retrying', details);
                } else {
                    log.error('Telegram polling error; retrying', details);
                }
                await this.sleep(retryInMs);
            }
        }
    }

    isPolling() {
        return this.polling;
    }

    async stopPolling() {
        this.stopped = true;
        this.polling = false;
    }
}

const token = process.env.TELEGRAM_TOKEN;
if (!token) log.warn('TELEGRAM_TOKEN is not configured; bot polling/webhook is disabled');

export default token ? new TelegramBot(token) : null;
