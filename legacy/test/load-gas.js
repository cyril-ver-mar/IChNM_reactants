const fs = require('fs');
const path = require('path');
const vm = require('vm');

function loadGas() {
  const sandbox = {
    console,
    Math,
    Object,
    Array,
    String,
    Number,
    Error,
    parseInt,
    parseFloat,
    isFinite,
    isNaN,
    JSON,
    Date,
    RegExp
  };
  sandbox.globalThis = sandbox;
  const root = path.join(__dirname, '..', 'apps-script');
  const files = ['Logic.gs', 'Domain.gs'].filter((name) => fs.existsSync(path.join(root, name)));
  for (const name of files) {
    const code = fs.readFileSync(path.join(root, name), 'utf8');
    vm.runInNewContext(code, sandbox, { filename: name });
  }
  return sandbox;
}

module.exports = { loadGas };
