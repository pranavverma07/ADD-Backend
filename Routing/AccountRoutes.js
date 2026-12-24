const router = require("express").Router()
const accounts = require("../Services/accounts")
const { signedIn, tokenOf } = require("../Middleware/auth")

router.post("/patient/signup", async (req, res) => res.json(await accounts.signUpPatient(req.body)))
router.post("/patient/login", async (req, res) => res.json(await accounts.signIn("PATIENT", req.body)))
router.post("/doctor/signup", async (req, res) => res.json(await accounts.signUpDoctor(req.body)))
router.post("/doctor/login", async (req, res) => res.json(await accounts.signIn("DOCTOR", req.body)))
router.get("/me", signedIn, async (req, res) => res.json(await accounts.profile(req.user)))

router.post("/logout", async (req, res) => {
  const token = tokenOf(req)
  if (token) await accounts.signOut(token)
  res.sendStatus(204)
})

module.exports = router
