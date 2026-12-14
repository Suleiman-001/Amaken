const mongoose = require('mongoose');
mongoose.Promise = global.Promise;

const db = {};

db.mongoose = mongoose;

db.reservation = require("./reservation");
db.slot = require('./slot');


module.exports = db;
