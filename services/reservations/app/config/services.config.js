const fs = require('fs');
const crypto = require('crypto');

function requireEnv(name) {
	const value = process.env[name];
	if (!value) throw new Error(`Missing required environment variable: ${name}`);
	return value;
}

module.exports = {
	// Who We are when calling other services
	self: {
		issuer: 'amaken-reservations',
		privateKey: crypto.createPrivateKey(fs.readFileSync(requireEnv('SERVICE_PRIVATE_KEY_FILE'), 'utf8')),
	},
	// The services WE call
	auth: {
		url: requireEnv('AUTH_INTERNAL_URL'),   // http://localhost:3101 locally, http://auth:8081 in the cluster
		audience: 'amaken-auth',
	},
};
