/**
 * Правила инвентаря: допуск, поиск, списание, импорт, правка структуры.
 * Химию подставляет lib/chemistry.js через useChemistry().
 */

import {
  applyTake,
  formatAmount,
  formatMass,
  formulaHasCarbon,
  formulasEqual,
  normalizeFormula,
  normalizeUnit,
  parseFormula,
  parseNumber,
  prettyFormula,
  sumContainers
} from './inventory.js';
import { exportBackup, restoreBackup, wipeDb } from './backup.js';

const TEMPLATE_HEADERS = [
  'name', 'synonyms', 'cas', 'formula', 'smiles', 'density_g_ml', 'reagent_notes',
  'container_label', 'room', 'cabinet', 'shelf', 'form', 'amount', 'unit',
  'initial_amount', 'container_notes', 'category', 'catalog_no', 'source_file',
  'position', 'structure_source', 'structure_confidence'
];

const IMPORT_FIELDS = {
  name: ['name', 'название', 'наименование', 'reagent_name'],
  synonyms: ['synonyms', 'синонимы'],
  cas: ['cas', 'кас'],
  formula: ['formula', 'формула'],
  smiles: ['smiles', 'смилс'],
  density: ['density_g_ml', 'density', 'плотность', 'плотность_г_мл'],
  reagentNotes: ['reagent_notes', 'notes', 'примечание', 'примечание_реактива'],
  label: ['container_label', 'label', 'этикетка', 'тара', 'номер_тары'],
  room: ['room', 'комната', 'помещение'],
  cabinet: ['cabinet', 'шкаф'],
  shelf: ['shelf', 'полка'],
  form: ['form', 'форма', 'агрегатное_состояние'],
  amount: ['amount', 'количество', 'остаток'],
  unit: ['unit', 'единица', 'ед', 'ед_изм'],
  initialAmount: ['initial_amount', 'начальное', 'начальное_количество'],
  containerNotes: ['container_notes', 'примечание_тары'],
  category: ['category', 'категория'],
  sourceFile: ['source_file', 'файл-источник', 'файл_источник'],
  catalogNo: ['catalog_no', '№', 'номер', 'no'],
  location: ['location', 'местонахождение', 'места'],
  position: ['position', 'позиция', 'ящик'],
  structureSource: ['structure_source', 'источник_структуры'],
  structureConfidence: ['structure_confidence', 'уверенность_структуры']
};

let chem = {
  analyze() {
    return { ok: false, error: 'RDKit ещё не загружен' };
  },
  matchAll() {
    return { ok: false, error: 'RDKit ещё не загружен' };
  }
};

export function useChemistry(api) {
  chem = api;
}

export function createDb() {
  return {
    reagents: [],
    containers: [],
    movements: [],
    users: [],
    accessLog: [],
    searchLog: [],
    structureEdits: [],
    settings: []
  };
}

export function fold(value) {
  return String(value == null ? '' : value).toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
}

function stamp(ctx) {
  if (ctx && typeof ctx.now === 'function') return ctx.now();
  return new Date().toISOString();
}

function nid(ctx, prefix) {
  if (ctx && typeof ctx.id === 'function') return ctx.id(prefix);
  return (prefix || 'id') + '-' + Math.random().toString(36).slice(2, 10);
}

function clip(value, max) {
  const s = String(value == null ? '' : value).trim();
  return s.length > max ? s.slice(0, max) : s;
}

export function isActiveFlag(value) {
  if (value === false || value === 0) return false;
  const s = fold(value);
  return !(s === 'false' || s === 'нет' || s === '0' || s === 'no' || s === 'inactive');
}

export function normalizeEmail(email) {
  return fold(email).replace(/\s/g, '');
}

function normalizeCas(cas) {
  return String(cas == null ? '' : cas).replace(/\s/g, '').trim();
}

function findUser(db, email) {
  const wanted = normalizeEmail(email);
  if (!wanted) return null;
  return db.users.find((user) => normalizeEmail(user.email) === wanted) || null;
}

export function decideAccess(email, users) {
  const normalized = normalizeEmail(email);
  if (!normalized || !normalized.includes('@')) return { ok: false, reason: 'no_email', email: normalized };
  const user = (users || []).find((item) => normalizeEmail(item.email) === normalized);
  if (!user) return { ok: false, reason: 'not_allowed', email: normalized };
  if (!isActiveFlag(user.active)) return { ok: false, reason: 'inactive', email: normalized };
  return {
    ok: true,
    email: normalized,
    role: user.role === 'admin' ? 'admin' : 'user',
    name: user.name || normalized
  };
}

function requireAdmin(access) {
  if (!access || !access.ok) return { ok: false, error: 'Нет доступа' };
  if (access.role !== 'admin') return { ok: false, error: 'Это может сделать только администратор' };
  return null;
}

function activeAdmins(db) {
  return db.users.filter((user) => user.role === 'admin' && isActiveFlag(user.active));
}

export function logAccess(db, entry) {
  db.accessLog.push({
    id: entry.id,
    ts: entry.ts,
    userEmail: entry.userEmail || '',
    event: entry.event,
    detail: clip(entry.detail, 500)
  });
}

function logSearch(db, entry) {
  db.searchLog.push({
    id: entry.id,
    ts: entry.ts,
    userEmail: entry.userEmail || '',
    queryType: entry.queryType,
    queryText: clip(entry.queryText, 500),
    smiles: clip(entry.smiles, 2000),
    mode: entry.mode || '',
    resultCount: entry.resultCount == null ? '' : entry.resultCount
  });
}

function containersOf(db, reagentId) {
  return db.containers.filter((item) => item.reagentId === reagentId);
}

function locationText(container) {
  return [container.room, container.cabinet, container.shelf, container.position].filter(Boolean).join(' · ');
}

export function parseLocationList(text) {
  const parts = String(text || '').split(';');
  const places = [];
  for (const raw of parts) {
    const part = raw.replace(/\s+/g, ' ').trim();
    if (!part) continue;
    let shelf = '';
    let position = '';
    const match = part.match(/^(полка\s*\d+)\s*(?:,\s*(.+))?$/i);
    if (match) {
      shelf = match[1].replace(/^полка/i, 'Полка').replace(/\s+/g, ' ');
      position = match[2] ? match[2].trim() : '';
    } else {
      position = part;
    }
    places.push({
      shelf,
      position,
      label: position || shelf || ('место ' + (places.length + 1)),
      room: '',
      cabinet: ''
    });
  }
  return places;
}

