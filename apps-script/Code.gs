/**
 * Веб-приложение инвентаря.
 *
 * Кто открыл страницу, определяем через Session.getActiveUser().getEmail().
 * Надёжно адрес приходит только если развёртывание стоит
 * «выполнять от имени пользователя, открывшего приложение»: человек один раз
 * разрешает доступ, и Google отдаёт его настоящий аккаунт, в том числе gmail.com.
 *
 * Режим «выполнять от моего имени» оставлен как запасной для одного домена
 * Google Workspace: там getActiveUser() тоже возвращает коллег, а таблицу
 * не нужно им расшаривать. Для чужого домена и обычного Gmail в этом режиме
 * адрес пустой, поэтому такой посетитель увидит отказ — иначе список допуска
 * не к кому применить.
 */

var WRITE_ACTIONS = {
  searchText: true,
  searchStructure: true,
  take: true,
  saveReagent: true,
  saveContainer: true,
  archiveReagent: true,
  restoreReagent: true,
  removeContainer: true,
  saveUser: true,
  importCsv: true,
  setSetting: true
};

var FULL_SAVE_ACTIONS = {
  take: true,
  saveReagent: true,
  saveContainer: true,
  archiveReagent: true,
  restoreReagent: true,
  removeContainer: true,
  saveUser: true,
  importCsv: true,
  setSetting: true
};

function identity_() {
  var active = '';
  var effective = '';
  try { active = Session.getActiveUser().getEmail() || ''; } catch (err) { active = ''; }
  try { effective = Session.getEffectiveUser().getEmail() || ''; } catch (err2) { effective = ''; }
  return {
    email: String(active).trim().toLowerCase(),
    effective: String(effective).trim().toLowerCase()
  };
}

function makeCtx_() {
  return {
    now: function () { return new Date().toISOString(); },
    id: function () { return Utilities.getUuid(); }
  };
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    throw new Error('Кто-то сейчас записывает данные. Подождите несколько секунд и повторите.');
  }
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

function page_(file, title) {
  return HtmlService.createTemplateFromFile(file).evaluate()
    .setTitle(title || 'Инвентарь реактивов')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function deniedPage_(model) {
  var template = HtmlService.createTemplateFromFile('Denied');
  template.reason = model.reason || 'not_allowed';
  template.email = model.email || '';
  template.effective = model.effective || '';
  template.detail = model.detail || '';
  return template.evaluate()
    .setTitle('Нет доступа')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function doGet() {
  var identity = identity_();
  var db;
  try {
    db = Store.load();
  } catch (err) {
    return deniedPage_({
      reason: 'sheet',
      email: identity.email,
      effective: identity.effective,
      detail: err && err.message ? err.message : String(err)
    });
  }
  var access = Domain.decideAccess(identity.email, db.users);
  try {
    withLock_(function () {
      var fresh = Store.load();
      var again = Domain.decideAccess(identity.email, fresh.users);
      Domain.logAccess(fresh, {
        id: Utilities.getUuid(),
        ts: new Date().toISOString(),
        userEmail: identity.email || '(не определён)',
        event: again.ok ? 'visit' : 'denied',
        detail: again.ok ? again.role : (again.reason || '')
      });
      Store.append('AccessLog', [fresh.accessLog[fresh.accessLog.length - 1]]);
    });
  } catch (logErr) {
    // Страницу всё равно показываем: журнал не должен блокировать отказ или вход.
  }
  if (!access.ok) {
    return deniedPage_({
      reason: access.reason,
      email: identity.email,
      effective: identity.effective
    });
  }
  var template = HtmlService.createTemplateFromFile('Index');
  template.bootJson = JSON.stringify({
    email: access.email,
    role: access.role,
    name: access.name || '',
    canAdd: Domain.canEditCatalog(access, db),
    addReagents: Domain.getSetting(db, 'add_reagents', 'admin')
  }).replace(/</g, '\\u003c');
  return template.evaluate()
    .setTitle('Инвентарь реактивов')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function api(request) {
  try {
    return apiImpl_(request || {});
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
}

function apiImpl_(request) {
  var identity = identity_();
  var action = request.action || '';
  var run = function () {
    var db = Store.load();
    var access = Domain.decideAccess(identity.email, db.users);
    if (!access.ok) {
      Domain.logAccess(db, {
        id: Utilities.getUuid(),
        ts: new Date().toISOString(),
        userEmail: identity.email || '(не определён)',
        event: 'denied',
        detail: access.reason || ''
      });
      Store.append('AccessLog', [db.accessLog[db.accessLog.length - 1]]);
      return { ok: false, error: 'Нет доступа', reason: access.reason };
    }
    if (action === 'resolveName' || action === 'resolveSmiles') {
      return action === 'resolveName' ? resolveName_(request.name) : resolveSmiles_(request.smiles);
    }
    var searchBefore = db.searchLog.length;
    var result = Domain.handleAction(db, request, access, makeCtx_());
    if (FULL_SAVE_ACTIONS[action]) Store.save(db);
    else if (db.searchLog.length > searchBefore) {
      Store.append('SearchLog', db.searchLog.slice(searchBefore));
    }
    return result;
  };
  if (WRITE_ACTIONS[action]) return withLock_(run);
  return run();
}
