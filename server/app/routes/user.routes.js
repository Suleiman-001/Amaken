const { authJwt } = require('../middleware');
const setRole = require('../controllers/setRole.controller');
const users = require('../controllers/user.controller');
const express = require('express');

const router = express.Router();

router.get('/users', [authJwt.verifyToken, authJwt.isAdmin], users.listUsers)
router.put('/users/:id/roles', [authJwt.verifyToken, authJwt.isAdmin], setRole.setRole)

module.exports = router
