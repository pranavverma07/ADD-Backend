const router = require("express").Router()
const medicines = require("../Services/medicines")
const orders = require("../Services/orders")
const { kiosk } = require("../Middleware/auth")

router.use(kiosk)
router.post("/lookup", async (req, res) => res.json(await orders.lookup(req.body.code)))
router.post("/dispense", async (req, res) => res.json(await orders.dispense(req.body.code)))
router.get("/stock", async (req, res) => res.json(await medicines.list()))
router.post("/restock", async (req, res) => res.json(await medicines.restock(req.body)))

module.exports = router
