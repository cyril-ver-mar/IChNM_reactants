/**
 * Количество, единицы и брутто-формулы. Без разбора SMILES:
 * структуру считает RDKit в lib/chemistry.js.
 */

const MASS_UG = { mg: 1000, g: 1000000, kg: 1000000000 };
const VOL_UL = { uL: 1, mL: 1000, L: 1000000 };
const SUB = '₀₁₂₃₄₅₆₇₈₉';

const ELEMENT_ALIAS = {
  cl: 'Cl', br: 'Br', na: 'Na', li: 'Li', mg: 'Mg', al: 'Al', si: 'Si',
  ca: 'Ca', fe: 'Fe', cu: 'Cu', zn: 'Zn', ag: 'Ag', sn: 'Sn', se: 'Se',
  as: 'As', ba: 'Ba', pb: 'Pb', hg: 'Hg', mn: 'Mn', cr: 'Cr', ni: 'Ni',
  co: 'Co', ti: 'Ti', pd: 'Pd', pt: 'Pt', au: 'Au', cd: 'Cd', bi: 'Bi',
  sb: 'Sb', te: 'Te', rb: 'Rb', cs: 'Cs', sr: 'Sr', be: 'Be', sc: 'Sc',
  ga: 'Ga', ge: 'Ge', in: 'In', tl: 'Tl', ar: 'Ar', he: 'He', ne: 'Ne',
  kr: 'Kr', xe: 'Xe', rn: 'Rn', tb: 'Tb'
};

export function parseNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (value == null) return null;
  const s = String(value).trim().replace(/\s/g, '').replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function normalizeUnit(unit) {
  const k = String(unit || '').trim().toLowerCase().replace(/µ|μ/g, 'u');
  const map = {
    mg: 'mg', 'мг': 'mg',
    g: 'g', 'г': 'g', 'гр': 'g',
    kg: 'kg', 'кг': 'kg',
    ul: 'uL', 'мкл': 'uL',
    ml: 'mL', 'мл': 'mL',
    l: 'L', 'л': 'L'
  };
  return map[k] || null;
}

export function unitLabel(unit) {
  const u = normalizeUnit(unit) || unit;
  const labels = { mg: 'мг', g: 'г', kg: 'кг', uL: 'мкл', mL: 'мл', L: 'л' };
  return labels[u] || String(unit || '');
}

export function formatAmount(amount, unit) {
  const n = Number(amount);
  if (!Number.isFinite(n)) return '';
  const rounded = Math.round(n * 10000) / 10000;
  let s = String(rounded);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  s = s.replace('.', ',');
  return s + '\u00a0' + unitLabel(unit);
}

function massToUg(amount, unit) {
  const factor = MASS_UG[unit];
  if (!factor) return null;
  return Math.round(amount * factor);
}

function volToUl(amount, unit) {
  const factor = VOL_UL[unit];
  if (!factor) return null;
  return Math.round(amount * factor);
}

export function convertToUnit(amount, fromUnit, toUnit, densityGPerMl) {
  const n = parseNumber(amount);
  const from = normalizeUnit(fromUnit);
  const to = normalizeUnit(toUnit);
  if (n == null) return { ok: false, error: 'Количество должно быть числом' };
  if (n < 0) return { ok: false, error: 'Количество не может быть отрицательным' };
  if (!from || !to) return { ok: false, error: 'Неизвестная единица: ' + (from ? toUnit : fromUnit) };
  if (n === 0) return { ok: true, value: 0 };
  const fromMass = massToUg(1, from) != null;
  const toMass = massToUg(1, to) != null;
  if (fromMass && toMass) return { ok: true, value: massToUg(n, from) / MASS_UG[to] };
  if (!fromMass && !toMass) return { ok: true, value: volToUl(n, from) / VOL_UL[to] };
  const density = parseNumber(densityGPerMl);
  if (density == null || density <= 0) {
    return { ok: false, error: 'Чтобы перевести массу в объём или наоборот, укажите плотность (г/мл)' };
  }
  const ug = fromMass ? massToUg(n, from) : Math.round(volToUl(n, from) * density * 1000);
  if (toMass) return { ok: true, value: ug / MASS_UG[to] };
  return { ok: true, value: Math.round(ug / (density * 1000)) / VOL_UL[to] };
}

