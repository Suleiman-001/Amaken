const createError = require('http-errors');
const mongoose = require('mongoose')
const Reservation = require('../models/reservation');
const { assertOnSlotGrid, takeSeats, releaseSeats } = require('../services/availability.service');
const wrap = require('../utils/wrap');
const { TIMEZONE } = require('../config/booking.config');
const { paginatedList } = require('../services/paginatedList.service');
const { applyEdit } = require('../services/applyEdit.service');
const { combineDateTime } = require('../utils/datetime');
const { attachUsers } = require('../services/userDirectory.service');

const ALLOWED_FIELDS = ['name', 'date', 'people', 'phoneNumber', 'email', 'event'];


function pickAllowed(body = {}, fields = ALLOWED_FIELDS) {
    const data = {};
    for (const key of fields) {
        if (body[key] !== undefined) {
            data[key] = body[key];
        }
    }
    return data;
}

function requireValidId(id) {
    if (!mongoose.isValidObjectId(id)) {
        throw createError(400, 'Invalid reservation id');
    }
}

module.exports.index = wrap(async (req, res) => {

    res.json(await paginatedList({ user: req.userId }, req.query));;
});


module.exports.newReservation = wrap(async (req, res) => {
    const { date, time, people } = req.body;
    const start = combineDateTime(date, time, TIMEZONE);

    const reservation = new Reservation({
        ...pickAllowed(req.body),
        date: start,
        people,
        user: req.userId
    });

    await reservation.validate();
    assertOnSlotGrid(reservation.date);

    await mongoose.connection.transaction(async (session) => {
        await takeSeats(reservation.date, reservation.people, session);
        await reservation.save({ session });
    });
    res.status(201).json(reservation);        // outside the callback: runs once, after commit
});

module.exports.editReservation = wrap(async (req, res) => {
    const { reservationId } = req.params;
    requireValidId(reservationId);



    const reservation = await Reservation.findOne(
        { _id: reservationId, user: req.userId }
    );
    if (!reservation) throw createError(404, 'Reservation not found');

    await applyEdit(reservation, req.body);
    res.json(reservation);
});

module.exports.showReservation = wrap(async (req, res) => {
    const { reservationId } = req.params;
    requireValidId(reservationId);

    const reservation = await Reservation.findOne({ _id: reservationId, user: req.userId }).lean();
    if (!reservation) throw createError(404, 'Reservation not found');

    res.json(reservation);
});

module.exports.deleteResevation = wrap(async (req, res) => {
    const { reservationId } = req.params;
    requireValidId(reservationId);

    let deleted;
    await mongoose.connection.transaction(async (session) => {
        deleted = await Reservation.findOneAndDelete(
            { _id: reservationId, user: req.userId },
            { session }
        );
        if (!deleted) throw createError(404, 'Reservation not found');   // aborts; not retried
        await releaseSeats(deleted.date, deleted.people, session);
    });
    res.json({ message: 'Reservation deleted successfully' });
});

module.exports.indexAdmin = wrap(async (req, res) => {
    res.json(await paginatedList({}, req.query, { withUser: true }));
});

module.exports.showReservationAdmin = wrap(async (req, res) => {
    const { reservationId } = req.params;
    requireValidId(reservationId);

    const reservation = await Reservation.findById(reservationId).lean();
    if (!reservation) throw createError(404, 'Reservation not found');

    const [withUser] = await attachUsers([reservation]);
    res.json(withUser);
});

module.exports.editReservationAdmin = wrap(async (req, res) => {
    const { reservationId } = req.params;
    requireValidId(reservationId);

    const reservation = await Reservation.findById(reservationId);
    if (!reservation) throw createError(404, 'Reservation not found');

    await applyEdit(reservation, req.body);
    res.json(reservation);
});
module.exports.deleteResevationAdmin = wrap(async (req, res) => {
    const { reservationId } = req.params;
    requireValidId(reservationId);

    let deleted;
    await mongoose.connection.transaction(async (session) => {
        deleted = await Reservation.findOneAndDelete(
            { _id: reservationId },
            { session }
        );
        if (!deleted) throw createError(404, 'Reservation not found');   // aborts; not retried
        await releaseSeats(deleted.date, deleted.people, session);
    });
    res.json({ message: 'Reservation deleted successfully' });
});




