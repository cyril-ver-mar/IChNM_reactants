import fs from 'node:fs';
import path from 'node:path';
import * as Domain from '../domain.js';
import { analyzeSmiles, initChemistry, matchAll } from '../chemistry.js';
import { useChemistry } from '../domain.js';

let dbPromise = null;

export async function demoDatabase() {
  if (!dbPromise) {
    dbPromise = build().catch((error) => {
      dbPromise = null;
      throw error;
    });
  }
  return dbPromise;
}

async function build() {
  await initChemistry();
  useChemistry({ analyze: analyzeSmiles, matchAll });
  const db = Domain.createDb();
  const ctx = {
    now: () => new Date().toISOString(),
    id: () => crypto.randomUUID()
  };
  const admin = { email: 'cyril@lab.example', role: 'admin', name: 'Кирилл', ok: true };
  Domain.ensureAdmin(db, admin.email, ctx);
  const csv = fs.readFileSync(path.join(process.cwd(), 'data', 'reagents_seed.csv'), 'utf8');
  const imported = Domain.importCsv(db, csv, ctx, admin);
  if (!imported.ok) {
    const sample = (imported.errors || []).slice(0, 3).map((item) => item.error).join('; ');
    throw new Error(imported.error || sample || 'Каталог не загрузился');
  }
  return db;
}

export function isDemo() {
  return process.env.NEXT_PUBLIC_DEMO === '1' || process.env.DEMO === '1';
}
