/**
 * Правила инвентаря поверх обычных объектов (без Google-сервисов):
 * доступ, поиск, списание, импорт и журналы.
 */
var Domain = (function () {
  var SCHEMA = {
    Reagents: {
      key: 'reagents',
      columns: [
        { header: 'id', field: 'id', type: 'string', note: 'Не меняйте. Служебный код записи.' },
        { header: 'name', field: 'name', type: 'string', note: 'Название реактива.' },
        { header: 'synonyms', field: 'synonyms', type: 'string', note: 'Синонимы через точку с запятой.' },
        { header: 'cas', field: 'cas', type: 'string', note: 'Номер CAS, например 64-17-5.' },
        { header: 'formula', field: 'formula', type: 'string', note: 'Брутто-формула. Пустое поле заполняется из SMILES.' },
        { header: 'smiles', field: 'smiles', type: 'string', note: 'Структура в виде SMILES.' },
        { header: 'density_g_ml', field: 'density', type: 'number', note: 'Плотность, г/мл. Нужна, чтобы пересчитать массу и объём.' },
        { header: 'notes', field: 'notes', type: 'string', note: 'Заметки.' },
        { header: 'category', field: 'category', type: 'string', note: 'Категория из исходного списка.' },
        { header: 'source_file', field: 'sourceFile', type: 'string', note: 'Файл, из которого взята строка.' },
        { header: 'catalog_no', field: 'catalogNo', type: 'string', note: 'Номер в исходном списке.' },
        { header: 'structure_source', field: 'structureSource', type: 'string', note: 'Откуда взята структура: pubchem, cir, opsin или вручную.' },
        { header: 'structure_confidence', field: 'structureConfidence', type: 'string', note: 'high, medium или low.' },
        { header: 'active', field: 'active', type: 'bool', note: 'FALSE — скрыт из поиска.' },
        { header: 'created_at', field: 'createdAt', type: 'string', note: 'Когда добавлен, UTC.' },
        { header: 'updated_at', field: 'updatedAt', type: 'string', note: 'Когда изменён, UTC.' },
        { header: 'created_by', field: 'createdBy', type: 'string', note: 'Кто добавил.' }
      ]
    },
    Containers: {
      key: 'containers',
      columns: [
        { header: 'id', field: 'id', type: 'string', note: 'Не меняйте. Служебный код тары.' },
        { header: 'reagent_id', field: 'reagentId', type: 'string', note: 'Код реактива с листа Reagents.' },
        { header: 'label', field: 'label', type: 'string', note: 'Этикетка или номер банки.' },
        { header: 'room', field: 'room', type: 'string', note: 'Комната.' },
        { header: 'cabinet', field: 'cabinet', type: 'string', note: 'Шкаф.' },
        { header: 'shelf', field: 'shelf', type: 'string', note: 'Полка.' },
        { header: 'position', field: 'position', type: 'string', note: 'Место на полке: №, ящик, коробка.' },
        { header: 'form', field: 'form', type: 'string', note: 'solid или liquid. Пусто, если не известно.' },
        { header: 'amount', field: 'amount', type: 'number', note: 'Сколько осталось.' },
        { header: 'unit', field: 'unit', type: 'string', note: 'g, mg, kg, mL или L.' },
        { header: 'initial_amount', field: 'initialAmount', type: 'number', note: 'Сколько было, когда тару поставили на учёт.' },
        { header: 'notes', field: 'notes', type: 'string', note: 'Заметки по этой банке.' },
        { header: 'status', field: 'status', type: 'string', note: 'active, empty, unknown или removed.' },
        { header: 'created_at', field: 'createdAt', type: 'string', note: 'Когда добавлена тара, UTC.' },
        { header: 'updated_at', field: 'updatedAt', type: 'string', note: 'Когда изменена тара, UTC.' }
      ]
    },
    Movements: {
      key: 'movements',
      columns: [
        { header: 'id', field: 'id', type: 'string', note: 'Код записи журнала.' },
        { header: 'ts', field: 'ts', type: 'string', note: 'Время, UTC.' },
        { header: 'user_email', field: 'userEmail', type: 'string', note: 'Кто сделал операцию.' },
        { header: 'reagent_id', field: 'reagentId', type: 'string', note: 'Код реактива.' },
        { header: 'container_id', field: 'containerId', type: 'string', note: 'Код тары.' },
        { header: 'action', field: 'action', type: 'string', note: 'take_partial, take_all, adjust, create или import.' },
        { header: 'amount', field: 'amount', type: 'number', note: 'Сколько взяли или записали.' },
        { header: 'unit', field: 'unit', type: 'string', note: 'Единица этой операции.' },
        { header: 'remaining_after', field: 'remainingAfter', type: 'number', note: 'Сколько осталось в таре после операции.' },
        { header: 'remaining_unit', field: 'remainingUnit', type: 'string', note: 'Единица остатка.' },
        { header: 'note', field: 'note', type: 'string', note: 'Комментарий.' }
      ]
    },
    AccessLog: {
      key: 'accessLog',
      columns: [
        { header: 'id', field: 'id', type: 'string', note: 'Код записи.' },
        { header: 'ts', field: 'ts', type: 'string', note: 'Время, UTC.' },
        { header: 'user_email', field: 'userEmail', type: 'string', note: 'Аккаунт. Пусто, если Google его не сообщил.' },
        { header: 'event', field: 'event', type: 'string', note: 'visit или denied.' },
        { header: 'detail', field: 'detail', type: 'string', note: 'Причина или пояснение.' }
      ]
    },
    SearchLog: {
      key: 'searchLog',
      columns: [
        { header: 'id', field: 'id', type: 'string', note: 'Код записи.' },
        { header: 'ts', field: 'ts', type: 'string', note: 'Время, UTC.' },
        { header: 'user_email', field: 'userEmail', type: 'string', note: 'Кто искал.' },
        { header: 'query_type', field: 'queryType', type: 'string', note: 'text или structure.' },
        { header: 'query_text', field: 'queryText', type: 'string', note: 'Текст запроса.' },
        { header: 'smiles', field: 'smiles', type: 'string', note: 'SMILES структуры, если искали по рисунку.' },
        { header: 'mode', field: 'mode', type: 'string', note: 'exact или substructure.' },
        { header: 'result_count', field: 'resultCount', type: 'number', note: 'Сколько веществ нашлось.' }
      ]
    },
    Users: {
      key: 'users',
      columns: [
        { header: 'email', field: 'email', type: 'string', note: 'Аккаунт Google, строчными буквами.' },
        { header: 'role', field: 'role', type: 'string', note: 'admin или user.' },
        { header: 'name', field: 'name', type: 'string', note: 'Как показывать человека в журнале.' },
        { header: 'active', field: 'active', type: 'bool', note: 'FALSE — доступ закрыт.' },
        { header: 'added_at', field: 'addedAt', type: 'string', note: 'Когда добавлен, UTC.' },
        { header: 'added_by', field: 'addedBy', type: 'string', note: 'Кто добавил.' }
      ]
    },
    Settings: {
      key: 'settings',
      columns: [
        { header: 'key', field: 'key', type: 'string', note: 'add_reagents: admin или all.' },
        { header: 'value', field: 'value', type: 'string', note: 'Значение настройки.' }
      ]
    }
  };

  var IMPORT_FIELDS = {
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

  var TEMPLATE_HEADERS = [
    'name', 'synonyms', 'cas', 'formula', 'smiles', 'density_g_ml', 'reagent_notes',
    'container_label', 'room', 'cabinet', 'shelf', 'form', 'amount', 'unit',
    'initial_amount', 'container_notes', 'category', 'catalog_no', 'source_file',
    'position', 'structure_source', 'structure_confidence'
  ];

  function createDb() {
    return {
      reagents: [],
      containers: [],
      movements: [],
      users: [],
      accessLog: [],
      searchLog: [],
      settings: []
    };
  }

  function fold(value) {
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
    var s = String(value == null ? '' : value).trim();
    if (s.length > max) return s.slice(0, max);
    return s;
  }

  function isActiveFlag(value) {
    if (value === false || value === 0) return false;
    var s = fold(value);
    return !(s === 'false' || s === 'нет' || s === '0' || s === 'no' || s === 'inactive');
  }

  function normalizeEmail(email) {
    return fold(email).replace(/\s/g, '');
  }

  function normalizeCas(cas) {
    return String(cas == null ? '' : cas).replace(/\s/g, '').trim();
  }

  function findUser(db, email) {
    var wanted = normalizeEmail(email);
    if (!wanted) return null;
    for (var i = 0; i < db.users.length; i++) {
      if (normalizeEmail(db.users[i].email) === wanted) return db.users[i];
    }
    return null;
  }

  function decideAccess(email, users) {
    var normalized = normalizeEmail(email);
    if (!normalized || normalized.indexOf('@') < 0) {
      return { ok: false, reason: 'no_email', email: normalized };
    }
    var user = null;
    for (var i = 0; i < (users || []).length; i++) {
      if (normalizeEmail(users[i].email) === normalized) {
        user = users[i];
        break;
      }
    }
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
    return db.users.filter(function (user) {
      return user.role === 'admin' && isActiveFlag(user.active);
    });
  }

  function logAccess(db, entry) {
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
    return db.containers.filter(function (item) { return item.reagentId === reagentId; });
  }

  function locationText(container) {
    return [container.room, container.cabinet, container.shelf, container.position].filter(Boolean).join(' · ');
  }

  function parseLocationList(text) {
    var parts = String(text || '').split(';');
    var places = [];
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i].replace(/\s+/g, ' ').trim();
      if (!part) continue;
      var shelf = '';
      var position = '';
      var match = part.match(/^(полка\s*\d+)\s*(?:,\s*(.+))?$/i);
      if (match) {
        shelf = match[1].replace(/^полка/i, 'Полка').replace(/\s+/g, ' ');
        position = match[2] ? match[2].trim() : '';
      } else {
        position = part;
      }
      places.push({
        shelf: shelf,
        position: position,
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
        : InventoryLogic.formatAmount(container.amount, container.unit),
      initialAmount: container.initialAmount,
      initialLabel: container.initialAmount == null || container.initialAmount === ''
        ? ''
        : InventoryLogic.formatAmount(container.initialAmount, container.unit),
      notes: container.notes || '',
      status: container.status || 'active',
      statusLabel: container.status === 'removed'
        ? 'списан'
        : (container.status === 'empty' ? 'пусто' : (container.status === 'unknown' ? 'количество не указано' : 'в наличии'))
    };
  }

  function presentReagent(db, reagent, options) {
    var all = containersOf(db, reagent.id);
    var visible = all.filter(function (item) { return item.status !== 'removed'; });
    var totals = InventoryLogic.sumContainers(visible);
    var unknownCount = 0;
    for (var u = 0; u < visible.length; u++) if (visible[u].status === 'unknown') unknownCount++;
    var totalsText = totals.text;
    if (unknownCount && (!totals.parts || !totals.parts.length)) totalsText = 'количество не указано';
    else if (unknownCount) totalsText += ' + без указанного количества';
    var view = {
      id: reagent.id,
      name: reagent.name,
      synonyms: reagent.synonyms || '',
      cas: reagent.cas || '',
      formula: reagent.formula || '',
      formulaPretty: reagent.formula ? InventoryLogic.prettyFormula(reagent.formula) : '',
      smiles: reagent.smiles || '',
      density: reagent.density == null ? '' : reagent.density,
      notes: reagent.notes || '',
      category: reagent.category || '',
      sourceFile: reagent.sourceFile || '',
      catalogNo: reagent.catalogNo || '',
      structureSource: reagent.structureSource || '',
      structureConfidence: reagent.structureConfidence || '',
      hasStructure: !!String(reagent.smiles || '').trim(),
      active: isActiveFlag(reagent.active),
      totalsText: totalsText,
      containerCount: visible.length,
      containers: visible.map(presentContainer)
    };
    if (options && options.detail) {
      view.removedContainers = all.filter(function (item) { return item.status === 'removed'; }).map(presentContainer);
      view.movements = db.movements.filter(function (item) { return item.reagentId === reagent.id; })
        .slice()
        .sort(function (a, b) { return String(b.ts).localeCompare(String(a.ts)); })
        .map(function (item) {
          var container = null;
          for (var i = 0; i < all.length; i++) if (all[i].id === item.containerId) container = all[i];
          return {
            id: item.id,
            ts: item.ts,
            userEmail: item.userEmail,
            containerId: item.containerId,
            containerLabel: container ? (container.label || container.id) : item.containerId,
            action: item.action,
            actionLabel: actionLabel(item.action),
            amountLabel: item.amount === '' || item.amount == null ? '' : InventoryLogic.formatAmount(item.amount, item.unit),
            remainingLabel: item.remainingAfter === '' || item.remainingAfter == null
              ? ''
              : InventoryLogic.formatAmount(item.remainingAfter, item.remainingUnit || item.unit),
            note: item.note || ''
          };
        });
    }
    return view;
  }

  function actionLabel(action) {
    var labels = {
      take_partial: 'взято частично',
      take_all: 'забран контейнер',
      adjust: 'корректировка',
      create: 'поставлено на учёт',
      import: 'импорт'
    };
    return labels[action] || action;
  }

  function sortByName(list) {
    return list.slice().sort(function (a, b) {
      return String(a.name || '').localeCompare(String(b.name || ''), 'ru');
    });
  }

  function reagentHaystack(db, reagent) {
    var parts = [reagent.name, reagent.synonyms, reagent.cas, reagent.formula, reagent.smiles, reagent.notes];
    var containers = containersOf(db, reagent.id);
    for (var i = 0; i < containers.length; i++) {
      if (containers[i].status === 'removed') continue;
      parts.push(containers[i].label, containers[i].room, containers[i].cabinet, containers[i].shelf, containers[i].notes);
    }
    return fold(parts.join(' '));
  }

  function matchesText(db, reagent, query) {
    var folded = fold(query);
    if (!folded) return true;
    var tokens = folded.split(' ').filter(Boolean);
    var hay = reagentHaystack(db, reagent);
    for (var i = 0; i < tokens.length; i++) {
      if (hay.indexOf(tokens[i]) < 0) return false;
    }
    return true;
  }

  function matchesFormula(reagent, query) {
    var parsed = InventoryLogic.parseFormula(query);
    if (!parsed.ok) return false;
    if (reagent.formula && InventoryLogic.formulasEqual(reagent.formula, query)) return true;
    if (reagent.smiles) {
      var fromSmiles = InventoryLogic.formulaFromSmiles(reagent.smiles);
      if (fromSmiles.ok && InventoryLogic.formulasEqual(fromSmiles.formula, query)) return true;
    }
    return false;
  }

  function activeReagents(db, includeHidden) {
    return db.reagents.filter(function (reagent) {
      return includeHidden || isActiveFlag(reagent.active);
    });
  }

  function searchText(db, query, ctx, actor, options) {
    var includeHidden = options && options.includeHidden;
    var pool = activeReagents(db, includeHidden);
    if (options && options.missingStructure) {
      pool = pool.filter(function (reagent) { return !String(reagent.smiles || '').trim(); });
    }
    var q = String(query || '').trim();
    var found = pool.filter(function (reagent) {
      return matchesText(db, reagent, q) || (q && matchesFormula(reagent, q));
    });
    found = sortByName(found);
    var total = found.length;
    var limit = 300;
    var truncated = found.length > limit;
    if (truncated) found = found.slice(0, limit);
    if ((q || (options && options.missingStructure)) && actor) {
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
      total: total,
      truncated: truncated,
      reagents: found.map(function (reagent) { return presentReagent(db, reagent); })
    };
  }

  function searchStructure(db, body, ctx, actor) {
    body = body || {};
    var smiles = String(body.smiles || '').trim();
    if (!smiles) return { ok: false, error: 'Нарисуйте структуру или вставьте SMILES' };
    var mode = body.mode === 'exact' ? 'exact' : 'substructure';
    var q = String(body.text || '').trim();
    var pool = activeReagents(db, false).filter(function (reagent) {
      if (!String(reagent.smiles || '').trim()) return false;
      if (!q) return true;
      return matchesText(db, reagent, q) || matchesFormula(reagent, q);
    });
    if (pool.length > 2500) {
      return { ok: false, error: 'Слишком много веществ для поиска по структуре. Уточните название, CAS или формулу.' };
    }
    var matched = InventoryLogic.matchAll(smiles, mode, pool);
    if (!matched.ok) {
      if (actor) {
        logSearch(db, {
          id: nid(ctx, 's'),
          ts: stamp(ctx),
          userEmail: actor.email,
          queryType: 'structure',
          queryText: q,
          smiles: smiles,
          mode: mode,
          resultCount: 0
        });
      }
      return { ok: false, error: 'Структура: ' + matched.error };
    }
    var hits = sortByName(matched.hits);
    if (actor) {
      logSearch(db, {
        id: nid(ctx, 's'),
        ts: stamp(ctx),
        userEmail: actor.email,
        queryType: 'structure',
        queryText: q,
        smiles: smiles,
        mode: mode,
        resultCount: hits.length
      });
    }
    return {
      ok: true,
      mode: mode,
      queryFormula: matched.formula,
      queryFormulaPretty: InventoryLogic.prettyFormula(matched.formula),
      total: hits.length,
      reagents: hits.map(function (reagent) { return presentReagent(db, reagent); })
    };
  }

  function findReagent(db, id) {
    for (var i = 0; i < db.reagents.length; i++) {
      if (db.reagents[i].id === id) return db.reagents[i];
    }
    return null;
  }

  function findContainer(db, id) {
    for (var i = 0; i < db.containers.length; i++) {
      if (db.containers[i].id === id) return db.containers[i];
    }
    return null;
  }

  function reagentDetail(db, id) {
    var reagent = findReagent(db, id);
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

  function take(db, body, ctx, actor) {
    body = body || {};
    var reagent = findReagent(db, body.reagentId);
    if (!reagent || !isActiveFlag(reagent.active)) return { ok: false, error: 'Реактив не найден' };
    var items = body.items || [];
    if (!items.length) return { ok: false, error: 'Выберите хотя бы один контейнер' };
    if (items.length > 20) return { ok: false, error: 'За один раз можно списать не больше 20 контейнеров' };
    var seen = {};
    var plan = [];
    for (var i = 0; i < items.length; i++) {
      var item = items[i] || {};
      var containerId = item.containerId;
      if (!containerId || seen[containerId]) return { ok: false, error: 'Контейнер указан дважды или не выбран' };
      seen[containerId] = true;
      var container = findContainer(db, containerId);
      if (!container || container.reagentId !== reagent.id) return { ok: false, error: 'Контейнер не относится к этому реактиву' };
      if (container.status === 'unknown' || container.amount === '' || container.amount == null) {
        return { ok: false, error: 'Количество в контейнере «' + (container.label || container.shelf || '') + '» ещё не записано. Сначала укажите его.' };
      }
      var result = InventoryLogic.applyTake({
        amount: container.amount,
        unit: container.unit,
        density: reagent.density,
        status: container.status
      }, {
        mode: item.mode,
        amount: item.amount,
        unit: item.unit
      });
      if (!result.ok) return result;
      plan.push({ container: container, result: result });
    }
    for (var p = 0; p < plan.length; p++) {
      var step = plan[p];
      step.container.amount = step.result.remaining;
      step.container.unit = step.result.unit;
      step.container.status = step.result.status;
      step.container.updatedAt = stamp(ctx);
      addMovement(db, ctx, {
        userEmail: actor.email,
        reagentId: reagent.id,
        containerId: step.container.id,
        action: step.result.status === 'removed' && (items[p].mode === 'all') ? 'take_all' : 'take_partial',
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
    var s = fold(value);
    if (['liquid', 'жидкость', 'ж', 'l', 'раствор'].indexOf(s) >= 0) return 'liquid';
    if (['solid', 'твердое', 'порошок', 'т', 's', 'кристаллы'].indexOf(s) >= 0) return 'solid';
    var normalized = InventoryLogic.normalizeUnit(unit);
    if (normalized === 'mL' || normalized === 'L' || normalized === 'uL') return 'liquid';
    return 'solid';
  }

  function cleanDensity(value) {
    if (value == null || String(value).trim() === '') return '';
    var n = InventoryLogic.parseNumber(value);
    if (n == null || n <= 0) return { error: 'Плотность должна быть числом больше нуля (г/мл)' };
    if (n > 25) return { error: 'Плотность выглядит неправдоподобно. Укажите её в г/мл' };
    return n;
  }

  function resolveFormula(formula, smiles) {
    var formulaText = clip(formula, 200);
    var smilesText = clip(smiles, 4000);
    var fromSmiles = '';
    if (smilesText) {
      var prepared = InventoryLogic.prepareMolecule(smilesText);
      if (prepared.ok) fromSmiles = prepared.formula;
      else if (!formulaText) return { error: 'SMILES: ' + prepared.error };
    }
    if (formulaText) {
      var normalized = InventoryLogic.normalizeFormula(formulaText);
      if (normalized.ok) formulaText = normalized.formula;
      else if (fromSmiles) formulaText = fromSmiles;
      else return { error: 'Формула: ' + normalized.error };
    } else {
      formulaText = fromSmiles;
    }
    return { formula: formulaText, smiles: smilesText };
  }

  function applyContainerFields(container, body, reagent) {
    var unknown = body.unknownAmount || (String(body.amount == null ? '' : body.amount).trim() === '' && String(body.unit == null ? '' : body.unit).trim() === '');
    container.label = clip(body.label, 80);
    container.room = clip(body.room, 80);
    container.cabinet = clip(body.cabinet, 80);
    container.shelf = clip(body.shelf, 80);
    container.position = clip(body.position, 80);
    container.notes = clip(body.notes == null ? body.containerNotes : body.notes, 500);
    container.reagentId = reagent.id;
    if (unknown) {
      container.amount = '';
      container.unit = '';
      container.initialAmount = '';
      container.form = body.form ? normalizeForm(body.form, '') : '';
      if (container.status !== 'removed') container.status = 'unknown';
      return { ok: true };
    }
    var unit = InventoryLogic.normalizeUnit(body.unit);
    if (!unit) return { error: 'Единица должна быть мг, г, кг, мл или л' };
    var amount = InventoryLogic.parseNumber(body.amount);
    if (amount == null || amount < 0) return { error: 'Укажите остаток — число ноль или больше' };
    var initialRaw = body.initialAmount;
    var initial;
    if (initialRaw == null || String(initialRaw).trim() === '') {
      initial = container.initialAmount == null || container.initialAmount === '' ? amount : container.initialAmount;
    } else {
      initial = InventoryLogic.parseNumber(initialRaw);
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

  function saveReagent(db, body, ctx, actor) {
    body = body || {};
    var name = clip(body.name, 200);
    if (!name) return { ok: false, error: 'Нужно название реактива' };
    var chem = resolveFormula(body.formula, body.smiles);
    if (chem.error) return { ok: false, error: chem.error };
    var density = cleanDensity(body.density);
    if (density && density.error) return { ok: false, error: density.error };
    var ts = stamp(ctx);
    var cas = normalizeCas(body.cas);
    var reagent = body.id ? findReagent(db, body.id) : null;
    var created = false;
    if (body.id && !reagent) return { ok: false, error: 'Реактив не найден' };
    if (!reagent) {
      reagent = {
        id: nid(ctx, 'r'),
        createdAt: ts,
        createdBy: actor.email,
        active: true
      };
      db.reagents.push(reagent);
      created = true;
    }
    reagent.name = name;
    reagent.synonyms = clip(body.synonyms, 500);
    reagent.cas = cas;
    reagent.formula = chem.formula;
    reagent.smiles = chem.smiles;
    reagent.density = density === '' ? '' : density;
    reagent.notes = clip(body.notes, 2000);
    if (body.category != null) reagent.category = clip(body.category, 120);
    if (body.sourceFile != null) reagent.sourceFile = clip(body.sourceFile, 120);
    if (body.catalogNo != null && String(body.catalogNo).trim() !== '') reagent.catalogNo = clip(body.catalogNo, 20);
    if (body.structureSource != null) reagent.structureSource = clip(body.structureSource, 40);
    if (body.structureConfidence != null) reagent.structureConfidence = clip(body.structureConfidence, 20);
    if (body.smiles && !reagent.structureSource) reagent.structureSource = 'manual';
    if (body.active != null) reagent.active = isActiveFlag(body.active);
    reagent.updatedAt = ts;
    var containers = body.containers || [];
    for (var i = 0; i < containers.length; i++) {
      var saved = saveContainer(db, Object.assign({}, containers[i], { reagentId: reagent.id }), ctx, actor, { silentReagent: true });
      if (!saved.ok) return saved;
    }
    return { ok: true, created: created, reagent: presentReagent(db, reagent, { detail: true }) };
  }

  function saveContainer(db, body, ctx, actor, options) {
    body = body || {};
    var reagent = findReagent(db, body.reagentId);
    if (!reagent) return { ok: false, error: 'Сначала сохраните реактив' };
    var ts = stamp(ctx);
    var container = body.id ? findContainer(db, body.id) : null;
    if (body.id && !container) return { ok: false, error: 'Контейнер не найден' };
    var previous = null;
    if (!container) {
      container = {
        id: nid(ctx, 'c'),
        status: 'active',
        createdAt: ts
      };
      db.containers.push(container);
    } else {
      previous = { amount: container.amount, unit: container.unit, status: container.status };
      if (container.reagentId !== reagent.id) return { ok: false, error: 'Контейнер принадлежит другому реактиву' };
    }
    var applied = applyContainerFields(container, body, reagent);
    if (applied.error) return { ok: false, error: applied.error };
    container.updatedAt = ts;
    reagent.updatedAt = ts;
    var changed = !previous || previous.amount !== container.amount || previous.unit !== container.unit || previous.status !== container.status;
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

  function archiveReagent(db, id, ctx) {
    var reagent = findReagent(db, id);
    if (!reagent) return { ok: false, error: 'Реактив не найден' };
    reagent.active = false;
    reagent.updatedAt = stamp(ctx);
    return { ok: true };
  }

  function restoreReagent(db, id, ctx) {
    var reagent = findReagent(db, id);
    if (!reagent) return { ok: false, error: 'Реактив не найден' };
    reagent.active = true;
    reagent.updatedAt = stamp(ctx);
    return { ok: true, reagent: presentReagent(db, reagent, { detail: true }) };
  }

  function removeContainer(db, id, ctx, actor) {
    var container = findContainer(db, id);
    if (!container) return { ok: false, error: 'Контейнер не найден' };
    var reagent = findReagent(db, container.reagentId);
    if (container.status === 'removed') return { ok: true, reagent: reagent ? presentReagent(db, reagent, { detail: true }) : null };
    var hadMovements = db.movements.some(function (item) { return item.containerId === id; });
    if (!hadMovements) {
      db.containers = db.containers.filter(function (item) { return item.id !== id; });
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

  function saveUser(db, body, ctx, actor) {
    body = body || {};
    var email = normalizeEmail(body.email);
    var pieces = email.split('@');
    if (pieces.length !== 2 || !pieces[0] || pieces[1].indexOf('.') < 1) {
      return { ok: false, error: 'Нужен адрес почты Google, например name@gmail.com' };
    }
    var role = body.role === 'admin' ? 'admin' : 'user';
    var active = body.active == null ? true : isActiveFlag(body.active);
    var existing = findUser(db, email);
    var admins = activeAdmins(db);
    var isSelf = actor && normalizeEmail(actor.email) === email;
    if (existing && existing.role === 'admin' && isActiveFlag(existing.active) && (role !== 'admin' || !active)) {
      if (admins.length <= 1) return { ok: false, error: 'Должен остаться хотя бы один администратор' };
      if (isSelf) return { ok: false, error: 'Нельзя снять с себя права администратора' };
    }
    if (!existing) {
      existing = { email: email, addedAt: stamp(ctx), addedBy: actor ? actor.email : '' };
      db.users.push(existing);
    }
    existing.email = email;
    existing.role = role;
    existing.name = clip(body.name, 120);
    existing.active = active;
    return { ok: true, users: publicUsers(db) };
  }

  function publicUsers(db) {
    return db.users.slice().sort(function (a, b) {
      return String(a.email).localeCompare(String(b.email));
    }).map(function (user) {
      return {
        email: user.email,
        role: user.role === 'admin' ? 'admin' : 'user',
        name: user.name || '',
        active: isActiveFlag(user.active),
        addedAt: user.addedAt || '',
        addedBy: user.addedBy || ''
      };
    });
  }

  function recent(list, limit) {
    return list.slice().sort(function (a, b) {
      return String(b.ts).localeCompare(String(a.ts));
    }).slice(0, limit || 200);
  }

  function ensureAdmin(db, email, ctx) {
    var normalized = normalizeEmail(email);
    if (!normalized) return { ok: false, error: 'Не удалось определить аккаунт того, кто запускает настройку' };
    var existing = findUser(db, normalized);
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

  function parseCsv(text) {
    var src = String(text || '').replace(/^\uFEFF/, '');
    if (!src.trim()) return { ok: false, error: 'Файл пуст' };
    var delimiter = detectDelimiter(src);
    var rows = [];
    var row = [];
    var cell = '';
    var quoted = false;
    for (var i = 0; i < src.length; i++) {
      var ch = src[i];
      if (quoted) {
        if (ch === '"') {
          if (src[i + 1] === '"') {
            cell += '"';
            i++;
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
    rows = rows.filter(function (item) {
      return item.some(function (value) { return String(value).trim() !== ''; });
    });
    if (rows.length < 2) return { ok: false, error: 'В файле нет строк с данными. Первая строка — заголовки.' };
    var headers = rows[0].map(headerAliasKey);
    var records = [];
    for (var r = 1; r < rows.length; r++) {
      var record = {};
      for (var c = 0; c < headers.length; c++) {
        if (!headers[c]) continue;
        record[headers[c]] = rows[r][c] == null ? '' : String(rows[r][c]).trim();
      }
      records.push(record);
    }
    return { ok: true, records: records };
  }

  function detectDelimiter(text) {
    var line = String(text).split(/\r?\n/)[0] || '';
    var counts = { ';': 0, ',': 0, '\t': 0 };
    var quoted = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (ch === '"') quoted = !quoted;
      else if (!quoted && counts.hasOwnProperty(ch)) counts[ch]++;
    }
    if (counts['\t'] >= counts[','] && counts['\t'] >= counts[';'] && counts['\t'] > 0) return '\t';
    if (counts[';'] > counts[',']) return ';';
    return ',';
  }

  function valueByAlias(record, field) {
    var aliases = IMPORT_FIELDS[field];
    for (var i = 0; i < aliases.length; i++) {
      var key = headerAliasKey(aliases[i]);
      if (record.hasOwnProperty(key) && record[key] !== '') return record[key];
    }
    for (var j = 0; j < aliases.length; j++) {
      var emptyKey = headerAliasKey(aliases[j]);
      if (record.hasOwnProperty(emptyKey)) return record[emptyKey];
    }
    return '';
  }

  function findReagentForImport(db, cas, name, catalogNo) {
    if (catalogNo != null && String(catalogNo).trim() !== '') {
      var wanted = String(catalogNo).trim();
      for (var i = 0; i < db.reagents.length; i++) {
        if (String(db.reagents[i].catalogNo || '') === wanted) return db.reagents[i];
      }
    }
    var folded = fold(name);
    for (var j = 0; j < db.reagents.length; j++) {
      if (fold(db.reagents[j].name) === folded) return db.reagents[j];
    }
    if (cas) {
      var normalizedCas = normalizeCas(cas);
      for (var k = 0; k < db.reagents.length; k++) {
        if (normalizeCas(db.reagents[k].cas) === normalizedCas && fold(db.reagents[k].name) === folded) return db.reagents[k];
      }
    }
    return null;
  }

  function importRecords(db, records, ctx, actor) {
    var createdReagents = 0;
    var createdContainers = 0;
    var updatedContainers = 0;
    var errors = [];
    for (var i = 0; i < records.length; i++) {
      var record = records[i];
      var name = valueByAlias(record, 'name');
      if (!name) {
        errors.push({ row: i + 2, error: 'Нет названия' });
        continue;
      }
      var cas = valueByAlias(record, 'cas');
      var catalogNo = valueByAlias(record, 'catalogNo');
      var reagent = findReagentForImport(db, cas, name, catalogNo);
      var payload = {
        id: reagent ? reagent.id : '',
        name: name,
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
      var before = db.reagents.length;
      var saved = saveReagent(db, payload, ctx, actor);
      if (!saved.ok) {
        errors.push({ row: i + 2, error: saved.error });
        continue;
      }
      if (db.reagents.length > before) createdReagents++;
      reagent = findReagent(db, saved.reagent.id);
      var location = valueByAlias(record, 'location');
      var places = location ? parseLocationList(location) : [];
      if (!places.length) {
        var labelOnly = valueByAlias(record, 'label');
        var amountRaw = valueByAlias(record, 'amount');
        var room = valueByAlias(record, 'room');
        var shelf = valueByAlias(record, 'shelf');
        if (labelOnly || amountRaw || room || shelf) {
          places = [{
            label: labelOnly,
            room: room,
            cabinet: valueByAlias(record, 'cabinet'),
            shelf: shelf,
            position: valueByAlias(record, 'position'),
            amount: amountRaw,
            unit: valueByAlias(record, 'unit'),
            form: valueByAlias(record, 'form'),
            initialAmount: valueByAlias(record, 'initialAmount'),
            notes: valueByAlias(record, 'containerNotes')
          }];
        }
      }
      for (var p = 0; p < places.length; p++) {
        var place = places[p];
        var label = place.label || ('тара-' + (containersOf(db, reagent.id).length + 1));
        var existing = null;
        var containers = containersOf(db, reagent.id);
        for (var c = 0; c < containers.length; c++) {
          if (fold(containers[c].label) === fold(label) && containers[c].status !== 'removed') existing = containers[c];
        }
        var amountRawPlace = place.amount != null ? place.amount : valueByAlias(record, 'amount');
        var unitRaw = place.unit != null && place.unit !== '' ? place.unit : valueByAlias(record, 'unit');
        var unknown = String(amountRawPlace == null ? '' : amountRawPlace).trim() === '';
        if (unknown && existing && existing.status !== 'unknown' && existing.amount !== '' && existing.amount != null) {
          unknown = false;
          amountRawPlace = existing.amount;
          unitRaw = existing.unit;
        }
        var containerPayload = {
          id: existing ? existing.id : '',
          reagentId: reagent.id,
          label: label,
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
        };
        var containerSaved = saveContainer(db, containerPayload, ctx, actor, { silentReagent: true });
        if (!containerSaved.ok) {
          errors.push({ row: i + 2, error: containerSaved.error });
          break;
        }
        if (existing) updatedContainers++;
        else createdContainers++;
        var last = db.movements[db.movements.length - 1];
        if (last && last.containerId === containerSaved.container.id && !existing) last.action = 'import';
      }
    }
    return {
      ok: errors.length === 0,
      createdReagents: createdReagents,
      createdContainers: createdContainers,
      updatedContainers: updatedContainers,
      errors: errors,
      error: errors.length ? ('Импорт остановился не полностью. Ошибок: ' + errors.length) : ''
    };
  }

  function importCsv(db, text, ctx, actor) {
    var parsed = parseCsv(text);
    if (!parsed.ok) return parsed;
    if (parsed.records.length > 5000) return { ok: false, error: 'В файле больше 5000 строк. Разбейте его на части.' };
    var result = importRecords(db, parsed.records, ctx, actor);
    result.ok = result.errors.length === 0;
    return result;
  }

  function csvEscape(value) {
    var s = value == null ? '' : String(value);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (/[";\n\r,]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function exportCsv(db) {
    var lines = [TEMPLATE_HEADERS.join(',')];
    var reagents = sortByName(db.reagents);
    for (var i = 0; i < reagents.length; i++) {
      var reagent = reagents[i];
      var containers = containersOf(db, reagent.id);
      if (!containers.length) containers = [null];
      for (var c = 0; c < containers.length; c++) {
        var container = containers[c];
        var row = [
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

  function templateCsv() {
    var example = [
      'Этанол',
      'этиловый спирт; спирт',
      '64-17-5',
      'C2H6O',
      'CCO',
      '0.789',
      'Легковоспламеняется',
      'Э-12',
      '204',
      'А',
      '2',
      'liquid',
      '750',
      'mL',
      '1000',
      'стеклянная банка'
    ];
    return {
      ok: true,
      filename: 'shablon-importa.csv',
      csv: '\uFEFF' + TEMPLATE_HEADERS.join(',') + '\n' + example.map(csvEscape).join(',') + '\n'
    };
  }

  function loadSample(db, email, ctx) {
    var samples = sampleCatalog();
    var added = 0;
    for (var i = 0; i < samples.length; i++) {
      var sample = samples[i];
      if (findReagentForImport(db, sample.cas, sample.name)) continue;
      var saved = saveReagent(db, {
        name: sample.name,
        synonyms: sample.synonyms,
        cas: sample.cas,
        smiles: sample.smiles,
        formula: '',
        density: sample.density,
        notes: sample.notes,
        containers: sample.containers
      }, ctx, { email: email || 'setup' });
      if (saved.ok) added++;
    }
    return { ok: true, added: added };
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

  function listReagents(db, includeHidden, missingStructure) {
    var list = activeReagents(db, !!includeHidden);
    if (missingStructure) {
      list = list.filter(function (reagent) { return !String(reagent.smiles || '').trim(); });
    }
    list = sortByName(list);
    return {
      ok: true,
      reagents: list.map(function (reagent) { return presentReagent(db, reagent); })
    };
  }

  function getSetting(db, key, fallback) {
    var rows = db.settings || [];
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].key === key) return rows[i].value;
    }
    return fallback;
  }

  function setSetting(db, key, value) {
    db.settings = db.settings || [];
    var cleanKey = clip(key, 80);
    var cleanValue = clip(value, 80);
    for (var i = 0; i < db.settings.length; i++) {
      if (db.settings[i].key === cleanKey) {
        db.settings[i].value = cleanValue;
        return { ok: true, key: cleanKey, value: cleanValue };
      }
    }
    db.settings.push({ key: cleanKey, value: cleanValue });
    return { ok: true, key: cleanKey, value: cleanValue };
  }

  function canEditCatalog(access, db) {
    if (!access || !access.ok) return false;
    if (access.role === 'admin') return true;
    var mode = fold(getSetting(db, 'add_reagents', 'admin'));
    return mode === 'all' || mode === 'user' || mode === 'все';
  }

  function handleAction(db, request, access, ctx) {
    request = request || {};
    var action = request.action;
    var adminActions = {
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
      adminReagents: true,
      setSetting: true,
      settings: true
    };
    if (adminActions[action]) {
      var denied = requireAdmin(access);
      if (denied) return denied;
    }
    if ((action === 'saveReagent' || action === 'saveContainer') && !canEditCatalog(access, db)) {
      return { ok: false, error: 'Добавлять и править вещества сейчас может только администратор.' };
    }
    if (action === 'searchText') {
      return searchText(db, request.query, ctx, access, { missingStructure: !!request.missingStructure });
    }
    if (action === 'searchStructure') return searchStructure(db, request, ctx, access);
    if (action === 'reagent') return reagentDetail(db, request.id);
    if (action === 'take') return take(db, request, ctx, access);
    if (action === 'saveReagent') return saveReagent(db, request.reagent || {}, ctx, access);
    if (action === 'saveContainer') return saveContainer(db, request.container || {}, ctx, access);
    if (action === 'archiveReagent') return archiveReagent(db, request.id, ctx);
    if (action === 'restoreReagent') return restoreReagent(db, request.id, ctx);
    if (action === 'removeContainer') return removeContainer(db, request.id, ctx, access);
    if (action === 'saveUser') return saveUser(db, request.user || {}, ctx, access);
    if (action === 'listUsers') return { ok: true, users: publicUsers(db) };
    if (action === 'listAccessLog') return { ok: true, rows: recent(db.accessLog, 300) };
    if (action === 'listSearchLog') return { ok: true, rows: recent(db.searchLog, 300) };
    if (action === 'adminReagents') return listReagents(db, request.includeHidden !== false, !!request.missingStructure);
    if (action === 'setSetting') {
      if (request.key !== 'add_reagents') return { ok: false, error: 'Неизвестная настройка' };
      var mode = fold(request.value) === 'all' || fold(request.value) === 'все' ? 'all' : 'admin';
      return setSetting(db, 'add_reagents', mode);
    }
    if (action === 'settings') {
      return { ok: true, addReagents: getSetting(db, 'add_reagents', 'admin'), canAdd: canEditCatalog(access, db) };
    }
    if (action === 'importCsv') return importCsv(db, request.csv, ctx, access);
    if (action === 'exportCsv') return exportCsv(db);
    if (action === 'templateCsv') return templateCsv();
    return { ok: false, error: 'Неизвестное действие' };
  }

  return {
    SCHEMA: SCHEMA,
    TEMPLATE_HEADERS: TEMPLATE_HEADERS,
    createDb: createDb,
    fold: fold,
    normalizeEmail: normalizeEmail,
    decideAccess: decideAccess,
    requireAdmin: requireAdmin,
    logAccess: logAccess,
    searchText: searchText,
    searchStructure: searchStructure,
    reagentDetail: reagentDetail,
    take: take,
    saveReagent: saveReagent,
    saveContainer: saveContainer,
    archiveReagent: archiveReagent,
    restoreReagent: restoreReagent,
    removeContainer: removeContainer,
    saveUser: saveUser,
    publicUsers: publicUsers,
    recent: recent,
    ensureAdmin: ensureAdmin,
    parseCsv: parseCsv,
    importCsv: importCsv,
    exportCsv: exportCsv,
    templateCsv: templateCsv,
    loadSample: loadSample,
    presentReagent: presentReagent,
    isActiveFlag: isActiveFlag,
    listReagents: listReagents,
    handleAction: handleAction,
    parseLocationList: parseLocationList,
    getSetting: getSetting,
    setSetting: setSetting,
    canEditCatalog: canEditCatalog
  };
})();
