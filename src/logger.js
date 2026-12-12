function write(level, message, details) {
    const entry = { level, message, timestamp: new Date().toISOString() };
    if (details !== undefined) entry.details = details;
    console[level === 'error' ? 'error' : 'log'](JSON.stringify(entry));
}

export const log = {
    info: (message, details) => write('info', message, details),
    warn: (message, details) => write('warn', message, details),
    error: (message, details) => write('error', message, details)
};
