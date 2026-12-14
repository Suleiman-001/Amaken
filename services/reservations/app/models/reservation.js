const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const ReservationSchema = new Schema({
    // Reserva
    name: {
        type: String,
        required: [true, 'name is required'],
        trim: true,
        maxlength: [100, 'name is too long']
    },
    date: {
        type: Date,
        required: [true, 'date is required'],
        validate: {
            validator: v => v.getTime() > Date.now(),
            message: 'Date must be in the future'
        },
        index: true
    },
    // for how many people
    people: {
        type: Number,
        required: [true, 'please enter the number of people'],
        min: [1, 'at least 1 person'],
        max: [30, 'too many people for an online reservation'],
        validate: {
            validator: Number.isInteger,
            message: 'people must be a whole number'
        }
    },
    phoneNumber: {
        type: String,
        trim: true,
        match: [/^\+?[0-9 ()-]{6,20}$/, 'invalid phone number']
    },
    email: {
        type: String,
        trim: true,
        lowercase: true,
        match: [/^\S+@\S+\.\S+$/, 'invalid email']
    },
    event: {
        type: String,
        trim: true,
        maxlength: 200
    },
    user: {
        type: mongoose.Schema.Types.ObjectId,
        required: true,
        index: true
    }
}, { timestamps: true }
);

ReservationSchema.index({ date: 1, _id: 1 });

module.exports = mongoose.model('Reservation', ReservationSchema);