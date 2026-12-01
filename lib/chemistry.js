/**
 * RDKit.js: канонический SMILES, ключ точного совпадения, отпечаток
 * подструктуры, формула Хилла, молярная масса, InChI и SVG.
 * Один и тот же модуль работает в тестах Node и в функциях Netlify.
 */

import { hillFromCounts } from './inventory.js';

const ELEMENTS = [
  '', 'H', 'He', 'Li', 'Be', 'B', 'C', 'N', 'O', 'F', 'Ne', 'Na', 'Mg', 'Al', 'Si', 'P', 'S', 'Cl', 'Ar',
  'K', 'Ca', 'Sc', 'Ti', 'V', 'Cr', 'Mn', 'Fe', 'Co', 'Ni', 'Cu', 'Zn', 'Ga', 'Ge', 'As', 'Se', 'Br', 'Kr',
  'Rb', 'Sr', 'Y', 'Zr', 'Nb', 'Mo', 'Tc', 'Ru', 'Rh', 'Pd', 'Ag', 'Cd', 'In', 'Sn', 'Sb', 'Te', 'I', 'Xe',
  'Cs', 'Ba', 'La', 'Ce', 'Pr', 'Nd', 'Pm', 'Sm', 'Eu', 'Gd', 'Tb', 'Dy', 'Ho', 'Er', 'Tm', 'Yb', 'Lu',
  'Hf', 'Ta', 'W', 'Re', 'Os', 'Ir', 'Pt', 'Au', 'Hg', 'Tl', 'Pb', 'Bi', 'Po', 'At', 'Rn',
  'Fr', 'Ra', 'Ac', 'Th', 'Pa', 'U', 'Np', 'Pu', 'Am', 'Cm', 'Bk', 'Cf', 'Es', 'Fm', 'Md', 'No', 'Lr'
];

let rdkitPromise = null;
let RDKit = null;

export function emptyStructure() {
  return {
    smiles: '',
    formula: '',
    canonicalSmiles: '',
    exactKey: '',
    fingerprint: '',
    inchi: '',
    inchikey: '',
    molarMass: '',
    molblock: '',
    svg: ''
  };
}

export async function initChemistry() {
  if (RDKit) return RDKit;
  if (!rdkitPromise) {
    rdkitPromise = import('@rdkit/rdkit').then((mod) => {
      const init = mod.default || mod;
      return init();
    });
  }
  RDKit = await rdkitPromise;
  return RDKit;
}

function fail(error) {
  return { ok: false, error };
}

function formulaOfMol(mol) {
  const json = JSON.parse(mol.get_json());
  const atoms = (json.molecules && json.molecules[0] && json.molecules[0].atoms) || [];
  const counts = {};
  for (const atom of atoms) {
    const z = atom.z == null ? 6 : atom.z;
    const el = ELEMENTS[z] || ('E' + z);
    counts[el] = (counts[el] || 0) + 1;
    if (atom.impHs) counts.H = (counts.H || 0) + atom.impHs;
  }
  return hillFromCounts(counts);
}

function bitsToHex(bits) {
  let hex = '';
  for (let i = 0; i < bits.length; i += 4) {
    const nibble = bits.slice(i, i + 4).padEnd(4, '0');
    hex += parseInt(nibble, 2).toString(16);
  }
  return hex;
}

export function fingerprintCovers(queryHex, targetHex) {
  if (!queryHex || !targetHex || queryHex.length !== targetHex.length) return true;
  for (let i = 0; i < queryHex.length; i++) {
    const q = parseInt(queryHex[i], 16);
    const t = parseInt(targetHex[i], 16);
    if ((q & t) !== q) return false;
  }
  return true;
}

function patternHex(mol) {
  const bits = mol.get_pattern_fp();
  if (!bits || !/^[01]+$/.test(bits)) return '';
  return bitsToHex(bits);
}

