const mongoose = require("mongoose")

const Counter = mongoose.model("counter", new mongoose.Schema({ _id: String, value: Number }, { versionKey: false }))

/**
 * Connects, and creates every collection and index before the first request. The unique indexes are what
 * stops two people from getting the same visit time, so the server must not start without them.
 */
async function connect(uri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000, autoIndex: false, autoCreate: false })
  const { setName } = await mongoose.connection.db.admin().command({ hello: 1 })
  if (!setName) {
    throw new Error("This MongoDB has no replica set, which transactions need. Use MongoDB Atlas, or run: npm run demo")
  }
  for (const name of ["patients", "doctors", "medicines"]) {
    if (await mongoose.connection.db.collection(name).findOne({ _id: { $type: "objectId" } })) {
      throw new Error("This database holds data from version 1, which has a different layout. Use a new database name in MONGODB_URI, for example add")
    }
  }
  for (const model of Object.values(mongoose.models)) {
    await model.createCollection()
    await model.createIndexes()
  }
}

/** Runs [work] so that either all of its changes are saved or none are. Every query in it needs the session. */
async function transaction(work) {
  let result
  await mongoose.connection.transaction(async (session) => {
    result = await work(session)
  })
  return result
}

/** The next number for [name]: 1, 2, 3... People see these numbers, so they are short. */
async function nextId(name, session) {
  const counter = await Counter.findByIdAndUpdate(name, { $inc: { value: 1 } }, { upsert: true, returnDocument: "after", session })
  return counter.value
}

module.exports = { connect, transaction, nextId }
