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

test('PncManager provides a real TTY and forwards Telegram text to it', async () => {
    const manager = new PncManager(process.execPath);
    const script = [
        "process.stdin.setEncoding('utf8')",
        "process.stdout.write('TTY:' + process.stdin.isTTY + '\\n')",
        'process.stdin.setRawMode(true)',
        "process.stdin.on('data', value => { process.stdout.write('INPUT:' + JSON.stringify(value) + '\\n'); if (value.includes('\\x03')) process.stdout.write('INTERRUPT\\n'); })"
    ].join(';');
    const session = manager.start(['-e', script], { interactive: true });
    assert.equal(session.interactive, true);

    for (let attempt = 0; attempt < 50 && !manager.output(session.id).includes('TTY:true'); attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.match(manager.output(session.id), /TTY:true/);

    assert.equal(manager.write(session.id, 'pwd'), null);
    for (let attempt = 0; attempt < 50 && !/INPUT:"pwd\\r"/.test(manager.output(session.id)); attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.match(manager.output(session.id), /INPUT:"pwd\\r"/);
    assert.match(manager.signal(session.id, 'SIGINT'), /Ctrl-C/);
    for (let attempt = 0; attempt < 50 && !manager.output(session.id).includes('INTERRUPT'); attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.match(manager.output(session.id), /INTERRUPT/);
    manager.stop(session.id);
});
