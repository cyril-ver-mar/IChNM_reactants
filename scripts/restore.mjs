import fs from 'node:fs';
import { restoreBackup } from '../lib/backup.js';
import { loadDatabase, saveDatabase, serviceClient, stampDatabase } from '../lib/server/persist.js';
import { loadEnv } from './env.mjs';

loadEnv();
const file = process.argv[2];
const email = (process.argv[3] || process.env.SEED_ADMIN_EMAIL || '').trim().toLowerCase();
if (!file || !email) {
  console.error('npm run restore -- backup.json you@gmail.com');
  process.exit(1);
}
const backup = JSON.parse(fs.readFileSync(file, 'utf8'));
const client = serviceClient();
const db = await loadDatabase(client);
const before = stampDatabase(db);
const result = restoreBackup(db, backup, { email, role: 'admin', ok: true });
if (!result.ok) {
  console.error(result.error);
  process.exit(1);
}
await saveDatabase(client, before, db);
console.log('Восстановлено веществ: ' + result.reagents + ', контейнеров: ' + result.containers);
