const express = require("express")
const path = require("path")
const errors = require("./Middleware/errors")
const Problem = require("./problem")

const app = express()
app.disable("x-powered-by")
app.use(express.json())
app.use((req, res, next) => {
  req.body ??= {} // Express leaves it out when a request has no JSON.
  res.set({ "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer" })
  next()
})

app.get("/", (req, res) => res.redirect("/kiosk"))
app.get("/health", (req, res) => res.type("text").send("ADD server is running"))
app.use("/kiosk", express.static(path.join(__dirname, "Public/kiosk")))

app.use("/api/kiosk", require("./Routing/KioskRoutes"))
app.use("/api", require("./Routing/AccountRoutes"))
app.use("/api", require("./Routing/SharedRoutes"))
app.use("/api", require("./Routing/PatientRoutes"))
app.use("/api", require("./Routing/DoctorRoutes"))

app.use(() => { throw new Problem(404, "Not found.") })
app.use(errors)

module.exports = app
