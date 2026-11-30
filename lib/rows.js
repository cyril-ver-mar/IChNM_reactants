/**
 * Поля приложения (camelCase) ↔ столбцы Postgres (snake_case).
 */

export function numOrEmpty(value) {
  if (value == null || value === '') return '';
  const n = Number(value);
  return Number.isFinite(n) ? n : '';
}

export function emptyToNull(value) {
  if (value == null || value === '') return null;
  return value;
}

export function reagentFromDb(row) {
  return {
    id: row.id,
    name: row.name || '',
    synonyms: row.synonyms || '',
    cas: row.cas || '',
    formula: row.formula || '',
    smiles: row.smiles || '',
    canonicalSmiles: row.canonical_smiles || '',
    exactKey: row.exact_key || '',
    fingerprint: row.fingerprint || '',
    inchi: row.inchi || '',
    inchikey: row.inchikey || '',
    molarMass: numOrEmpty(row.molar_mass),
    molblock: row.molblock || '',
    svg: row.svg || '',
    density: numOrEmpty(row.density_g_ml),
    notes: row.notes || '',
    category: row.category || '',
    sourceFile: row.source_file || '',
    catalogNo: row.catalog_no || '',
    structureSource: row.structure_source || '',
    structureConfidence: row.structure_confidence || '',
    active: row.active !== false,
    createdAt: row.created_at || '',
    updatedAt: row.updated_at || '',
    createdBy: row.created_by || ''
  };
}

export function reagentToDb(row) {
  return {
    id: row.id,
    name: row.name || '',
    synonyms: row.synonyms || '',
    cas: row.cas || '',
    formula: row.formula || '',
    smiles: row.smiles || '',
    canonical_smiles: row.canonicalSmiles || '',
    exact_key: row.exactKey || '',
    fingerprint: row.fingerprint || '',
    inchi: row.inchi || '',
    inchikey: row.inchikey || '',
    molar_mass: emptyToNull(row.molarMass),
    molblock: row.molblock || '',
    svg: row.svg || '',
    density_g_ml: emptyToNull(row.density),
    notes: row.notes || '',
    category: row.category || '',
    source_file: row.sourceFile || '',
    catalog_no: row.catalogNo || '',
    structure_source: row.structureSource || '',
    structure_confidence: row.structureConfidence || '',
    active: row.active !== false,
    created_at: row.createdAt || new Date().toISOString(),
    updated_at: row.updatedAt || new Date().toISOString(),
    created_by: row.createdBy || ''
  };
}

export function containerFromDb(row) {
  return {
    id: row.id,
    reagentId: row.reagent_id,
    label: row.label || '',
    room: row.room || '',
    cabinet: row.cabinet || '',
    shelf: row.shelf || '',
    position: row.position || '',
    form: row.form || '',
    amount: numOrEmpty(row.amount),
    unit: row.unit || '',
    initialAmount: numOrEmpty(row.initial_amount),
    notes: row.notes || '',
    status: row.status || 'active',
    createdAt: row.created_at || '',
    updatedAt: row.updated_at || ''
  };
}

export function containerToDb(row) {
  return {
    id: row.id,
    reagent_id: row.reagentId,
    label: row.label || '',
    room: row.room || '',
    cabinet: row.cabinet || '',
    shelf: row.shelf || '',
    position: row.position || '',
    form: row.form || '',
    amount: emptyToNull(row.amount),
    unit: row.unit || '',
    initial_amount: emptyToNull(row.initialAmount),
    notes: row.notes || '',
    status: row.status || 'active',
    created_at: row.createdAt || new Date().toISOString(),
    updated_at: row.updatedAt || new Date().toISOString()
  };
}

export function movementFromDb(row) {
  return {
    id: row.id,
    ts: row.ts || '',
    userEmail: row.user_email || '',
    reagentId: row.reagent_id || '',
    containerId: row.container_id || '',
    action: row.action || '',
    amount: numOrEmpty(row.amount),
    unit: row.unit || '',
    remainingAfter: numOrEmpty(row.remaining_after),
    remainingUnit: row.remaining_unit || '',
    note: row.note || ''
  };
}

export function movementToDb(row) {
  return {
    id: row.id,
    ts: row.ts || new Date().toISOString(),
    user_email: row.userEmail || '',
    reagent_id: row.reagentId || null,
    container_id: row.containerId || null,
    action: row.action || '',
    amount: emptyToNull(row.amount),
    unit: row.unit || '',
    remaining_after: emptyToNull(row.remainingAfter),
    remaining_unit: row.remainingUnit || '',
    note: row.note || ''
  };
}

export function profileFromDb(row) {
  return {
    id: row.id,
    authUserId: row.auth_user_id || '',
    email: row.email,
    role: row.role === 'admin' ? 'admin' : 'user',
    name: row.name || '',
    active: row.active !== false,
    addedAt: row.added_at || '',
    addedBy: row.added_by || ''
  };
}

export function profileToDb(row) {
  return {
    id: row.id,
    auth_user_id: row.authUserId || null,
    email: String(row.email || '').toLowerCase(),
    role: row.role === 'admin' ? 'admin' : 'user',
    name: row.name || '',
    active: row.active !== false,
    added_at: row.addedAt || new Date().toISOString(),
    added_by: row.addedBy || ''
  };
}

export function accessFromDb(row) {
  return { id: row.id, ts: row.ts, userEmail: row.user_email || '', event: row.event, detail: row.detail || '' };
}

export function accessToDb(row) {
  return { id: row.id, ts: row.ts || new Date().toISOString(), user_email: row.userEmail || '', event: row.event, detail: row.detail || '' };
}

export function searchFromDb(row) {
  return {
    id: row.id,
    ts: row.ts,
    userEmail: row.user_email || '',
    queryType: row.query_type || '',
    queryText: row.query_text || '',
    smiles: row.smiles || '',
    mode: row.mode || '',
    resultCount: row.result_count == null ? '' : row.result_count
  };
}

export function searchToDb(row) {
  return {
    id: row.id,
    ts: row.ts || new Date().toISOString(),
    user_email: row.userEmail || '',
    query_type: row.queryType || 'text',
    query_text: row.queryText || '',
    smiles: row.smiles || '',
    mode: row.mode || '',
    result_count: row.resultCount === '' || row.resultCount == null ? null : row.resultCount
  };
}

export function editFromDb(row) {
  return {
    id: row.id,
    ts: row.ts,
    userEmail: row.user_email || '',
    reagentId: row.reagent_id || '',
    reagentName: row.reagent_name || '',
    oldSmiles: row.old_smiles || '',
    newSmiles: row.new_smiles || ''
  };
}

export function editToDb(row) {
  return {
    id: row.id,
    ts: row.ts || new Date().toISOString(),
    user_email: row.userEmail || '',
    reagent_id: row.reagentId || null,
    reagent_name: row.reagentName || '',
    old_smiles: row.oldSmiles || '',
    new_smiles: row.newSmiles || ''
  };
}
