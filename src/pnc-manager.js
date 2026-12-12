import { spawn } from 'node:child_process';
import { log } from './logger.js';

export class PncManager {
    constructor(binary = 'p2p-nc') {
        this.binary = binary;
        this.sessions = new Map();
        this.nextId = 1;
    }

    async run(args) {
        return new Promise((resolve) => {
            let child;
            try {
                child = spawn(this.binary, args, { stdio: ['ignore', 'pipe', 'pipe'] });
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
        const activeSessions = [...this.sessions.values()]
            .filter((session) => session.child.exitCode === null).length;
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
        const activeSessions = [...this.sessions.values()]
            .filter((session) => session.child.exitCode === null).length;
        return { binary: this.binary, sessions: activeSessions };
    }

    start(args, options = {}) {
        let child;
        try {
            child = spawn(this.binary, args, {
                stdio: [options.interactive ? 'pipe' : 'ignore', 'pipe', 'pipe']
            });
        } catch (error) {
            return null;
        }

        const id = String(this.nextId++);
        const session = {
            id,
            args,
            child,
            interactive: Boolean(options.interactive),
            chatId: options.chatId,
            output: [],
            startedAt: new Date(),
            peerId: null
        };
        this.sessions.set(id, session);

        const appendOutput = (stream, chunk) => {
            const text = chunk.toString();
            session.output.push(`[${stream}] ${text}`);
            this.extractPeerId(session, text);
            if (options.onOutput) options.onOutput(session, stream, text);
        };

        child.stdout.on('data', (chunk) => appendOutput('stdout', chunk));
        child.stderr.on('data', (chunk) => appendOutput('stderr', chunk));
        child.once('error', (error) => {
            log.error('p2p-nc process error', { sessionId: id, error: error.message });
            if (options.onExit) options.onExit(session, null, error.message);
        });
        child.once('exit', (code, signal) => {
            log.info('p2p-nc process exited', { sessionId: id, code, signal });
            if (options.onExit) options.onExit(session, code, signal);
        });
        return session;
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
        if (session.child.exitCode !== null || session.child.stdin.destroyed) {
            return `Session ${sessionId} is already exited.`;
        }
        const accepted = session.child.stdin.write(`${text}\n`);
        return accepted ? null : 'Input queued.';
    }

    signal(sessionId, signal) {
        const session = this.sessions.get(String(sessionId));
        if (!session) return 'Session not found.';
        if (session.child.exitCode !== null) return `Session ${sessionId} is already exited.`;
        session.child.kill(signal);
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
        if (session.child.exitCode !== null) return `Session ${sessionId} is already exited.`;
        session.child.kill('SIGTERM');
        return `Stopped p2p-nc session ${sessionId}.`;
    }

    stopAll() {
        for (const session of this.sessions.values()) {
            if (session.child.exitCode === null) session.child.kill('SIGTERM');
        }
    }

    list() {
        if (!this.sessions.size) return '';
        return [...this.sessions.values()].map((session) => {
            const state = session.child.exitCode === null ? 'running' : 'exited';
            const mode = session.interactive ? 'interactive' : 'process';
            const peerId = session.peerId ? `, PeerId ${session.peerId}` : '';
            return `${session.id}: ${state}, ${mode}, PID ${session.child.pid ?? 'unknown'}${peerId}, ${session.args.join(' ')}`;
        }).join('\n');
    }
}
