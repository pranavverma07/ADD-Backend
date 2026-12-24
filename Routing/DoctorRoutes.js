const router = require("express").Router()
const appointments = require("../Services/appointments")
const prescriptions = require("../Services/prescriptions")
const { doctorOnly } = require("../Middleware/auth")

router.get("/patients/:code", doctorOnly, async (req, res) => res.json(await prescriptions.patientFor(req.user, req.params.code)))
router.post("/prescriptions", doctorOnly, async (req, res) => res.json(await prescriptions.prescribe(req.user, req.body)))
router.post("/appointments/:id/complete", doctorOnly, async (req, res) => res.json(await appointments.complete(req.user, req.params.id)))

module.exports = router
