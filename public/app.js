const $ = id => document.getElementById(id);
const sezioni = ['accesso', 'contatti', 'chat', 'trascrivi', 'impostazioni'];
let stato, con = null, pagina = 'accesso', precedente = 'contatti', eventi;

function leggiPref(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } }
function salvaPref(k, v) { try { localStorage.setItem(k, v); } catch {} }

/* ---------- Aspetto ---------- */
let misura = Number(leggiPref('misura', 28));
function aspetto(tema = leggiPref('tema', 'giallo-nero')) {
  salvaPref('tema', tema); salvaPref('misura', misura);
  document.documentElement.dataset.tema = tema;
  document.documentElement.style.fontSize = `min(${misura}px, 60px, 11vw)`; // pulsanti: massimo 60 px
  document.documentElement.style.setProperty('--lettura', misura + 'px'); // testo da leggere
  $('cursore').value = misura;
  requestAnimationFrame(adatta);
  $('misura').textContent = 'Grandezza: ' + misura;
  for (const b of $('temi').children) b.setAttribute('aria-pressed', b.dataset.t === tema);
}
$('temi').onclick = e => e.target.dataset.t && aspetto(e.target.dataset.t);
$('meno').onclick = () => { misura = Math.max(20, misura - 10); aspetto(); };
$('piu').onclick = () => { misura = Math.min(160, misura + 10); aspetto(); };
$('cursore').oninput = () => { misura = Number($('cursore').value); aspetto(); };

/* Le parole non si spezzano: se la più lunga non sta nella riga, quel testo viene rimpicciolito quanto basta */
const righello = document.createElement('canvas').getContext('2d');
function adatta() {
  for (const el of document.querySelectorAll('.msg, #testo, #testoSchermo, #trascritto, #prova')) {
    el.style.fontSize = '';
    if (!el.clientWidth) continue; // non visibile
    const testo = el.id === 'testo' ? el.value : el.classList.contains('msg') ? el.firstChild.textContent : el.textContent;
    const stile = getComputedStyle(el), misuraPiena = parseFloat(stile.fontSize);
    righello.font = `bold ${misuraPiena}px ${stile.fontFamily}`;
    const lunga = Math.max(0, ...testo.split(/\s+/).map(p => righello.measureText(p).width));
    const spazio = el.clientWidth - parseFloat(stile.paddingLeft) - parseFloat(stile.paddingRight) - 4;
    // sotto i 40 px (es. un lungo indirizzo web) si va a capo dentro la parola
    if (lunga > spazio) el.style.fontSize = Math.max(40, Math.floor(misuraPiena * spazio / lunga)) + 'px';
  }
}
const osserva = new MutationObserver(() => requestAnimationFrame(adatta));
osserva.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'open'] });
addEventListener('resize', adatta); // anche quando si ruota il tablet
$('testo').addEventListener('input', adatta);

/* ---------- Navigazione e rete ---------- */
function mostra(p) {
  chiudiSchermo();
  pagina = p;
  for (const s of sezioni) $(s).hidden = s !== p;
  fermaTrascrizione();
  $('indietro').hidden = !['chat', 'trascrivi', 'impostazioni'].includes(p);
  $('apriImpostazioni').hidden = p !== 'contatti';
  $('titolo').hidden = p === 'trascrivi';
  document.body.dataset.pagina = p;
  $('titolo').textContent = p === 'chat' ? con.nome : p === 'impostazioni' ? 'Aspetto' : p === 'trascrivi' ? 'Trascrivi' : 'Messaggi';
}
function avvisa(testo, ms = 8000) {
  $('avviso').textContent = testo; $('avviso').hidden = false;
  clearTimeout(avvisa.t); if (ms) avvisa.t = setTimeout(() => $('avviso').hidden = true, ms);
}
$('avviso').onclick = () => $('avviso').hidden = true;

async function api(url, corpo) {
  let r;
  try {
    r = await fetch(url, corpo && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  } catch { avvisa('Nessuna connessione'); throw new Error('rete'); }
  const dati = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && pagina !== 'accesso') { eventi?.close(); mostra('accesso'); }
    else if (corpo) avvisa(dati.errore || 'Errore');
    throw new Error(r.status);
  }
  return dati;
}

async function aggiorna() {
  stato = await api('/api/stato');
  $('lista').replaceChildren(...stato.contatti.map(c => {
    const b = document.createElement('button');
    b.textContent = c.nome + (c.nonLetti ? ` — ${c.nonLetti} ${c.nonLetti === 1 ? 'NUOVO' : 'NUOVI'}` : '');
    b.onclick = () => apriChat(c);
    return b;
  }));
  const n = stato.contatti.reduce((s, c) => s + c.nonLetti, 0);
  document.title = n ? `(${n}) Messaggi` : 'Messaggi';
  if (navigator.setAppBadge) navigator.setAppBadge(n).catch(() => {});
}

