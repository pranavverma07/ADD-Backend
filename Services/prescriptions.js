const { Appointment, Order, Patient, Prescription } = require("../Models")
const { transaction, nextId } = require("../db")
const Problem = require("../problem")
const clock = require("../clock")
const input = require("./input")
const medicines = require("./medicines")
const appointments = require("./appointments")
const { notify } = require("./notifications")

const VALID_DAYS = 30
const FOOD = ["AFTER", "BEFORE", "ANY"]

function statusOf(prescription, order) {
  if (order?.status === "COLLECTED") return "COLLECTED"
  if (order) return "ORDERED"
  return prescription.validUntil < clock.today() ? "EXPIRED" : "ACTIVE"
}

/** Prescriptions matching [filter], newest first, in the shape the app expects. */
async function find(filter, session = null) {
  const found = await Prescription.find(filter).sort({ _id: -1 }).session(session)
    .populate([...appointments.people, { path: "items.medicine" }]).lean()
  const orders = await Order.find({ prescription: { $in: found.map((it) => it._id) }, status: { $ne: "CANCELLED" } })
    .select("prescription status").session(session).lean()
  const orderOf = new Map(orders.map((order) => [order.prescription, order]))
  return found.map((it) => ({
    id: it._id,
    doctorName: `Dr. ${it.doctor.name}`,
    specialization: it.doctor.specialization,
    patientName: it.patient.name,
    patientCode: it.patient.uniqueId,
    diagnosis: it.diagnosis,
    advice: it.advice ?? "",
    issuedAt: it.issuedAt,
    validUntil: it.validUntil,
    status: statusOf(it, orderOf.get(it._id)),
    items: it.items.map((item) => ({ ...item, medicine: medicines.view(item.medicine) })),
    orderId: orderOf.get(it._id)?._id ?? null,
  }))
}

const list = (user) => find(user.role === "PATIENT" ? { patient: user.id } : { doctor: user.id })

async function patientByCode(value, session = null) {
  const patient = await Patient.findOne({ uniqueId: String(value).trim() }).session(session).lean()
  if (!patient) throw new Problem(404, "No patient has this ID.")
  return patient
}

/** Past prescriptions are private: only a doctor this patient has booked or been treated by sees them. */
async function patientFor(user, code) {
  const patient = await patientByCode(code)
  const both = { patient: patient._id, doctor: user.id }
  const known = await Appointment.exists({ ...both, status: { $ne: "CANCELLED" } }) || await Prescription.exists(both)
  return { name: patient.name, code: patient.uniqueId, history: known ? await find({ patient: patient._id }) : [] }
}

function checkItems(items) {
  if (!Array.isArray(items) || items.length === 0) throw new Problem(400, "Add at least one medicine.")
  if (items.length > 10) throw new Problem(400, "A prescription can have at most 10 medicines.")
  const checked = items.map((item) => {
    const { medicineId, morning, afternoon, night, days, food } = item ?? {}
    const doses = [morning, afternoon, night]
    if (!doses.every((dose) => Number.isInteger(dose) && dose >= 0 && dose <= 4) || !Number.isInteger(days) || days < 1 || days > 90) {
      throw new Problem(400, "Doses must be 0 to 4 at a time, for 1 to 90 days.")
    }
    if (morning + afternoon + night === 0) throw new Problem(400, "Choose when each medicine should be taken.")
    if (!FOOD.includes(food)) throw new Problem(400, "Choose before or after food.")
    return { medicineId: input.id(medicineId), morning, afternoon, night, days, food }
  })
  if (new Set(checked.map((it) => it.medicineId)).size !== checked.length) throw new Problem(400, "The same medicine is listed twice.")
  return checked
}

async function prescribe(user, form) {
  const diagnosis = input.text(form.diagnosis, "a diagnosis", 200)
  const advice = input.optionalText(form.advice, "Advice", 500)
  const checked = checkItems(form.items)
  if (form.appointmentId == null && form.patientCode == null) throw new Problem(400, "Choose a patient.")

  return transaction(async (session) => {
    const _id = await nextId("prescription", session)
    let patient
    if (form.appointmentId != null) {
      const visit = await appointments.own(user, form.appointmentId, session)
      appointments.mustBeOpen(visit)
      visit.set({ status: "COMPLETED", patientTime: undefined, prescription: _id })
      await visit.save({ session })
      patient = visit.patient._id
    } else {
      patient = (await patientByCode(form.patientCode, session))._id
    }

    const items = []
    for (const { medicineId, ...dose } of checked) {
      const medicine = await medicines.byId(medicineId, session)
      // The kiosk hands out sealed packs, so round up.
      const packs = Math.ceil(((dose.morning + dose.afternoon + dose.night) * dose.days) / medicine.unitsPerPack)
      items.push({ medicine: medicine._id, ...dose, packs })
    }
    await Prescription.create([{
      _id, doctor: user.id, patient, diagnosis, advice, items,
      issuedAt: clock.now(), validUntil: clock.addDays(clock.today(), VALID_DAYS),
    }], { session })
    const [saved] = await find({ _id }, session)
    await notify("PATIENT", patient, "Your prescription is ready",
      `${saved.doctorName} has prescribed and validated your medicines. Order them now and collect them at the kiosk.`,
      `prescription/${_id}`, session)
    return saved
  })
}

module.exports = { find, list, patientFor, prescribe }
