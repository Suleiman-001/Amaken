const createError = require('http-errors');
const mongoose = require('mongoose');
const { TIMEZONE } = require("../config/booking.config");
const { combineDateTime } = require("../utils/datetime");
const { assertOnSlotGrid, takeSeats, releaseSeats } = require("./availability.service");

// Fields a client may change without touching slot accounting
const CONTACT_FIELDS = ['name', 'phoneNumber', 'email', 'event'];

function pickContactFields(body = {}) {
    const data = {};
    for (const key of CONTACT_FIELDS) {
        // absent → leave unchanged; null → remove the field ($unset via undefined)
        if (body[key] !== undefined) data[key] = body[key] === null ? undefined : body[key]
    }
    return data;
}

async function applyEdit(reservation, body) {
    const contactData = pickContactFields(body);
    const changingSlot = body.date !== undefined || body.time !== undefined || body.people !== undefined;

    if (!changingSlot) {
        if (Object.keys(contactData).length === 0) {
            throw createError(400, 'No valid fields to update');
        }
        Object.assign(reservation, contactData);
        await reservation.save();
        return;
    }

    if (body.date === undefined || body.time === undefined || body.people === undefined) {
        throw createError(400, 'Changing the slot requiers date, time and people together');
    }

    const oldDate = reservation.date;
    const oldPeople = reservation.people;
    const newDate = combineDateTime(body.date, body.time, TIMEZONE);

    Object.assign(reservation, contactData);
    reservation.date = newDate;
    reservation.people = body.people;

    await reservation.validate();      // schema rules first: nothing booked yet if this fails
    assertOnSlotGrid(newDate);

    // Same slot → only the difference matters; a real move → claim all new, release all old.
    // Use reservation.people (already cast to a Number by validate()), not raw body.people.
    const sameSlot = newDate.getTime() === oldDate.getTime();
    const newPeople = reservation.people;
    const claim = sameSlot ? Math.max(newPeople - oldPeople, 0) : newPeople;
    const giveBack = sameSlot ? Math.max(oldPeople - newPeople, 0) : oldPeople;

    // Claim new seats, save, release old seats: all three commit together or not at all.
    await mongoose.connection.transaction(async (session) => {
        if (claim > 0) await takeSeats(newDate, claim, session);
        await reservation.save({ session });
        if (giveBack > 0) await releaseSeats(oldDate, giveBack, session);
    });
}
module.exports = { applyEdit };