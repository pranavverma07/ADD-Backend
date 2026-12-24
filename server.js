require("dotenv").config()
const start = require("./start")

const uri = process.env.MONGODB_URI
if (!uri) {
  console.error("MONGODB_URI is not set. Copy .env.example to .env and fill it in, or try the app with: npm run demo")
  process.exit(1)
}

start(uri, process.env.PORT || 7000).catch((error) => {
  console.error("The server could not start:", error.message)
  process.exit(1)
})