async function apriChat(c) {
  fermaDettatura();
  if (con?.id !== c.id) $('testo').value = '';
  con = c; mostra('chat'); await caricaMessaggi();
}
function leggiTuttoSchermo(testo) {
  fermaDettatura();
  $('testoSchermo').textContent = testo;
  $('rispondi').hidden = false;
  $('schermo').show(); $('schermo').scrollTop = 0; // non modale: gli avvisi restano visibili
}
function chiudiSchermo() {
  if (!$('schermo').open) return;
  fermaDettatura();
  $('chat').append($('scrivi')); // il riquadro di scrittura torna nella chat
  $('schermo').close();
}
$('chiudiSchermo').onclick = chiudiSchermo;
$('rispondi').onclick = () => {
  $('schermo').insertBefore($('scrivi'), $('barraSchermo'));
  $('rispondi').hidden = true;
  $('testo').focus();
};

async function caricaMessaggi() {
  const id = con.id;
  const lista = await api('/api/messaggi/' + id);
  if (con.id !== id) return;
  $('messaggi').replaceChildren(...lista.map(m => {
    const d = document.createElement('div'), s = document.createElement('small');
    const mio = m.da === stato.io.id;
    d.className = 'msg' + (mio ? ' mio' : '');
    d.textContent = m.testo;
    const ora = new Date(m.ora).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
    s.textContent = `${mio ? 'Io' : con.nome}, ${ora}${mio ? (m.letto ? ' — LETTO' : ' — inviato') : ''}`;
    d.append(s);
    d.tabIndex = 0; d.setAttribute('role', 'button');
    d.onclick = () => leggiTuttoSchermo(m.testo);
    d.onkeydown = e => { if (e.key === 'Enter') leggiTuttoSchermo(m.testo); };
    return d;
  }));
  $('messaggi').lastElementChild?.scrollIntoView({ block: 'end' });
  if (!document.hidden && lista.some(m => m.da === id && !m.letto)) { await api('/api/letti', { con: id }); await aggiorna(); }
}

function ascolta() {
  eventi?.close();
  eventi = new EventSource('/api/eventi');
  eventi.onopen = () => sincronizza();
  eventi.onmessage = async e => {
    const d = JSON.parse(e.data);
    if (d.tipo === 'messaggio' && d.m.da !== stato.io.id) {
      navigator.vibrate?.([600, 200, 600, 200, 600]); // non supportato da iPhone
      document.body.classList.remove('lampeggia'); void document.body.offsetWidth;
      document.body.classList.add('lampeggia');
      avvisa('NUOVO MESSAGGIO da ' + d.nome, 0);
    }
    await sincronizza();
  };
}
async function sincronizza() {
  await aggiorna();
  if (pagina === 'chat') await caricaMessaggi();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { fermaDettatura(); fermaTrascrizione(); }
  else if (stato && pagina !== 'accesso') sincronizza();
});

/* ---------- Dettatura ---------- */
const Riconoscimento = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, attesa;
const AIUTO = 'Dettatura non disponibile qui. Tocca il campo Messaggio e usa il microfono della tastiera.';

function fermaDettatura() {
  clearTimeout(attesa);
  const r = rec; rec = null;
  if (r) { r.onresult = r.onend = r.onerror = r.onstart = null; r.abort(); }
  $('parla').textContent = '🎤 Parla';
  $('parla').setAttribute('aria-pressed', 'false');
}
function nonDisponibile() { fermaDettatura(); avvisa(AIUTO, 0); $('testo').focus(); }

function avviaDettatura() {
  let base = $('testo').value.trim();
  const r = rec = new Riconoscimento();
  r.lang = 'it-IT'; r.interimResults = true; r.continuous = false;
  r.onstart = () => clearTimeout(attesa);
  r.onresult = e => {
    const sentito = Array.from(e.results, x => x[0].transcript).join('');
    $('testo').value = (base + ' ' + sentito).trim();
    adatta();
    $('testo').scrollTop = $('testo').scrollHeight;
  };
  r.onerror = e => { if (!['no-speech', 'aborted'].includes(e.error)) nonDisponibile(); };
  r.onend = () => { // dopo ogni pausa riparte, finché non si tocca Stop
    base = $('testo').value.trim();
    try { r.start(); } catch { fermaDettatura(); }
  };
  $('parla').textContent = '⏹ Stop';
  $('parla').setAttribute('aria-pressed', 'true');
  attesa = setTimeout(nonDisponibile, 15000); // su alcuni iPhone non parte e non dà errori
  try { r.start(); navigator.vibrate?.(100); } catch { nonDisponibile(); }
}
$('parla').onclick = () => rec ? fermaDettatura() : Riconoscimento ? avviaDettatura() : nonDisponibile();
$('testo').addEventListener('input', () => rec && fermaDettatura());

