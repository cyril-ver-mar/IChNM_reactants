/**
 * Чистые функции инвентаря: разбор SMILES, формула, точный и подструктурный
 * поиск, перевод единиц и списание количества.
 * Файл без сервисов Apps Script — его же гоняют локальные тесты Node.
 */
var InventoryLogic = (function () {
  var MASS_UG = { mg: 1000, g: 1000000, kg: 1000000000 };
  var VOL_UL = { uL: 1, mL: 1000, L: 1000000 };
  var VALENCE = {
    B: [3], C: [4], N: [3, 5], O: [2], P: [3, 5], S: [2, 4, 6],
    F: [1], Cl: [1], Br: [1], I: [1], H: [1], Si: [4],
    Se: [2, 4, 6], As: [3, 5]
  };
  var SUB = '₀₁₂₃₄₅₆₇₈₉';

  function parseNumber(value) {
    if (typeof value === 'number') return isFinite(value) ? value : null;
    if (value == null) return null;
    var s = String(value).trim().replace(/\s/g, '').replace(',', '.');
    if (!s) return null;
    var n = Number(s);
    return isFinite(n) ? n : null;
  }

  function normalizeUnit(unit) {
    var k = String(unit || '').trim().toLowerCase().replace(/µ|μ/g, 'u');
    var map = {
      mg: 'mg', 'мг': 'mg',
      g: 'g', 'г': 'g', 'гр': 'g',
      kg: 'kg', 'кг': 'kg',
      ul: 'uL', 'мкл': 'uL',
      ml: 'mL', 'мл': 'mL',
      l: 'L', 'л': 'L'
    };
    return map[k] || null;
  }

  function unitLabel(unit) {
    var u = normalizeUnit(unit) || unit;
    var labels = { mg: 'мг', g: 'г', kg: 'кг', uL: 'мкл', mL: 'мл', L: 'л' };
    return labels[u] || String(unit || '');
  }

  function formatAmount(amount, unit) {
    var n = Number(amount);
    if (!isFinite(n)) return '';
    var rounded = Math.round(n * 10000) / 10000;
    var s = String(rounded);
    if (s.indexOf('.') >= 0) s = s.replace(/0+$/, '').replace(/\.$/, '');
    s = s.replace('.', ',');
    return s + '\u00a0' + unitLabel(unit);
  }

  function massToUg(amount, unit) {
    var factor = MASS_UG[unit];
    if (!factor) return null;
    return Math.round(amount * factor);
  }

  function volToUl(amount, unit) {
    var factor = VOL_UL[unit];
    if (!factor) return null;
    return Math.round(amount * factor);
  }

  function ugToUnit(ug, unit) {
    return ug / MASS_UG[unit];
  }

  function ulToUnit(ul, unit) {
    return ul / VOL_UL[unit];
  }

  function convertToUnit(amount, fromUnit, toUnit, densityGPerMl) {
    var n = parseNumber(amount);
    var from = normalizeUnit(fromUnit);
    var to = normalizeUnit(toUnit);
    if (n == null) return { ok: false, error: 'Количество должно быть числом' };
    if (n < 0) return { ok: false, error: 'Количество не может быть отрицательным' };
    if (!from || !to) return { ok: false, error: 'Неизвестная единица: ' + (from ? toUnit : fromUnit) };
    if (n === 0) return { ok: true, value: 0 };
    var fromMass = massToUg(1, from) != null;
    var toMass = massToUg(1, to) != null;
    if (fromMass && toMass) {
      return { ok: true, value: ugToUnit(massToUg(n, from), to) };
    }
    var fromVol = !fromMass;
    var toVol = !toMass;
    if (fromVol && toVol) {
      return { ok: true, value: ulToUnit(volToUl(n, from), to) };
    }
    var density = parseNumber(densityGPerMl);
    if (density == null || density <= 0) {
      return {
        ok: false,
        error: 'Чтобы перевести массу в объём или наоборот, укажите плотность (г/мл)'
      };
    }
    var ug = fromMass ? massToUg(n, from) : Math.round(volToUl(n, from) * density * 1000);
    if (toMass) return { ok: true, value: ugToUnit(ug, to) };
    var ul = Math.round(ug / (density * 1000));
    return { ok: true, value: ulToUnit(ul, to) };
  }

  function applyTake(container, request) {
    var status = container && container.status ? String(container.status) : 'active';
    if (status === 'removed') return { ok: false, error: 'Контейнер уже списан' };
    var available = parseNumber(container && container.amount);
    var unit = normalizeUnit(container && container.unit);
    if (available == null || !unit) return { ok: false, error: 'У контейнера не заданы количество и единица' };
    if (available <= 0 || status === 'empty') return { ok: false, error: 'Контейнер пуст' };
    var mode = request && request.mode === 'all' ? 'all' : 'partial';
    if (mode === 'all') {
      return {
        ok: true,
        remaining: 0,
        unit: unit,
        status: 'removed',
        takenAmount: available,
        takenUnit: unit,
        takenInContainerUnit: available
      };
    }
    var converted = convertToUnit(request.amount, request.unit, unit, container.density);
    if (!converted.ok) return converted;
    if (converted.value <= 0) return { ok: false, error: 'Укажите количество больше нуля' };
    var availableUgOrUl = massToUg(available, unit);
    var takenBase;
    var baseIsMass = availableUgOrUl != null;
    if (baseIsMass) {
      takenBase = massToUg(converted.value, unit);
      availableUgOrUl = massToUg(available, unit);
    } else {
      takenBase = volToUl(converted.value, unit);
      availableUgOrUl = volToUl(available, unit);
    }
    if (takenBase > availableUgOrUl + 1) {
      return {
        ok: false,
        error: 'Недостаточно вещества. В контейнере ' + formatAmount(available, unit)
      };
    }
    var remainingBase = availableUgOrUl - takenBase;
    if (remainingBase < 0) remainingBase = 0;
    var remaining = baseIsMass ? ugToUnit(remainingBase, unit) : ulToUnit(remainingBase, unit);
    remaining = Math.round(remaining * 1000000) / 1000000;
    if (remaining <= 0.0000005) remaining = 0;
    return {
      ok: true,
      remaining: remaining,
      unit: unit,
      status: remaining === 0 ? 'empty' : 'active',
      takenAmount: parseNumber(request.amount),
      takenUnit: normalizeUnit(request.unit),
      takenInContainerUnit: Math.round(converted.value * 1000000) / 1000000
    };
  }

  function sumContainers(containers) {
    var ug = 0;
    var ul = 0;
    var hasM = false;
    var hasV = false;
    var list = containers || [];
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (!c || c.status === 'removed') continue;
      var amt = parseNumber(c.amount);
      var unit = normalizeUnit(c.unit);
      if (amt == null || amt <= 0 || !unit) continue;
      var asUg = massToUg(amt, unit);
      if (asUg != null) {
        ug += asUg;
        hasM = true;
        continue;
      }
      var asUl = volToUl(amt, unit);
      if (asUl != null) {
        ul += asUl;
        hasV = true;
      }
    }
    var parts = [];
    if (hasM) parts.push(bestMass(ug));
    if (hasV) parts.push(bestVol(ul));
    var text = parts.length
      ? parts.map(function (p) { return formatAmount(p.amount, p.unit); }).join(' + ')
      : '0';
    return { parts: parts, text: text };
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

  function isDigit(ch) {
    return ch >= '0' && ch <= '9';
  }

  function normalizeElement(symbol) {
    if (!symbol) return symbol;
    if (symbol === '*') return '*';
    var lower = symbol.toLowerCase();
    var known = {
      cl: 'Cl', br: 'Br', na: 'Na', li: 'Li', mg: 'Mg', al: 'Al', si: 'Si',
      ca: 'Ca', fe: 'Fe', cu: 'Cu', zn: 'Zn', ag: 'Ag', sn: 'Sn', se: 'Se',
      as: 'As', ba: 'Ba', pb: 'Pb', hg: 'Hg', mn: 'Mn', cr: 'Cr', ni: 'Ni',
      co: 'Co', ti: 'Ti', pd: 'Pd', pt: 'Pt', au: 'Au', cd: 'Cd', bi: 'Bi',
      sb: 'Sb', te: 'Te', rb: 'Rb', cs: 'Cs', sr: 'Sr', be: 'Be', sc: 'Sc',
      ga: 'Ga', ge: 'Ge', in: 'In', tl: 'Tl', ar: 'Ar', he: 'He', ne: 'Ne',
      kr: 'Kr', xe: 'Xe', rn: 'Rn'
    };
    if (known[lower]) return known[lower];
    if (symbol.length === 1) return symbol.toUpperCase();
    return symbol.charAt(0).toUpperCase() + symbol.slice(1).toLowerCase();
  }

  function organicAtom(raw) {
    var aromatic = raw === raw.toLowerCase();
    return {
      element: aromatic ? raw.toUpperCase() : raw,
      aromatic: aromatic,
      charge: 0,
      hExplicit: false,
      hCount: 0,
      isotope: null
    };
  }

  function parseBracket(inner) {
    var i = 0;
    var isotope = null;
    if (isDigit(inner[i])) {
      var start = i;
      while (isDigit(inner[i])) i++;
      isotope = parseInt(inner.slice(start, i), 10);
    }
    var element = '';
    var aromatic = false;
    if (inner[i] === '*') {
      element = '*';
      i++;
    } else if (inner[i] >= 'A' && inner[i] <= 'Z') {
      element = inner[i];
      i++;
      if (inner[i] && inner[i] >= 'a' && inner[i] <= 'z') {
        element += inner[i];
        i++;
      }
    } else if (inner[i] && inner[i] >= 'a' && inner[i] <= 'z') {
      aromatic = true;
      element = inner[i].toUpperCase();
      i++;
      if (inner[i] && inner[i] >= 'a' && inner[i] <= 'z') {
        var two = (element + inner[i]).toLowerCase();
        if (two === 'se' || two === 'as' || two === 'cl' || two === 'br') {
          element = normalizeElement(two);
          i++;
        }
      }
    } else {
      throw new Error('Не понят атом [' + inner + ']');
    }
    element = normalizeElement(element);
    while (inner[i] === '@') i++;
    var hCount = 0;
    if (inner[i] === 'H') {
      i++;
      if (isDigit(inner[i])) {
        var hs = i;
        while (isDigit(inner[i])) i++;
        hCount = parseInt(inner.slice(hs, i), 10);
      } else {
        hCount = 1;
      }
    }
    var charge = 0;
    if (inner[i] === '+' || inner[i] === '-') {
      var sign = inner[i] === '+' ? 1 : -1;
      var signChar = inner[i];
      i++;
      if (isDigit(inner[i])) {
        var cs = i;
        while (isDigit(inner[i])) i++;
        charge = sign * parseInt(inner.slice(cs, i), 10);
      } else {
        var marks = 1;
        while (inner[i] === signChar) {
          marks++;
          i++;
        }
        charge = sign * marks;
      }
    }
    if (inner[i] === ':') {
      i++;
      while (isDigit(inner[i])) i++;
    }
    if (i !== inner.length) {
      throw new Error('Лишние символы в [' + inner + ']');
    }
    return {
      element: element,
      aromatic: aromatic,
      charge: charge,
      hExplicit: true,
      hCount: hCount,
      isotope: isotope
    };
  }

  function readAtomToken(s, i) {
    if (s[i] === '[') {
      var j = s.indexOf(']', i);
      if (j < 0) throw new Error('Нет закрывающей скобки ]');
      return { atom: parseBracket(s.slice(i + 1, j)), next: j + 1 };
    }
    var two = s.slice(i, i + 2);
    if (two === 'Cl' || two === 'Br') return { atom: organicAtom(two), next: i + 2 };
    var ch = s[i];
    if ('BCNOPSFIbcnops'.indexOf(ch) < 0) {
      throw new Error('Неизвестный атом «' + ch + '» в позиции ' + (i + 1));
    }
    return { atom: organicAtom(ch), next: i + 1 };
  }

  function isAtomStart(s, i) {
    if (i >= s.length) return false;
    if (s[i] === '[') return true;
    if (s.slice(i, i + 2) === 'Cl' || s.slice(i, i + 2) === 'Br') return true;
    return 'BCNOPSFIbcnops'.indexOf(s[i]) >= 0;
  }

  function peekBond(s, i) {
    var c = s[i];
    if (c === '-' || c === '/' || c === '\\') return { order: 1, aromatic: false, next: i + 1 };
    if (c === '=') return { order: 2, aromatic: false, next: i + 1 };
    if (c === '#') return { order: 3, aromatic: false, next: i + 1 };
    if (c === ':') return { order: 1, aromatic: true, next: i + 1 };
    return null;
  }

  function addBond(comp, a, b, spec) {
    var atomA = comp.atoms[a];
    var atomB = comp.atoms[b];
    var order = 1;
    var aromatic = false;
    if (!spec) {
      aromatic = !!(atomA.aromatic && atomB.aromatic);
      order = 1;
    } else if (spec.aromatic) {
      aromatic = true;
      order = 1;
      atomA.aromatic = true;
      atomB.aromatic = true;
    } else {
      order = spec.order;
      aromatic = false;
    }
    comp.bonds.push({ a: a, b: b, order: order, aromatic: aromatic });
  }

  function closeRing(comp, atomIdx, num, spec) {
    var key = String(num);
    if (!comp.rings[key]) {
      comp.rings[key] = { atom: atomIdx, bond: spec || null };
      return;
    }
    var open = comp.rings[key];
    delete comp.rings[key];
    if (open.atom === atomIdx) throw new Error('Цикл замкнут на одном атоме');
    var chosen = spec || open.bond || null;
    if (spec && open.bond && spec.order !== open.bond.order && spec.aromatic !== open.bond.aromatic) {
      throw new Error('Противоречивый тип связи в цикле ' + num);
    }
    addBond(comp, open.atom, atomIdx, chosen);
  }

  function readRingClosures(s, i, comp, atomIdx) {
    while (i < s.length) {
      var spec = null;
      var pb = peekBond(s, i);
      var after = pb ? pb.next : i;
      if (pb && (s[after] === '%' || isDigit(s[after]))) {
        spec = pb;
        i = after;
      }
      if (s[i] === '%') {
        if (!isDigit(s[i + 1]) || !isDigit(s[i + 2])) throw new Error('После % нужны две цифры');
        var num = parseInt(s.slice(i + 1, i + 3), 10);
        i += 3;
        closeRing(comp, atomIdx, num, spec);
        continue;
      }
      if (isDigit(s[i])) {
        var n = parseInt(s[i], 10);
        i += 1;
        closeRing(comp, atomIdx, n, spec);
        continue;
      }
      break;
    }
    return i;
  }

  function readSequence(s, i, comp, prev) {
    while (i < s.length && s[i] !== ')' && s[i] !== '.') {
      if (s[i] === '(') {
        i++;
        i = readBranch(s, i, comp, prev);
        if (s[i] !== ')') throw new Error('Нет закрывающей скобки )');
        i++;
        continue;
      }
      var spec = null;
      var pb = peekBond(s, i);
      if (pb && isAtomStart(s, pb.next)) {
        spec = pb;
        i = pb.next;
      }
      if (!isAtomStart(s, i)) break;
      var parsed = readAtomToken(s, i);
      i = parsed.next;
      var idx = comp.atoms.length;
      comp.atoms.push(parsed.atom);
      addBond(comp, prev, idx, spec);
      i = readRingClosures(s, i, comp, idx);
      prev = idx;
    }
    return i;
  }

  function readBranch(s, i, comp, branchFrom) {
    var spec = null;
    var pb = peekBond(s, i);
    if (pb && isAtomStart(s, pb.next)) {
      spec = pb;
      i = pb.next;
    }
    if (!isAtomStart(s, i)) throw new Error('В скобках нет атома');
    var parsed = readAtomToken(s, i);
    i = parsed.next;
    var idx = comp.atoms.length;
    comp.atoms.push(parsed.atom);
    addBond(comp, branchFrom, idx, spec);
    i = readRingClosures(s, i, comp, idx);
    i = readSequence(s, i, comp, idx);
    return i;
  }

  function parseComponent(s, i) {
    if (!isAtomStart(s, i)) throw new Error('Ожидался атом в позиции ' + (i + 1));
    var comp = { atoms: [], bonds: [], rings: {} };
    var parsed = readAtomToken(s, i);
    i = parsed.next;
    comp.atoms.push(parsed.atom);
    i = readRingClosures(s, i, comp, 0);
    i = readSequence(s, i, comp, 0);
    var open = Object.keys(comp.rings);
    if (open.length) throw new Error('Не закрыт цикл ' + open[0]);
    return { comp: comp, next: i };
  }

  function parseSmiles(input) {
    var s = String(input == null ? '' : input).trim();
    if (!s) return { ok: false, error: 'Пустой SMILES' };
    try {
      var i = 0;
      var components = [];
      while (i < s.length) {
        var part = parseComponent(s, i);
        i = part.next;
        if (!part.comp.atoms.length) return { ok: false, error: 'Пустой фрагмент SMILES' };
        components.push(part.comp);
        if (i < s.length && s[i] === '.') {
          i++;
          if (i >= s.length) return { ok: false, error: 'Пустой фрагмент после точки' };
          continue;
        }
        if (i < s.length) return { ok: false, error: 'Лишний символ «' + s[i] + '» в позиции ' + (i + 1) };
      }
      return { ok: true, components: components };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  }

  function bondsOf(mol, atomIdx) {
    var list = [];
    for (var i = 0; i < mol.bonds.length; i++) {
      var b = mol.bonds[i];
      if (b.a === atomIdx || b.b === atomIdx) list.push(b);
    }
    return list;
  }

  function otherAtom(bond, atomIdx) {
    return bond.a === atomIdx ? bond.b : bond.a;
  }

  function requiredDoubles(atom, exoDouble) {
    if (atom.element === 'O' || atom.element === 'S' || atom.element === 'Se') return 0;
    if (atom.element === 'N') {
      if (atom.hExplicit && atom.hCount > 0) return 0;
      if ((atom.charge || 0) < 0) return 0;
      if (exoDouble) return 0;
      return 1;
    }
    if (exoDouble) return 0;
    return 1;
  }

  function kekulize(mol) {
    var aromBonds = [];
    for (var i = 0; i < mol.bonds.length; i++) {
      if (mol.bonds[i].aromatic) aromBonds.push(mol.bonds[i]);
    }
    if (!aromBonds.length) return true;
    var need = {};
    for (var a = 0; a < mol.atoms.length; a++) {
      var aromDeg = 0;
      var exoDouble = 0;
      var bs = bondsOf(mol, a);
      for (var k = 0; k < bs.length; k++) {
        if (bs[k].aromatic) aromDeg++;
        else if (bs[k].order >= 2) exoDouble++;
      }
      if (aromDeg) need[a] = requiredDoubles(mol.atoms[a], exoDouble);
    }
    var chosen = new Array(aromBonds.length);
    function doublesOn(atom) {
      var c = 0;
      for (var n = 0; n < chosen.length; n++) {
        if (!chosen[n]) continue;
        if (aromBonds[n].a === atom || aromBonds[n].b === atom) c++;
      }
      return c;
    }
    function bt(index) {
      if (index === aromBonds.length) {
        for (var atom in need) {
          if (doublesOn(Number(atom)) !== need[atom]) return false;
        }
        return true;
      }
      var bond = aromBonds[index];
      var options = [true, false];
      for (var o = 0; o < 2; o++) {
        var asDouble = options[o];
        if (asDouble) {
          if (doublesOn(bond.a) + 1 > need[bond.a]) continue;
          if (doublesOn(bond.b) + 1 > need[bond.b]) continue;
        }
        chosen[index] = asDouble;
        if (bt(index + 1)) return true;
      }
      chosen[index] = false;
      return false;
    }
    if (!bt(0)) return false;
    for (var b = 0; b < aromBonds.length; b++) {
      aromBonds[b].order = chosen[b] ? 2 : 1;
      aromBonds[b].aromatic = false;
    }
    for (var t = 0; t < mol.atoms.length; t++) mol.atoms[t].aromatic = false;
    return true;
  }

  function bondOrderSum(mol, atomIdx) {
    var sum = 0;
    var bs = bondsOf(mol, atomIdx);
    for (var i = 0; i < bs.length; i++) sum += bs[i].order;
    return sum;
  }

  function implicitHydrogenCount(atom, orderSum) {
    var list = VALENCE[atom.element];
    if (!list) return 0;
    var charge = atom.charge || 0;
    for (var i = 0; i < list.length; i++) {
      var h = list[i] - orderSum + charge;
      if (h >= -0.001) return h < 0 ? 0 : Math.round(h);
    }
    return 0;
  }

  function assignHydrogens(mol) {
    for (var i = 0; i < mol.atoms.length; i++) {
      var atom = mol.atoms[i];
      if (atom.hExplicit) continue;
      atom.hCount = implicitHydrogenCount(atom, bondOrderSum(mol, i));
    }
  }

  function fallbackHydrogens(mol) {
    for (var i = 0; i < mol.atoms.length; i++) {
      var atom = mol.atoms[i];
      if (atom.hExplicit) continue;
      var bs = bondsOf(mol, i);
      var aromDeg = 0;
      var subst = 0;
      for (var k = 0; k < bs.length; k++) {
        if (bs[k].aromatic || mol.atoms[otherAtom(bs[k], i)].aromatic && atom.aromatic && bs[k].order === 1) {
          if (bs[k].aromatic) aromDeg++;
          else subst += bs[k].order;
        } else subst += bs[k].order;
      }
      if (atom.aromatic && atom.element === 'C' && aromDeg >= 2) {
        atom.hCount = Math.max(0, 4 - subst - aromDeg - 1 + (atom.charge || 0));
      } else if (atom.aromatic && (atom.element === 'N') && aromDeg >= 2) {
        atom.hCount = Math.max(0, 3 - subst - aromDeg + (atom.charge || 0));
      } else if (atom.aromatic && (atom.element === 'O' || atom.element === 'S')) {
        atom.hCount = 0;
      } else {
        atom.hCount = implicitHydrogenCount(atom, subst + aromDeg);
      }
    }
  }

  function edgeKey(a, b) {
    return a < b ? a + ':' + b : b + ':' + a;
  }

  function adjacency(mol) {
    var adj = [];
    for (var i = 0; i < mol.atoms.length; i++) adj.push([]);
    for (var b = 0; b < mol.bonds.length; b++) {
      adj[mol.bonds[b].a].push(mol.bonds[b].b);
      adj[mol.bonds[b].b].push(mol.bonds[b].a);
    }
    return adj;
  }

  function findRings(mol, maxSize) {
    var adj = adjacency(mol);
    var seen = {};
    var rings = [];
    function canon(path) {
      var rev = path.slice().reverse();
      function minRot(arr) {
        var best = null;
        for (var i = 0; i < arr.length; i++) {
          var rot = arr.slice(i).concat(arr.slice(0, i)).join(',');
          if (best === null || rot < best) best = rot;
        }
        return best;
      }
      var a = minRot(path);
      var b = minRot(rev);
      return a < b ? a : b;
    }
    function dfs(start, current, path) {
      var nbs = adj[current];
      for (var i = 0; i < nbs.length; i++) {
        var nb = nbs[i];
        if (path.length >= 3 && nb === start) {
          if (path.length <= maxSize) {
            var key = canon(path);
            if (!seen[key]) {
              seen[key] = true;
              rings.push(path.slice());
            }
          }
          continue;
        }
        if (path.length >= maxSize) continue;
        if (path.indexOf(nb) >= 0) continue;
        path.push(nb);
        dfs(start, nb, path);
        path.pop();
      }
    }
    for (var s = 0; s < mol.atoms.length; s++) dfs(s, s, [s]);
    return rings;
  }

  function isUnsaturated(mol, atomIdx) {
    var atom = mol.atoms[atomIdx];
    var bs = bondsOf(mol, atomIdx);
    var hasDouble = false;
    for (var i = 0; i < bs.length; i++) if (bs[i].order >= 2) hasDouble = true;
    if (atom.element === 'C' || atom.element === 'B' || atom.element === '*') return hasDouble;
    if (atom.element === 'N' || atom.element === 'P' || atom.element === 'As') {
      return hasDouble || (atom.hCount || 0) > 0 || bs.length <= 2;
    }
    if (atom.element === 'O' || atom.element === 'S' || atom.element === 'Se') return bs.length <= 2 || hasDouble;
    return hasDouble;
  }

  function piElectrons(mol, atoms, ringEdges) {
    var set = {};
    for (var i = 0; i < atoms.length; i++) set[atoms[i]] = true;
    var pi = 0;
    for (var a = 0; a < atoms.length; a++) {
      var idx = atoms[a];
      var atom = mol.atoms[idx];
      var bs = bondsOf(mol, idx);
      var ringDouble = 0;
      var exoDouble = 0;
      for (var k = 0; k < bs.length; k++) {
        var other = otherAtom(bs[k], idx);
        var inRing = set[other] && ringEdges[edgeKey(idx, other)];
        if (bs[k].order >= 2) {
          if (inRing) ringDouble++;
          else exoDouble++;
        }
      }
      if (atom.element === 'C' || atom.element === 'B' || atom.element === '*') {
        if (!exoDouble && ringDouble >= 1) pi += 1;
      } else if (atom.element === 'N' || atom.element === 'P' || atom.element === 'As') {
        if ((atom.hCount || 0) > 0 && !exoDouble) pi += 2;
        else pi += 1;
      } else if (atom.element === 'O' || atom.element === 'S' || atom.element === 'Se') {
        if (!exoDouble) pi += 2;
      }
    }
    return pi;
  }

  function shareEdge(a, b) {
    var set = {};
    for (var i = 0; i < a.length; i++) {
      var n1 = a[i];
      var n2 = a[(i + 1) % a.length];
      set[edgeKey(n1, n2)] = true;
    }
    for (var j = 0; j < b.length; j++) {
      var m1 = b[j];
      var m2 = b[(j + 1) % b.length];
      if (set[edgeKey(m1, m2)]) return true;
    }
    return false;
  }

  function aromatize(mol) {
    var rings = findRings(mol, 6);
    var candidates = [];
    for (var r = 0; r < rings.length; r++) {
      var ring = rings[r];
      if (ring.length !== 5 && ring.length !== 6) continue;
      var ok = true;
      for (var i = 0; i < ring.length; i++) {
        if (!isUnsaturated(mol, ring[i])) {
          ok = false;
          break;
        }
      }
      if (ok) candidates.push(ring);
    }
    if (!candidates.length) return;
    var parent = [];
    for (var c = 0; c < candidates.length; c++) parent.push(c);
    function find(x) {
      while (parent[x] !== x) x = parent[x];
      return x;
    }
    function union(a, b) { parent[find(a)] = find(b); }
    for (var i = 0; i < candidates.length; i++) {
      for (var j = i + 1; j < candidates.length; j++) {
        if (shareEdge(candidates[i], candidates[j])) union(i, j);
      }
    }
    var groups = {};
    for (var g = 0; g < candidates.length; g++) {
      var root = find(g);
      if (!groups[root]) groups[root] = [];
      groups[root].push(candidates[g]);
    }
    for (var rootKey in groups) {
      if (!Object.prototype.hasOwnProperty.call(groups, rootKey)) continue;
      var group = groups[rootKey];
      var atomSet = {};
      var atoms = [];
      var edges = {};
      for (var gi = 0; gi < group.length; gi++) {
        var ring = group[gi];
        for (var ai = 0; ai < ring.length; ai++) {
          if (!atomSet[ring[ai]]) {
            atomSet[ring[ai]] = true;
            atoms.push(ring[ai]);
          }
          var e = edgeKey(ring[ai], ring[(ai + 1) % ring.length]);
          edges[e] = true;
        }
      }
      var pi = piElectrons(mol, atoms, edges);
      if (pi >= 6 && pi % 4 === 2) {
        for (var t = 0; t < atoms.length; t++) mol.atoms[atoms[t]].aromatic = true;
        for (var b = 0; b < mol.bonds.length; b++) {
          var bond = mol.bonds[b];
          if (edges[edgeKey(bond.a, bond.b)]) bond.aromatic = true;
        }
      }
    }
  }

  function cloneComponent(comp) {
    return {
      atoms: comp.atoms.map(function (a) {
        return {
          element: a.element,
          aromatic: !!a.aromatic,
          charge: a.charge || 0,
          hExplicit: !!a.hExplicit,
          hCount: a.hCount || 0,
          isotope: a.isotope == null ? null : a.isotope
        };
      }),
      bonds: comp.bonds.map(function (b) {
        return { a: b.a, b: b.b, order: b.order, aromatic: !!b.aromatic };
      })
    };
  }

  function normalizeComponent(comp) {
    var mol = cloneComponent(comp);
    var ok = kekulize(mol);
    if (!ok) fallbackHydrogens(mol);
    else {
      assignHydrogens(mol);
      aromatize(mol);
    }
    return mol;
  }

  function hillFromCounts(counts) {
    var parts = [];
    function push(el) {
      var n = counts[el] || 0;
      if (!n) return;
      parts.push(el + (n === 1 ? '' : String(n)));
    }
    var elements = [];
    for (var el in counts) {
      if (!Object.prototype.hasOwnProperty.call(counts, el)) continue;
      if (!counts[el] || el === 'H' || el === '*') continue;
      elements.push(el);
    }
    if (counts.C) {
      push('C');
      push('H');
      elements.sort();
      for (var i = 0; i < elements.length; i++) if (elements[i] !== 'C') push(elements[i]);
    } else {
      if (counts.H) elements.push('H');
      elements.sort();
      for (var j = 0; j < elements.length; j++) push(elements[j]);
    }
    return parts.join('');
  }

  function formulaOf(mol) {
    var counts = {};
    for (var i = 0; i < mol.atoms.length; i++) {
      var atom = mol.atoms[i];
      if (atom.element === '*') continue;
      counts[atom.element] = (counts[atom.element] || 0) + 1;
      if (atom.hCount) counts.H = (counts.H || 0) + atom.hCount;
    }
    return hillFromCounts(counts);
  }

  function bondLabel(bond) {
    if (bond.aromatic) return 'a';
    return String(bond.order);
  }

  function initialColor(atom) {
    return [
      atom.element,
      atom.aromatic ? 'a' : 's',
      String(atom.charge || 0),
      'h' + String(atom.hCount || 0),
      atom.isotope == null ? '' : ('i' + atom.isotope)
    ].join('/');
  }

  function refineColors(mol) {
    var n = mol.atoms.length;
    var adj = [];
    for (var i = 0; i < n; i++) adj.push([]);
    for (var b = 0; b < mol.bonds.length; b++) {
      var bond = mol.bonds[b];
      var label = bondLabel(bond);
      adj[bond.a].push({ to: bond.b, label: label });
      adj[bond.b].push({ to: bond.a, label: label });
    }
    var raw = [];
    for (var a = 0; a < n; a++) raw.push(initialColor(mol.atoms[a]));
    var unique = raw.slice().sort();
    var rankOf = {};
    var rank = 0;
    for (var u = 0; u < unique.length; u++) {
      if (u === 0 || unique[u] !== unique[u - 1]) rankOf[unique[u]] = rank++;
    }
    var colors = raw.map(function (item) { return rankOf[item]; });
    for (var iter = 0; iter < n + 2; iter++) {
      var tuples = [];
      for (var v = 0; v < n; v++) {
        var neigh = [];
        for (var k = 0; k < adj[v].length; k++) {
          neigh.push(adj[v][k].label + '@' + colors[adj[v][k].to]);
        }
        neigh.sort();
        tuples.push(colors[v] + '>' + neigh.join('#'));
      }
      var order = tuples.map(function (t, idx) { return { t: t, i: idx }; });
      order.sort(function (x, y) {
        if (x.t < y.t) return -1;
        if (x.t > y.t) return 1;
        return 0;
      });
      var next = new Array(n);
      var rnk = 0;
      for (var p = 0; p < n; p++) {
        if (p > 0 && order[p].t !== order[p - 1].t) rnk++;
        next[order[p].i] = rnk;
      }
      var changed = false;
      for (var c = 0; c < n; c++) if (next[c] !== colors[c]) changed = true;
      colors = next;
      if (!changed) break;
    }
    return { colors: colors, adj: adj };
  }

  function componentKey(mol) {
    var n = mol.atoms.length;
    if (!n) return '';
    var refined = refineColors(mol);
    var colors = refined.colors;
    var adj = refined.adj;
    if (n > 42) return invariantFallback(mol, colors);
    var best = null;
    var assigned = new Array(n);
    var used = new Array(n);
    var nodes = 0;
    function signature() {
      var neu = {};
      var atomPart = [];
      for (var i = 0; i < n; i++) {
        neu[assigned[i]] = i;
        atomPart.push(initialColor(mol.atoms[assigned[i]]));
      }
      var bonds = [];
      for (var b = 0; b < mol.bonds.length; b++) {
        var bond = mol.bonds[b];
        var x = neu[bond.a];
        var y = neu[bond.b];
        if (x > y) {
          var tmp = x;
          x = y;
          y = tmp;
        }
        bonds.push(x + '-' + y + bondLabel(bond));
      }
      bonds.sort();
      return atomPart.join(',') + '|' + bonds.join(',');
    }
    function candidates(pos) {
      var list = [];
      if (pos === 0) {
        var minC = null;
        for (var i = 0; i < n; i++) if (minC === null || colors[i] < minC) minC = colors[i];
        for (var j = 0; j < n; j++) if (colors[j] === minC) list.push(j);
        return list;
      }
      var seen = {};
      var neigh = [];
      for (var p = 0; p < pos; p++) {
        var nbs = adj[assigned[p]];
        for (var k = 0; k < nbs.length; k++) {
          var v = nbs[k].to;
          if (!used[v] && !seen[v]) {
            seen[v] = true;
            neigh.push(v);
          }
        }
      }
      var pool = neigh.length ? neigh : null;
      var minColor = null;
      if (pool) {
        for (var a = 0; a < pool.length; a++) {
          if (minColor === null || colors[pool[a]] < minColor) minColor = colors[pool[a]];
        }
        for (var b = 0; b < pool.length; b++) if (colors[pool[b]] === minColor) list.push(pool[b]);
        return list;
      }
      for (var c = 0; c < n; c++) {
        if (used[c]) continue;
        if (minColor === null || colors[c] < minColor) minColor = colors[c];
      }
      for (var d = 0; d < n; d++) if (!used[d] && colors[d] === minColor) list.push(d);
      return list;
    }
    function bt(pos) {
      nodes++;
      if (nodes > 250000) return;
      if (pos === n) {
        var sig = signature();
        if (best === null || sig < best) best = sig;
        return;
      }
      var cand = candidates(pos);
      for (var i = 0; i < cand.length; i++) {
        var atom = cand[i];
        used[atom] = true;
        assigned[pos] = atom;
        bt(pos + 1);
        used[atom] = false;
        if (nodes > 250000) return;
      }
    }
    bt(0);
    if (best == null) return invariantFallback(mol, colors);
    return best;
  }

  function invariantFallback(mol, colors) {
    var rows = [];
    for (var i = 0; i < mol.atoms.length; i++) {
      rows.push(colors[i] + ':' + initialColor(mol.atoms[i]));
    }
    rows.sort();
    var bonds = mol.bonds.map(function (b) {
      var ca = colors[b.a] + initialColor(mol.atoms[b.a]);
      var cb = colors[b.b] + initialColor(mol.atoms[b.b]);
      var left = ca < cb ? ca : cb;
      var right = ca < cb ? cb : ca;
      return left + '~' + bondLabel(b) + '~' + right;
    }).sort();
    return 'fallback|' + rows.join(';') + '|' + bonds.join(';');
  }

  function flatten(components) {
    var atoms = [];
    var bonds = [];
    var offset = 0;
    for (var c = 0; c < components.length; c++) {
      var mol = components[c];
      for (var i = 0; i < mol.atoms.length; i++) atoms.push(mol.atoms[i]);
      for (var b = 0; b < mol.bonds.length; b++) {
        bonds.push({
          a: mol.bonds[b].a + offset,
          b: mol.bonds[b].b + offset,
          order: mol.bonds[b].order,
          aromatic: mol.bonds[b].aromatic
        });
      }
      offset += mol.atoms.length;
    }
    return { atoms: atoms, bonds: bonds };
  }

  function prepareMolecule(smiles) {
    var parsed = parseSmiles(smiles);
    if (!parsed.ok) return parsed;
    var components = [];
    for (var i = 0; i < parsed.components.length; i++) {
      components.push(normalizeComponent(parsed.components[i]));
    }
    var flat = flatten(components);
    var keys = components.map(componentKey).sort();
    return {
      ok: true,
      formula: formulaOf(flat),
      key: keys.join('.'),
      atoms: flat.atoms,
      bonds: flat.bonds
    };
  }

  function formulaFromSmiles(smiles) {
    var mol = prepareMolecule(smiles);
    if (!mol.ok) return mol;
    return { ok: true, formula: mol.formula };
  }

  function stripChargeToken(str) {
    return String(str || '').replace(/\s+/g, '').replace(/(?:\d*[+-])+$/, '');
  }

  function parseFormula(input) {
    var raw = String(input == null ? '' : input).trim();
    if (!raw) return { ok: false, error: 'Пустая формула' };
    raw = raw.replace(/[₀-₉]/g, function (ch) { return String(SUB.indexOf(ch)); });
    raw = raw.replace(/\s+/g, '');
    var fragments = raw.split(/[·*.]/).filter(function (part) { return part.length > 0; });
    if (!fragments.length) return { ok: false, error: 'Пустая формула' };
    var total = {};
    try {
      for (var f = 0; f < fragments.length; f++) {
        var piece = stripChargeToken(fragments[f]);
        var mult = 1;
        var body = piece;
        var m = piece.match(/^(\d+)(.+)$/);
        if (m) {
          mult = parseInt(m[1], 10);
          body = m[2];
        }
        var counts = parseFormulaBody(body);
        for (var el in counts) {
          if (!Object.prototype.hasOwnProperty.call(counts, el)) continue;
          total[el] = (total[el] || 0) + counts[el] * mult;
        }
      }
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
    return { ok: true, counts: total, formula: hillFromCounts(total) };
  }

  function parseFormulaBody(str) {
    var i = 0;
    function readNum() {
      var start = i;
      while (i < str.length && isDigit(str[i])) i++;
      if (start === i) return 0;
      return parseInt(str.slice(start, i), 10);
    }
    function readElement() {
      if (i >= str.length || str[i] < 'A' || str[i] > 'Z') {
        throw new Error('Ожидался элемент в формуле «' + str + '»');
      }
      var el = str[i];
      i++;
      if (i < str.length && str[i] >= 'a' && str[i] <= 'z') {
        el += str[i];
        i++;
      }
      return normalizeElement(el);
    }
    function add(dst, src, mult) {
      for (var el in src) {
        if (!Object.prototype.hasOwnProperty.call(src, el)) continue;
        dst[el] = (dst[el] || 0) + src[el] * mult;
      }
    }
    function parseSeq(endChar) {
      var counts = {};
      while (i < str.length && str[i] !== endChar) {
        if (str[i] === '(' || str[i] === '[') {
          var close = str[i] === '(' ? ')' : ']';
          i++;
          var inner = parseSeq(close);
          if (str[i] !== close) throw new Error('Не закрыта скобка в формуле');
          i++;
          var mult = readNum() || 1;
          add(counts, inner, mult);
        } else {
          var el = readElement();
          var n = readNum() || 1;
          counts[el] = (counts[el] || 0) + n;
        }
      }
      return counts;
    }
    var counts = parseSeq('');
    if (i !== str.length) throw new Error('Лишние символы в формуле «' + str + '»');
    return counts;
  }

  function countsEqual(a, b) {
    var keys = {};
    var k;
    for (k in a) if (a[k]) keys[k] = true;
    for (k in b) if (b[k]) keys[k] = true;
    for (k in keys) {
      if ((a[k] || 0) !== (b[k] || 0)) return false;
    }
    return true;
  }

  function formulasEqual(a, b) {
    var pa = parseFormula(a);
    var pb = parseFormula(b);
    if (!pa.ok || !pb.ok) return false;
    return countsEqual(pa.counts, pb.counts);
  }

  function normalizeFormula(input) {
    var parsed = parseFormula(input);
    if (!parsed.ok) return parsed;
    return { ok: true, formula: parsed.formula };
  }

  function prettyFormula(formula) {
    var normalized = normalizeFormula(formula);
    var text = normalized.ok ? normalized.formula : String(formula || '');
    return text.replace(/(\d+)/g, function (digits) {
      var out = '';
      for (var i = 0; i < digits.length; i++) out += SUB[digits[i]];
      return out;
    });
  }

  function bondMap(mol) {
    var map = {};
    for (var i = 0; i < mol.bonds.length; i++) {
      var b = mol.bonds[i];
      map[edgeKey(b.a, b.b)] = b;
    }
    return map;
  }

  function atomsCompatible(q, t) {
    if (q.element !== '*' && q.element !== t.element) return false;
    if (q.element !== '*' && !!q.aromatic !== !!t.aromatic) return false;
    if ((q.charge || 0) !== (t.charge || 0) && q.element !== '*') return false;
    if (q.hExplicit && (q.hCount || 0) !== (t.hCount || 0)) return false;
    if (q.isotope != null && q.isotope !== t.isotope) return false;
    return true;
  }

  function bondsCompatible(qb, tb) {
    if (!qb) return true;
    if (!tb) return false;
    if (qb.aromatic || tb.aromatic) return !!(qb.aromatic && tb.aromatic);
    return qb.order === tb.order;
  }

  function isSubgraph(query, target) {
    var qN = query.atoms.length;
    var tN = target.atoms.length;
    if (!qN) return false;
    if (qN > tN) return false;
    var qBonds = bondMap(query);
    var tBonds = bondMap(target);
    var qDeg = [];
    var tDeg = [];
    for (var i = 0; i < qN; i++) qDeg.push(0);
    for (var j = 0; j < tN; j++) tDeg.push(0);
    for (var b = 0; b < query.bonds.length; b++) {
      qDeg[query.bonds[b].a]++;
      qDeg[query.bonds[b].b]++;
    }
    for (var c = 0; c < target.bonds.length; c++) {
      tDeg[target.bonds[c].a]++;
      tDeg[target.bonds[c].b]++;
    }
    var order = [];
    for (var q = 0; q < qN; q++) order.push(q);
    order.sort(function (a, b2) { return qDeg[b2] - qDeg[a]; });
    var map = new Array(qN);
    var used = new Array(tN);
    function bt(step) {
      if (step === qN) return true;
      var qi = order[step];
      for (var ti = 0; ti < tN; ti++) {
        if (used[ti]) continue;
        if (qDeg[qi] > tDeg[ti]) continue;
        if (!atomsCompatible(query.atoms[qi], target.atoms[ti])) continue;
        var ok = true;
        for (var prev = 0; prev < step; prev++) {
          var qj = order[prev];
          var qb = qBonds[edgeKey(qi, qj)];
          if (!qb) continue;
          var tb = tBonds[edgeKey(ti, map[qj])];
          if (!bondsCompatible(qb, tb)) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
        used[ti] = true;
        map[qi] = ti;
        if (bt(step + 1)) return true;
        used[ti] = false;
      }
      return false;
    }
    return bt(0);
  }

  function exactMatchSmiles(a, b) {
    var ma = prepareMolecule(a);
    var mb = prepareMolecule(b);
    if (!ma.ok || !mb.ok) return false;
    return ma.key === mb.key;
  }

  function substructureMatchSmiles(query, target) {
    var mq = prepareMolecule(query);
    var mt = prepareMolecule(target);
    if (!mq.ok || !mt.ok) return false;
    return isSubgraph(mq, mt);
  }

  function matchAll(querySmiles, mode, targets) {
    var query = prepareMolecule(querySmiles);
    if (!query.ok) return query;
    var hits = [];
    var list = targets || [];
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item || !item.smiles) continue;
      var mol = prepareMolecule(item.smiles);
      if (!mol.ok) continue;
      var matched = mode === 'exact' ? query.key === mol.key : isSubgraph(query, mol);
      if (matched) hits.push(item);
    }
    return { ok: true, hits: hits, formula: query.formula, key: query.key };
  }

  return {
    parseNumber: parseNumber,
    normalizeUnit: normalizeUnit,
    unitLabel: unitLabel,
    formatAmount: formatAmount,
    convertToUnit: convertToUnit,
    applyTake: applyTake,
    sumContainers: sumContainers,
    prepareMolecule: prepareMolecule,
    formulaFromSmiles: formulaFromSmiles,
    parseFormula: parseFormula,
    formulasEqual: formulasEqual,
    normalizeFormula: normalizeFormula,
    prettyFormula: prettyFormula,
    exactMatchSmiles: exactMatchSmiles,
    substructureMatchSmiles: substructureMatchSmiles,
    matchAll: matchAll
  };
})();
