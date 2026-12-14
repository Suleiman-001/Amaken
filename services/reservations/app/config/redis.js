const { createClient } = require('redis');

const url = process.env.REDIS_URL;

// No REDIS_URL (npm start, Compose) → null → limiters use in-memory counters
const redisClient = url
	? createClient({
		url,
		disableOfflineQueue: true, // when disconnected, fail commands immediately instead of queueing (no hanging requests)
	})
	: null;

if (redisClient) {
	// Without an 'error' listener, a connection error is an unhandled event and crashes the process
	redisClient.on('error', (err) => console.error('Redis error:', err.message));
}

module.exports = { redisClient };
