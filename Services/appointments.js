const { Appointment, Doctor } = require("../Models")
const { transaction, nextId } = require("../db")
const Problem = require("../problem")
const clock = require("../clock")
const input = require("./input")
const { notify } = require("./notifications")

/** Every half hour from 10:00 to 13:00 and from 15:00 to 18:00. */
const VISIT_TIMES = [10, 11, 12, 15, 16, 17].flatMap((hour) => [`${hour}:00`, `${hour}:30`])

const view = (visit) => ({
  id: visit._id,
  doctorName: `Dr. ${visit.doctor.name}`,
  specialization: visit.doctor.specialization,
  patientName: visit.patient.name,
  patientCode: visit.patient.uniqueId,
  start: visit.start,
  reason: visit.reason,
  status: visit.status,
  prescriptionId: visit.prescription ?? null,
})

/** One lookup at a time ("ordered"), because a transaction cannot run several at once. */
const people = [{ path: "doctor", select: "name specialization", ordered: true }, { path: "patient", select: "name uniqueId" }]

async function doctors() {
  const found = await Doctor.find().sort({ name: 1 }).lean()
  return found.map((doctor) => ({ id: doctor._id, name: `Dr. ${doctor.name}`, specialization: doctor.specialization }))
}

/** Free times for the next seven days. Days with none left are listed with no times. */
async function slots(value) {
  const doctor = input.id(value)
  if (!(await Doctor.exists({ _id: doctor }))) throw new Problem(404, "Doctor not found.")
  const now = clock.now()
  const booked = await Appointment.find({ doctor, status: { $ne: "CANCELLED" }, start: { $gt: now } }).select("start").lean()
  const taken = new Set(booked.map((visit) => visit.start))
  return Array.from({ length: 8 }, (_, day) => clock.addDays(clock.today(), day))
    .filter((date) => !clock.isSunday(date))
    .map((date) => ({
      date,
      times: VISIT_TIMES.filter((time) => `${date}T${time}` > now && !taken.has(`${date}T${time}`)),
    }))
}

async function list(user) {
  const filter = user.role === "PATIENT" ? { patient: user.id } : { doctor: user.id }
  return (await Appointment.find(filter).sort({ start: 1, _id: 1 }).populate(people).lean()).map(view)
}

/** The visit, if it belongs to [user]. Other people's visits look as if they did not exist. */
async function own(user, value, session) {
  const visit = await Appointment.findOne({
    _id: input.id(value),
    [user.role === "PATIENT" ? "patient" : "doctor"]: user.id,
  }).session(session).populate(people)
  if (!visit) throw new Problem(404, "Appointment not found.")
  return visit
}

function mustBeOpen(visit) {
  if (visit.status !== "BOOKED") throw new Problem(409, "This appointment is already closed.")
}

async function book(user, form) {
  const reason = input.text(form.reason, "a reason for the visit", 300)
  const doctor = input.id(form.doctorId)
  const [date, time] = String(form.start).split("T")
  const day = (await slots(doctor)).find((it) => it.date === date)
  if (!day?.times.includes(time)) throw new Problem(409, "That time has just been taken. Choose another one.")
  const start = `${date}T${time}`

  try {
    return await transaction(async (session) => {
      const _id = await nextId("appointment", session)
      const [visit] = await Appointment.create([{
        _id, patient: user.id, doctor, start, reason, doctorTime: `${doctor} ${start}`, patientTime: `${user.id} ${start}`,
      }], { session })
      await visit.populate(people)
      await notify("DOCTOR", doctor, "New appointment", `${visit.patient.name} booked ${clock.friendly(start)}.`, "appointments", session)
      return view(visit)
    })
  } catch (error) {
    if (error.keyPattern?.patientTime) throw new Problem(409, "You already have an appointment at this time.")
    if (error.keyPattern?.doctorTime) throw new Problem(409, "That time has just been taken. Choose another one.")
    throw error
  }
}

const cancel = (user, id) => transaction(async (session) => {
  const visit = await own(user, id, session)
  mustBeOpen(visit)
  if (user.role === "PATIENT" && visit.start <= clock.now()) throw new Problem(409, "This appointment has already started.")
  visit.set({ status: "CANCELLED", doctorTime: undefined, patientTime: undefined })
  await visit.save({ session })
  const when = clock.friendly(visit.start)
  if (user.role === "PATIENT") {
    await notify("DOCTOR", visit.doctor._id, "Appointment cancelled", `${visit.patient.name} cancelled the visit ${when}.`, "appointments", session)
  } else {
    await notify("PATIENT", visit.patient._id, "Appointment cancelled",
      `Dr. ${visit.doctor.name} had to cancel the visit ${when}. Please book another time.`, "appointments", session)
  }
  return view(visit)
})

/** For a visit that ends without any medicine. Writing a prescription completes a visit by itself. */
const complete = (user, id) => transaction(async (session) => {
  const visit = await own(user, id, session)
  mustBeOpen(visit)
  visit.set({ status: "COMPLETED", patientTime: undefined })
  await visit.save({ session })
  return view(visit)
})

module.exports = { people, doctors, slots, list, own, mustBeOpen, book, cancel, complete }
