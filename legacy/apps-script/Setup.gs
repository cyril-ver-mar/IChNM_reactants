/**
 * Первый запуск из редактора Apps Script: листы, заголовки,
 * текущий аккаунт как администратор и учебные примеры.
 * Повторный запуск не затирает уже введённые реактивы.
 */

function setup() {
  Store.ensureSheets();
  var identity = identity_();
  var email = identity.email || identity.effective;
  var outcome = withLock_(function () {
    var db = Store.load();
    var admin = Domain.ensureAdmin(db, email, makeCtx_());
    if (!admin.ok) throw new Error(admin.error);
    if (!Domain.getSetting(db, 'add_reagents', '')) Domain.setSetting(db, 'add_reagents', 'admin');
    var catalog = Domain.importCsv(db, catalogCsv_(), makeCtx_(), { email: admin.email, role: 'admin' });
    Store.save(db);
    return { email: admin.email, catalog: catalog };
  });
  var catalog = outcome.catalog || {};
  var message = 'Готово. Администратор: ' + outcome.email +
    '. Реактивов добавлено: ' + (catalog.createdReagents || 0) +
    ', мест: ' + (catalog.createdContainers || 0) + '.';
  if (catalog.errors && catalog.errors.length) message += ' Ошибок импорта: ' + catalog.errors.length + '.';
  try {
    SpreadsheetApp.getActive().toast(message, 'Инвентарь реактивов', 8);
  } catch (err) {}
  return message;
}

function loadSampleData() {
  var identity = identity_();
  var email = identity.email || identity.effective;
  var outcome = withLock_(function () {
    var db = Store.load();
    var access = Domain.decideAccess(email, db.users);
    if (!access.ok || access.role !== 'admin') {
      throw new Error('Добавлять примеры может администратор из листа Users.');
    }
    var sample = Domain.loadSample(db, access.email, makeCtx_());
    Store.save(db);
    return sample;
  });
  var message = 'Добавлено новых примеров: ' + outcome.added + '.';
  try {
    SpreadsheetApp.getActive().toast(message, 'Инвентарь реактивов', 8);
  } catch (err) {}
  return message;
}

function loadCatalog() {
  var identity = identity_();
  var email = identity.email || identity.effective;
  var outcome = withLock_(function () {
    var db = Store.load();
    var access = Domain.decideAccess(email, db.users);
    if (!access.ok || access.role !== 'admin') {
      throw new Error('Каталог загружает администратор.');
    }
    var catalog = Domain.importCsv(db, catalogCsv_(), makeCtx_(), access);
    Store.save(db);
    return catalog;
  });
  return 'Реактивов: +' + (outcome.createdReagents || 0) + ', мест: +' + (outcome.createdContainers || 0) +
    (outcome.errors && outcome.errors.length ? ', ошибок: ' + outcome.errors.length : '');
}

function catalogCsv_() {
  return HtmlService.createHtmlOutputFromFile('Seed').getContent().replace(/^\uFEFF/, '');
}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Инвентарь реактивов')
    .addItem('Настроить таблицу', 'setup')
    .addItem('Загрузить каталог лаборатории', 'loadCatalog')
    .addItem('Добавить учебные примеры', 'loadSampleData')
    .addToUi();
}
