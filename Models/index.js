const mongoose = require("mongoose")

/*
 * Every record has a short number as its _id (see nextId in db.js).
 *
 * Fields marked "lock" exist only for their unique index. They are removed when the thing they lock becomes
 * free again, for example the time of a cancelled visit. MongoDB then refuses a second one by itself.
 */
const { Schema } = mongoose
const id = { type: Number, required: true }
const text = { type: String, required: true }
const lock = { type: String, unique: true, sparse: true }

const define = (name, fields, indexes = []) => {
  const schema = new Schema({ _id: id, ...fields }, { versionKey: false })
  indexes.forEach(([keys, options]) => schema.index(keys, options))
  return mongoose.model(name, schema)
}

const Patient = define("patient", {
  uniqueId: { ...text, unique: true },
  name: text,
  phone_no: { ...text, unique: true },
  password: text,
})

const Doctor = define("doctor", {
  registrationNumber: { ...text, unique: true },
  name: text,
  specialization: text,
  password: text,
})

const Medicine = define("medicine", {
  name: text,
  strength: String,
  category: text,
  uses: text,
  ingredients: [String],
  unit: text,
  unitsPerPack: { type: Number, required: true },
  price: { type: Number, required: true },
  prescriptionOnly: { type: Boolean, required: true },
  maxPacks: { type: Number, required: true },
  stock: { type: Number, required: true, min: 0 },
})

const Appointment = define("appointment", {
  patient: { type: Number, ref: "patient", required: true, index: true },
  doctor: { type: Number, ref: "doctor", required: true, index: true },
  start: text,
  reason: text,
  status: { type: String, enum: ["BOOKED", "COMPLETED", "CANCELLED"], default: "BOOKED" },
  prescription: Number,
  doctorTime: lock,
  patientTime: lock,
})

const Prescription = define("prescription", {
  doctor: { type: Number, ref: "doctor", required: true, index: true },
  patient: { type: Number, ref: "patient", required: true, index: true },
  diagnosis: text,
  advice: String,
  issuedAt: text,
  validUntil: text,
  items: [new Schema({
    medicine: { type: Number, ref: "medicine", required: true },
    morning: Number,
    afternoon: Number,
    night: Number,
    days: Number,
    food: { type: String, enum: ["AFTER", "BEFORE", "ANY"] },
    packs: Number,
  }, { _id: false })],
})

const Order = define("order", {
  patient: { type: Number, ref: "patient", required: true },
  requestId: text,
  prescription: Number,
  prescriptionInUse: lock,
  // Copied at the time of the order, so that later price changes do not rewrite old orders.
  items: [new Schema({ medicine: Number, name: String, packLabel: String, packs: Number, price: Number }, { _id: false })],
  status: { type: String, enum: ["READY", "COLLECTED", "CANCELLED"], default: "READY" },
  pickupCode: { ...text, unique: true },
  payment: { type: String, enum: ["UPI", "CARD"], required: true },
  createdAt: text,
  collectedAt: String,
}, [[{ patient: 1, requestId: 1 }, { unique: true }]])

const Notification = define("notification", {
  role: text,
  user: { type: Number, required: true },
  title: text,
  body: text,
  link: text,
  createdAt: text,
  read: { type: Boolean, default: false },
}, [[{ role: 1, user: 1, _id: -1 }]])

/** _id is a hash of the token, so a copy of the database cannot be used to sign in. */
const Session = mongoose.model("session", new Schema({
  _id: String,
  role: text,
  user: { type: Number, required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
}, { versionKey: false }))

const Setting = mongoose.model("setting", new Schema({ _id: String, value: text }, { versionKey: false }))

module.exports = { Patient, Doctor, Medicine, Appointment, Prescription, Order, Notification, Session, Setting }
