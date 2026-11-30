import fs from 'node:fs';
import path from 'node:path';
import * as Domain from '../lib/domain.js';
import { ensureChemistry } from '../lib/server/chem.js';
import { loadDatabase, saveDatabase, serviceClient, stampDatabase } from '../lib/server/persist.js';
import { loadEnv } from './env.mjs';

loadEnv();
const email = (process.argv[2] || process.env.SEED_ADMIN_EMAIL || '').trim().toLowerCase();
if (!email) {
  console.error('Укажите почту администратора: npm run seed -- you@gmail.com');
  process.exit(1);
}

await ensureChemistry();
const client = serviceClient();
const db = await loadDatabase(client);
const before = stampDatabase(db);
const ctx = { now: () => new Date().toISOString(), id: () => crypto.randomUUID() };
const actor = { email, role: 'admin', ok: true };
Domain.ensureAdmin(db, email, ctx);
const csv = fs.readFileSync(path.join(process.cwd(), 'data', 'reagents_seed.csv'), 'utf8');
const imported = Domain.importCsv(db, csv, ctx, actor);
if (!imported.ok) {
  console.error(imported.error || 'Импорт с ошибками');
  console.error(JSON.stringify((imported.errors || []).slice(0, 8), null, 2));
  process.exit(1);
}
await saveDatabase(client, before, db);
console.log('Загружено. Веществ: ' + db.reagents.length + ', контейнеров: ' + db.containers.length);
