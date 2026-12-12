import test from 'node:test';
import assert from 'node:assert/strict';
import process from 'node:process';
import { PncManager } from '../src/pnc-manager.js';

test('PncManager captures peer ID output and retains session output', async () => {
    const manager = new PncManager(process.execPath);
    const script = "process.stderr.write('PeerId: 12D3TestPeerId\\\\n'); setTimeout(() => {}, 100)";
    const started = manager.start(['-e', script]);
    assert.match(started, /^Started p2p-nc session 1/);

    await new Promise((resolve) => setTimeout(resolve, 250));
    const sessionOutput = manager.output('1');
    assert.match(sessionOutput, /12D3TestPeerId/);
    assert.match(manager.list(), /PeerId 12D3TestPeerId/);
});
