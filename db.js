// db.js (ES module)
// Dexie está disponível globalmente via CDN em index.html

export const db = new Dexie("controle_financeiro_db");

db.version(1).stores({
  categories: "++id, name, active",
  expenses:   "++id, ts, opDate, value, categoryId, source",
  fuelings:   "++id, ts, opDate, kmDriven, liters, value, expenseId",
  days:       "++id, opDate, state, startTs, endTs",
  pauses:     "++id, dayId, pauseTs, resumeTs"
});

export async function seedIfEmpty() {
  const count = await db.categories.count();
  if (count > 0) return;

  await db.categories.bulkAdd([
    { name: "Combustível", active: 1 },
    { name: "Aluguel", active: 1 },
    { name: "Alimentação", active: 1 },
    { name: "Manutenção", active: 1 },
    { name: "Lavagem", active: 1 },
    { name: "Pedágio", active: 1 },
    { name: "Outros", active: 1 }
  ]);
}

export async function getActiveCategories() {
  return db.categories.where("active").equals(1).sortBy("name");
}

export async function getOrCreateCategoryId(name) {
  const n = (name || "").trim();
  if (!n) throw new Error("Nome inválido");

  const existing = await db.categories.where("name").equals(n).first();
  if (existing) {
    if (!existing.active) await db.categories.update(existing.id, { active: 1 });
    return existing.id;
  }
  return db.categories.add({ name: n, active: 1 });
}