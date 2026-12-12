import test from 'node:test';
import assert from 'node:assert/strict';
import process from 'node:process';
import { PncManager } from '../src/pnc-manager.js';

test('PncManager captures peer ID output and retains session output', async () => {
    const manager = new PncManager(process.execPath);
    const script = "process.stderr.write('PeerId: 12D3TestPeerId\\\\n'); setTimeout(() => {}, 100)";
    const session = manager.start(['-e', script]);
    assert.equal(session.id, '1');
    assert.equal(session.interactive, false);

    await new Promise((resolve) => setTimeout(resolve, 250));
    const sessionOutput = manager.output('1');
    assert.match(sessionOutput, /12D3TestPeerId/);
    assert.match(manager.list(), /PeerId 12D3TestPeerId/);
});

test('PncManager writes Telegram text into an interactive stdin session', async () => {
    const manager = new PncManager(process.execPath);
    const script = "process.stdin.setEncoding('utf8'); process.stdin.on('data', value => process.stdout.write('echo:' + value));";
    const session = manager.start(['-e', script], { interactive: true });
    assert.equal(session.interactive, true);

    assert.equal(manager.write(session.id, 'pwd'), null);
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.match(manager.output(session.id), /echo:pwd/);
    manager.stop(session.id);
});
