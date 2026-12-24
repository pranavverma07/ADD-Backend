const Problem = require("../problem")

/*
 * Nothing from a request is used before it has passed one of these. That also makes sure a value is really
 * text or a number: MongoDB would treat an object such as {"$ne": null} as a search command.
 */

function text(value, what, max) {
  const clean = typeof value === "string" ? value.trim() : ""
  if (!clean) throw new Problem(400, `Enter ${what}.`)
  if (clean.length > max) throw new Problem(400, `Please keep ${what} under ${max} characters.`)
  return clean
}

function optionalText(value, what, max) {
  const clean = typeof value === "string" ? value.trim() : ""
  if (clean.length > max) throw new Problem(400, `${what} must be under ${max} characters.`)
  return clean
}

function id(value) {
  const number = Number(value)
  if (!Number.isInteger(number) || number < 1) throw new Problem(404, "Not found.")
  return number
}

/** "+91 98765 43210", "098765-43210" and "9876543210" are all the same number. Null if it is not one. */
function phone(value) {
  let digits = typeof value === "string" ? value.replace(/\D/g, "") : ""
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2)
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1)
  return /^[6-9]\d{9}$/.test(digits) ? digits : null
}

/** Length is counted in bytes because bcrypt ignores everything after byte 72. */
function newPassword(value) {
  if (typeof value !== "string" || value.length < 8) throw new Problem(400, "Use a password of at least 8 characters.")
  if (Buffer.byteLength(value) > 72) throw new Problem(400, "Use a password of at most 72 characters.")
  return value
}

/** Codes are read out and typed by people, so capitals, spaces and dashes do not matter. */
const code = (value) => (typeof value === "string" ? value.toUpperCase().replace(/[^A-Z0-9]/g, "") : "")

const registration = (value) => (typeof value === "string" ? value.trim().toUpperCase() : "")

module.exports = { text, optionalText, id, phone, newPassword, code, registration }
