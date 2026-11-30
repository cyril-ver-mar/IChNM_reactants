const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', 'apps-script');
const source = fs.readFileSync(path.join(root, 'Logic.gs'), 'utf8');
const safe = source.replace(/<\/script/gi, '<\\/script');
const html = '<script>\n' + safe + '\n</script>\n';
fs.writeFileSync(path.join(root, 'LogicClient.html'), html);
console.log('LogicClient.html обновлён, ' + html.length + ' символов');
