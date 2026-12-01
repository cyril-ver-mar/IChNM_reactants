import { NextResponse } from 'next/server';
import { actorFromRequest } from '../../../lib/server/auth.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 10;

async function pubchemJson(url) {
  const response = await fetch(url, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(12000)
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('PubChem ответил ' + response.status);
  const data = await response.json();
  const rows = data && data.PropertyTable && data.PropertyTable.Properties;
  if (!rows || !rows.length) return null;
  return rows[0];
}

async function casOf(cid) {
  if (!cid) return '';
  const response = await fetch(
    'https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/' + cid + '/synonyms/TXT',
    { signal: AbortSignal.timeout(12000) }
  );
  if (!response.ok) return '';
  const text = (await response.text()).slice(0, 200000);
  const match = text.match(/\b\d{2,7}-\d{2}-\d\b/);
  return match ? match[0] : '';
}

export async function GET(request) {
  const actor = await actorFromRequest(request);
  if (!actor.ok) return NextResponse.json({ ok: false, error: actor.error }, { status: actor.status || 401 });
  const params = new URL(request.url).searchParams;
  const query = (params.get('q') || params.get('cas') || '').trim();
  const smiles = (params.get('smiles') || '').trim();
  if (!query && !smiles) return NextResponse.json({ ok: false, error: 'Введите название, CAS или SMILES' }, { status: 400 });
  try {
    const encoded = encodeURIComponent(smiles || query);
    const kind = smiles ? 'smiles' : 'name';
    const row = await pubchemJson(
      'https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/' + kind + '/' + encoded +
        '/property/CanonicalSMILES,IsomericSMILES,MolecularFormula,IUPACName,Title/JSON'
    );
    if (!row) {
      return NextResponse.json({
        ok: false,
        error: 'PubChem не нашёл «' + (smiles || query) + '». Попробуйте английское название или нарисуйте структуру.'
      }, { status: 404 });
    }
    return NextResponse.json({
      ok: true,
      name: row.Title || row.IUPACName || query,
      iupac: row.IUPACName || '',
      smiles: row.IsomericSMILES || row.CanonicalSMILES || '',
      formula: row.MolecularFormula || '',
      cas: params.get('cas') || await casOf(row.CID),
      source: 'pubchem'
    });
  } catch (error) {
    return NextResponse.json({ ok: false, error: error.message || 'PubChem недоступен' }, { status: 502 });
  }
}