function presentContainer(container) {
  return {
    id: container.id,
    reagentId: container.reagentId,
    label: container.label || '',
    room: container.room || '',
    cabinet: container.cabinet || '',
    shelf: container.shelf || '',
    position: container.position || '',
    location: locationText(container),
    form: container.form === 'liquid' ? 'liquid' : (container.form === 'solid' ? 'solid' : ''),
    formLabel: container.form === 'liquid' ? 'жидкость' : (container.form === 'solid' ? 'твёрдое' : ''),
    amount: container.amount,
    unit: container.unit,
    amountLabel: container.status === 'unknown' || container.amount === '' || container.amount == null
      ? 'количество не указано'
      : formatAmount(container.amount, container.unit),
    initialAmount: container.initialAmount,
    initialLabel: container.initialAmount == null || container.initialAmount === ''
      ? ''
      : formatAmount(container.initialAmount, container.unit),
    notes: container.notes || '',
    status: container.status || 'active',
    statusLabel: container.status === 'removed'
      ? 'списан'
      : (container.status === 'empty' ? 'пусто' : (container.status === 'unknown' ? 'количество не указано' : 'в наличии'))
  };
}

function actionLabel(action) {
  const labels = {
    take_partial: 'взято частично',
    take_all: 'забран контейнер',
    adjust: 'корректировка',
    create: 'поставлено на учёт',
    import: 'импорт',
    structure: 'правка структуры'
  };
  return labels[action] || action;
}

export function presentReagent(db, reagent, options) {
  const all = containersOf(db, reagent.id);
  const visible = all.filter((item) => item.status !== 'removed');
  const totals = sumContainers(visible);
  const unknownCount = visible.filter((item) => item.status === 'unknown').length;
  let totalsText = totals.text;
  if (unknownCount && (!totals.parts || !totals.parts.length)) totalsText = 'количество не указано';
  else if (unknownCount) totalsText += ' + без указанного количества';
  const view = {
    id: reagent.id,
    name: reagent.name,
    synonyms: reagent.synonyms || '',
    cas: reagent.cas || '',
    formula: reagent.formula || '',
    formulaPretty: reagent.formula ? prettyFormula(reagent.formula) : '',
    smiles: reagent.smiles || '',
    canonicalSmiles: reagent.canonicalSmiles || '',
    exactKey: reagent.exactKey || '',
    inchi: reagent.inchi || '',
    inchikey: reagent.inchikey || '',
    molarMass: reagent.molarMass == null ? '' : reagent.molarMass,
    molarMassLabel: formatMass(reagent.molarMass),
    svg: reagent.svg || '',
    organic: !!(reagent.smiles && formulaHasCarbon(reagent.formula)),
    density: reagent.density == null ? '' : reagent.density,
    notes: reagent.notes || '',
    category: reagent.category || '',
    sourceFile: reagent.sourceFile || '',
    catalogNo: reagent.catalogNo || '',
    structureSource: reagent.structureSource || '',
    structureConfidence: reagent.structureConfidence || '',
    hasStructure: !!String(reagent.smiles || '').trim(),
    active: isActiveFlag(reagent.active),
    totalsText,
    containerCount: visible.length,
    place: visible.map((item) => locationText(item) || item.label).filter(Boolean).slice(0, 2).join('; '),
    containers: visible.map(presentContainer)
  };
  if (options && options.detail) {
    view.molblock = reagent.molblock || '';
    view.fingerprint = reagent.fingerprint || '';
    view.removedContainers = all.filter((item) => item.status === 'removed').map(presentContainer);
    view.movements = db.movements.filter((item) => item.reagentId === reagent.id)
      .slice()
      .sort((a, b) => String(b.ts).localeCompare(String(a.ts)))
      .map((item) => {
        const container = all.find((row) => row.id === item.containerId);
        return {
          id: item.id,
          ts: item.ts,
          userEmail: item.userEmail,
          containerId: item.containerId,
          containerLabel: container ? (container.label || container.id) : item.containerId,
          action: item.action,
          actionLabel: actionLabel(item.action),
          amountLabel: item.amount === '' || item.amount == null ? '' : formatAmount(item.amount, item.unit),
          remainingLabel: item.remainingAfter === '' || item.remainingAfter == null
            ? ''
            : formatAmount(item.remainingAfter, item.remainingUnit || item.unit),
          note: item.note || ''
        };
      });
  }
  return view;
}

function sortByName(list) {
  return list.slice().sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ru'));
}

function reagentHaystack(db, reagent) {
  const parts = [reagent.name, reagent.synonyms, reagent.cas, reagent.formula, reagent.smiles, reagent.canonicalSmiles, reagent.notes];
  for (const container of containersOf(db, reagent.id)) {
    if (container.status === 'removed') continue;
    parts.push(container.label, container.room, container.cabinet, container.shelf, container.position, container.notes);
  }
  return fold(parts.join(' '));
}

function matchesText(db, reagent, query) {
  const folded = fold(query);
  if (!folded) return true;
  const hay = reagentHaystack(db, reagent);
  return folded.split(' ').filter(Boolean).every((token) => hay.includes(token));
}

function matchesFormula(reagent, query) {
  const parsed = parseFormula(query);
  if (!parsed.ok) return false;
  if (reagent.formula && formulasEqual(reagent.formula, query)) return true;
  return false;
}

function activeReagents(db, includeHidden) {
  return db.reagents.filter((reagent) => includeHidden || isActiveFlag(reagent.active));
}

export function searchText(db, query, ctx, actor, options) {
  const includeHidden = options && options.includeHidden;
  let pool = activeReagents(db, includeHidden);
  if (options && options.missingStructure) {
    pool = pool.filter((reagent) => !String(reagent.smiles || '').trim());
  }
  const q = String(query || '').trim();
  let found = pool.filter((reagent) => matchesText(db, reagent, q) || (q && matchesFormula(reagent, q)));
  found = sortByName(found);
  const total = found.length;
  const truncated = found.length > 300;
  if (truncated) found = found.slice(0, 300);
  if (!(options && options.skipLog) && (q || (options && options.missingStructure)) && actor) {
    logSearch(db, {
      id: nid(ctx, 's'),
      ts: stamp(ctx),
      userEmail: actor.email,
      queryType: 'text',
      queryText: ((options && options.missingStructure) ? 'без структуры ' : '') + q,
      smiles: '',
      mode: '',
      resultCount: total
    });
  }
  return {
    ok: true,
    query: q,
    total,
    truncated,
    reagents: found.map((reagent) => presentReagent(db, reagent))
  };
}

