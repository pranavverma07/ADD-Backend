const router = require("express").Router()
const appointments = require("../Services/appointments")
const orders = require("../Services/orders")
const { patientOnly } = require("../Middleware/auth")

router.post("/appointments", patientOnly, async (req, res) => res.json(await appointments.book(req.user, req.body)))
router.get("/orders", patientOnly, async (req, res) => res.json(await orders.list(req.user)))
router.post("/orders", patientOnly, async (req, res) => res.json(await orders.place(req.user, req.body)))
router.post("/orders/:id/cancel", patientOnly, async (req, res) => res.json(await orders.cancel(req.user, req.params.id)))

module.exports = router
