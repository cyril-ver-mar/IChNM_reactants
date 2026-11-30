function cellText(value) {
  if (value == null) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    if (Array.isArray(value.richText)) return value.richText.map((part) => part.text || '').join('');
    if (value.text != null && value.hyperlink) return String(value.text);
    if (value.result != null) return cellText(value.result);
    if (value.text != null) return String(value.text);
  }
  return String(value);
}

function csvEscape(value) {
  const s = value == null ? '' : String(value);
  if (/[";\n\r,]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export async function xlsxToCsv(buffer) {
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) return { ok: false, error: 'В книге Excel нет листов' };
  const rows = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const values = [];
    row.eachCell({ includeEmpty: true }, (cell, col) => {
      values[col - 1] = cellText(cell.value).trim();
    });
    rows.push(values);
  });
  if (rows.length < 2) return { ok: false, error: 'В файле Excel нет строк с данными' };
  return { ok: true, csv: rows.map((row) => row.map(csvEscape).join(',')).join('\n') };
}
