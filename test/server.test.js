const { after, before, beforeEach, test } = require("node:test")
const assert = require("node:assert/strict")
const mongoose = require("mongoose")
const { MongoMemoryReplSet } = require("mongodb-memory-server-core")

process.env.CLINIC_TIME_ZONE = "UTC"
const app = require("../app")
const clock = require("../clock")
const { connect } = require("../db")
const medicines = require("../Services/medicines")
const { clinicCode, guard, kioskKey } = require("../Services/secrets")

/*
 * These tests talk to the server over HTTP, like the app and the kiosk do, with a real MongoDB behind it.
 * Each one starts on Monday 5 January 2026 at 9:00, with one patient, one doctor and full shelves.
 */
const START = Date.parse("2026-01-05T09:00:00Z")
const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

let database, server, address, time, patient, doctor, clinic, key

before(async () => {
  database = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  await connect(database.getUri("add"))
  clock.setClock(() => time)
  server = await new Promise((resolve) => { const it = app.listen(0, () => resolve(it)) })
  address = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  server?.close()
  server?.closeAllConnections()
  await mongoose.disconnect()
  await database?.stop()
})

beforeEach(async () => {
  time = START
  for (const model of Object.values(mongoose.models)) await model.deleteMany({})
  await medicines.addSamples()
  clinic = await clinicCode()
  key = await kioskKey()
  patient = await signUp("Ravi Kumar", "98765 43210")
  doctor = await signUpDoctor("Dr. Asha Rao", "mci-1")
})

// ---------- helpers ----------

