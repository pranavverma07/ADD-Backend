const mongoose = require("mongoose")
const os = require("os")
const { connect } = require("./db")
const app = require("./app")
const medicines = require("./Services/medicines")
const { clinicCode, kioskKey } = require("./Services/secrets")

/** Connects to the database, starts listening, and prints what people need to get going. */
async function start(uri, port) {
  await connect(uri)
  await medicines.addSamples()
  const server = await new Promise((resolve, reject) => {
    const listening = app.listen(port, (error) => (error ? reject(error) : resolve(listening)))
  })
  const actual = server.address().port
  const addresses = Object.values(os.networkInterfaces()).flat().filter((it) => it.family === "IPv4" && !it.internal)
  console.log([
    "",
    "ADD server",
    "  Server address to enter in the app:",
    ...addresses.map((it) => `    http://${it.address}:${actual}`),
    `    http://10.0.2.2:${actual}   (Android emulator on this computer)`,
    `  Kiosk screen:            http://localhost:${actual}/kiosk`,
    `  Kiosk key:               ${await kioskKey()}`,
    `  Clinic code for doctors: ${await clinicCode()}`,
  ].join("\n"))

  const stop = () => server.close(async () => {
    await mongoose.disconnect()
    process.exit(0)
  })
  process.once("SIGINT", stop)
  process.once("SIGTERM", stop)
  return server
}

module.exports = start
