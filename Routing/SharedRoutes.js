const router = require("express").Router()
const appointments = require("../Services/appointments")
const medicines = require("../Services/medicines")
const notifications = require("../Services/notifications")
const prescriptions = require("../Services/prescriptions")
const { signedIn } = require("../Middleware/auth")

// Used by patients and doctors. Lists only ever contain what belongs to the person asking.
router.get("/medicines", signedIn, async (req, res) => res.json(await medicines.list()))
router.get("/doctors", signedIn, async (req, res) => res.json(await appointments.doctors()))
router.get("/doctors/:id/slots", signedIn, async (req, res) => res.json(await appointments.slots(req.params.id)))
router.get("/appointments", signedIn, async (req, res) => res.json(await appointments.list(req.user)))
router.post("/appointments/:id/cancel", signedIn, async (req, res) => res.json(await appointments.cancel(req.user, req.params.id)))
router.get("/prescriptions", signedIn, async (req, res) => res.json(await prescriptions.list(req.user)))
router.get("/notifications", signedIn, async (req, res) => res.json(await notifications.list(req.user)))
router.post("/notifications/read", signedIn, async (req, res) => res.json(await notifications.markRead(req.user, req.body.upTo)))

module.exports = router