export function searchStructure(db, body, ctx, actor, options) {
  body = body || {};
  const smiles = String(body.smiles || '').trim();
  if (!smiles) return { ok: false, error: 'Нарисуйте структуру или вставьте SMILES' };
  const mode = body.mode === 'exact' ? 'exact' : 'substructure';
  const q = String(body.text || '').trim();
  const pool = activeReagents(db, false).filter((reagent) => {
    if (!String(reagent.smiles || '').trim()) return false;
    if (!q) return true;
    return matchesText(db, reagent, q) || matchesFormula(reagent, q);
  });
  if (pool.length > 2500) {
    return { ok: false, error: 'Слишком много веществ для поиска по структуре. Уточните название, CAS или формулу.' };
  }
  const matched = chem.matchAll(smiles, mode, pool);
  if (!matched.ok) {
    if (!(options && options.skipLog) && actor) {
      logSearch(db, {
        id: nid(ctx, 's'),
        ts: stamp(ctx),
        userEmail: actor.email,
        queryType: 'structure',
        queryText: q,
        smiles,
        mode,
        resultCount: 0
      });
    }
    return { ok: false, error: 'Структура: ' + matched.error };
  }
  const hits = sortByName(matched.hits);
  if (!(options && options.skipLog) && actor) {
    logSearch(db, {
      id: nid(ctx, 's'),
      ts: stamp(ctx),
      userEmail: actor.email,
      queryType: 'structure',
      queryText: q,
      smiles,
      mode,
      resultCount: hits.length
    });
  }
  return {
    ok: true,
    mode,
    queryFormula: matched.formula,
    queryFormulaPretty: prettyFormula(matched.formula),
    total: hits.length,
    reagents: hits.map((reagent) => presentReagent(db, reagent))
  };
}

function findReagent(db, id) {
  return db.reagents.find((item) => item.id === id) || null;
}

function findContainer(db, id) {
  return db.containers.find((item) => item.id === id) || null;
}

export function reagentDetail(db, id) {
  const reagent = findReagent(db, id);
  if (!reagent) return { ok: false, error: 'Реактив не найден' };
  return { ok: true, reagent: presentReagent(db, reagent, { detail: true }) };
}

function addMovement(db, ctx, fields) {
  db.movements.push({
    id: nid(ctx, 'm'),
    ts: stamp(ctx),
    userEmail: fields.userEmail,
    reagentId: fields.reagentId,
    containerId: fields.containerId || '',
    action: fields.action,
    amount: fields.amount == null ? '' : fields.amount,
    unit: fields.unit || '',
    remainingAfter: fields.remainingAfter == null ? '' : fields.remainingAfter,
    remainingUnit: fields.remainingUnit || '',
    note: clip(fields.note, 500)
  });
}

export function take(db, body, ctx, actor) {
  body = body || {};
  const reagent = findReagent(db, body.reagentId);
  if (!reagent || !isActiveFlag(reagent.active)) return { ok: false, error: 'Реактив не найден' };
  const items = body.items || [];
  if (!items.length) return { ok: false, error: 'Выберите хотя бы один контейнер' };
  if (items.length > 20) return { ok: false, error: 'За один раз можно списать не больше 20 контейнеров' };
  const seen = {};
  const plan = [];
  for (const item of items) {
    const containerId = item && item.containerId;
    if (!containerId || seen[containerId]) return { ok: false, error: 'Контейнер указан дважды или не выбран' };
    seen[containerId] = true;
    const container = findContainer(db, containerId);
    if (!container || container.reagentId !== reagent.id) return { ok: false, error: 'Контейнер не относится к этому реактиву' };
    if (container.status === 'unknown' || container.amount === '' || container.amount == null) {
      return { ok: false, error: 'Количество в контейнере «' + (container.label || container.shelf || '') + '» ещё не записано. Сначала укажите его.' };
    }
    const result = applyTake({
      amount: container.amount,
      unit: container.unit,
      density: reagent.density,
      status: container.status
    }, { mode: item.mode, amount: item.amount, unit: item.unit });
    if (!result.ok) return result;
    plan.push({ container, result, mode: item.mode });
  }
  for (const step of plan) {
    step.container.amount = step.result.remaining;
    step.container.unit = step.result.unit;
    step.container.status = step.result.status;
    step.container.updatedAt = stamp(ctx);
    addMovement(db, ctx, {
      userEmail: actor.email,
      reagentId: reagent.id,
      containerId: step.container.id,
      action: step.result.status === 'removed' && step.mode === 'all' ? 'take_all' : 'take_partial',
      amount: step.result.takenAmount,
      unit: step.result.takenUnit,
      remainingAfter: step.result.remaining,
      remainingUnit: step.result.unit,
      note: body.note
    });
  }
  reagent.updatedAt = stamp(ctx);
  return { ok: true, reagent: presentReagent(db, reagent, { detail: true }) };
}

function normalizeForm(value, unit) {
  const s = fold(value);
  if (['liquid', 'жидкость', 'ж', 'l', 'раствор'].includes(s)) return 'liquid';
  if (['solid', 'твердое', 'порошок', 'т', 's', 'кристаллы'].includes(s)) return 'solid';
  const normalized = normalizeUnit(unit);
  if (normalized === 'mL' || normalized === 'L' || normalized === 'uL') return 'liquid';
  if (!value && !unit) return '';
  return 'solid';
}

function cleanDensity(value) {
  if (value == null || String(value).trim() === '') return '';
  const n = parseNumber(value);
  if (n == null || n <= 0) return { error: 'Плотность должна быть числом больше нуля (г/мл)' };
  if (n > 25) return { error: 'Плотность выглядит неправдоподобно. Укажите её в г/мл' };
  return n;
}

function clearDerived(reagent) {
  reagent.smiles = '';
  reagent.canonicalSmiles = '';
  reagent.exactKey = '';
  reagent.fingerprint = '';
  reagent.inchi = '';
  reagent.inchikey = '';
  reagent.molarMass = '';
  reagent.molblock = '';
  reagent.svg = '';
  reagent.formula = '';
  reagent.structureSource = '';
  reagent.structureConfidence = '';
}

function applyAnalysis(reagent, analysis) {
  reagent.smiles = analysis.canonicalSmiles || analysis.smiles || '';
  reagent.canonicalSmiles = analysis.canonicalSmiles || '';
  reagent.exactKey = analysis.exactKey || '';
  reagent.fingerprint = analysis.fingerprint || '';
  reagent.inchi = analysis.inchi || '';
  reagent.inchikey = analysis.inchikey || '';
  reagent.molarMass = analysis.molarMass === '' || analysis.molarMass == null ? '' : analysis.molarMass;
  reagent.molblock = analysis.molblock || '';
  reagent.svg = analysis.svg || '';
  reagent.formula = analysis.formula || '';
}

