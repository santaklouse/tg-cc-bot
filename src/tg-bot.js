import 'dotenv/config';
import { log } from './logger.js';

class TelegramBot {
    constructor(token) {
        this.token = token;
        this.apiUrl = `https://api.telegram.org/bot${token}`;
        this.handlers = new Map();
        this.textHandlers = [];
        this.polling = false;
        this.offset = 0;
        this.stopped = false;

        this.getMe()
            .then((me) => log.info('Telegram bot authenticated', { username: me.username }))
            .catch((error) => log.error('Telegram authentication failed', { message: error.message }));

        if (process.env.DEV_MODE === '1') this.startPolling();
        else if (process.env.APP_URL) this.setWebHook(`${process.env.APP_URL}/bot${token}`);
    }

    async api(method, params = {}) {
        const response = await fetch(`${this.apiUrl}/${method}`, {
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
        while (!this.stopped) {
            try {
                const updates = await this.api('getUpdates', {
                    offset: this.offset,
                    timeout: 20,
                    allowed_updates: ['message']
                });
                for (const update of updates) {
                    this.offset = update.update_id + 1;
                    this.handleUpdate(update);
                }
            } catch (error) {
                log.error('Telegram polling error', { message: error.message });
                await new Promise((resolve) => setTimeout(resolve, 2000));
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
