/**
 * Чтение и запись Google-таблицы. Скрипт должен быть привязан к таблице
 * (создан через Расширения → Apps Script), иначе getActiveSpreadsheet() пуст.
 */
var Store = (function () {
  function spreadsheet() {
    var ss = null;
    try {
      ss = SpreadsheetApp.getActiveSpreadsheet();
    } catch (err) {
      ss = null;
    }
    if (!ss) {
      throw new Error('Скрипт не привязан к таблице. Откройте нужную Google-таблицу и создайте проект через Расширения → Apps Script, затем загрузите туда этот код.');
    }
    return ss;
  }

  function specNames() {
    var names = [];
    for (var name in Domain.SCHEMA) {
      if (Object.prototype.hasOwnProperty.call(Domain.SCHEMA, name)) names.push(name);
    }
    return names;
  }

  function ensureSheets() {
    var ss = spreadsheet();
    var names = specNames();
    for (var i = 0; i < names.length; i++) {
      var name = names[i];
      var spec = Domain.SCHEMA[name];
      var sheet = ss.getSheetByName(name);
      if (!sheet) sheet = ss.insertSheet(name);
      var headers = spec.columns.map(function (col) { return col.header; });
      var lastColumn = Math.max(sheet.getLastColumn(), 1);
      var current = sheet.getRange(1, 1, 1, lastColumn).getValues()[0].map(function (value) {
        return String(value || '').trim();
      });
      var fresh = sheet.getLastRow() === 0 || current.join('') === '';
      if (fresh) {
        sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
        current = headers.slice();
      } else {
        var have = {};
        for (var c = 0; c < current.length; c++) if (current[c]) have[current[c]] = true;
        var missing = [];
        for (var h = 0; h < headers.length; h++) if (!have[headers[h]]) missing.push(headers[h]);
        if (missing.length) {
          var start = Math.max(sheet.getLastColumn(), 0) + 1;
          sheet.getRange(1, start, 1, missing.length).setValues([missing]);
        }
      }
      var width = Math.max(sheet.getLastColumn(), headers.length);
      var row = sheet.getRange(1, 1, 1, width).getValues()[0];
      var place = {};
      for (var p = 0; p < row.length; p++) place[String(row[p]).trim()] = p + 1;
      for (var n = 0; n < spec.columns.length; n++) {
        var column = spec.columns[n];
        if (place[column.header]) sheet.getRange(1, place[column.header]).setNote(column.note || '');
      }
      sheet.setFrozenRows(1);
      sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), 1)).setFontWeight('bold').setBackground('#e7f2f2');
    }
    var leftovers = ['Sheet1', 'Лист1'];
    for (var d = 0; d < leftovers.length; d++) {
      var extra = ss.getSheetByName(leftovers[d]);
      if (extra && ss.getSheets().length > 1 && extra.getLastRow() <= 1) ss.deleteSheet(extra);
    }
    return ss;
  }

  function sheetByName(name) {
    var sheet = spreadsheet().getSheetByName(name);
    if (!sheet) {
      throw new Error('Нет листа «' + name + '». Откройте таблицу и запустите функцию setup из редактора скрипта.');
    }
    return sheet;
  }

  function coerce(column, raw) {
    if (column.type === 'number') {
      if (raw === '' || raw == null) return '';
      if (typeof raw === 'number') return raw;
      var parsed = InventoryLogic.parseNumber(raw);
      return parsed == null ? '' : parsed;
    }
    if (column.type === 'bool') {
      if (raw === '' || raw == null) return true;
      return Domain.isActiveFlag(raw);
    }
    if (raw instanceof Date) return raw.toISOString();
    if (raw == null) return '';
    return String(raw);
  }

  function cellValue(column, value) {
    if (column.type === 'number') {
      if (value === '' || value == null) return '';
      if (typeof value === 'number') return value;
      var parsed = InventoryLogic.parseNumber(value);
      return parsed == null ? '' : parsed;
    }
    if (column.type === 'bool') return Domain.isActiveFlag(value);
    var text = value == null ? '' : String(value);
    if (/^[=+\-@]/.test(text)) return "'" + text;
    return text;
  }

  function load() {
    var db = Domain.createDb();
    var names = specNames();
    for (var i = 0; i < names.length; i++) {
      var name = names[i];
      var spec = Domain.SCHEMA[name];
      var sheet = spreadsheet().getSheetByName(name);
      if (!sheet || sheet.getLastRow() < 2) continue;
      var values = sheet.getDataRange().getValues();
      var header = values[0].map(function (item) { return String(item || '').trim(); });
      var index = {};
      for (var h = 0; h < header.length; h++) if (header[h]) index[header[h]] = h;
      for (var c = 0; c < spec.columns.length; c++) {
        if (!Object.prototype.hasOwnProperty.call(index, spec.columns[c].header)) {
          throw new Error('На листе ' + name + ' нет столбца ' + spec.columns[c].header + '. Запустите setup: пустые столбцы добавятся, уже введённые строки сохранятся.');
        }
      }
      for (var r = 1; r < values.length; r++) {
        var source = values[r];
        var record = {};
        for (var col = 0; col < spec.columns.length; col++) {
          var column = spec.columns[col];
          record[column.field] = coerce(column, source[index[column.header]]);
        }
        if (spec.key === 'users') {
          if (!record.email) continue;
        } else if (spec.key === 'settings') {
          if (!record.key) continue;
        } else if (!record.id) continue;
        db[spec.key].push(record);
      }
    }
    return db;
  }

  function rowFrom(spec, record) {
    return spec.columns.map(function (column) {
      return cellValue(column, record[column.field]);
    });
  }

  function save(db) {
    var names = specNames();
    for (var i = 0; i < names.length; i++) {
      var name = names[i];
      var spec = Domain.SCHEMA[name];
      var sheet = sheetByName(name);
      var width = spec.columns.length;
      var records = db[spec.key] || [];
      var rows = records.map(function (record) { return rowFrom(spec, record); });
      var last = sheet.getLastRow();
      if (last > 1) sheet.getRange(2, 1, last - 1, width).clearContent();
      if (rows.length) sheet.getRange(2, 1, rows.length, width).setValues(rows);
    }
  }

  function append(sheetName, records) {
    if (!records || !records.length) return;
    var spec = Domain.SCHEMA[sheetName];
    var sheet = sheetByName(sheetName);
    var rows = records.map(function (record) { return rowFrom(spec, record); });
    var start = Math.max(sheet.getLastRow(), 1) + 1;
    sheet.getRange(start, 1, rows.length, spec.columns.length).setValues(rows);
  }

  return {
    spreadsheet: spreadsheet,
    ensureSheets: ensureSheets,
    load: load,
    save: save,
    append: append
  };
})();
