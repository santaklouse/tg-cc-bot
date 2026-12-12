import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAllowedUserIds, isAllowedUser } from '../src/config.js';

test('whitelist parses comma-separated numeric IDs', () => {
    assert.deepEqual([...parseAllowedUserIds('123, 456')], ['123', '456']);
});

test('empty whitelist denies every user', () => {
    assert.equal(isAllowedUser(123), false);
});
