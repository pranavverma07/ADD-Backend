const crypto = require("crypto")
const { Setting } = require("../Models")
const clock = require("../clock")

/** No 0/O or 1/I/L, because people read these out and type them at the kiosk. */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"

const randomCode = (length) => Array.from({ length }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join("")
const randomToken = () => crypto.randomBytes(32).toString("base64url")
const sha256 = (value) => crypto.createHash("sha256").update(value).digest("hex")
const same = (a, b) => crypto.timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)))

/** Made up on the first start, then kept in the database. */
async function setting(key, length) {
  await Setting.updateOne({ _id: key }, { $setOnInsert: { value: randomCode(length) } }, { upsert: true })
  return (await Setting.findById(key).lean()).value
}

/** What doctors need to sign up. Without it anyone could register as a doctor and prescribe. */
const clinicCode = () => setting("clinicCode", 8)
const kioskKey = () => setting("kioskKey", 20)

/** Blocks a login for a minute after five wrong passwords in a row. */
const failures = new Map()
const guard = {
  isBlocked: (key) => (failures.get(key)?.until ?? 0) > clock.millis(),
  failed(key) {
    if (failures.size > 10_000) failures.clear()
    const count = (failures.get(key)?.count ?? 0) + 1
    failures.set(key, count >= 5 ? { count: 0, until: clock.millis() + 60_000 } : { count, until: 0 })
  },
  succeeded: (key) => failures.delete(key),
}

module.exports = { randomCode, randomToken, sha256, same, clinicCode, kioskKey, guard }
