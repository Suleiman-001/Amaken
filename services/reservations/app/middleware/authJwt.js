const jwt = require('jsonwebtoken');
const createError = require('http-errors');
const config = require('../config/auth.config');

// Authentication: who is this, and do they still exist?
const verifyToken = (req, res, next) => {
    const token = req.headers['x-access-token'];
    if (!token) throw createError(401, 'No token provided');
    let claims;
    try {
        claims = jwt.verify(token, config.publicKey, {
            algorithms: [config.algorithm],   // the server decides, never the token header
            issuer: config.issuer,
            audience: config.audience,
        });
    } catch (err) {
        console.warn(`JWT rejected: ${err.name}: ${err.message}`);
        throw createError(401, err.name === 'TokenExpiredError' ? 'Token expired' : 'Invalid token');
    }

    // A valid signature proves WHO wrote the token, not that it has the shape this code expects
    // (e.g. a token issued by an older version). Check before trusting.
    if (typeof claims.sub !== 'string' || !Array.isArray(claims.roles)
        || !claims.roles.every(r => typeof r === 'string')) {
        console.warn('JWT rejected: unexpected claims shape');
        return next(createError(401, 'Invalid token'));
    }


    req.userId = claims.sub;
    req.roles = claims.roles;
    next();
};

// Authorization: reads only what verifyToken already put on the request
const hasRole = (...allowed) => (req, res, next) => {
    if (!req.roles) return next(createError(401, 'Authentication required')); // fail closed
    if (req.roles.some(role => allowed.includes(role))) return next();
    next(createError(403, 'You are not allowed to do this'));
};

module.exports = {
    verifyToken,
    isAdmin: hasRole('admin'),
    isModerator: hasRole('moderator'),
    isModOrAdmin: hasRole('moderator', 'admin')
};