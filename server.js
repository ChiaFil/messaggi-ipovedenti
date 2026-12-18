const express = require('express');
const webpush = require('web-push');
const crypto = require('crypto');
const path = require('path');
const { leggi, scrivi } = require('./archivio');

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '20kb' }));
app.use(express.static(path.join(__dirname, 'public')));

let vapid = leggi('vapid.json', null);
if (!vapid) { vapid = webpush.generateVAPIDKeys(); scrivi('vapid.json', vapid); }
webpush.setVapidDetails(process.env.CONTATTO || 'mailto:admin@example.com', vapid.publicKey, vapid.privateKey);

const db = leggi('dati.json', { sessioni: {}, iscrizioni: {}, messaggi: [] });
const salva = () => scrivi('dati.json', db);
const utenti = () => leggi('utenti.json', []);
const connessi = new Map(); // idUtente -> Set di connessioni in tempo reale
const hash = t => crypto.createHash('sha256').update(t).digest('hex');

const cookie = req => (req.headers.cookie || '').match(/(?:^|;\s*)sessione=([a-f0-9]{64})/)?.[1];
function auth(req, res, next) {
  const t = cookie(req);
  const id = t && db.sessioni[hash(t)];
  req.utente = utenti().find(u => u.id === id);
  if (!req.utente) return res.status(401).json({ errore: 'Accesso richiesto' });
  next();
}
function invia(id, dati) {
  for (const res of connessi.get(id) || []) res.write(`data: ${JSON.stringify(dati)}\n\n`);
}

const tentativi = new Map(); // blocca chi prova codici a caso
app.post('/api/accesso', (req, res) => {
  const ora = Date.now();
  const ip = req.ip.replace(/^(\d+\.\d+\.\d+\.\d+):\d+$|^\[(.+)\]:\d+$/, '$1$2'); // Azure aggiunge la porta
  let t = tentativi.get(ip);
  if (!t || ora > t.fine) t = { n: 0, fine: ora + 15 * 60000 };
  if (t.n >= 10) return res.status(429).json({ errore: 'Troppi tentativi. Riprova tra 15 minuti.' });
  const u = utenti().find(x => x.codice === String(req.body.codice || '').replace(/\s/g, ''));
  if (!u) { t.n++; tentativi.set(ip, t); return res.status(401).json({ errore: 'Codice errato' }); }
  const token = crypto.randomBytes(32).toString('hex');
  db.sessioni[hash(token)] = u.id; salva();
  res.cookie('sessione', token, { httpOnly: true, sameSite: 'strict', secure: req.secure, maxAge: 365 * 864e5 });
  res.json({ id: u.id, nome: u.nome });
});

app.post('/api/esci', auth, (req, res) => {
  delete db.sessioni[hash(cookie(req))];
  if (req.body.endpoint) delete db.iscrizioni[req.body.endpoint];
  salva(); res.clearCookie('sessione').json({ ok: true });
});

app.get('/api/stato', auth, (req, res) => {
  const io = req.utente.id;
  res.json({
    io: { id: io, nome: req.utente.nome },
    chiavePush: vapid.publicKey,
    contatti: utenti().filter(u => u.id !== io).map(u => ({
      id: u.id, nome: u.nome,
      nonLetti: db.messaggi.filter(m => m.da === u.id && m.a === io && !m.letto).length
    }))
  });
});

app.get('/api/messaggi/:con', auth, (req, res) => {
  const io = req.utente.id, con = req.params.con;
  res.json(db.messaggi.filter(m => (m.da === io && m.a === con) || (m.da === con && m.a === io)).slice(-100));
});

app.post('/api/messaggi', auth, async (req, res) => {
  const testo = String(req.body.testo || '').trim().slice(0, 4000);
  const dest = utenti().find(u => u.id === req.body.a);
  if (!testo || !dest) return res.status(400).json({ errore: 'Messaggio non valido' });
  const m = { id: crypto.randomUUID(), da: req.utente.id, a: dest.id, testo, ora: Date.now(), letto: false };
  db.messaggi.push(m); salva();
  invia(dest.id, { tipo: 'messaggio', m, nome: req.utente.nome });
  invia(req.utente.id, { tipo: 'messaggio', m });
  res.json(m);

  // Notifica push: solo il nome, il testo non compare sulla schermata di blocco
  const payload = JSON.stringify({ titolo: 'Nuovo messaggio', corpo: 'Da ' + req.utente.nome, da: req.utente.id });
  for (const [endpoint, i] of Object.entries(db.iscrizioni)) {
    if (i.utente !== dest.id) continue;
    try { await webpush.sendNotification(i.sub, payload, { urgency: 'high', TTL: 86400 }); }
    catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) { delete db.iscrizioni[endpoint]; salva(); }
      else console.error('Push fallita:', e.statusCode || e.message);
    }
  }
});

app.post('/api/letti', auth, (req, res) => {
  let n = 0;
  for (const m of db.messaggi)
    if (m.a === req.utente.id && m.da === req.body.con && !m.letto) { m.letto = true; n++; }
  if (n) { salva(); invia(req.body.con, { tipo: 'letti', da: req.utente.id }); }
  res.json({ ok: true });
});

app.post('/api/iscrizione', auth, (req, res) => {
  const sub = req.body;
  if (!String(sub?.endpoint).startsWith('https://') || !sub.keys) return res.status(400).json({ errore: 'Iscrizione non valida' });
  db.iscrizioni[sub.endpoint] = { utente: req.utente.id, sub }; salva();
  res.json({ ok: true });
});

app.get('/api/eventi', auth, (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  const id = req.utente.id;
  if (!connessi.has(id)) connessi.set(id, new Set());
  connessi.get(id).add(res);
  const vivo = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => { clearInterval(vivo); connessi.get(id).delete(res); });
});

const porta = process.env.PORT || 3000;
app.listen(porta, () => console.log(`Server avviato su http://localhost:${porta}`));
