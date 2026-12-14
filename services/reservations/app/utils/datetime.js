const { DateTime } = require('luxon');
const createError = require('http-errors');

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/; // 24-hour HH:mm

// Combines separate "date" and "time" strings, interpreted in `zone`, into one
// UTC intant. Throws a 400 (safe to show the client) on anything malformed.
function combineDateTime(dateStr, timeStr, zone) {
    if (typeof dateStr !== 'string' || !DATE_RE.test(dateStr)) {
        throw createError(400, 'date must be in YYYY-MM-DD format');
    }
    if (typeof timeStr !== 'string' || !TIME_RE.test(timeStr)) {
        throw createError(400, 'time must be in HH:mm (24-hour) format');
    }

    const dt = DateTime.fromISO(`${dateStr}T${timeStr}`, { zone });
    if (!dt.isValid) {
        throw createError(400, `Invalid date/time: ${dt.invalidReason}`);
    }

    return dt.toUTC().toJSDate();
}

module.exports = { combineDateTime }