const jwt = require('jsonwebtoken');
const createError = require('http-errors');
const { audience, callers } = require('../config/services.config');

// Service-to-service authentication: only the named caller, verified with its own public key.
function requireService(callerName) {
    const caller = callers[callerName];
    if (!caller) throw new Error(`Unknown service caller: ${callerName}`);   // config bug → fails at startup

    return (req, res, next) => {
        const [scheme, token] = (req.headers.authorization ?? '').split(' ');
        if (scheme !== 'Bearer' || !token) return next(createError(401, 'Service token required'));

        try {
            const claims = jwt.verify(token, caller.publicKey, {
                algorithms: ['ES256'],
                issuer: caller.issuer,
                audience,
                maxAge: '2m',        // OUR limit, counted from iat, whatever exp the caller chose
                clockTolerance: 5,   // seconds of clock difference allowed between machines
            });
            req.caller = claims.iss;
            next();
        } catch (err) {
            console.warn(`Service token rejected: ${err.name}: ${err.message}`);
            next(createError(401, 'Invalid service token'));
        }
    };
}

module.exports = { requireService };
