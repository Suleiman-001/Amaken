const fs = require('fs');
const crypto = require('crypto');

function readPublicKey(envName) {
    const path = process.env[envName];
    if (!path) throw new Error(`Missing reqired environment variable: ${envName}`);
    return crypto.createPublicKey(fs.readFileSync(path, 'utf8'));
}

// Services allowed to call auth's internal API, each with ITS OWN public key.
module.exports = {
    audience: 'amaken-auth',
    callers: {
        reservations: {
            issuer: 'amaken-reservations',
            publicKey: readPublicKey('RESERVATIONS_PUBLIC_KEY_FILE'),
        },
    },
};
