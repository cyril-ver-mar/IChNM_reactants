import { wipeDb, WIPE_CONFIRMATION } from '../lib/backup.js';
import { loadDatabase, saveDatabase, serviceClient, stampDatabase } from '../lib/server/persist.js';
import { loadEnv } from './env.mjs';

loadEnv();
const email = (process.argv[2] || '').trim().toLowerCase();
const word = process.argv[3] || '';
if (!email || word !== WIPE_CONFIRMATION) {
  console.error('Сотрёт каталог и журналы, оставит только эту почту администратором.');
  console.error('npm run wipe -- you@gmail.com УДАЛИТЬ');
  process.exit(1);
}
const client = serviceClient();
const db = await loadDatabase(client);
const before = stampDatabase(db);
const result = wipeDb(db, { email, role: 'admin', name: '' }, word);
if (!result.ok) {
  console.error(result.error);
  process.exit(1);
}
await saveDatabase(client, before, db);
console.log('База стёрта. Доступ сохранён у ' + email);