export function applyTake(container, request) {
  const status = container && container.status ? String(container.status) : 'active';
  if (status === 'removed') return { ok: false, error: 'Контейнер уже списан' };
  const available = parseNumber(container && container.amount);
  const unit = normalizeUnit(container && container.unit);
  if (available == null || !unit) return { ok: false, error: 'У контейнера не заданы количество и единица' };
  if (available <= 0 || status === 'empty') return { ok: false, error: 'Контейнер пуст' };
  const mode = request && request.mode === 'all' ? 'all' : 'partial';
  if (mode === 'all') {
    return {
      ok: true,
      remaining: 0,
      unit,
      status: 'removed',
      takenAmount: available,
      takenUnit: unit,
      takenInContainerUnit: available
    };
  }
  const converted = convertToUnit(request.amount, request.unit, unit, container.density);
  if (!converted.ok) return converted;
  if (converted.value <= 0) return { ok: false, error: 'Укажите количество больше нуля' };
  const baseIsMass = massToUg(available, unit) != null;
  const takenBase = baseIsMass ? massToUg(converted.value, unit) : volToUl(converted.value, unit);
  const availableBase = baseIsMass ? massToUg(available, unit) : volToUl(available, unit);
  if (takenBase > availableBase + 1) {
    return { ok: false, error: 'Недостаточно вещества. В контейнере ' + formatAmount(available, unit) };
  }
  let remainingBase = availableBase - takenBase;
  if (remainingBase < 0) remainingBase = 0;
  let remaining = baseIsMass ? remainingBase / MASS_UG[unit] : remainingBase / VOL_UL[unit];
  remaining = Math.round(remaining * 1000000) / 1000000;
  if (remaining <= 0.0000005) remaining = 0;
  return {
    ok: true,
    remaining,
    unit,
    status: remaining === 0 ? 'empty' : 'active',
    takenAmount: parseNumber(request.amount),
    takenUnit: normalizeUnit(request.unit),
    takenInContainerUnit: Math.round(converted.value * 1000000) / 1000000
  };
}

function bestMass(ug) {
  if (ug >= 1000000000) return { amount: ug / 1000000000, unit: 'kg' };
  if (ug >= 1000000) return { amount: ug / 1000000, unit: 'g' };
  return { amount: ug / 1000, unit: 'mg' };
}

function bestVol(ul) {
  if (ul >= 1000000) return { amount: ul / 1000000, unit: 'L' };
  if (ul >= 1000) return { amount: ul / 1000, unit: 'mL' };
  return { amount: ul, unit: 'uL' };
}

export function sumContainers(containers) {
  let ug = 0;
  let ul = 0;
  let hasM = false;
  let hasV = false;
  for (const c of containers || []) {
    if (!c || c.status === 'removed' || c.status === 'unknown') continue;
    const amt = parseNumber(c.amount);
    const unit = normalizeUnit(c.unit);
    if (amt == null || amt <= 0 || !unit) continue;
    const asUg = massToUg(amt, unit);
    if (asUg != null) {
      ug += asUg;
      hasM = true;
      continue;
    }
    const asUl = volToUl(amt, unit);
    if (asUl != null) {
      ul += asUl;
      hasV = true;
    }
  }
  const parts = [];
  if (hasM) parts.push(bestMass(ug));
  if (hasV) parts.push(bestVol(ul));
  const text = parts.length
    ? parts.map((p) => formatAmount(p.amount, p.unit)).join(' + ')
    : '0';
  return { parts, text };
}

export function hillFromCounts(counts) {
  const parts = [];
  function push(el) {
    const n = counts[el] || 0;
    if (!n) return;
    parts.push(el + (n === 1 ? '' : String(n)));
  }
  const elements = [];
  for (const el of Object.keys(counts)) {
    if (!counts[el] || el === 'H' || el === '*') continue;
    elements.push(el);
  }
  if (counts.C) {
    push('C');
    push('H');
    elements.sort();
    for (const el of elements) if (el !== 'C') push(el);
  } else {
    if (counts.H) elements.push('H');
    elements.sort();
    for (const el of elements) push(el);
  }
  return parts.join('');
}

