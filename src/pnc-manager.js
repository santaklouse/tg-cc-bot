import { spawn } from 'node:child_process';
import { log } from './logger.js';

export class PncManager {
    constructor(binary = 'p2p-nc') {
        this.binary = binary;
        this.sessions = new Map();
        this.nextId = 1;
    }

    async status() {
        const version = await this.run(['--version']);
        if (version.error) return `p2p-nc unavailable: ${version.error}`;
        const peerId = await this.run(['id']);
        const lines = [
            `Binary: ${this.binary}`,
            `Version: ${version.stdout.trim() || version.stderr.trim() || `exit ${version.code}`}`
        ];
        if (peerId.code === 0) lines.push(`PeerId: ${peerId.stdout.trim()}`);
        else lines.push(`PeerId unavailable: ${peerId.stderr.trim() || `exit ${peerId.code}`}`);
        const activeSessions = [...this.sessions.values()].filter((session) => session.child.exitCode === null).length;
        lines.push(`Active sessions: ${activeSessions}`);
        return lines.join('\n');
    }

    async peerId() {
        const result = await this.run(['id']);
        if (result.error) return `p2p-nc unavailable: ${result.error}`;
        if (result.code !== 0) return result.stderr.trim() || `p2p-nc id failed (exit ${result.code})`;
        return `PeerId: ${result.stdout.trim()}`;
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

    statusSync() {
        const activeSessions = [...this.sessions.values()].filter((session) => session.child.exitCode === null).length;
        return { binary: this.binary, sessions: activeSessions };
    }

    start(args, onOutput) {
        let child;
        try {
            child = spawn(this.binary, args, { stdio: ['ignore', 'pipe', 'pipe'] });
        } catch (error) {
            return `Failed to start p2p-nc: ${error.message}`;
        }

        const id = String(this.nextId++);
        const session = { id, args, child, output: [], startedAt: new Date() };
        this.sessions.set(id, session);
        const appendOutput = (stream, chunk) => {
            const text = chunk.toString();
            session.output.push(`[${stream}] ${text}`);
            this.extractPeerId(session, text);
            if (onOutput) onOutput(session, stream, text);
        };

        child.stdout.on('data', (chunk) => appendOutput('stdout', chunk));
        child.stderr.on('data', (chunk) => appendOutput('stderr', chunk));
        child.once('error', (error) => {
            log.error('p2p-nc process error', { sessionId: id, error: error.message });
        });
        child.once('exit', (code, signal) => {
            log.info('p2p-nc process exited', { sessionId: id, code, signal });
        });
        return `Started p2p-nc session ${id} (PID ${child.pid ?? 'unknown'}).`;
    }

    extractPeerId(session, text) {
        const named = text.match(/PeerId:\s*(\S+)/);
        if (named) session.peerId = named[1];
        const json = text.match(/\{[^{}]*"peerId"\s*:\s*"([^"]+)"/);
        if (json) session.peerId = json[1];
    }

    output(sessionId) {
        if (!sessionId) return 'Usage: /pnc output <session-id>';
        const session = this.sessions.get(sessionId);
        if (!session) return 'Session not found.';
        return session.output.join('').trim() || 'No process output yet.';
    }

    stop(sessionId) {
        if (!sessionId) return 'Usage: /pnc stop <session-id>';
        const session = this.sessions.get(sessionId);
        if (!session) return 'Session not found.';
        if (session.child.exitCode !== null) return `Session ${sessionId} is already exited.`;
        session.child.kill('SIGTERM');
        return `Stopped p2p-nc session ${sessionId}.`;
    }

    stopAll() {
        for (const session of this.sessions.values()) session.child.kill('SIGTERM');
        this.sessions.clear();
    }

    list() {
        if (!this.sessions.size) return '';
        return [...this.sessions.values()].map((session) => {
            const running = session.child.exitCode === null ? 'running' : 'exited';
            const peerId = session.peerId ? `, PeerId ${session.peerId}` : '';
            return `${session.id}: ${running}, PID ${session.child.pid ?? 'unknown'}${peerId}, ${session.args.join(' ')}`;
        }).join('\n');
    }
}
