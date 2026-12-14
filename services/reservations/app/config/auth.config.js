const fs = require('fs');
const crypto = require('crypto');

function readKeyFile(envName) {
    const path = process.env[envName];
    if (!path) throw new Error(`Missing required environment variable: ${envName}`);
    return fs.readFileSync(path, 'utf8');
}

// Reservations only VERIFIES user tokens. It has no way to create them.
module.exports = {
    publicKey: crypto.createPublicKey(readKeyFile('JWT_PUBLIC_KEY_FILE')),
    algorithm: 'ES256',
    issuer: 'amaken-auth',
    audience: 'amaken-api',
};