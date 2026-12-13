const mongoose = require('mongoose');
const createError = require('http-errors');
const User = require('../models/user');
const wrap = require('../utils/wrap');

const MAX_IDS = 100;   // the largest page the staff list can request

exports.lookupUsers = wrap(async (req, res) => {
	const { ids } = req.body ?? {};
	if (!Array.isArray(ids) || ids.length > MAX_IDS
		|| !ids.every(id => typeof id === 'string' && mongoose.isValidObjectId(id))) {
		throw createError(400, `ids must be an array of at most ${MAX_IDS} user ids`);
	}

	const users = await User.find({ _id: { $in: ids } }, 'username email').lean();
	res.json({ users: users.map(u => ({ _id: u._id, username: u.username, email: u.email })) });
})