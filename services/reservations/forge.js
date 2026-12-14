const crypto = require('crypto');
const fs = require('fs');

const [userId, tv] = process.argv.slice(2);   // your _id from the signin response, your tokenVersion
const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const now = Math.floor(Date.now() / 1000);

const unsigned = b64({ alg: 'HS256', typ: 'JWT' }) + '.' +
    b64({ id: userId, tv: Number(tv), iss: 'amaken-auth', aud: 'amaken-api', iat: now, exp: now + 600 });

// The "secret" is the PUBLIC key file, which anyone can have
const sig = crypto.createHmac('sha256', fs.readFileSync('keys/jwt-public.pem')).update(unsigned).digest('base64url');
console.log(unsigned + '.' + sig);