$('invia').onclick = async () => {
  fermaDettatura();
  const testo = $('testo').value.trim();
  if (!testo) return avvisa('Il messaggio è vuoto');
  $('invia').disabled = true;
  try {
    await api('/api/messaggi', { a: con.id, testo });
    $('testo').value = ''; chiudiSchermo(); avvisa('MESSAGGIO INVIATO', 4000); navigator.vibrate?.(150);
    await sincronizza();
  } finally { $('invia').disabled = false; }
};

/* ---------- Trascrizione (non inviata e non salvata) ---------- */
let trascrittore = null, schermoAcceso = null, attesaTrascrizione;
const NO_TRASCRIZIONE = 'Trascrizione non disponibile su questo telefono o interrotta.';
function fermaTrascrizione() {
  clearTimeout(attesaTrascrizione);
  const r = trascrittore; trascrittore = null;
  if (r) { r.onresult = r.onend = r.onerror = r.onstart = null; r.abort(); }
  schermoAcceso?.release().catch(() => {}); schermoAcceso = null;
  $('ascolta').textContent = '▶ Avvia';
  $('ascolta').setAttribute('aria-pressed', 'false');
}
function errore() { fermaTrascrizione(); avvisa(NO_TRASCRIZIONE, 0); }
async function avviaTrascrizione() {
  if (!Riconoscimento) return errore();
  let base = $('trascritto').textContent;
  const r = trascrittore = new Riconoscimento();
  r.lang = 'it-IT'; r.interimResults = true; r.continuous = false;
  r.onstart = () => clearTimeout(attesaTrascrizione);
  r.onresult = e => {
    const sentito = Array.from(e.results, x => x[0].transcript).join('');
    $('trascritto').textContent = (base + ' ' + sentito).trim().slice(-5000);
    $('trascritto').scrollTop = 1e9;
  };
  r.onerror = e => { if (!['no-speech', 'aborted'].includes(e.error)) errore(); };
  r.onend = () => { base = $('trascritto').textContent; try { r.start(); } catch { errore(); } };
  $('ascolta').textContent = '⏹ Stop';
  $('ascolta').setAttribute('aria-pressed', 'true');
  attesaTrascrizione = setTimeout(errore, 15000);
  try { r.start(); } catch { return errore(); }
  try { // lo schermo non deve spegnersi durante la lettura
    const blocco = await navigator.wakeLock?.request('screen');
    if (trascrittore === r) schermoAcceso = blocco; else blocco?.release();
  } catch {}
}
$('apriTrascrivi').onclick = () => { fermaDettatura(); mostra('trascrivi'); };
$('ascolta').onclick = () => trascrittore ? fermaTrascrizione() : avviaTrascrizione();
$('cancella').onclick = () => { fermaTrascrizione(); $('trascritto').textContent = ''; };

/* ---------- Notifiche ---------- */
const chiave = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function iscrivi() {
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription() ||
    await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chiave(stato.chiavePush) });
  await api('/api/iscrizione', sub.toJSON());
  $('attivaNotifiche').hidden = true;
}
$('attivaNotifiche').onclick = async () => {
  if (!('PushManager' in window) || !('Notification' in window))
    return avvisa('Su iPhone: Condividi, poi "Aggiungi alla schermata Home". Apri l\'app dalla nuova icona e riprova.', 0);
  if (await Notification.requestPermission() !== 'granted')
    return avvisa('Notifiche bloccate. Attivale nelle impostazioni del telefono.', 0);
  try { await iscrivi(); avvisa('Notifiche attivate'); }
  catch { avvisa('Non riesco ad attivare le notifiche'); }
};

/* ---------- Avvio ---------- */
async function entra() {
  await aggiorna(); mostra('contatti'); ascolta();
  if (window.Notification?.permission === 'granted') iscrivi().catch(() => {});
  const da = new URLSearchParams(location.search).get('chat');
  const c = stato.contatti.find(x => x.id === da);
  if (c) apriChat(c);
}
$('formAccesso').onsubmit = async e => {
  e.preventDefault();
  await api('/api/accesso', { codice: $('codice').value });
  $('codice').value = ''; await entra();
};
$('apriImpostazioni').onclick = () => { fermaDettatura(); precedente = pagina; mostra('impostazioni'); };
$('indietro').onclick = () => {
  fermaDettatura();
  if (pagina === 'impostazioni') { mostra(precedente); if (precedente === 'chat') caricaMessaggi(); }
  else { mostra('contatti'); aggiorna(); }
};
$('esci').onclick = async () => {
  const sub = await navigator.serviceWorker?.getRegistration().then(r => r?.pushManager?.getSubscription());
  await api('/api/esci', { endpoint: sub?.endpoint });
  await sub?.unsubscribe(); location.href = '/';
};

navigator.serviceWorker?.register('sw.js');
navigator.serviceWorker?.addEventListener('message', e => {
  const c = stato?.contatti.find(x => x.id === e.data.chat);
  if (c) apriChat(c);
});
aspetto();
entra().catch(() => mostra('accesso'));
