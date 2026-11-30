import { initChemistry, analyzeSmiles, matchAll } from '../lib/chemistry.js';
import { useChemistry } from '../lib/domain.js';

let ready = null;

export function ctx() {
  let n = 0;
  return {
    now() { return '2026-01-15T10:00:00.000Z'; },
    id(prefix) { n += 1; return (prefix || 'id') + '-' + n; }
  };
}

export async function withChemistry() {
  if (!ready) {
    ready = initChemistry().then(() => {
      useChemistry({ analyze: analyzeSmiles, matchAll });
    });
  }
  await ready;
}
