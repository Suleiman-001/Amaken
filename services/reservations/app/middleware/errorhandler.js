// the one place where errors become responses
const errorHandler = ((err, req, res, next) => {
    if (res.headersSent) return next(err);   // can't write twice (see the crash from before)

    // translate known library errors into client errors
    if (err.name === 'ValidationError') {
        const errors = Object.fromEntries(
            Object.entries(err.errors).map(([field, e]) => [field, e.message])
        );
        return res.status(400).json({ message: 'Validation failed', errors });
    }
    if (err.name === 'CastError') {
        return res.status(400).json({ message: `Invalid value for ${err.path}` });
    }
    if (err.code === 11000) {
        const field = Object.keys(err.keyPattern || {})[0] || 'value';
        return res.status(409).json({ message: `That ${field} is already in use` });
    }

    const status = err.status || err.statusCode || 500;
    if (status >= 500) console.error(err);   // full detail stays in the server log

    res.status(status).json({
        message: err.expose ? err.message : 'Internal server error'
    });
});

module.exports = errorHandler;