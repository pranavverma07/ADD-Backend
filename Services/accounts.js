const bcrypt = require("bcryptjs")
const crypto = require("crypto")
const { Patient, Doctor, Session } = require("../Models")
const { nextId } = require("../db")
const Problem = require("../problem")
const clock = require("../clock")
const input = require("./input")
const { randomToken, sha256, same, clinicCode, guard } = require("./secrets")

const SESSION_DAYS = 30

const profileOf = (role, account) => role === "PATIENT"
  ? { role, name: account.name, code: account.uniqueId, phone: account.phone_no }
  : { role, name: `Dr. ${account.name}`, code: account.registrationNumber, specialization: account.specialization }

async function startSession(role, account) {
  const token = randomToken()
  const expiresAt = new Date(clock.millis() + SESSION_DAYS * 24 * 60 * 60 * 1000)
  await Session.create({ _id: sha256(token), role, user: account._id, expiresAt })
  return { token, profile: profileOf(role, account) }
}

/** Creates the account, or explains that it already exists. The unique index decides, not an earlier look. */
async function create(model, fields, taken) {
  try {
    return await model.create(fields)
  } catch (error) {
    if (error.code === 11000 && error.keyPattern[taken.field]) throw new Problem(409, taken.message)
    throw error
  }
}

async function signUpPatient(form) {
  const name = input.text(form.name, "your name", 60)
  const phone_no = input.phone(form.phone)
  if (!phone_no) throw new Problem(400, "Enter a 10-digit mobile number.")
  const password = await bcrypt.hash(input.newPassword(form.password), 10)

  for (let attempt = 0; attempt < 10; attempt++) {
    const uniqueId = String(crypto.randomInt(100_000, 1_000_000))
    try {
      const patient = await create(Patient, { _id: await nextId("patient"), uniqueId, name, phone_no, password }, {
        field: "phone_no", message: "This phone number already has an account. Sign in instead.",
      })
      return startSession("PATIENT", patient)
    } catch (error) {
      if (!error.keyPattern?.uniqueId) throw error // Otherwise that patient ID is taken: try another.
    }
  }
  throw new Error("No free patient ID found")
}

async function signUpDoctor(form) {
  const name = input.text(String(form.name ?? "").trim().replace(/^dr\.?\s+/i, ""), "your name", 60)
  const registrationNumber = input.registration(input.text(form.registrationNumber, "your registration number", 30))
  const specialization = input.text(form.specialization, "your specialisation", 60)
  const password = input.newPassword(form.password)

  const attempt = `clinic-code:${registrationNumber}`
  if (guard.isBlocked(attempt)) throw new Problem(429, "Too many wrong attempts. Try again in a minute.")
  if (!same(input.code(form.clinicCode), await clinicCode())) {
    guard.failed(attempt)
    throw new Problem(403, "That clinic code is not right. Ask the clinic for it.")
  }
  const doctor = await create(
    Doctor,
    { _id: await nextId("doctor"), registrationNumber, name, specialization, password: await bcrypt.hash(password, 10) },
    { field: "registrationNumber", message: "This registration number already has an account. Sign in instead." },
  )
  return startSession("DOCTOR", doctor)
}

async function signIn(role, form) {
  const typed = typeof form.login === "string" ? form.login.trim() : ""
  const password = typeof form.password === "string" ? form.password : ""
  const login = role === "DOCTOR" ? input.registration(typed) : input.phone(typed) ?? typed
  const attempt = `${role}:${login}`
  if (guard.isBlocked(attempt)) throw new Problem(429, "Too many wrong passwords. Try again in a minute.")

  const account = role === "DOCTOR"
    ? await Doctor.findOne({ registrationNumber: login }).lean()
    : await Patient.findOne({ $or: [{ phone_no: login }, { uniqueId: login }] }).lean()
  if (!account || !(await bcrypt.compare(password, account.password))) {
    guard.failed(attempt)
    throw new Problem(401, `Wrong ${role === "DOCTOR" ? "registration number" : "phone number, patient ID"} or password.`)
  }
  guard.succeeded(attempt)
  return startSession(role, account)
}

const signOut = (token) => Session.deleteOne({ _id: sha256(token) })

/** Who a token belongs to: {role, id}, or null. */
async function userFor(token) {
  const session = await Session.findById(sha256(token)).lean()
  // MongoDB removes old sessions about once a minute, so check the date as well.
  if (!session || session.expiresAt.getTime() <= clock.millis()) return null
  return { role: session.role, id: session.user }
}

async function profile(user) {
  const account = await (user.role === "PATIENT" ? Patient : Doctor).findById(user.id).lean()
  if (!account) throw new Problem(401, "Please sign in again.")
  return profileOf(user.role, account)
}

module.exports = { signUpPatient, signUpDoctor, signIn, signOut, userFor, profile }
