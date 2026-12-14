const createError = require('http-errors');
const Slot = require('../models/slot');
const { CAPACITY, SLOT_MINUTES } = require('../config/booking.config');

const SLOT_MS = SLOT_MINUTES * 60 * 1000;

// Reject times that don't start on a slot boundary, instaed of silently rounding them
function assertOnSlotGrid(date) {
    if (date.getTime() % SLOT_MS !== 0) {
        throw createError(400, `Reservtions must start on a ${SLOT_MINUTES}-minute mark`);
    }
}

async function takeSeats(start, people, session) {
    if (people > CAPACITY) throw createError(409, 'Party too large for online booking');

    // Step 1: make sure the slot document exists.
    try {
        await Slot.updateOne(
            { start, booked: { $lte: CAPACITY - people } },
            { $inc: { booked: people } },
            { upsert: true, session }
        );
    } catch (err) {
        if (err.code === 11000) throw createError(409, 'Not enough availability at that time');
        throw err;
    }
}

async function releaseSeats(start, people, session) {
    await Slot.updateOne({ start }, { $inc: { booked: -people } }, { session });
}
module.exports = { assertOnSlotGrid, takeSeats, releaseSeats };