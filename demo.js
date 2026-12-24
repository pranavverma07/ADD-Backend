/*
 * Starts everything with a temporary database on this computer and sample accounts. No MongoDB account is
 * needed. The first run downloads MongoDB, which takes a few minutes. Everything is gone when it stops.
 */
const { MongoMemoryReplSet } = require("mongodb-memory-server-core")
const start = require("./start")
const accounts = require("./Services/accounts")
const { clinicCode } = require("./Services/secrets")

const PASSWORD = "demo1234"
const DOCTORS = [
  ["Asha Rao", "General physician"],
  ["Vikram Shah", "Dermatologist"],
  ["Meera Iyer", "Paediatrician"],
  ["Arjun Nair", "Cardiologist"],
]

async function demo() {
  console.log("Starting a temporary database...")
  const database = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  await start(database.getUri("add"), process.env.PORT || 7000)
  for (const [index, [name, specialization]] of DOCTORS.entries()) {
    await accounts.signUpDoctor({
      name, specialization, registrationNumber: `DEMO-${index + 1}`, clinicCode: await clinicCode(), password: PASSWORD,
    })
  }
  await accounts.signUpPatient({ name: "Demo Patient", phone: "9000000001", password: PASSWORD })
  console.log(`  Demo patient:            phone 9000000001, password ${PASSWORD}`)
  console.log(`  Demo doctors:            registration DEMO-1 to DEMO-4, password ${PASSWORD}`)
}

demo().catch((error) => {
  console.error("The demo could not start:", error.message)
  process.exit(1)
})
