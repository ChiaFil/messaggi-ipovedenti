// Archivio su file JSON: adatto a un prototipo con poche persone.
const fs = require('fs');
const path = require('path');
const DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(DIR, { recursive: true });

function leggi(nome, predefinito) {
  try { return JSON.parse(fs.readFileSync(path.join(DIR, nome), 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return predefinito; throw e; }
}
function scrivi(nome, dati) {
  const file = path.join(DIR, nome);
  fs.writeFileSync(file + '.tmp', JSON.stringify(dati, null, 2), { mode: 0o600 });
  fs.renameSync(file + '.tmp', file);
}
module.exports = { leggi, scrivi };