async function send(method, path, { token, body, headers } = {}) {
  const response = await fetch(address + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  return { status: response.status, body: text && JSON.parse(text) }
}

async function ok(promise) {
  const { status, body } = await promise
  assert.ok(status < 300, `${status}: ${JSON.stringify(body)}`)
  return body
}

async function fails(status, promise) {
  const answer = await promise
  assert.equal(answer.status, status, JSON.stringify(answer.body))
  assert.equal(typeof answer.body.error, "string")
  return answer.body.error
}

const get = (who, path) => send("GET", `/api${path}`, { token: who?.token })
const post = (who, path, body) => send("POST", `/api${path}`, { token: who?.token, body })
const kiosk = (action, code) => send("POST", `/api/kiosk/${action}`, { headers: { "X-Kiosk-Key": key }, body: { code } })

const signUp = (name, phone) => ok(post(null, "/patient/signup", { name, phone, password: "password1" }))
const signUpDoctor = (name, registrationNumber) =>
  ok(post(null, "/doctor/signup", { name, registrationNumber, specialization: "Physician", clinicCode: clinic, password: "password1" }))

const doctorId = async () => (await ok(get(patient, "/doctors"))).find((it) => it.name === "Dr. Asha Rao").id
const book = async (who = patient, start = "2026-01-05T10:00") =>
  post(who, "/appointments", { doctorId: await doctorId(), start, reason: "Fever" })
const item = (medicineId, changes) => ({ medicineId, morning: 1, afternoon: 0, night: 1, days: 7, food: "AFTER", ...changes })
const prescribe = (items = [item(9), item(1, { days: 3 })], appointmentId = null, who = doctor) => post(who, "/prescriptions", {
  appointmentId, patientCode: appointmentId ? null : patient.profile.code, diagnosis: "Infection", advice: "Rest", items,
})
let requests = 0
const buy = (items, requestId = `r${++requests}`) => post(patient, "/orders", { requestId, items, payment: "UPI" })
const fill = (prescriptionId, who = patient) => post(who, "/orders", { requestId: `r${++requests}`, prescriptionId, payment: "CARD" })
const stock = async (id) => (await ok(get(patient, "/medicines"))).find((it) => it.id === id).stock
const statuses = (answers) => answers.map((it) => it.status).sort()

// ---------- tests ----------

test("the whole journey from appointment to kiosk", async () => {
  const visit = await ok(book())
  assert.equal(visit.status, "BOOKED")
  const [news] = await ok(get(doctor, "/notifications"))
  assert.equal(news.body, "Ravi Kumar booked on Mon 5 Jan at 10:00 AM.")

  const prescription = await ok(prescribe(undefined, visit.id))
  assert.equal(prescription.doctorName, "Dr. Asha Rao")
  // 2 a day for 7 days is 14 tablets: two packs of 10. 6 tablets fit in one pack of 15.
  assert.deepEqual(prescription.items.map((it) => it.packs), [2, 1])
  const [done] = await ok(get(patient, "/appointments"))
  assert.equal(done.status, "COMPLETED")
  assert.equal(done.prescriptionId, prescription.id)
  assert.equal((await ok(get(patient, "/notifications")))[0].link, `prescription/${prescription.id}`)

  const order = await ok(fill(prescription.id))
  assert.equal(order.total, 204 * 2 + 31)
  assert.equal(await stock(9), 28)
  assert.equal((await ok(get(patient, "/prescriptions")))[0].status, "ORDERED")

  const typed = `${order.pickupCode.slice(0, 4)}-${order.pickupCode.slice(4)}`.toLowerCase()
  const shown = await ok(kiosk("lookup", typed))
  assert.deepEqual(Object.keys(shown).sort(), ["firstName", "items", "orderId", "status"])
  assert.equal(shown.firstName, "Ravi")
  assert.equal((await ok(kiosk("dispense", typed))).status, "COLLECTED")
  await fails(409, kiosk("dispense", typed))
  assert.equal((await ok(get(patient, "/prescriptions")))[0].status, "COLLECTED")
  assert.equal((await ok(get(patient, "/orders")))[0].collectedAt, "2026-01-05T09:00")
  assert.equal((await ok(get(patient, "/notifications")))[0].title, "Medicines collected")
})

test("prescription medicines cannot be bought without a prescription", async () => {
  assert.equal(await fails(403, buy([{ medicineId: 9, packs: 1 }])), "Augmentin 625 Duo needs a doctor's prescription.")
  await fails(403, buy([{ medicineId: 1, packs: 1 }, { medicineId: 9, packs: 1 }]))
  assert.equal(await stock(1), 50)
  assert.deepEqual(await ok(get(patient, "/orders")), [])
})

test("pack limits apply without a prescription", async () => {
  for (const packs of [3, 0, -1, 1.5, "2", null]) await fails(400, buy([{ medicineId: 1, packs }]))
  await fails(400, buy([{ medicineId: 1, packs: 2 }, { medicineId: 1, packs: 2 }]))
  await fails(400, buy([]))
  await fails(400, buy(undefined))
  assert.equal((await ok(buy([{ medicineId: 1, packs: 2 }]))).total, 62)
})

test("retrying a checkout does not buy twice", async () => {
  const answers = await Promise.all(Array.from({ length: 5 }, () => ok(buy([{ medicineId: 4, packs: 1 }], "same"))))
  assert.equal(new Set(answers.map((it) => it.pickupCode)).size, 1)
  assert.equal(await stock(4), 49)
})

test("a prescription is used once, but cancelling the order frees it", async () => {
  const { id } = await ok(prescribe())
  const answers = await Promise.all([fill(id), fill(id), fill(id)])
  assert.deepEqual(statuses(answers), [200, 409, 409])
  const order = answers.find((it) => it.status === 200).body
  await ok(post(patient, `/orders/${order.id}/cancel`))
  assert.equal(await stock(9), 30)
  await fails(409, kiosk("dispense", order.pickupCode))
  await fails(409, post(patient, `/orders/${order.id}/cancel`))
  const again = await ok(fill(id))
  await ok(kiosk("dispense", again.pickupCode))
  await fails(409, post(patient, `/orders/${again.id}/cancel`))
  await fails(409, fill(id))
})

test("two kiosks cannot hand out the same order", async () => {
  const { pickupCode } = await ok(buy([{ medicineId: 1, packs: 1 }]))
  const answers = await Promise.all(Array.from({ length: 6 }, () => kiosk("dispense", pickupCode)))
  assert.deepEqual(statuses(answers), [200, 409, 409, 409, 409, 409])
  assert.equal((await ok(get(patient, "/notifications"))).length, 1)
})

test("a prescription lasts 30 days", async () => {
  const { id } = await ok(prescribe())
  time += 30 * DAY
  patient = await ok(post(null, "/patient/login", { login: "9876543210", password: "password1" }))
  assert.equal((await ok(get(patient, "/prescriptions")))[0].status, "ACTIVE")
  time += DAY
  assert.equal((await ok(get(patient, "/prescriptions")))[0].status, "EXPIRED")
  await fails(409, fill(id))
})

test("an order that is too big changes nothing", async () => {
  // 4 + 4 a day for 90 days is 720 tablets: 72 packs, and only 30 are in stock.
  const { id } = await ok(prescribe([item(1, { days: 3 }), item(9, { days: 90, morning: 4, night: 4 })]))
  await fails(409, fill(id))
  assert.equal(await stock(1), 50)
  assert.equal(await stock(9), 30)
  assert.equal((await ok(get(patient, "/prescriptions")))[0].status, "ACTIVE")
})

test("the last packs are sold only once", async () => {
  await mongoose.models.medicine.updateOne({ _id: 1 }, { stock: 3 })
  const answers = await Promise.all(Array.from({ length: 5 }, () => buy([{ medicineId: 1, packs: 1 }])))
  assert.deepEqual(statuses(answers), [200, 200, 200, 409, 409])
  assert.equal(await stock(1), 0)
})

test("prescriptions are checked", async () => {
  const wrong = [
    [], null, [null], [item(9), item(9)], [item(9, { morning: 0, night: 0 })], [item(9, { morning: -1 })], [item(9, { morning: 5 })],
    [item(9, { days: 0 })], [item(9, { days: 91 })], [item(9, { food: "MAYBE" })],
  ]
  for (const items of wrong) await fails(400, prescribe(items))
  await fails(404, prescribe([item(999)]))
  await fails(403, prescribe([item(9)], null, patient))
  await fails(400, post(doctor, "/prescriptions", { diagnosis: "Cold", items: [item(9)] }))
  await fails(404, post(doctor, "/prescriptions", { patientCode: "1", diagnosis: "Cold", items: [item(9)] }))
  // A failed prescription must leave its visit open.
  const visit = await ok(book())
  await fails(404, prescribe([item(9), item(999)], visit.id))
  assert.equal((await ok(get(patient, "/appointments")))[0].status, "BOOKED")
  assert.deepEqual(await ok(get(patient, "/prescriptions")), [])
  assert.deepEqual(await ok(get(patient, "/notifications")), [])
})

test("visit times are half-hourly, in the future, and never double-booked", async () => {
  const slots = async () => ok(get(patient, `/doctors/${await doctorId()}/slots`))
  time += 75 * MINUTE // 10:15
  const days = await slots()
  assert.equal(days[0].times[0], "10:30")
  assert.equal(days[0].times.at(-1), "17:30")
  assert.ok(!days.some((it) => it.date === "2026-01-11"), "closed on Sunday")
  for (const start of ["2026-01-05T10:00", "2026-01-06T10:07", "2026-02-20T10:00", "nonsense", null]) await fails(409, book(patient, start))

  const others = await Promise.all(Array.from({ length: 6 }, (_, i) => signUp(`Patient ${i}`, `987654330${i}`)))
  const answers = await Promise.all(others.map((it) => book(it, "2026-01-06T10:00")))
  assert.deepEqual(statuses(answers), [200, 409, 409, 409, 409, 409])
  assert.ok(!(await slots()).find((it) => it.date === "2026-01-06").times.includes("10:00"))
})

test("a patient cannot be in two places at once", async () => {
  const second = await signUpDoctor("Vikram Shah", "mci-2")
  assert.equal(second.profile.name, "Dr. Vikram Shah")
  const other = (await ok(get(patient, "/doctors"))).find((it) => it.name === "Dr. Vikram Shah").id
  await ok(book())
  const error = await fails(409, post(patient, "/appointments", { doctorId: other, start: "2026-01-05T10:00", reason: "Rash" }))
  assert.equal(error, "You already have an appointment at this time.")
})

test("cancelling a visit frees the time and tells the other person", async () => {
  const visit = await ok(book())
  await ok(post(doctor, `/appointments/${visit.id}/cancel`))
  assert.equal((await ok(get(patient, "/notifications")))[0].title, "Appointment cancelled")
  await fails(409, prescribe(undefined, visit.id))
  const second = await ok(book())
  await ok(post(patient, `/appointments/${second.id}/cancel`))
  assert.equal((await ok(get(doctor, "/notifications")))[0].title, "Appointment cancelled")
  const third = await ok(book())
  time += 120 * MINUTE
  await fails(409, post(patient, `/appointments/${third.id}/cancel`))
  await ok(post(doctor, `/appointments/${third.id}/complete`))
  await fails(409, post(doctor, `/appointments/${third.id}/complete`))
})

test("people only see and change what is theirs", async () => {
  const stranger = await signUp("Sita", "9876543211")
  const otherDoctor = await signUpDoctor("Vik", "mci-2")
  const visit = await ok(book())
  await fails(404, post(stranger, `/appointments/${visit.id}/cancel`))
  await fails(404, post(otherDoctor, `/appointments/${visit.id}/complete`))
  await fails(404, prescribe(undefined, visit.id, otherDoctor))
  const prescription = await ok(prescribe(undefined, visit.id))
  await fails(404, fill(prescription.id, stranger))
  const order = await ok(fill(prescription.id))
  await fails(404, post(stranger, `/orders/${order.id}/cancel`))
  for (const path of ["/prescriptions", "/orders", "/appointments", "/notifications"]) {
    assert.deepEqual(await ok(get(stranger, path)), [])
  }
  const code = patient.profile.code
  assert.equal((await ok(get(doctor, `/patients/${code}`))).history.length, 1)
  assert.deepEqual((await ok(get(otherDoctor, `/patients/${code}`))).history, [])
  await fails(403, get(stranger, `/patients/${code}`))
  await fails(403, get(doctor, "/orders"))
  await fails(403, post(patient, `/appointments/${visit.id}/complete`))
  for (const path of ["/me", "/medicines", "/doctors", "/appointments", "/prescriptions", "/orders", "/notifications"]) {
    await fails(401, get(null, path))
  }
})

test("accounts are checked", async () => {
  const form = { name: "Ravi", phone: "9876543212", password: "password1" }
  await fails(409, post(null, "/patient/signup", { ...form, phone: "+91 98765-43210" }))
  for (const wrong of [{ phone: "12345" }, { password: "short" }, { password: "é".repeat(40) }, { name: "  " }, { name: { a: 1 } }]) {
    await fails(400, post(null, "/patient/signup", { ...form, ...wrong }))
  }
  const fake = { name: "Fake", registrationNumber: "mci-9", specialization: "Any", clinicCode: "WRONG", password: "password1" }
  await fails(403, post(null, "/doctor/signup", fake))
  await fails(409, post(null, "/doctor/signup", { ...fake, registrationNumber: "MCI-1", clinicCode: clinic }))
  await fails(401, post(null, "/doctor/login", { login: patient.profile.code, password: "password1" }))

  const login = (value) => post(null, "/patient/login", { login: value, password: "password1" })
  assert.deepEqual((await ok(login(patient.profile.code))).profile, patient.profile)
  const session = await ok(login("+919876543210"))
  assert.deepEqual(await ok(get(session, "/me")), { role: "PATIENT", name: "Ravi Kumar", code: patient.profile.code, phone: "9876543210" })
  assert.equal((await post(session, "/logout")).status, 204)
  await fails(401, get(session, "/me"))
  await fails(401, get({ token: "made-up" }, "/me"))
  time += 31 * DAY
  await fails(401, get(patient, "/me"))
})

test("search commands sent in place of text are refused", async () => {
  await fails(401, post(null, "/patient/login", { login: { $ne: null }, password: { $ne: null } }))
  await fails(401, post(null, "/patient/login", {}))
  await fails(404, kiosk("lookup", { $ne: null }))
  await fails(404, fill({ $gt: 0 }))
  await fails(400, buy([{ medicineId: 1, packs: 1 }], { $ne: null }))
})

test("five wrong passwords block the login for a minute", async () => {
  const login = (password) => post(null, "/patient/login", { login: "9876543210", password })
  for (let i = 0; i < 5; i++) await fails(401, login("wrong"))
  await fails(429, login("password1"))
  time += 61_000
  await ok(login("password1"))
  assert.equal(guard.isBlocked("PATIENT:9876543210"), false)
})

test("notifications can be marked as read", async () => {
  await ok(prescribe())
  const [news] = await ok(get(patient, "/notifications"))
  assert.equal(news.read, false)
  assert.ok((await ok(post(patient, "/notifications/read", { upTo: news.id }))).every((it) => it.read))
})

test("the kiosk needs its key, and can be refilled", async () => {
  await fails(401, send("POST", "/api/kiosk/lookup", { body: { code: "ABCD2345" } }))
  await fails(401, send("GET", "/api/kiosk/stock", { headers: { "X-Kiosk-Key": "wrong" } }))
  await fails(404, kiosk("lookup", "ABCD2345"))
  const headers = { "X-Kiosk-Key": key }
  assert.equal((await ok(send("GET", "/api/kiosk/stock", { headers }))).length, 14)
  assert.equal((await ok(send("POST", "/api/kiosk/restock", { headers, body: { medicineId: 9, packs: 20 } }))).stock, 50)
  await fails(400, send("POST", "/api/kiosk/restock", { headers, body: { medicineId: 9, packs: -5 } }))
})

test("bad requests get a readable answer, and the kiosk page is served", async () => {
  const broken = await fetch(`${address}/api/patient/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{" })
  assert.equal(broken.status, 400)
  assert.deepEqual(await broken.json(), { error: "The server could not read that request." })
  await fails(404, get(patient, "/nothing-here"))
  const page = await fetch(`${address}/kiosk`)
  assert.equal(page.status, 200)
  assert.match(await page.text(), /jsQR\.js/)
})