function resolveFormula(formula, smiles) {
  const formulaText = clip(formula, 200);
  const smilesText = clip(smiles, 4000);
  if (!smilesText) {
    if (!formulaText) return { formula: '', smiles: '' };
    const normalized = normalizeFormula(formulaText);
    if (!normalized.ok) return { error: 'Формула: ' + normalized.error };
    return { formula: normalized.formula, smiles: '' };
  }
  const prepared = chem.analyze(smilesText);
  if (!prepared.ok) return { error: 'SMILES: ' + prepared.error };
  return { formula: prepared.formula, smiles: prepared.canonicalSmiles, analysis: prepared };
}

function applyContainerFields(container, body) {
  const unknown = body.unknownAmount || (String(body.amount == null ? '' : body.amount).trim() === '' && String(body.unit == null ? '' : body.unit).trim() === '');
  container.label = clip(body.label, 80);
  container.room = clip(body.room, 80);
  container.cabinet = clip(body.cabinet, 80);
  container.shelf = clip(body.shelf, 80);
  container.position = clip(body.position, 80);
  container.notes = clip(body.notes == null ? body.containerNotes : body.notes, 500);
  container.reagentId = body.reagentId || container.reagentId;
  if (unknown) {
    container.amount = '';
    container.unit = '';
    container.initialAmount = '';
    container.form = body.form ? normalizeForm(body.form, '') : (container.form || '');
    if (container.status !== 'removed') container.status = 'unknown';
    return { ok: true };
  }
  const unit = normalizeUnit(body.unit);
  if (!unit) return { error: 'Единица должна быть мг, г, кг, мл или л' };
  const amount = parseNumber(body.amount);
  if (amount == null || amount < 0) return { error: 'Укажите остаток — число ноль или больше' };
  const initialRaw = body.initialAmount;
  let initial;
  if (initialRaw == null || String(initialRaw).trim() === '') {
    initial = container.initialAmount == null || container.initialAmount === '' ? amount : container.initialAmount;
  } else {
    initial = parseNumber(initialRaw);
  }
  if (initial == null || initial < 0) return { error: 'Начальное количество записано неверно' };
  container.form = normalizeForm(body.form, unit);
  container.amount = amount;
  container.unit = unit;
  container.initialAmount = initial;
  if (amount > 0) container.status = 'active';
  else if (container.status !== 'removed') container.status = 'empty';
  return { ok: true };
}

export function saveReagent(db, body, ctx, actor) {
  body = body || {};
  const name = clip(body.name, 200);
  if (!name) return { ok: false, error: 'Нужно название реактива' };
  let chemResult = { formula: '', smiles: '' };
  if (body.smiles != null || !body.id) {
    chemResult = resolveFormula(body.formula, body.smiles);
    if (chemResult.error) return { ok: false, error: chemResult.error };
  }
  const density = cleanDensity(body.density);
  if (density && density.error) return { ok: false, error: density.error };
  const ts = stamp(ctx);
  const cas = normalizeCas(body.cas);
  let reagent = body.id ? findReagent(db, body.id) : null;
  if (body.id && !reagent) return { ok: false, error: 'Реактив не найден' };
  let created = false;
  if (!reagent) {
    reagent = {
      id: nid(ctx, 'r'),
      createdAt: ts,
      createdBy: actor.email,
      active: true,
      smiles: '',
      canonicalSmiles: '',
      exactKey: '',
      fingerprint: '',
      inchi: '',
      inchikey: '',
      molarMass: '',
      molblock: '',
      svg: '',
      formula: '',
      synonyms: '',
      cas: '',
      notes: '',
      category: '',
      sourceFile: '',
      catalogNo: '',
      structureSource: '',
      structureConfidence: '',
      density: ''
    };
    db.reagents.push(reagent);
    created = true;
  }
  const previousSmiles = reagent.smiles || '';
  reagent.name = name;
  reagent.synonyms = clip(body.synonyms, 500);
  reagent.cas = cas;
  reagent.density = density === '' ? '' : density;
  reagent.notes = clip(body.notes, 2000);
  if (body.category != null) reagent.category = clip(body.category, 120);
  if (body.sourceFile != null) reagent.sourceFile = clip(body.sourceFile, 120);
  if (body.catalogNo != null && String(body.catalogNo).trim() !== '') reagent.catalogNo = clip(body.catalogNo, 40);
  if (body.structureSource != null) reagent.structureSource = clip(body.structureSource, 40);
  if (body.structureConfidence != null) reagent.structureConfidence = clip(body.structureConfidence, 20);
  if (body.smiles == null && !created) {
    if (body.formula != null && String(body.formula).trim() && !reagent.smiles) {
      const normalized = normalizeFormula(body.formula);
      if (!normalized.ok) return { ok: false, error: 'Формула: ' + normalized.error };
      reagent.formula = normalized.formula;
    }
  } else if (chemResult.analysis) {
    applyAnalysis(reagent, chemResult.analysis);
    if (!reagent.structureSource) reagent.structureSource = 'manual';
  } else if (!chemResult.smiles) {
    if (previousSmiles) clearDerived(reagent);
    else reagent.formula = chemResult.formula || '';
    reagent.smiles = '';
  }
  if (!created && previousSmiles !== (reagent.smiles || '')) {
    db.structureEdits = db.structureEdits || [];
    db.structureEdits.push({
      id: nid(ctx, 'se'),
      ts,
      userEmail: actor.email,
      reagentId: reagent.id,
      reagentName: reagent.name || '',
      oldSmiles: previousSmiles,
      newSmiles: reagent.smiles || ''
    });
  }
  if (body.active != null) reagent.active = isActiveFlag(body.active);
  reagent.updatedAt = ts;
  for (const container of body.containers || []) {
    const saved = saveContainer(db, { ...container, reagentId: reagent.id }, ctx, actor, { silentReagent: true });
    if (!saved.ok) return saved;
  }
  return { ok: true, created, reagent: presentReagent(db, reagent, { detail: true }) };
}

