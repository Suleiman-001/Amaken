const createError = require('http-errors');
const { auth } = require('../config/services.config');
const { serviceToken } = require('./serviceToken.service');

const LOOKUP_TIMEOUT_MS = 2000;

// 503, never 401/403: a 401 would make the frontend think the USER's session expired.
function directoryUnavailable(detail) {
    const err = createError(503, 'User directory unavailable');
    err.detail = detail;          // for logs only; the client sees the generic message
    return err;
}

// Same contract as before the split: Map<userId as string, { _id, username, email }>
async function lookupUsers(ids) {
    const unique = [...new Set(ids.map(String))];
    if (unique.length === 0) return new Map();

    let res;
    try {
        res = await fetch(`${auth.url}/internal/users/lookup`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${serviceToken(auth.audience)}`,
            },
            body: JSON.stringify({ ids: unique }),
            signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),   // without this, a hung auth hangs us too
        });
    } catch (err) {
        throw directoryUnavailable(`request failed: ${err.name}: ${err.message}`);
    }

    if (!res.ok) throw directoryUnavailable(`auth answered ${res.status}`);

    const body = await res.json().catch(() => null);
    if (!body || !Array.isArray(body.users)) throw directoryUnavailable('unexpected response shape');

    return new Map(body.users.map(u => [String(u._id), u]));
}

async function attachUsers(reservations) {
    const users = await lookupUsers(reservations.map(r => r.user));
    return reservations.map(r => ({ ...r, user: users.get(String(r.user)) ?? null }));
}

module.exports = { lookupUsers, attachUsers };