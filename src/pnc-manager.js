import { spawn } from 'node:child_process';
import { log } from './logger.js';

export class PncManager {
    constructor(binary = 'p2p-nc') {
        this.binary = binary;
        this.sessions = new Map();
        this.nextId = 1;
    }

    async status() {
        return new Promise((resolve) => {
            const child = spawn(this.binary, ['--help'], { stdio: 'ignore' });
            child.once('error', (error) => {
                resolve(`p2p-nc unavailable: ${error.code === 'ENOENT' ? `${this.binary} not found` : error.message}`);
            });
            child.once('exit', (code) => {
                resolve(`p2p-nc binary: ${this.binary} (exit ${code ?? 'unknown'})`);
            });
        });
    }

    statusSync() {
        return { binary: this.binary, sessions: this.sessions.size };
    }

    start(args) {
        let child;
        try {
            child = spawn(this.binary, args, { stdio: ['ignore', 'pipe', 'pipe'] });
        } catch (error) {
            return `Failed to start p2p-nc: ${error.message}`;
        }

        const id = String(this.nextId++);
        const session = { id, args, child, output: [], startedAt: new Date() };
        this.sessions.set(id, session);

        child.stdout.on('data', (chunk) => session.output.push(chunk.toString()));
        child.stderr.on('data', (chunk) => session.output.push(chunk.toString()));
        child.once('error', (error) => {
            log.error('p2p-nc process error', { sessionId: id, error: error.message });
            this.sessions.delete(id);
        });
        child.once('exit', (code, signal) => {
            log.info('p2p-nc process exited', { sessionId: id, code, signal });
            this.sessions.delete(id);
        });
        return `Started p2p-nc session ${id} (PID ${child.pid ?? 'unknown'}).`;
    }

    stop(sessionId) {
        if (!sessionId) return 'Usage: /pnc stop <session-id>';
        const session = this.sessions.get(sessionId);
        if (!session) return 'Session not found.';
        session.child.kill('SIGTERM');
        this.sessions.delete(sessionId);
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
            return `${session.id}: ${running}, PID ${session.child.pid ?? 'unknown'}, ${session.args.join(' ')}`;
        }).join('\n');
    }
}
