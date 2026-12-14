const mongoose = require('mongoose');

const SlotSchema = new mongoose.Schema({
    start: { type: Date, required: true, unique: true },
    booked: { type: Number, default: 0, min: 0 }
});

module.exports = mongoose.model('Slot', SlotSchema);