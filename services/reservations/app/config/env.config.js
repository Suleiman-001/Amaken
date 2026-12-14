function requireEnv(name) {
    const value = process.env[name];
    if (!value) {
        throw new Error(`Missing required environment variable: ${name}`);
    }
    return value;
}
function parseTrustProxy(value) {
    if (!value) return false;                        // not behind a proxy (e.g. npm start)
    if (/^\d+$/.test(value)) return Number(value);   // number of proxy hops in front of the app
    if (value === 'true') {
        throw new Error('TRUST_PROXY=true trusts client-supplied X-Forwarded-For; use a hop count or subnet');
    }
    return value;                                    // e.g. "loopback, uniquelocal"
}

module.exports = {
    dbUrl: requireEnv('DB_URL'),
    allowedOrigins: requireEnv('ALLOWED_ORIGIN').split(',').map(s => s.trim()),
    trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
};