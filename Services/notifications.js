const { Notification } = require("../Models")
const { nextId } = require("../db")
const clock = require("../clock")

/** [link] is the screen the app opens: "prescription/3", "order/8" or "appointments". */
async function notify(role, user, title, body, link, session) {
  await Notification.create(
    [{ _id: await nextId("notification", session), role, user, title, body, link, createdAt: clock.now() }],
    { session },
  )
}

async function list(user) {
  const found = await Notification.find({ role: user.role, user: user.id }).sort({ _id: -1 }).limit(50).lean()
  return found.map(({ _id, title, body, link, createdAt, read }) => ({ id: _id, title, body, link, createdAt, read }))
}

async function markRead(user, upTo) {
  await Notification.updateMany({ role: user.role, user: user.id, _id: { $lte: Number(upTo) || 0 } }, { read: true })
  return list(user)
}

module.exports = { notify, list, markRead }