function normalizeElement(symbol) {
  if (!symbol) return symbol;
  const lower = symbol.toLowerCase();
  if (ELEMENT_ALIAS[lower]) return ELEMENT_ALIAS[lower];
  if (symbol.length === 1) return symbol.toUpperCase();
  return symbol.charAt(0).toUpperCase() + symbol.slice(1).toLowerCase();
}

function stripChargeToken(str) {
  return String(str || '').replace(/\s+/g, '').replace(/(?:\d*[+-])+$/, '');
}

function parseFormulaBody(str) {
  let i = 0;
  function readNum() {
    const start = i;
    while (i < str.length && str[i] >= '0' && str[i] <= '9') i += 1;
    if (start === i) return 0;
    return parseInt(str.slice(start, i), 10);
  }
  function readElement() {
    if (i >= str.length || str[i] < 'A' || str[i] > 'Z') {
      throw new Error('Ожидался элемент в формуле «' + str + '»');
    }
    let el = str[i];
    i += 1;
    if (i < str.length && str[i] >= 'a' && str[i] <= 'z') {
      el += str[i];
      i += 1;
    }
    return normalizeElement(el);
  }
  function add(dst, src, mult) {
    for (const el of Object.keys(src)) dst[el] = (dst[el] || 0) + src[el] * mult;
  }
  function parseSeq(endChar) {
    const counts = {};
    while (i < str.length && str[i] !== endChar) {
      if (str[i] === '(' || str[i] === '[') {
        const close = str[i] === '(' ? ')' : ']';
        i += 1;
        const inner = parseSeq(close);
        if (str[i] !== close) throw new Error('Не закрыта скобка в формуле');
        i += 1;
        add(counts, inner, readNum() || 1);
      } else {
        const el = readElement();
        counts[el] = (counts[el] || 0) + (readNum() || 1);
      }
    }
    return counts;
  }
  const counts = parseSeq('');
  if (i !== str.length) throw new Error('Лишние символы в формуле «' + str + '»');
  return counts;
}

export function parseFormula(input) {
  let raw = String(input == null ? '' : input).trim();
  if (!raw) return { ok: false, error: 'Пустая формула' };
  raw = raw.replace(/[₀-₉]/g, (ch) => String(SUB.indexOf(ch)));
  raw = raw.replace(/\s+/g, '');
  const fragments = raw.split(/[·*.]/).filter((part) => part.length > 0);
  if (!fragments.length) return { ok: false, error: 'Пустая формула' };
  const total = {};
  try {
    for (const pieceRaw of fragments) {
      const piece = stripChargeToken(pieceRaw);
      let mult = 1;
      let body = piece;
      const m = piece.match(/^(\d+)(.+)$/);
      if (m) {
        mult = parseInt(m[1], 10);
        body = m[2];
      }
      const counts = parseFormulaBody(body);
      for (const el of Object.keys(counts)) total[el] = (total[el] || 0) + counts[el] * mult;
    }
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  }
  return { ok: true, counts: total, formula: hillFromCounts(total) };
}

function countsEqual(a, b) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if ((a[k] || 0) !== (b[k] || 0)) return false;
  }
  return true;
}

export function formulasEqual(a, b) {
  const pa = parseFormula(a);
  const pb = parseFormula(b);
  if (!pa.ok || !pb.ok) return false;
  return countsEqual(pa.counts, pb.counts);
}

export function normalizeFormula(input) {
  const parsed = parseFormula(input);
  if (!parsed.ok) return parsed;
  return { ok: true, formula: parsed.formula };
}

export function prettyFormula(formula) {
  const normalized = normalizeFormula(formula);
  const text = normalized.ok ? normalized.formula : String(formula || '');
  return text.replace(/(\d+)/g, (digits) => {
    let out = '';
    for (const ch of digits) out += SUB[ch];
    return out;
  });
}

export function formulaHasCarbon(formula) {
  const parsed = parseFormula(formula);
  return !!(parsed.ok && parsed.counts.C);
}

export function formatMass(value) {
  const n = parseNumber(value);
  if (n == null) return '';
  const rounded = Math.round(n * 100) / 100;
  let s = String(rounded);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  return s.replace('.', ',') + ' г/моль';
}
