import { spawn as spawnProcess } from 'node:child_process';
import { chmodSync, existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import nodePty from 'node-pty';
import { dirname, join, resolve } from 'node:path';
import { log } from './logger.js';
import { TerminalOutputFilter } from './terminal-output-filter.js';

const spawnPty = nodePty.spawn;
const require = createRequire(import.meta.url);

export function hasInteractiveFlag(args) {
    return args.some((arg) => arg === '--interactive' || (/^-[^-]+$/.test(arg) && arg.slice(1).includes('i')));
}

export function makeSpawnHelperExecutable(helperPath) {
    const mode = statSync(helperPath).mode;
    if ((mode & 0o111) !== 0o111) chmodSync(helperPath, mode | 0o111);
}

function getSpawnHelperPath() {
    const packageDirectory = dirname(require.resolve('node-pty'));
    const candidates = [
        '../build/Release',
        './build/Release',
        '../build/Debug',
        './build/Debug',
        `../prebuilds/${process.platform}-${process.arch}`,
        `./prebuilds/${process.platform}-${process.arch}`
    ];
    const nativeDirectory = candidates
        .map((candidate) => resolve(packageDirectory, candidate))
        .find((candidate) => existsSync(join(candidate, 'pty.node')));
    if (!nativeDirectory) throw new Error('node-pty native module was not found');
    return join(nativeDirectory, 'spawn-helper');
}

export class PncManager {
    constructor(binary = 'p2p-nc') {
        this.binary = binary;
        this.sessions = new Map();
        this.nextId = 1;
        this.lastStartError = null;
    }

    async run(args) {
        return new Promise((resolve) => {
            let child;
            try {
                child = spawnProcess(this.binary, args, { stdio: ['ignore', 'pipe', 'pipe'] });
            } catch (error) {
                resolve({ code: null, stdout: '', stderr: '', error: error.message });
                return;
            }

            let stdout = '';
            let stderr = '';
            child.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
            child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
            child.once('error', (error) => {
                resolve({
                    code: null,
                    stdout,
                    stderr,
                    error: error.code === 'ENOENT' ? `${this.binary} not found` : error.message
                });
            });
            child.once('exit', (code) => resolve({ code, stdout, stderr, error: null }));
        });
    }

    async status() {
        const version = await this.run(['--version']);
        if (version.error) return `p2p-nc unavailable: ${version.error}`;
        const peerId = await this.run(['id']);
        const activeSessions = [...this.sessions.values()].filter((session) => this.isRunning(session.id)).length;
        const lines = [
            `Binary: ${this.binary}`,
            `Version: ${version.stdout.trim() || version.stderr.trim() || `exit ${version.code}`}`
        ];
        if (peerId.code === 0) lines.push(`PeerId: ${peerId.stdout.trim()}`);
        else lines.push(`PeerId unavailable: ${peerId.stderr.trim() || `exit ${peerId.code}`}`);
        lines.push(`Active sessions: ${activeSessions}`);
        return lines.join('\n');
    }

    async peerId() {
        const result = await this.run(['id']);
        if (result.error) return `p2p-nc unavailable: ${result.error}`;
        if (result.code !== 0) return result.stderr.trim() || `p2p-nc id failed (exit ${result.code})`;
        return `PeerId: ${result.stdout.trim()}`;
    }

    statusSync() {
        const activeSessions = [...this.sessions.values()].filter((session) => this.isRunning(session.id)).length;
        return { binary: this.binary, sessions: activeSessions };
    }

    start(args, options = {}) {
        this.lastStartError = null;
        const id = String(this.nextId++);
        const session = {
            id,
            args,
            process: null,
            pty: null,
            pid: null,
            exitCode: null,
            signal: null,
            interactive: Boolean(options.interactive),
            chatId: options.chatId,
            output: [],
            startedAt: new Date(),
            peerId: null,
            terminalOutputFilter: options.interactive ? new TerminalOutputFilter() : null
        };

        const appendOutput = (stream, text) => {
            session.output.push(`[${stream}] ${text}`);
            this.extractPeerId(session, text);
            if (options.onOutput) options.onOutput(session, stream, text);
        };

        try {
            if (session.interactive) {
                if (process.platform === 'darwin') {
                    makeSpawnHelperExecutable(getSpawnHelperPath());
                }
                session.pty = spawnPty(this.binary, args, {
                    name: process.env.TERM || 'xterm-256color',
                    cols: 80,
                    rows: 24,
                    cwd: process.cwd(),
                    env: process.env
                });
                session.pid = session.pty.pid;
                session.pty.onData((text) => {
                    const filtered = session.terminalOutputFilter.write(text);
                    if (filtered) appendOutput('pty', filtered);
                });
                session.pty.onExit(({ exitCode, signal }) => {
                    session.exitCode = exitCode;
                    session.signal = signal || null;
                    this.onExit(session, options);
                });
            } else {
                session.process = spawnProcess(this.binary, args, {
                    stdio: ['ignore', 'pipe', 'pipe']
                });
                session.pid = session.process.pid;
                session.process.stdout.on('data', (chunk) => appendOutput('stdout', chunk.toString()));
                session.process.stderr.on('data', (chunk) => appendOutput('stderr', chunk.toString()));
                session.process.once('error', (error) => {
                    session.exitCode = 1;
                    log.error('p2p-nc process error', { sessionId: id, error: error.message });
                    this.onExit(session, options, error.message);
                });
                session.process.once('exit', (code, signal) => {
                    session.exitCode = code;
                    session.signal = signal;
                    this.onExit(session, options);
                });
            }
        } catch (error) {
            this.lastStartError = error.message === 'posix_spawnp failed.'
                ? `${error.message} Check the node-pty spawn-helper executable permissions.`
                : error.message;
            log.error('Failed to start p2p-nc session', { sessionId: id, error: this.lastStartError });
            return null;
        }

        this.sessions.set(id, session);
        return session;
    }

    onExit(session, options, error) {
        log.info('p2p-nc process exited', {
            sessionId: session.id,
            code: session.exitCode,
            signal: session.signal,
            ...(error ? { error } : {})
        });
        if (options.onExit) options.onExit(session, session.exitCode, session.signal, error);
    }

    isRunning(sessionId) {
        const session = this.sessions.get(String(sessionId));
        return Boolean(session && session.exitCode === null);
    }

    extractPeerId(session, text) {
        const named = text.match(/PeerId:\s*(\S+)/);
        if (named) session.peerId = named[1];
        const json = text.match(/\{[^{}]*"peerId"\s*:\s*"([^"]+)"/);
        if (json) session.peerId = json[1];
    }

    write(sessionId, text) {
        const session = this.sessions.get(String(sessionId));
        if (!session) return 'Session not found.';
        if (!session.interactive) return `Session ${sessionId} is not interactive.`;
        if (!this.isRunning(sessionId)) return `Session ${sessionId} is already exited.`;
        if (session.pty) {
            session.pty.write(`${text}\r`);
        } else {
            session.process.stdin.write(`${text}\n`);
        }
        return null;
    }

    signal(sessionId, signal) {
        const session = this.sessions.get(String(sessionId));
        if (!session) return 'Session not found.';
        if (!this.isRunning(sessionId)) return `Session ${sessionId} is already exited.`;
        if (session.pty && signal === 'SIGINT') {
            session.pty.write('\x03');
            return `Sent Ctrl-C to p2p-nc session ${sessionId}.`;
        }
        if (session.pty) session.pty.kill(signal);
        else session.process.kill(signal);
        return `Sent ${signal} to p2p-nc session ${sessionId}.`;
    }

    output(sessionId) {
        const session = this.sessions.get(String(sessionId));
        if (!session) return 'Session not found.';
        return session.output.join('').trim() || 'No process output yet.';
    }

    stop(sessionId) {
        const session = this.sessions.get(String(sessionId));
        if (!session) return 'Session not found.';
        if (!this.isRunning(sessionId)) return `Session ${sessionId} is already exited.`;
        if (session.pty) session.pty.kill('SIGTERM');
        else session.process.kill('SIGTERM');
        return `Stopped p2p-nc session ${sessionId}.`;
    }

    stopAll() {
        for (const session of this.sessions.values()) {
            if (!this.isRunning(session.id)) continue;
            if (session.pty) session.pty.kill('SIGTERM');
            else session.process.kill('SIGTERM');
        }
    }

    list() {
        if (!this.sessions.size) return '';
        return [...this.sessions.values()].map((session) => {
            const state = this.isRunning(session.id) ? 'running' : 'exited';
            const mode = session.interactive ? 'interactive' : 'process';
            const peerId = session.peerId ? `, PeerId ${session.peerId}` : '';
            return `${session.id}: ${state}, ${mode}, PID ${session.pid ?? 'unknown'}${peerId}, ${session.args.join(' ')}`;
        }).join('\n');
    }
}
