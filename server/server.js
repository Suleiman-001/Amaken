const createError = require('http-errors');
const express = require('express');
const cookieParser = require('cookie-parser');
const logger = require('morgan');
const mongoose = require('mongoose');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const { RedisStore } = require('rate-limit-redis');

const reservationRouter = require('./app/routes/reservations.routes');
const usersRouter = require('./app/routes/user.routes');
const config = require('./app/config/env.config');
const { errorHandler } = require('./app/middleware');
const { redisClient } = require('./app/config/redis');

//mongoose.set('debug', true);

function limiterStore(name) {
  if (!redisClient) return undefined;            // default: in-memory store
  return new RedisStore({
    prefix: `rl:${name}:`,                       // separate key space per limiter
    sendCommand: (...args) => redisClient.sendCommand(args),
  });
}
console.log(`Rate limiting store: ${redisClient ? 'redis' : 'memory'}`);

const corsOptions = {
  origin: config.allowedOrigins,
  credentials: true,
  allowedHeaders: ['x-access-token', 'Origin', 'Content-Type', 'Accept', 'Authorization']
};

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 400,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Too many requests, please try later.' },
  store: limiterStore('api'),
  passOnStoreError: true,
})
const signinLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Too many singin attempts, please try later.' },
  store: limiterStore('signin'),
  passOnStoreError: true,
})
const signupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Too many accunts created from this address, please try later.' },
  store: limiterStore('signup'),
  passOnStoreError: true,
});

const dbUrl = config.dbUrl;
//const dbUrl = 'mongodb://localhost:27017/amaken?replicaSet=rs0'
mongoose.connect(dbUrl)
  .then(() => console.log('Database connected'))
  .catch(err => {
    console.error('Database connection failed:', err.message);
    process.exit(1);
  });
mongoose.connection.on('error', err => console.error('Database error:', err.message));


const app = express();
const isPod = process.env.NODE_ENV === 'production';

app.set('trust proxy', config.trustProxy);

app.use(helmet());

app.use(cors(corsOptions));

//request logging (before limiters, so blocked requests are logged too)
app.use(logger(isPod ? 'combined' : 'dev', {
  skip: (req) => req.path.startsWith('/health'),
}));

// Rate limiters
app.use('/api/auth/signin', signinLimiter);
app.use('/api/auth/signup', signupLimiter);
app.use('/api', apiLimiter);

// body parsing: JSON only, small and explicit
app.use(express.json({ limit: '10kb' }));
app.use(cookieParser());

// routes
app.get('/health/live', (req, res) => res.json({ status: 'ok' }));

app.get('/health/ready', (req, res) => {
  const ready = mongoose.connection.readyState === 1;   // 1 = connected
  res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'not ready' });
});


require('./app/routes/auth.routes')(app);
app.use('/api', reservationRouter);
app.use('/api', usersRouter);


// 404 for anything not matched above
app.use((req, res, next) => next(createError(404, 'Not found')));

app.use(function (err, req, res, next) {
  errorHandler(err, req, res, next);
});

module.exports = app;

