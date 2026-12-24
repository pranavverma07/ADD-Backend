const accounts = require("../Services/accounts")
const { kioskKey, same } = require("../Services/secrets")
const Problem = require("../problem")

const tokenOf = (req) => /^Bearer (\S+)$/.exec(req.get("Authorization") ?? "")?.[1]

/** Lets signed-in people through, and puts who they are in req.user. */
async function signedIn(req, res, next) {
  const token = tokenOf(req)
  req.user = token && await accounts.userFor(token)
  if (!req.user) throw new Problem(401, "Please sign in again.")
  next()
}

const only = (role) => [signedIn, (req, res, next) => {
  if (req.user.role !== role) throw new Problem(403, `Only a ${role.toLowerCase()} can do this.`)
  next()
}]

async function kiosk(req, res, next) {
  if (!same((req.get("X-Kiosk-Key") ?? "").trim(), await kioskKey())) throw new Problem(401, "Wrong kiosk key.")
  next()
}

module.exports = { tokenOf, signedIn, patientOnly: only("PATIENT"), doctorOnly: only("DOCTOR"), kiosk }
