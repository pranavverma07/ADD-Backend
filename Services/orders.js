const { Medicine, Order, Patient } = require("../Models")
const { transaction, nextId } = require("../db")
const Problem = require("../problem")
const clock = require("../clock")
const input = require("./input")
const medicines = require("./medicines")
const prescriptions = require("./prescriptions")
const { notify } = require("./notifications")
const { randomCode } = require("./secrets")

const view = (order) => ({
  id: order._id,
  items: order.items.map(({ name, packLabel, packs, price }) => ({ name, packLabel, packs, price })),
  total: order.items.reduce((sum, item) => sum + item.packs * item.price, 0),
  status: order.status,
  pickupCode: order.pickupCode,
  createdAt: order.createdAt,
  collectedAt: order.collectedAt ?? null,
  prescriptionId: order.prescription ?? null,
  payment: order.payment,
})

const list = async (user) => (await Order.find({ patient: user.id }).sort({ _id: -1 }).lean()).map(view)

/** What a prescription contains, if [user] may still use it. */
async function fromPrescription(user, id, session) {
  const [prescription] = await prescriptions.find({ _id: input.id(id), patient: user.id }, session)
  if (!prescription) throw new Problem(404, "Prescription not found.")
  if (prescription.status === "EXPIRED") throw new Problem(409, "This prescription has expired. Please see your doctor again.")
  if (prescription.status !== "ACTIVE") throw new Problem(409, "This prescription has already been used.")
  return prescription.items.map(({ medicine, packs }) => ({ medicine: { ...medicine, _id: medicine.id }, packs }))
}

/** What is in a cart, if all of it may be bought without a prescription. */
async function fromCart(items, session) {
  if (!Array.isArray(items) || items.length === 0) throw new Problem(400, "Your cart is empty.")
  if (new Set(items.map((it) => Number(it?.medicineId))).size !== items.length) throw new Problem(400, "The same medicine is listed twice.")
  const lines = []
  for (const line of items) {
    const medicine = await medicines.byId(line?.medicineId, session)
    const name = medicines.title(medicine)
    if (medicine.prescriptionOnly) throw new Problem(403, `${name} needs a doctor's prescription.`)
    if (!Number.isInteger(line.packs) || line.packs < 1 || line.packs > medicine.maxPacks) {
      throw new Problem(400, `You can buy 1 to ${medicine.maxPacks} packs of ${name} at a time.`)
    }
    lines.push({ medicine, packs: line.packs })
  }
  return lines
}

/**
 * Places and pays for an order in one step. Payment is simulated: no money moves. A real payment gateway
 * would have to confirm the payment before the order is saved here.
 */
async function place(user, form) {
  const requestId = input.text(form.requestId, "a request ID", 64)
  if (!["UPI", "CARD"].includes(form.payment)) throw new Problem(400, "Choose how to pay.")
  // The app sends the same request ID again when it did not get an answer. That must not buy twice.
  const earlier = () => Order.findOne({ patient: user.id, requestId }).lean()
  const before = await earlier()
  if (before) return view(before)

  try {
    return await transaction(async (session) => {
      const lines = form.prescriptionId != null
        ? await fromPrescription(user, form.prescriptionId, session)
        : await fromCart(form.items, session)
      for (const { medicine, packs } of lines) {
        const taken = await Medicine.updateOne({ _id: medicine._id, stock: { $gte: packs } }, { $inc: { stock: -packs } }, { session })
        if (taken.modifiedCount === 0) {
          throw new Problem(409, `${medicines.title(medicine)} is out of stock. Only ${medicine.stock} left, and you need ${packs}.`)
        }
      }
      const prescription = form.prescriptionId != null ? Number(form.prescriptionId) : undefined
      const [order] = await Order.create([{
        _id: await nextId("order", session),
        patient: user.id,
        requestId,
        prescription,
        prescriptionInUse: prescription && String(prescription),
        items: lines.map(({ medicine, packs }) => ({
          medicine: medicine._id, name: medicines.title(medicine), packLabel: medicines.packLabel(medicine), packs, price: medicine.price,
        })),
        pickupCode: randomCode(8),
        payment: form.payment,
        createdAt: clock.now(),
      }], { session })
      return view(order)
    })
  } catch (error) {
    if (error.keyPattern?.requestId) return view(await earlier())
    if (error.keyPattern?.prescriptionInUse) throw new Problem(409, "This prescription has already been used.")
    throw error
  }
}

/** Puts the medicines back on the shelf and lets a prescription be used again. */
const cancel = (user, id) => transaction(async (session) => {
  const order = await Order.findOne({ _id: input.id(id), patient: user.id }).session(session)
  if (!order) throw new Problem(404, "Order not found.")
  if (order.status !== "READY") throw new Problem(409, "This order can no longer be cancelled.")
  order.set({ status: "CANCELLED", prescriptionInUse: undefined })
  await order.save({ session })
  for (const { medicine, packs } of order.items) {
    await Medicine.updateOne({ _id: medicine }, { $inc: { stock: packs } }, { session })
  }
  return view(order)
})

// ---------- kiosk ----------

async function byPickupCode(value, session = null) {
  const order = await Order.findOne({ pickupCode: input.code(value) }).session(session)
  if (!order) throw new Problem(404, "We don't know this code. Check it and try again.")
  if (order.status === "COLLECTED") throw new Problem(409, "This order has already been collected.")
  if (order.status === "CANCELLED") throw new Problem(409, "This order was cancelled.")
  return order
}

/** All a kiosk needs to know, and no more: no surname, phone number or diagnosis. */
async function kioskView(order, session = null) {
  const patient = await Patient.findById(order.patient).select("name").session(session).lean()
  return {
    orderId: order._id,
    firstName: patient.name.split(" ")[0],
    items: order.items.map(({ medicine, name, packLabel, packs }) => ({ medicineId: medicine, name, packLabel, packs })),
    status: order.status,
  }
}

const lookup = async (code) => kioskView(await byPickupCode(code))

/** Hands the order out. A second call with the same code is refused, so nothing is given out twice. */
const dispense = (code) => transaction(async (session) => {
  const order = await byPickupCode(code, session)
  order.set({ status: "COLLECTED", collectedAt: clock.now() })
  await order.save({ session })
  await notify("PATIENT", order.patient, "Medicines collected",
    `Order #${order._id} was collected at the kiosk. Get well soon!`, `order/${order._id}`, session)
  return kioskView(order, session)
})

module.exports = { list, place, cancel, lookup, dispense }