export function editStructure(db, body, ctx, actor) {
  body = body || {};
  const reagent = findReagent(db, body.reagentId || body.id);
  if (!reagent) return { ok: false, error: 'Реактив не найден' };
  const oldSmiles = reagent.smiles || '';
  const incoming = clip(body.smiles, 4000);
  if (!incoming) {
    clearDerived(reagent);
  } else {
    const prepared = chem.analyze(incoming);
    if (!prepared.ok) return { ok: false, error: 'SMILES: ' + prepared.error };
    applyAnalysis(reagent, prepared);
    reagent.structureSource = clip(body.structureSource || 'manual', 40);
    reagent.structureConfidence = body.structureSource === 'pubchem' ? 'high' : 'high';
  }
  reagent.updatedAt = stamp(ctx);
  db.structureEdits = db.structureEdits || [];
  db.structureEdits.push({
    id: nid(ctx, 'se'),
    ts: stamp(ctx),
    userEmail: actor.email,
    reagentId: reagent.id,
    reagentName: reagent.name || '',
    oldSmiles,
    newSmiles: reagent.smiles || ''
  });
  return { ok: true, reagent: presentReagent(db, reagent, { detail: true }) };
}

export function saveContainer(db, body, ctx, actor, options) {
  body = body || {};
  const reagent = findReagent(db, body.reagentId);
  if (!reagent) return { ok: false, error: 'Сначала сохраните реактив' };
  const ts = stamp(ctx);
  let container = body.id ? findContainer(db, body.id) : null;
  if (body.id && !container) return { ok: false, error: 'Контейнер не найден' };
  let previous = null;
  if (!container) {
    container = { id: nid(ctx, 'c'), status: 'active', createdAt: ts, reagentId: reagent.id };
    db.containers.push(container);
  } else {
    previous = { amount: container.amount, unit: container.unit, status: container.status };
    if (container.reagentId !== reagent.id) return { ok: false, error: 'Контейнер принадлежит другому реактиву' };
  }
  const applied = applyContainerFields(container, { ...body, reagentId: reagent.id });
  if (applied.error) return { ok: false, error: applied.error };
  container.updatedAt = ts;
  reagent.updatedAt = ts;
  const changed = !previous || previous.amount !== container.amount || previous.unit !== container.unit || previous.status !== container.status;
  if (!previous) {
    addMovement(db, ctx, {
      userEmail: actor.email,
      reagentId: reagent.id,
      containerId: container.id,
      action: 'create',
      amount: container.amount,
      unit: container.unit,
      remainingAfter: container.amount,
      remainingUnit: container.unit,
      note: 'поставлено на учёт'
    });
  } else if (changed) {
    addMovement(db, ctx, {
      userEmail: actor.email,
      reagentId: reagent.id,
      containerId: container.id,
      action: 'adjust',
      amount: container.amount,
      unit: container.unit,
      remainingAfter: container.amount,
      remainingUnit: container.unit,
      note: body.adjustNote || 'корректировка остатка'
    });
  }
  if (options && options.silentReagent) return { ok: true, container: presentContainer(container) };
  return { ok: true, reagent: presentReagent(db, reagent, { detail: true }) };
}

export function archiveReagent(db, id, ctx) {
  const reagent = findReagent(db, id);
  if (!reagent) return { ok: false, error: 'Реактив не найден' };
  reagent.active = false;
  reagent.updatedAt = stamp(ctx);
  return { ok: true };
}

export function restoreReagent(db, id, ctx) {
  const reagent = findReagent(db, id);
  if (!reagent) return { ok: false, error: 'Реактив не найден' };
  reagent.active = true;
  reagent.updatedAt = stamp(ctx);
  return { ok: true, reagent: presentReagent(db, reagent, { detail: true }) };
}

export function removeContainer(db, id, ctx, actor) {
  const container = findContainer(db, id);
  if (!container) return { ok: false, error: 'Контейнер не найден' };
  const reagent = findReagent(db, container.reagentId);
  if (container.status === 'removed') {
    return { ok: true, reagent: reagent ? presentReagent(db, reagent, { detail: true }) : null };
  }
  const hadMovements = db.movements.some((item) => item.containerId === id);
  if (!hadMovements) {
    db.containers = db.containers.filter((item) => item.id !== id);
  } else {
    container.amount = 0;
    container.status = 'removed';
    container.updatedAt = stamp(ctx);
    addMovement(db, ctx, {
      userEmail: actor.email,
      reagentId: container.reagentId,
      containerId: container.id,
      action: 'take_all',
      amount: 0,
      unit: container.unit,
      remainingAfter: 0,
      remainingUnit: container.unit,
      note: 'списан администратором'
    });
  }
  if (reagent) reagent.updatedAt = stamp(ctx);
  return { ok: true, reagent: reagent ? presentReagent(db, reagent, { detail: true }) : null };
}

export function saveUser(db, body, ctx, actor) {
  body = body || {};
  const email = normalizeEmail(body.email);
  const pieces = email.split('@');
  if (pieces.length !== 2 || !pieces[0] || pieces[1].indexOf('.') < 1) {
    return { ok: false, error: 'Нужен адрес почты, например name@gmail.com' };
  }
  const role = body.role === 'admin' ? 'admin' : 'user';
  const active = body.active == null ? true : isActiveFlag(body.active);
  let existing = findUser(db, email);
  const admins = activeAdmins(db);
  const isSelf = actor && normalizeEmail(actor.email) === email;
  if (existing && existing.role === 'admin' && isActiveFlag(existing.active) && (role !== 'admin' || !active)) {
    if (admins.length <= 1) return { ok: false, error: 'Должен остаться хотя бы один администратор' };
    if (isSelf) return { ok: false, error: 'Нельзя снять с себя права администратора' };
  }
  if (!existing) {
    existing = { email, addedAt: stamp(ctx), addedBy: actor ? actor.email : '' };
    db.users.push(existing);
  }
  existing.email = email;
  existing.role = role;
  existing.name = clip(body.name, 120);
  existing.active = active;
  return { ok: true, users: publicUsers(db) };
}

export function publicUsers(db) {
  return db.users.slice().sort((a, b) => String(a.email).localeCompare(String(b.email))).map((user) => ({
    email: user.email,
    role: user.role === 'admin' ? 'admin' : 'user',
    name: user.name || '',
    active: isActiveFlag(user.active),
    addedAt: user.addedAt || '',
    addedBy: user.addedBy || ''
  }));
}

function recent(list, limit) {
  return list.slice().sort((a, b) => String(b.ts).localeCompare(String(a.ts))).slice(0, limit || 200);
}

export function ensureAdmin(db, email, ctx) {
  const normalized = normalizeEmail(email);
  if (!normalized) return { ok: false, error: 'Не удалось определить аккаунт' };
  const existing = findUser(db, normalized);
  if (!existing) {
    db.users.push({
      email: normalized,
      role: 'admin',
      name: '',
      active: true,
      addedAt: stamp(ctx),
      addedBy: 'setup'
    });
    return { ok: true, created: true, email: normalized };
  }
  if (existing.role !== 'admin' || !isActiveFlag(existing.active)) {
    existing.role = 'admin';
    existing.active = true;
  }
  return { ok: true, created: false, email: normalized };
}

