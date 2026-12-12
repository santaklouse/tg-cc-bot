import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { hasInteractiveFlag, makeSpawnHelperExecutable, PncManager } from '../src/pnc-manager.js';
import { TerminalOutputFilter } from '../src/terminal-output-filter.js';

test('terminal output filter strips OSC and CSI control sequences', () => {
    const filter = new TerminalOutputFilter();
    const output = filter.write(
        '\u001b]1337;RemoteHost=user@host\u001b\\' +
        '\u001b]1337;CurrentDir=/private/path\u0007' +
        '\u001b[?2004h\u001b[1;32m$ id\u001b[0m\r\n' +
        '\u001b[?2004luid=501(user)\r\n'
    );

    assert.equal(output, '$ id\nuid=501(user)\n');
    assert.doesNotMatch(output, /RemoteHost|CurrentDir|\u001b|\u0007/);
});

test('terminal output filter handles control sequences split across PTY chunks', () => {
    const filter = new TerminalOutputFilter();
    assert.equal(filter.write('\u001b]1337;RemoteHost='), '');
    assert.equal(filter.write('user@host\u001b\\\u001b[31'), '');
    assert.equal(filter.write('mred\u001b[0m\n'), 'red\n');
});

test('terminal output filter recovers from unterminated sequences at a newline', () => {
    const filter = new TerminalOutputFilter();
    assert.equal(filter.write('\u001b]unfinished metadata\nvisible output'), '\nvisible output');
});

test('interactive CLI flags are detected in short and long forms', () => {
    assert.equal(hasInteractiveFlag(['-i']), true);
    assert.equal(hasInteractiveFlag(['-kvi']), true);
    assert.equal(hasInteractiveFlag(['--interactive']), true);
    assert.equal(hasInteractiveFlag(['-k', '--verbose']), false);
});

test('node-pty helper receives executable permissions when missing', () => {
    const directory = mkdtempSync(join(tmpdir(), 'p2p-pty-helper-'));
    const helperPath = join(directory, 'spawn-helper');
    try {
        writeFileSync(helperPath, 'helper', { mode: 0o644 });
        chmodSync(helperPath, 0o644);
        makeSpawnHelperExecutable(helperPath);
        assert.equal(statSync(helperPath).mode & 0o111, 0o111);
    } finally {
        rmSync(directory, { recursive: true, force: true });
    }
});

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
        "process.stdout.write('\\x1b]1337;RemoteHost=host\\x07\\x1b[31mCLEAN\\x1b[0m\\n')",
        'process.stdin.setRawMode(true)',
        "process.stdin.on('data', value => { process.stdout.write('INPUT:' + JSON.stringify(value) + '\\n'); if (value.includes('\\x03')) process.stdout.write('INTERRUPT\\n'); })"
    ].join(';');
    const session = manager.start(['-e', script], { interactive: true });
    assert.equal(session.interactive, true);

    for (let attempt = 0; attempt < 50 && !manager.output(session.id).includes('TTY:true'); attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.match(manager.output(session.id), /TTY:true/);
    assert.match(manager.output(session.id), /CLEAN/);
    assert.doesNotMatch(manager.output(session.id), /RemoteHost|\u001b/);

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