function drawSvg(mol) {
  let svg = '';
  try {
    svg = mol.get_svg_with_highlights(JSON.stringify({
      width: 220,
      height: 150,
      bondLineWidth: 1.4,
      padding: 0.08,
      backgroundColour: [1, 1, 1, 0],
      clearBackground: true
    }));
  } catch {
    svg = '';
  }
  if (!svg) {
    try { svg = mol.get_svg(220, 150); } catch { svg = ''; }
  }
  return String(svg || '');
}

/**
 * Точный ключ — первые 14 символов InChIKey (связность, без стереохимии).
 * Энантиомеры и разные записи одного SMILES сходятся. Таутомеры не склеиваются:
 * стандартный InChI не объединяет, например, уксусный альдегид и виниловый спирт.
 */
export function analyzeSmiles(input) {
  if (!RDKit) return fail('RDKit ещё не загружен');
  const raw = String(input || '').trim();
  if (!raw) return fail('Пустая структура');
  if (raw.length > 4000) return fail('SMILES длиннее 4000 символов');
  const mol = RDKit.get_mol(raw);
  if (!mol) return fail('RDKit не разобрал эту структуру');
  try {
    if (typeof mol.is_valid === 'function' && !mol.is_valid()) {
      return fail('Структура не прошла проверку RDKit');
    }
    const canonicalSmiles = mol.get_smiles();
    const inchi = mol.get_inchi() || '';
    let inchikey = '';
    if (inchi) {
      try { inchikey = RDKit.get_inchikey_for_inchi(inchi) || ''; } catch { inchikey = ''; }
    }
    const exactKey = inchikey ? inchikey.slice(0, 14) : canonicalSmiles;
    const descriptors = JSON.parse(mol.get_descriptors() || '{}');
    const molarMass = typeof descriptors.amw === 'number' ? Math.round(descriptors.amw * 10000) / 10000 : '';
    let molblock = '';
    try { molblock = mol.get_molblock() || ''; } catch { molblock = ''; }
    return {
      ok: true,
      smiles: canonicalSmiles,
      canonicalSmiles,
      exactKey,
      fingerprint: patternHex(mol),
      inchi,
      inchikey,
      formula: formulaOfMol(mol),
      molarMass,
      molblock,
      svg: drawSvg(mol)
    };
  } finally {
    mol.delete();
  }
}

function substructHit(queryMol, smiles) {
  const mol = RDKit.get_mol(smiles);
  if (!mol) return false;
  try {
    const raw = mol.get_substruct_match(queryMol);
    if (!raw || raw === '{}') return false;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed.atoms) && parsed.atoms.length > 0;
  } catch {
    return false;
  } finally {
    mol.delete();
  }
}

export function matchAll(querySmiles, mode, targets) {
  const query = analyzeSmiles(querySmiles);
  if (!query.ok) return query;
  const wanted = mode === 'exact' ? 'exact' : 'substructure';
  let queryMol = null;
  if (wanted === 'substructure') {
    queryMol = RDKit.get_qmol(query.canonicalSmiles) || RDKit.get_mol(query.canonicalSmiles);
    if (!queryMol) return fail('Не удалось построить запрос подструктуры');
  }
  const hits = [];
  try {
    for (const item of targets || []) {
      const smiles = item && (item.smiles || item.canonicalSmiles);
      if (!smiles) continue;
      if (wanted === 'exact') {
        const key = item.exactKey || analyzeSmiles(smiles).exactKey;
        if (key && key === query.exactKey) hits.push(item);
        continue;
      }
      if (item.fingerprint && !fingerprintCovers(query.fingerprint, item.fingerprint)) continue;
      if (substructHit(queryMol, item.canonicalSmiles || smiles)) hits.push(item);
    }
  } finally {
    if (queryMol) queryMol.delete();
  }
  return { ok: true, hits, formula: query.formula, key: query.exactKey, fingerprint: query.fingerprint };
}

export function safeSvg(svg) {
  const text = String(svg || '');
  if (!text.includes('<svg')) return '';
  return text.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '');
}
