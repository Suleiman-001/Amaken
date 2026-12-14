const express = require('express');
const controllers = require('../controllers/reservations.controller');
const { authJwt } = require('../middleware');


const router = express.Router();

router.get('/reservation/staff', [authJwt.verifyToken, authJwt.isModOrAdmin], controllers.indexAdmin);

router.route('/reservation')
  .get(authJwt.verifyToken, controllers.index)
  .post(authJwt.verifyToken, controllers.newReservation)

router.route('/reservation/:reservationId')
  .get(authJwt.verifyToken, controllers.showReservation)
  .put(authJwt.verifyToken, controllers.editReservation)
  .delete(authJwt.verifyToken, controllers.deleteResevation)


router.route('/reservation/admin/:reservationId')
  .get([authJwt.verifyToken, authJwt.isModOrAdmin], controllers.showReservationAdmin)
  .put([authJwt.verifyToken, authJwt.isAdmin], controllers.editReservationAdmin)
  .delete([authJwt.verifyToken, authJwt.isAdmin], controllers.deleteResevationAdmin)

module.exports = router;