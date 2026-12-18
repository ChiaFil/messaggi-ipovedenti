// Uso: npm run utente -- "Maria Rossi"
const crypto = require('crypto');
const { leggi, scrivi } = require('./archivio');
const nome = process.argv.slice(2).join(' ').trim();
if (!nome) { console.log('Uso: npm run utente -- "Nome Cognome"'); process.exit(1); }
const utenti = leggi('utenti.json', []);
let codice;
do { codice = String(crypto.randomInt(0, 1e8)).padStart(8, '0'); }
while (utenti.some(u => u.codice === codice));
utenti.push({ id: crypto.randomUUID(), nome, codice });
scrivi('utenti.json', utenti);
console.log(`Creato ${nome}. Codice di accesso: ${codice}`);
