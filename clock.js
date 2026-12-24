/*
 * Dates and times are plain text in the clinic's time zone: "2026-01-31" and "2026-01-31T10:30".
 * Text in this form sorts and compares correctly, and does not depend on where the server runs.
 */

let millis = () => Date.now()

function now() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: process.env.CLINIC_TIME_ZONE || "Asia/Kolkata",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(millis()))
  const part = (type) => parts.find((p) => p.type === type).value
  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`
}

const today = () => now().slice(0, 10)

function addDays(date, days) {
  const result = new Date(`${date}T00:00Z`)
  result.setUTCDate(result.getUTCDate() + days)
  return result.toISOString().slice(0, 10)
}

const isSunday = (date) => new Date(`${date}T00:00Z`).getUTCDay() === 0

/** "2026-01-31T10:30" to "on Sat 31 Jan at 10:30 AM" */
function friendly(stamp) {
  const date = new Date(`${stamp}Z`)
  const text = (options) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options }).format(date)
  const time = text({ hour: "numeric", minute: "2-digit" }).replace(/\s/g, " ")
  return `on ${text({ weekday: "short" })} ${text({ day: "numeric" })} ${text({ month: "short" })} at ${time}`
}

/** Lets tests move time. */
const setClock = (source) => { millis = source }

module.exports = { now, today, addDays, isSunday, friendly, setClock, millis: () => millis() }
