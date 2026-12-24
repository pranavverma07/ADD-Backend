const { Medicine } = require("../Models")
const Problem = require("../problem")
const catalogue = require("./catalogue")
const input = require("./input")

/** Adds the sample medicines to an empty database. */
async function addSamples() {
  if (await Medicine.exists({})) return
  await Medicine.insertMany(catalogue)
}

const title = (medicine) => `${medicine.name} ${medicine.strength ?? ""}`.trim()
const packLabel = ({ unit, unitsPerPack }) => (unitsPerPack === 1 ? `1 ${unit}` : `Pack of ${unitsPerPack} ${unit}s`)

const view = ({ _id, strength, ...medicine }) => ({ id: _id, strength: strength ?? "", ...medicine })

async function list() {
  const found = await Medicine.find().sort({ prescriptionOnly: 1, category: 1, name: 1, _id: 1 }).lean()
  return found.map(view)
}

async function byId(value, session) {
  const medicine = await Medicine.findById(input.id(value)).session(session ?? null).lean()
  if (!medicine) throw new Problem(404, "Medicine not found.")
  return medicine
}

/** For the people who refill the kiosk. */
async function restock(form) {
  const packs = Number(form.packs)
  if (!Number.isInteger(packs) || packs < 1 || packs > 1000) throw new Problem(400, "Add 1 to 1000 packs at a time.")
  const medicine = await Medicine.findByIdAndUpdate(input.id(form.medicineId), { $inc: { stock: packs } }, { returnDocument: "after" }).lean()
  if (!medicine) throw new Problem(404, "Medicine not found.")
  return view(medicine)
}

module.exports = { addSamples, title, packLabel, view, list, byId, restock }