function headerAliasKey(header) {
  return fold(header).replace(/\s+/g, '_');
}

export function parseCsv(text) {
  const src = String(text || '').replace(/^\uFEFF/, '');
  if (!src.trim()) return { ok: false, error: 'Файл пуст' };
  const delimiter = detectDelimiter(src);
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch !== '\r') cell += ch;
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  const kept = rows.filter((item) => item.some((value) => String(value).trim() !== ''));
  if (kept.length < 2) return { ok: false, error: 'В файле нет строк с данными. Первая строка — заголовки.' };
  const headers = kept[0].map(headerAliasKey);
  const records = [];
  for (let r = 1; r < kept.length; r++) {
    const record = {};
    for (let c = 0; c < headers.length; c++) {
      if (!headers[c]) continue;
      record[headers[c]] = kept[r][c] == null ? '' : String(kept[r][c]).trim();
    }
    records.push(record);
  }
  return { ok: true, records };
}

function detectDelimiter(text) {
  const line = String(text).split(/\r?\n/)[0] || '';
  const counts = { ';': 0, ',': 0, '\t': 0 };
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && Object.prototype.hasOwnProperty.call(counts, ch)) counts[ch] += 1;
  }
  if (counts['\t'] >= counts[','] && counts['\t'] >= counts[';'] && counts['\t'] > 0) return '\t';
  if (counts[';'] > counts[',']) return ';';
  return ',';
}

function valueByAlias(record, field) {
  const aliases = IMPORT_FIELDS[field];
  for (const alias of aliases) {
    const key = headerAliasKey(alias);
    if (Object.prototype.hasOwnProperty.call(record, key) && record[key] !== '') return record[key];
  }
  for (const alias of aliases) {
    const key = headerAliasKey(alias);
    if (Object.prototype.hasOwnProperty.call(record, key)) return record[key];
  }
  return '';
}

function findReagentForImport(db, cas, name, catalogNo) {
  if (catalogNo != null && String(catalogNo).trim() !== '') {
    const wanted = String(catalogNo).trim();
    const byNo = db.reagents.find((item) => String(item.catalogNo || '') === wanted);
    if (byNo) return byNo;
  }
  const folded = fold(name);
  const byName = db.reagents.find((item) => fold(item.name) === folded);
  if (byName) return byName;
  return null;
}

function importRecords(db, records, ctx, actor) {
  let createdReagents = 0;
  let createdContainers = 0;
  let updatedContainers = 0;
  const errors = [];
  for (let i = 0; i < records.length; i++) {
    const record = records[i];
    const name = valueByAlias(record, 'name');
    if (!name) {
      errors.push({ row: i + 2, error: 'Нет названия' });
      continue;
    }
    const cas = valueByAlias(record, 'cas');
    const catalogNo = valueByAlias(record, 'catalogNo');
    let reagent = findReagentForImport(db, cas, name, catalogNo);
    const payload = {
      id: reagent ? reagent.id : '',
      name,
      synonyms: valueByAlias(record, 'synonyms') || (reagent ? reagent.synonyms : ''),
      cas: cas || (reagent ? reagent.cas : ''),
      formula: valueByAlias(record, 'formula') || (reagent ? reagent.formula : ''),
      smiles: valueByAlias(record, 'smiles') || (reagent ? reagent.smiles : ''),
      density: valueByAlias(record, 'density') || (reagent ? reagent.density : ''),
      notes: valueByAlias(record, 'reagentNotes') || (reagent ? reagent.notes : ''),
      category: valueByAlias(record, 'category') || (reagent ? reagent.category : ''),
      sourceFile: valueByAlias(record, 'sourceFile') || (reagent ? reagent.sourceFile : ''),
      catalogNo: catalogNo || (reagent ? reagent.catalogNo : ''),
      structureSource: valueByAlias(record, 'structureSource') || (reagent ? reagent.structureSource : ''),
      structureConfidence: valueByAlias(record, 'structureConfidence') || (reagent ? reagent.structureConfidence : ''),
      active: true
    };
    const before = db.reagents.length;
    const saved = saveReagent(db, payload, ctx, actor);
    if (!saved.ok) {
      errors.push({ row: i + 2, error: saved.error });
      continue;
    }
    if (db.reagents.length > before) createdReagents += 1;
    reagent = findReagent(db, saved.reagent.id);
    const location = valueByAlias(record, 'location');
    let places = location ? parseLocationList(location) : [];
    if (!places.length) {
      const labelOnly = valueByAlias(record, 'label');
      const amountRaw = valueByAlias(record, 'amount');
      const room = valueByAlias(record, 'room');
      const shelf = valueByAlias(record, 'shelf');
      if (labelOnly || amountRaw || room || shelf) {
        places = [{
          label: labelOnly,
          room,
          cabinet: valueByAlias(record, 'cabinet'),
          shelf,
          position: valueByAlias(record, 'position'),
          amount: amountRaw,
          unit: valueByAlias(record, 'unit'),
          form: valueByAlias(record, 'form'),
          initialAmount: valueByAlias(record, 'initialAmount'),
          notes: valueByAlias(record, 'containerNotes')
        }];
      }
    }
    for (const place of places) {
      const label = place.label || ('тара-' + (containersOf(db, reagent.id).length + 1));
      const existing = containersOf(db, reagent.id).find((item) => fold(item.label) === fold(label) && item.status !== 'removed');
      let amountRawPlace = place.amount != null ? place.amount : valueByAlias(record, 'amount');
      let unitRaw = place.unit != null && place.unit !== '' ? place.unit : valueByAlias(record, 'unit');
      let unknown = String(amountRawPlace == null ? '' : amountRawPlace).trim() === '';
      if (unknown && existing && existing.status !== 'unknown' && existing.amount !== '' && existing.amount != null) {
        unknown = false;
        amountRawPlace = existing.amount;
        unitRaw = existing.unit;
      }
      const containerSaved = saveContainer(db, {
        id: existing ? existing.id : '',
        reagentId: reagent.id,
        label,
        room: place.room || '',
        cabinet: place.cabinet || '',
        shelf: place.shelf || '',
        position: place.position || '',
        form: place.form || valueByAlias(record, 'form'),
        amount: unknown ? '' : amountRawPlace,
        unit: unknown ? '' : (unitRaw || 'g'),
        initialAmount: unknown ? '' : (place.initialAmount || valueByAlias(record, 'initialAmount') || amountRawPlace),
        notes: place.notes || valueByAlias(record, 'containerNotes'),
        unknownAmount: unknown,
        adjustNote: 'импорт'
      }, ctx, actor, { silentReagent: true });
      if (!containerSaved.ok) {
        errors.push({ row: i + 2, error: containerSaved.error });
        break;
      }
      if (existing) updatedContainers += 1;
      else createdContainers += 1;
      const last = db.movements[db.movements.length - 1];
      if (last && last.containerId === containerSaved.container.id && !existing) last.action = 'import';
    }
  }
  return {
    ok: errors.length === 0,
    createdReagents,
    createdContainers,
    updatedContainers,
    errors,
    error: errors.length ? ('Импорт остановился не полностью. Ошибок: ' + errors.length) : ''
  };
}

