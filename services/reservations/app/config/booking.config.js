module.exports = {
    CAPACITY: Number(process.env.SLOT_CAPACITY) || 40,  // max guests per slot
    SLOT_MINUTES: 30,
    TIMEZONE: process.env.RESTAURANT_TIMEZONE || 'Europe/Rome'
};