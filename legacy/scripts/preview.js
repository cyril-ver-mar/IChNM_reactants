const fs = require('fs');
const http = require('http');
const path = require('path');
const { loadGas } = require('../test/load-gas');

const gas = loadGas();
const Domain = gas.Domain;
const root = path.join(__dirname, '..', 'apps-script');
const port = Number(process.env.PORT || 8765);

let serial = 0;
const db = Domain.createDb();
const clock = {
  now() { return new Date().toISOString(); },
  id(prefix) { serial += 1; return (prefix || 'id') + '-' + serial; }
};
Domain.ensureAdmin(db, 'cyril@lab.example', clock);
Domain.setSetting(db, 'add_reagents', 'admin');
const seedCsv = fs.readFileSync(path.join(__dirname, '..', 'data', 'reagents_seed.csv'), 'utf8');
const seeded = Domain.importCsv(db, seedCsv, clock, { email: 'cyril@lab.example', role: 'admin' });
if (seeded.errors && seeded.errors.length) {
  console.error('Импорт каталога:', seeded.errors.slice(0, 5));
}

function escapeHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

function expandIncludes(html) {
  return html.replace(/<\?!=\s*include\('([^']+)'\);\s*\?>/g, (_, name) => {
    const file = fs.readFileSync(path.join(root, name + '.html'), 'utf8');
    const body = name === 'Client' ? shim() + file : file;
    return expandIncludes(body);
  });
}

function renderTemplate(file, vars) {
  const html = expandIncludes(fs.readFileSync(path.join(root, file), 'utf8'));
  const pieces = html.split(/<\?/);
  let script = 'var __ = [];\n__.push(' + JSON.stringify(pieces[0]) + ');\n';
  for (let i = 1; i < pieces.length; i++) {
    const end = pieces[i].indexOf('?>');
    if (end < 0) throw new Error('Не закрыт шаблон в ' + file);
    const code = pieces[i].slice(0, end);
    const rest = pieces[i].slice(end + 2);
    if (code.startsWith('!=')) script += '__.push(String(' + code.slice(2) + '));\n';
    else if (code.startsWith('=')) script += '__.push(escapeHtml(' + code.slice(1) + '));\n';
    else script += code + '\n';
    script += '__.push(' + JSON.stringify(rest) + ');\n';
  }
  script += 'return __.join("");';
  const keys = Object.keys(vars);
  const fn = new Function(...keys, 'escapeHtml', script);
  return fn(...keys.map((key) => vars[key]), escapeHtml);
}

function shim() {
  return `<script>
    (function () {
      function chain() {
        return {
          withSuccessHandler: function (fn) { this._ok = fn; return this; },
          withFailureHandler: function (fn) { this._err = fn; return this; },
          api: function (payload) {
            var ok = this._ok, err = this._err;
            fetch('/api' + window.location.search, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload)
            }).then(function (response) { return response.json(); })
              .then(function (data) { if (ok) ok(data); })
              .catch(function (error) { if (err) err(error); });
          }
        };
      }
      window.google = { script: {} };
      Object.defineProperty(window.google.script, 'run', { get: chain });
    })();
  </script>`;
}

function page(email) {
  const access = Domain.decideAccess(email, db.users);
  Domain.logAccess(db, {
    id: clock.id('a'),
    ts: clock.now(),
    userEmail: email || '(не определён)',
    event: access.ok ? 'visit' : 'denied',
    detail: access.ok ? access.role : access.reason
  });
  if (!access.ok) {
    return renderTemplate('Denied.html', {
      reason: access.reason,
      email: email || '',
      effective: '',
      detail: ''
    });
  }
  return renderTemplate('Index.html', {
    bootJson: JSON.stringify({
      email: access.email,
      role: access.role,
      name: access.name || '',
      canAdd: Domain.canEditCatalog(access, db),
      addReagents: Domain.getSetting(db, 'add_reagents', 'admin')
    }).replace(/</g, '\\u003c')
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname === '/favicon.ico') {
    res.writeHead(204);
    res.end();
    return;
  }
  if (req.method === 'POST' && url.pathname === '/api') {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      try {
        const request = JSON.parse(body || '{}');
        const email = url.searchParams.get('as') || 'cyril@lab.example';
        const access = Domain.decideAccess(email, db.users);
        let result;
        if (!access.ok) {
          Domain.logAccess(db, {
            id: clock.id('a'),
            ts: clock.now(),
            userEmail: email,
            event: 'denied',
            detail: access.reason
          });
          result = { ok: false, error: 'Нет доступа', reason: access.reason };
        } else {
          result = Domain.handleAction(db, request, access, clock);
        }
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(result));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: err.message }));
      }
    });
    return;
  }
  const email = url.searchParams.get('as') || 'cyril@lab.example';
  const html = page(email);
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(html);
});

server.listen(port, '127.0.0.1', () => {
  console.log('Предпросмотр: http://127.0.0.1:' + port + '/');
});
