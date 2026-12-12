import test from 'node:test';
import assert from 'node:assert/strict';
import {
    getTelegramErrorDetails,
    isTransientNetworkError,
    pollingRetryDelay,
    TelegramBot
} from '../src/tg-bot.js';

test('Telegram fetch failures are classified as transient network errors', () => {
    const error = new TypeError('fetch failed', {
        cause: Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' })
    });

    assert.equal(isTransientNetworkError(error), true);
    assert.deepEqual(getTelegramErrorDetails(error), {
        name: 'TypeError',
        message: 'fetch failed',
        cause: {
            name: 'Error',
            code: 'ECONNRESET',
            message: 'socket hang up'
        }
    });
});

test('polling retries back off and cap at one minute', () => {
    assert.equal(pollingRetryDelay(1), 2000);
    assert.equal(pollingRetryDelay(2), 4000);
    assert.equal(pollingRetryDelay(3), 8000);
    assert.equal(pollingRetryDelay(10), 60000);
});

test('polling retries after fetch failure and resumes after the next successful response', async () => {
    let requests = 0;
    const delays = [];
    const bot = new TelegramBot('test-token', {
        autoAuthenticate: false,
        autoStart: false,
        sleep: async (delay) => delays.push(delay),
        fetchImpl: async () => {
            requests += 1;
            if (requests === 1) {
                throw new TypeError('fetch failed', {
                    cause: Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' })
                });
            }
            bot.stopped = true;
            return new Response(JSON.stringify({ ok: true, result: [] }), {
                headers: { 'content-type': 'application/json' }
            });
        }
    });

    await bot.startPolling();

    assert.equal(requests, 2);
    assert.deepEqual(delays, [2000]);
});
