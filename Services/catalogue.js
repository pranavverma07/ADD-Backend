/*
 * Sample medicines for a new database. Prices, pack sizes and what needs a prescription are close to the
 * Indian market but are demonstration data: a pharmacist must check them before any real use.
 */
const otc = (_id, name, strength, category, uses, ingredients, unit, unitsPerPack, price, maxPacks) =>
  ({ _id, name, strength, category, uses, ingredients, unit, unitsPerPack, price, prescriptionOnly: false, maxPacks, stock: 50 })

const rx = (_id, name, strength, category, uses, ingredients, unit, unitsPerPack, price) =>
  ({ _id, name, strength, category, uses, ingredients, unit, unitsPerPack, price, prescriptionOnly: true, maxPacks: 0, stock: 30 })

module.exports = [
  otc(1, "Dolo", "650 mg", "Pain & fever", "Fever, headache and body pain", ["Paracetamol"], "tablet", 15, 31, 2),
  otc(2, "Dolo", "500 mg", "Pain & fever", "Mild fever and pain", ["Paracetamol"], "tablet", 15, 16, 2),
  otc(3, "Saridon", "", "Pain & fever", "Headache and toothache", ["Paracetamol", "Propyphenazone", "Caffeine"], "tablet", 10, 45, 2),
  otc(4, "Okacet", "10 mg", "Allergy & cold", "Sneezing, runny nose and itching", ["Cetirizine"], "tablet", 10, 22, 2),
  otc(5, "Strepsils", "", "Allergy & cold", "Sore throat", ["Amylmetacresol", "Dichlorobenzyl alcohol"], "lozenge", 8, 40, 3),
  otc(6, "Gelusil MPS", "", "Stomach", "Acidity, gas and heartburn", ["Aluminium hydroxide", "Magnesium hydroxide", "Simethicone"], "tablet", 15, 24, 3),
  otc(7, "Electral ORS", "21.8 g", "Stomach", "Dehydration from loose motions or heat", ["Oral rehydration salts"], "sachet", 1, 22, 10),
  otc(8, "Zincovit", "", "Vitamins", "Vitamin and mineral supplement", ["Multivitamin", "Zinc"], "tablet", 15, 110, 2),
  rx(9, "Augmentin 625", "Duo", "Antibiotics", "Bacterial infections", ["Amoxicillin", "Clavulanic acid"], "tablet", 10, 204),
  rx(10, "Azithral", "500 mg", "Antibiotics", "Bacterial infections", ["Azithromycin"], "tablet", 5, 132),
  rx(11, "Pan", "40 mg", "Stomach", "Acid reflux and ulcers", ["Pantoprazole"], "tablet", 15, 155),
  rx(12, "Montair LC", "", "Allergy & cold", "Allergic rhinitis", ["Montelukast", "Levocetirizine"], "tablet", 15, 270),
  rx(13, "Glycomet", "500 mg", "Diabetes", "Type 2 diabetes", ["Metformin"], "tablet", 20, 45),
  rx(14, "Amlong", "5 mg", "Blood pressure", "High blood pressure", ["Amlodipine"], "tablet", 15, 48),
]
