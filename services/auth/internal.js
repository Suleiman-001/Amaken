const express = require('express');
const createError = require('http-errors');
const logger = require('morgan');
const { errorHandler } = require('./app/middleware');
const { requireService } = require('./app/middleware/requireService');
const internal = require('./app/controllers/internal.controller');

// A SEPARATE Express app on a separate port: none of thses routes exist on the public port,
// and none of the public routes exist here.
const app = express();
app.disable('x-powered-by');

app.use(logger(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
app.use(express.json({ limit: '10kb' }));

app.post('/internal/users/lookup', requireService('reservations'), internal.lookupUsers);

app.use((req, res, next) => next(createError(404, 'Not found')));
app.use(errorHandler);

module.exports = app;