export function importCsv(db, text, ctx, actor) {
  const parsed = parseCsv(text);
  if (!parsed.ok) return parsed;
  if (parsed.records.length > 5000) return { ok: false, error: 'В файле больше 5000 строк. Разбейте его на части.' };
  const result = importRecords(db, parsed.records, ctx, actor);
  result.ok = result.errors.length === 0;
  return result;
}

function csvEscape(value) {
  let s = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  if (/[";\n\r,]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export function exportCsv(db) {
  const lines = [TEMPLATE_HEADERS.join(',')];
  for (const reagent of sortByName(db.reagents)) {
    const containers = containersOf(db, reagent.id);
    const list = containers.length ? containers : [null];
    for (const container of list) {
      const row = [
        reagent.name,
        reagent.synonyms,
        reagent.cas,
        reagent.formula,
        reagent.smiles,
        reagent.density,
        reagent.notes,
        container ? container.label : '',
        container ? container.room : '',
        container ? container.cabinet : '',
        container ? container.shelf : '',
        container ? container.form : '',
        container ? container.amount : '',
        container ? container.unit : '',
        container ? container.initialAmount : '',
        container ? container.notes : '',
        reagent.category || '',
        reagent.catalogNo || '',
        reagent.sourceFile || '',
        container ? (container.position || '') : '',
        reagent.structureSource || '',
        reagent.structureConfidence || ''
      ];
      lines.push(row.map(csvEscape).join(','));
    }
  }
  return { ok: true, filename: 'reagenty.csv', csv: '\uFEFF' + lines.join('\n') };
}

export function templateCsv() {
  const example = [
    'Этанол', 'этиловый спирт; спирт', '64-17-5', 'C2H6O', 'CCO', '0.789',
    'Легковоспламеняется', 'Э-12', '204', 'А', '2', 'liquid', '750', 'mL', '1000', 'стеклянная банка'
  ];
  return {
    ok: true,
    filename: 'shablon-importa.csv',
    csv: '\uFEFF' + TEMPLATE_HEADERS.join(',') + '\n' + example.map(csvEscape).join(',') + '\n'
  };
}

export function getSetting(db, key, fallback) {
  const row = (db.settings || []).find((item) => item.key === key);
  return row ? row.value : fallback;
}

export function setSetting(db, key, value) {
  db.settings = db.settings || [];
  const cleanKey = clip(key, 80);
  const cleanValue = clip(value, 80);
  const existing = db.settings.find((item) => item.key === cleanKey);
  if (existing) existing.value = cleanValue;
  else db.settings.push({ key: cleanKey, value: cleanValue });
  return { ok: true, key: cleanKey, value: cleanValue };
}

export function canEditCatalog(access, db) {
  if (!access || !access.ok) return false;
  if (access.role === 'admin') return true;
  const mode = fold(getSetting(db, 'add_reagents', 'admin'));
  return mode === 'all' || mode === 'user' || mode === 'все';
}

export function handleAction(db, request, access, ctx) {
  request = request || {};
  const action = request.action;
  const adminActions = {
    archiveReagent: true,
    restoreReagent: true,
    removeContainer: true,
    saveUser: true,
    importCsv: true,
    exportCsv: true,
    templateCsv: true,
    listUsers: true,
    listAccessLog: true,
    listSearchLog: true,
    listStructureEdits: true,
    adminReagents: true,
    setSetting: true,
    settings: true,
    exportBackup: true,
    wipe: true,
    restoreBackup: true
  };
  if (adminActions[action]) {
    const denied = requireAdmin(access);
    if (denied) return denied;
  }
  const catalogActions = { saveReagent: true, saveContainer: true, editStructure: true };
  if (catalogActions[action] && !canEditCatalog(access, db)) {
    return { ok: false, error: 'Добавлять и править вещества сейчас может только администратор.' };
  }
  if (!access || !access.ok) return { ok: false, error: 'Нет доступа' };
  if (action === 'searchText') {
    return searchText(db, request.query, ctx, access, { missingStructure: !!request.missingStructure });
  }
  if (action === 'searchStructure') return searchStructure(db, request, ctx, access);
  if (action === 'reagent') return reagentDetail(db, request.id);
  if (action === 'take') return take(db, request, ctx, access);
  if (action === 'saveReagent') return saveReagent(db, request.reagent || {}, ctx, access);
  if (action === 'editStructure') return editStructure(db, request, ctx, access);
  if (action === 'saveContainer') return saveContainer(db, request.container || {}, ctx, access);
  if (action === 'archiveReagent') return archiveReagent(db, request.id, ctx);
  if (action === 'restoreReagent') return restoreReagent(db, request.id, ctx);
  if (action === 'removeContainer') return removeContainer(db, request.id, ctx, access);
  if (action === 'saveUser') return saveUser(db, request.user || {}, ctx, access);
  if (action === 'listUsers') return { ok: true, users: publicUsers(db) };
  if (action === 'listAccessLog') return { ok: true, rows: recent(db.accessLog, 300) };
  if (action === 'listSearchLog') return { ok: true, rows: recent(db.searchLog, 300) };
  if (action === 'listStructureEdits') return { ok: true, rows: recent(db.structureEdits || [], 300) };
  if (action === 'adminReagents') return listReagents(db, request.includeHidden !== false, !!request.missingStructure);
  if (action === 'setSetting') {
    if (request.key !== 'add_reagents') return { ok: false, error: 'Неизвестная настройка' };
    const mode = fold(request.value) === 'all' || fold(request.value) === 'все' ? 'all' : 'admin';
    return setSetting(db, 'add_reagents', mode);
  }
  if (action === 'settings') {
    return { ok: true, addReagents: getSetting(db, 'add_reagents', 'admin'), canAdd: canEditCatalog(access, db) };
  }
  if (action === 'importCsv') return importCsv(db, request.csv, ctx, access);
  if (action === 'exportCsv') return exportCsv(db);
  if (action === 'templateCsv') return templateCsv();
  if (action === 'exportBackup') return { ok: true, backup: exportBackup(db, { includeLogs: request.includeLogs !== false }) };
  if (action === 'wipe') return wipeDb(db, access, request.confirmation);
  if (action === 'restoreBackup') return restoreBackup(db, request.backup, access);
  return { ok: false, error: 'Неизвестное действие' };
}

function listReagents(db, includeHidden, missingStructure) {
  let list = activeReagents(db, !!includeHidden);
  if (missingStructure) list = list.filter((reagent) => !String(reagent.smiles || '').trim());
  list = sortByName(list);
  return { ok: true, reagents: list.map((reagent) => presentReagent(db, reagent)) };
}

export function loadSample(db, email, ctx) {
  let added = 0;
  for (const sample of sampleCatalog()) {
    if (findReagentForImport(db, sample.cas, sample.name)) continue;
    const saved = saveReagent(db, {
      name: sample.name,
      synonyms: sample.synonyms,
      cas: sample.cas,
      smiles: sample.smiles,
      formula: '',
      density: sample.density,
      notes: sample.notes,
      containers: sample.containers
    }, ctx, { email: email || 'setup' });
    if (saved.ok) added += 1;
  }
  return { ok: true, added };
}

function sampleCatalog() {
  return [
    {
      name: 'Этанол', synonyms: 'этиловый спирт; спирт', cas: '64-17-5', smiles: 'CCO', density: 0.789,
      notes: 'Легковоспламеняется. Держать закрытым.',
      containers: [
        { label: 'Э-12', room: '204', cabinet: 'А', shelf: '2', form: 'liquid', amount: 750, unit: 'mL', initialAmount: 1000, notes: 'стеклянная банка' },
        { label: 'Э-кан', room: 'лаборантская', cabinet: 'стеллаж 1', shelf: 'низ', form: 'liquid', amount: 2.5, unit: 'L', initialAmount: 5, notes: 'канистра' }
      ]
    },
    {
      name: 'Ацетон', synonyms: 'пропанон; диметилкетон', cas: '67-64-1', smiles: 'CC(=O)C', density: 0.784,
      notes: 'Легковоспламеняется.',
      containers: [
        { label: 'Ац-3', room: '204', cabinet: 'А', shelf: '1', form: 'liquid', amount: 400, unit: 'mL', initialAmount: 1000 }
      ]
    },
    {
      name: 'Уксусная кислота', synonyms: 'этановая кислота', cas: '64-19-7', smiles: 'CC(=O)O', density: 1.049,
      notes: 'Ледяная. Разъедает кожу.',
      containers: [
        { label: 'УК-1', room: '204', cabinet: 'Б', shelf: '1', form: 'liquid', amount: 180, unit: 'mL', initialAmount: 500 }
      ]
    },
    {
      name: 'Хлорид натрия', synonyms: 'поваренная соль', cas: '7647-14-5', smiles: '[Na+].[Cl-]', density: '',
      notes: 'ЧДА.',
      containers: [
        { label: 'NaCl-2', room: '204', cabinet: 'В', shelf: '3', form: 'solid', amount: 350, unit: 'g', initialAmount: 500 }
      ]
    },
    {
      name: 'Гидроксид натрия', synonyms: 'едкий натр; каустик', cas: '1310-73-2', smiles: '[Na+].[OH-]', density: '',
      notes: 'Едкое. Перчатки.',
      containers: [
        { label: 'NaOH-1', room: 'лаборантская', cabinet: 'сейф', shelf: '1', form: 'solid', amount: 200, unit: 'g', initialAmount: 500 }
      ]
    },
    {
      name: 'Бензойная кислота', synonyms: '', cas: '65-85-0', smiles: 'O=C(O)c1ccccc1', density: '',
      notes: '',
      containers: [
        { label: 'БК-4', room: '204', cabinet: 'В', shelf: '2', form: 'solid', amount: 40, unit: 'g', initialAmount: 100 }
      ]
    },
    {
      name: 'Фенол', synonyms: 'карболовая кислота', cas: '108-95-2', smiles: 'Oc1ccccc1', density: '',
      notes: 'Ядовит при попадании на кожу.',
      containers: [
        { label: 'Ф-1', room: '206', cabinet: 'вытяжка', shelf: '1', form: 'solid', amount: 25, unit: 'g', initialAmount: 50 }
      ]
    },
    {
      name: 'Толуол', synonyms: 'метилбензол', cas: '108-88-3', smiles: 'Cc1ccccc1', density: 0.867,
      notes: 'Легковоспламеняется.',
      containers: [
        { label: 'Т-7', room: '204', cabinet: 'А', shelf: '3', form: 'liquid', amount: 500, unit: 'mL', initialAmount: 1000 }
      ]
    },
    {
      name: 'Серная кислота', synonyms: 'купоросное масло', cas: '7664-93-9', smiles: 'OS(=O)(=O)O', density: 1.84,
      notes: 'Концентрированная. Лить кислоту в воду, не наоборот.',
      containers: [
        { label: 'H2SO4-1', room: '206', cabinet: 'поддон', shelf: 'низ', form: 'liquid', amount: 800, unit: 'mL', initialAmount: 1000 }
      ]
    },
    {
      name: 'Вода дистиллированная', synonyms: 'дистиллят', cas: '7732-18-5', smiles: 'O', density: 1,
      notes: '',
      containers: [
        { label: 'H2O-кан', room: 'лаборантская', cabinet: 'стеллаж 1', shelf: 'верх', form: 'liquid', amount: 8, unit: 'L', initialAmount: 10 }
      ]
    },
    {
      name: 'Нафталин', synonyms: '', cas: '91-20-3', smiles: 'c1ccc2ccccc2c1', density: '',
      notes: '',
      containers: [
        { label: 'Нф-1', room: '204', cabinet: 'В', shelf: '4', form: 'solid', amount: 80, unit: 'g', initialAmount: 100 }
      ]
    },
    {
      name: 'Диэтиловый эфир', synonyms: 'эфир; этоксиэтан', cas: '60-29-7', smiles: 'CCOCC', density: 0.713,
      notes: 'Крайне легковоспламеняется. Не хранить досуха.',
      containers: [
        { label: 'Эф-2', room: '206', cabinet: 'холодильник', shelf: '1', form: 'liquid', amount: 250, unit: 'mL', initialAmount: 500 }
      ]
    }
  ];
}

export { TEMPLATE_HEADERS };
