const Reservation = require('../models/reservation');
const createError = require('http-errors');
const { DateTime } = require('luxon');
const { TIMEZONE } = require('../config/booking.config');
const { parsePagination } = require('../utils/pagination');
const { attachUsers } = require('./userDirectory.service');
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function startOfRestaurantDay(value, name) {
    if (value === undefined) return undefined;
    if (typeof value !== 'string' || !DAY_RE.test(value)) {
        throw createError(400, `${name} must be in YYYY-MM-DD format`);
    }
    const day = DateTime.fromISO(value, { zone: TIMEZONE });
    if (!day.isValid) throw createError(400, `${name} is not a valid date`);
    return day.startOf('day');
}

async function paginatedList(baseFilter, query, { withUser = false } = {}) {
    const { page, limit, skip } = parsePagination(query);

    // The filter is built from validated values onllu, never from req.query directly
    const filter = { ...baseFilter };
    const from = startOfRestaurantDay(query.from, 'from');
    const to = startOfRestaurantDay(query.to, 'to');
    if (from && to && to < from) throw createError(400, 'to must be on or after from');

    if (from || to) {
        filter.date = {};
        if (from) filter.date.$gte = from.toJSDate();
        // `to` is INCLUSIVE: everything before the start of the following day.
        // plus({ days: 1 }) is calendar-aware: correct on 23- and 25-hour DST days.
        if (to) filter.date.$lt = to.plus({ days: 1 }).toJSDate();
    }

    const find = Reservation.find(filter)
        .sort({ date: 1, _id: 1 })
        .skip(skip)
        .limit(limit)
        .lean();

    const [rows, total] = await Promise.all([find, Reservation.countDocuments(filter)]);
    const meta = { page, limit, total, totalPages: Math.ceil(total / limit) };
    if (!withUser) return { data: rows, ...meta };

    try {
        return { data: await attachUsers(rows), ...meta, usersUnavailable: false };
    } catch (err) {
        if (err.status !== 503) throw err;
        // Degrade: staff still see the bookings, just without "booked by"
        console.error(`Staff list degraded: ${err.detail}`);
        return { data: rows.map(r => ({ ...r, user: null })), ...meta, usersUnavailable: true };
    }
}

module.exports = {
    paginatedList
};