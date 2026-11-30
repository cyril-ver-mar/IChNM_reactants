/**
 * Название ↔ структура через PubChem. Вызывается, когда человек добавляет
 * вещество или поправляет запись. Формулу, если PubChem её не дал, считает
 * локальный разбор SMILES.
 */

function resolveName_(name) {
  var query = String(name || '').trim();
  if (!query) return { ok: false, error: 'Введите название, формулу или английское имя' };
  var encoded = encodeURIComponent(query);
  var props = pubchemJson_(
    'https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/' + encoded +
      '/property/SMILES,MolecularFormula,IUPACName,Title/JSON'
  );
  if (!props.ok) {
    return { ok: false, error: 'PubChem не нашёл «' + query + '». Попробуйте английское название или формулу, либо нарисуйте структуру.' };
  }
  var row = props.row;
  var smiles = row.SMILES || '';
  var formula = row.MolecularFormula || '';
  var local = smiles ? InventoryLogic.formulaFromSmiles(smiles) : { ok: false };
  if (!formula && local.ok) formula = local.formula;
  return {
    ok: true,
    name: row.Title || row.IUPACName || query,
    iupac: row.IUPACName || '',
    smiles: smiles,
    formula: formula,
    cas: pubchemCas_(row.CID),
    source: 'pubchem'
  };
}

function resolveSmiles_(smiles) {
  var query = String(smiles || '').trim();
  if (!query) return { ok: false, error: 'Нет SMILES' };
  var local = InventoryLogic.prepareMolecule(query);
  if (!local.ok) return { ok: false, error: 'SMILES: ' + local.error };
  var encoded = encodeURIComponent(query);
  var props = pubchemJson_(
    'https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/smiles/' + encoded +
      '/property/SMILES,MolecularFormula,IUPACName,Title/JSON'
  );
  if (!props.ok) {
    return {
      ok: true,
      name: '',
      smiles: query,
      formula: local.formula,
      cas: '',
      source: 'local',
      note: 'Формула посчитана по SMILES. PubChem название не вернул — впишите его сами.'
    };
  }
  var row = props.row;
  return {
    ok: true,
    name: row.Title || row.IUPACName || '',
    iupac: row.IUPACName || '',
    smiles: row.SMILES || query,
    formula: row.MolecularFormula || local.formula,
    cas: pubchemCas_(row.CID),
    source: 'pubchem'
  };
}

function pubchemJson_(url) {
  var response = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
  var code = response.getResponseCode();
  if (code === 404) return { ok: false };
  if (code < 200 || code >= 300) {
    return { ok: false, error: 'PubChem ответил ' + code };
  }
  var data = JSON.parse(response.getContentText());
  var rows = data && data.PropertyTable && data.PropertyTable.Properties;
  if (!rows || !rows.length) return { ok: false };
  return { ok: true, row: rows[0] };
}

function pubchemCas_(cid) {
  if (!cid) return '';
  var response = UrlFetchApp.fetch(
    'https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/' + cid + '/synonyms/TXT',
    { muteHttpExceptions: true, followRedirects: true }
  );
  if (response.getResponseCode() !== 200) return '';
  var text = response.getContentText().slice(0, 200000);
  var match = text.match(/\b\d{2,7}-\d{2}-\d\b/);
  return match ? match[0] : '';
}
