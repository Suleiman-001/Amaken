const jwt = require('jsonwebtoken');
const { self } = require('../config/services.config');

// A fresh, short-lived token per call. Singing ES256 takes microseconds, so there's nothing to cache.
function serviceToken(audience) {
	return jwt.sign({}, self.privateKey, {
		algorithm: 'ES256',
		issuer: self.issuer,
		subject: self.issuer,
		audience,
		expiresIn: 60,
	});
}

module.exports = { serviceToken };
