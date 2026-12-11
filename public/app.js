// App per Cristiani — front-end (Romanian)
// Shared data lives on the server (SQLite). Members never receive a role field.
let token = localStorage.getItem('token') || '';
let me = null;
const $ = (s) => document.querySelector(s);
const api = async (path, opts = {}) => {
  const r = await fetch(path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(opts.headers || {}) },
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Eroare de rețea.');
  return data;
};

function renderAuth() {
  const box = $('#authBox');
  if (me) {
    box.innerHTML = `<span>Bun venit, <b>${esc(me.name)}</b>!</span><button id="logoutBtn" class="btn-secondary">Ieșire</button>`;
    $('#logoutBtn').onclick = () => { token = ''; me = null; localStorage.removeItem('token'); location.reload(); };
    $('#tabs').hidden = false; $('#app').hidden = false;
    if (me.role === 'admin') $('#adminTab').hidden = false;
  } else {
    box.innerHTML = `
      <input id="loginEmail" type="email" placeholder="Email" autocomplete="email">
      <input id="loginPass" type="password" placeholder="Parolă" autocomplete="current-password">
      <button id="loginBtn" class="btn-primary">Intră</button>
      <button id="showRegBtn" class="btn-secondary">Creează cont</button>
      <span id="authMsg" class="muted"></span>
      <div id="regBox" hidden style="width:100%">
        <input id="regName" placeholder="Numele tău">
        <input id="regEmail" type="email" placeholder="Email">
        <input id="regPass" type="password" placeholder="Parolă (min. 6 caractere)">
        <button id="regBtn" class="btn-primary">Înregistrează-te</button>
        <p class="muted">Primul cont înregistrat devine administrator. Înregistrează-te primul!</p>
      </div>`;
    $('#showRegBtn').onclick = () => { $('#regBox').hidden = !$('#regBox').hidden; };
    $('#loginBtn').onclick = async () => {
      try { const d = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: $('#loginEmail').value, password: $('#loginPass').value }) }); setSession(d); }
      catch (e) { $('#authMsg').textContent = e.message; }
    };
    $('#regBtn').onclick = async () => {
      try { const d = await api('/api/auth/register', { method: 'POST', body: JSON.stringify({ name: $('#regName').value, email: $('#regEmail').value, password: $('#regPass').value }) }); setSession(d); }
      catch (e) { $('#authMsg').textContent = e.message; }
    };
  }
}
function setSession(d) { token = d.token; me = d.user; localStorage.setItem('token', token); location.reload(); }
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

document.querySelectorAll('#tabs button').forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll('#tabs button').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    document.querySelectorAll('.tab-panel').forEach((p) => (p.hidden = true));
    $('#tab-' + b.dataset.tab).hidden = false;
    if (b.dataset.tab === 'admin') loadAdmin();
  };
});

async function loadPublic() {
  try {
    const d = await api('/api/verse-of-the-day');
    $('#dailyVerse').textContent = '„' + d.verse.text + '”';
    $('#dailyRef').textContent = d.verse.reference;
    const s = await api('/api/settings/public');
    $('#donateBtn').href = s.paypal_url || 'https://www.paypal.com/donate';
    if (s.section1_title) { $('#section1Card').hidden = false; $('#section1Title').textContent = s.section1_title; $('#section1Content').textContent = s.section1_content; }
    if (s.section2_title) { $('#section2Card').hidden = false; $('#section2Title').textContent = s.section2_title; $('#section2Content').textContent = s.section2_content; }
    if (s.button1_label) { const b = $('#customBtn1'); b.hidden = false; b.textContent = s.button1_label; b.href = s.button1_url || '#'; b.target = '_blank'; }
    if (s.button2_label) { const b = $('#customBtn2'); b.hidden = false; b.textContent = s.button2_label; b.href = s.button2_url || '#'; b.target = '_blank'; }
  } catch (e) { $('#dailyVerse').textContent = 'Nu s-a putut încărca versetul.'; }
}
async function loadAll() {
  if (!me) return;
  const verses = await api('/api/verses');
  $('#verseList').innerHTML = verses.verses.map((v) => `<p>„${esc(v.text)}” — <b>${esc(v.reference)}</b></p>`).join('');
  const prayers = await api('/api/prayers');
  $('#prayerList').innerHTML = prayers.prayers.map((p) => `<h3>${esc(p.title)}</h3><p>${esc(p.text)}</p>`).join('');
  const events = await api('/api/events');
  $('#eventList').innerHTML = events.events.map((e) => `<li><b>${esc(e.title)}</b> — ${esc(e.date)}<br>${esc(e.description || '')}</li>`).join('') || '<li>Niciun eveniment deocamdată.</li>';
  const music = await api('/api/music');
  $('#musicList').innerHTML = music.music.map((m) => `<li><button class="btn-secondary" onclick="playTrack('/uploads/${esc(m.filename)}','${esc(m.title)}')">▶ ${esc(m.title)}</button></li>`).join('') || '<li>Nicio melodie încărcată încă.</li>';
  const msgs = await api('/api/messages');
  $('#msgList').innerHTML = msgs.messages.map((m) => `<li><b>${esc(m.author)}</b> <span class="muted">${esc(m.created_at)}</span><br>${esc(m.text)}</li>`).join('') || '<li>Niciun mesaj încă.</li>';
  const reqs = await api('/api/prayer-requests');
  $('#prayerReqList').innerHTML = reqs.requests.map((r) => `<li><b>${esc(r.display_author || r.author)}</b>${r.anonymous ? ' <span class="muted">(anonim)</span>' : ''}<br>${esc(r.text)}${r.reason ? `<br><i>Motiv: ${esc(r.reason)}</i>` : ''}<br><button class="btn-secondary" onclick="prayFor(${r.id}, this)">🙏 M-am rugat (${r.prayed_count})</button></li>`).join('') || '<li>Nicio cerere deocamdată.</li>';
  await initBible();
  const prog = await api('/api/reading');
  $('#readingList').innerHTML = prog.progress.length ? 'Capitole citite: ' + prog.progress.map((p) => `${esc(p.book)} ${p.chapter}`).join(', ') : 'Niciun capitol marcat încă.';
}
// ---- Biblia Cornilescu: carte / capitol / verset ----
// Butonul "📖 Biblia" de pe Acasă deschide tab-ul Biblie; selectoarele aleg
// cartea (toate cele 66), capitolul (doar cele valide pentru carte) și
// versetul (sare la verset și îl evidențiază în capitol).
let bibleBooks = null, bibleBookId = 1, bibleChapter = 1, bibleVerse = 0;
async function loadBibleBooks() {
  if (bibleBooks) return bibleBooks;
  const d = await api('/api/bible/books');
  bibleBooks = d.books;
  $('#bookSel').innerHTML = bibleBooks.map((b) => `<option value="${b.id}">${esc(b.name)}</option>`).join('');
  $('#bookSel').value = String(bibleBookId);
  return bibleBooks;
}
function fillChapterSel() {
  const book = bibleBooks.find((b) => b.id === bibleBookId);
  $('#chapSel').innerHTML = Array.from({ length: book.chapters }, (_, i) => `<option value="${i + 1}">Capitolul ${i + 1}</option>`).join('');
  $('#chapSel').value = String(bibleChapter);
}
function highlightVerse() {
  document.querySelectorAll('.bible-verse').forEach((el) => el.classList.remove('bible-verse-hl'));
  if (!bibleVerse) return;
  const el = document.getElementById('bible-v-' + bibleVerse);
  if (el) { el.classList.add('bible-verse-hl'); el.scrollIntoView({ block: 'center' }); }
}
async function loadBibleChapter() {
  fillChapterSel();
  const d = await api(`/api/bible/${bibleBookId}/${bibleChapter}`);
  $('#verseSel').innerHTML = '<option value="0">— tot capitolul —</option>' + d.verses.map((v) => `<option value="${v.n}">Versetul ${v.n}</option>`).join('');
  $('#verseSel').value = String(bibleVerse);
  $('#bibleRef').textContent = `${d.book} ${d.chapter}`;
  $('#bibleText').innerHTML = d.verses.map((v) => `<p id="bible-v-${v.n}" class="bible-verse"><span class="bible-num">${v.n}</span> ${esc(v.text)}</p>`).join('');
  $('#bibleMsg').textContent = '';
  highlightVerse();
}
async function initBible() {
  // Deep link: #biblie-<carte>-<capitol>[-<verset>] (de la butonul Distribuie)
  if (!window._bibleHashRead) {
    window._bibleHashRead = true;
    const m = location.hash.match(/^#biblie-(\d+)-(\d+)(?:-(\d+))?$/);
    if (m) { bibleBookId = Number(m[1]); bibleChapter = Number(m[2]); bibleVerse = m[3] ? Number(m[3]) : 0; }
  }
  try {
    await loadBibleBooks();
    if (window._bibleWired) { await loadBibleChapter(); return; }
    window._bibleWired = true;
    $('#bookSel').onchange = async () => { bibleBookId = Number($('#bookSel').value); bibleChapter = 1; bibleVerse = 0; await loadBibleChapter(); };
    $('#chapSel').onchange = async () => { bibleChapter = Number($('#chapSel').value); bibleVerse = 0; await loadBibleChapter(); };
    $('#verseSel').onchange = () => { bibleVerse = Number($('#verseSel').value); highlightVerse(); };
    $('#prevChapBtn').onclick = async () => {
      if (bibleChapter > 1) bibleChapter--;
      else if (bibleBookId > 1) { bibleBookId--; bibleChapter = bibleBooks.find((b) => b.id === bibleBookId).chapters; }
      else return;
      bibleVerse = 0; $('#bookSel').value = String(bibleBookId); await loadBibleChapter();
    };
    $('#nextChapBtn').onclick = async () => {
      const book = bibleBooks.find((b) => b.id === bibleBookId);
      if (bibleChapter < book.chapters) bibleChapter++;
      else if (bibleBookId < bibleBooks.length) { bibleBookId++; bibleChapter = 1; }
      else return;
      bibleVerse = 0; $('#bookSel').value = String(bibleBookId); await loadBibleChapter();
    };
    $('#shareBibleBtn').onclick = async () => {
      const book = bibleBooks.find((b) => b.id === bibleBookId);
      const ref = bibleVerse ? `${book.name} ${bibleChapter}:${bibleVerse}` : `${book.name} ${bibleChapter}`;
      let text = `${ref} — Biblia Cornilescu, App per Cristiani`;
      if (bibleVerse) {
        const el = document.getElementById('bible-v-' + bibleVerse);
        if (el) text = `„${el.textContent.replace(/^\d+\s*/, '')}” — ${ref}, App per Cristiani`;
      }
      const url = `${location.origin}${location.pathname}#biblie-${bibleBookId}-${bibleChapter}${bibleVerse ? '-' + bibleVerse : ''}`;
      await shareLink('App per Cristiani — ' + ref, text, url, $('#bibleMsg'));
    };
    await loadBibleChapter();
  } catch (e) { $('#bibleMsg').textContent = 'Biblia nu s-a putut încărca.'; }
}
// ---- Distribuie (Share) ----
// Butonul principal distribuie APLICAȚIA (linkul ei). În tab-ul Biblie,
// butonul Distribuie trimite referința curentă (carte, capitol, verset) cu
// tot cu link — linkul deschide direct pasajul respectiv.
// Pe telefon folosește meniul nativ de distribuire (WhatsApp, Facebook...);
// altfel copiază linkul, ca să-l lipească utilizatorul oriunde.
async function shareLink(title, text, url, msgEl) {
  const setMsg = (m) => { if (msgEl) msgEl.textContent = m; };
  if (navigator.share) {
    try { await navigator.share({ title, text, url }); setMsg('Mulțumim pentru distribuire!'); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  const full = text ? text + '\n' + url : url;
  try { await navigator.clipboard.writeText(full); setMsg('Link copiat! Îl poți lipi oriunde (WhatsApp, Facebook, mesaj).'); }
  catch {
    try {
      const ta = document.createElement('textarea'); ta.value = full; document.body.appendChild(ta); ta.select();
      document.execCommand('copy'); ta.remove(); setMsg('Link copiat! Îl poți lipi oriunde (WhatsApp, Facebook, mesaj).');
    } catch { setMsg('Copiază linkul: ' + url); }
  }
}
window.playTrack = (src, title) => { const a = $('#player'); a.src = src; a.play(); };
window.prayFor = async (id, btn) => { await api('/api/prayer-requests/' + id + '/pray', { method: 'POST', body: '{}' }); btn.textContent = '🙏 M-am rugat ✓'; loadAll(); };

$('#fishBtn').onclick = async () => {
  $('#fishResult').hidden = true; $('#fishStatus').textContent = 'Mreaja este în apă…';
  $('#lakeScene').classList.add('fishing'); $('#net').hidden = false; $('#ripple').hidden = false;
  // Client-side memory too: never ask for one of the last 5 verses again.
  let recentIds = [];
  try { recentIds = JSON.parse(localStorage.getItem('fishRecentIds') || '[]'); } catch {}
  try {
    const d = await api('/api/fish' + (recentIds.length ? '?exclude=' + recentIds.join(',') : ''));
    try {
      recentIds = [...recentIds, d.verse.id].slice(-5);
      localStorage.setItem('fishRecentIds', JSON.stringify(recentIds));
    } catch {}
    setTimeout(() => {
      $('#lakeScene').classList.remove('fishing'); $('#net').hidden = true; $('#ripple').hidden = true;
      $('#fishVerse').textContent = '„' + d.verse.text + '”'; $('#fishRef').textContent = d.verse.reference;
      $('#fishEnc').textContent = d.encouragement; $('#fishResult').hidden = false; $('#fishStatus').textContent = '';
    }, 2200);
  } catch (e) { $('#fishStatus').textContent = e.message; }
};
$('#msgBtn').onclick = async () => { try { await api('/api/messages', { method: 'POST', body: JSON.stringify({ text: $('#msgText').value }) }); $('#msgText').value = ''; loadAll(); } catch (e) { alert(e.message); } };
$('#prayerReqBtn').onclick = async () => { try { await api('/api/prayer-requests', { method: 'POST', body: JSON.stringify({ text: $('#prayerReqText').value, reason: $('#prayerReqReason').value, anonymous: $('#prayerReqAnon').checked }) }); $('#prayerReqText').value = ''; $('#prayerReqReason').value = ''; $('#prayerReqAnon').checked = false; alert('Cererea ta a apărut imediat în lista comunității.'); loadAll(); } catch (e) { alert(e.message); } };
$('#markReadBtn').onclick = async () => { try { const book = bibleBooks ? bibleBooks.find((b) => b.id === Number($('#bookSel').value)) : null; await api('/api/reading', { method: 'POST', body: JSON.stringify({ book: book ? book.name : $('#bookSel').value, chapter: Number($('#chapSel').value) }) }); $('#readingMsg').textContent = 'Bravo! Capitol marcat ca citit.'; loadAll(); } catch (e) { alert(e.message); } };
$('#openBibleBtn').onclick = () => { document.querySelector('#tabs button[data-tab="biblie"]').click(); };
$('#shareAppBtn').onclick = async () => {
  await shareLink('App per Cristiani', 'App per Cristiani — Dimineață pe lac: Cuvânt, rugăciune și comunitate.', location.origin + location.pathname, $('#shareMsg'));
};

async function loadAdmin() {
  const s = await api('/api/settings/public');
  $('#setPaypal').value = s.paypal_url; $('#setS1T').value = s.section1_title; $('#setS1C').value = s.section1_content;
  $('#setS2T').value = s.section2_title; $('#setS2C').value = s.section2_content;
  $('#setB1L').value = s.button1_label; $('#setB1U').value = s.button1_url; $('#setB2L').value = s.button2_label; $('#setB2U').value = s.button2_url;
  // Versetul zilei (doar admin): arată versetul curent și lista din bibliotecă.
  const dv = await api('/api/verse-of-the-day');
  $('#currentDailyVerse').textContent = dv.verse.reference + ' — ' + (dv.source === 'admin' ? '(setat de tine)' : '(rotație automată)');
  const verses = await api('/api/verses');
  $('#dailyVerseSel').innerHTML = '<option value="">— alege —</option>' + verses.verses.map((v) => `<option value="${v.id}">${esc(v.reference)}</option>`).join('');
  const users = await api('/api/admin/users');
  $('#userList').innerHTML = users.users.map((u) => `<li>${esc(u.name)} — ${esc(u.email)} (${u.active ? 'activ' : 'dezactivat'}) <button class="btn-secondary" onclick="toggleUser(${u.id}, ${u.active ? 0 : 1})">${u.active ? 'Dezactivează' : 'Activează'}</button> <button class="btn-secondary" onclick="deleteUser(${u.id})">Șterge</button></li>`).join('');
  const reqs = await api('/api/prayer-requests');
  // Adminul vede cine a trimis chiar și cererile anonime; nu mai există buton
  // de aprobare — cererile apar imediat, adminul poate doar șterge.
  $('#adminReqList').innerHTML = reqs.requests.map((r) => `<li><b>${esc(r.anonymous ? 'Anonim (trimis de: ' + (r.submitter || r.author) + ')' : r.author)}</b>: ${esc(r.text)}${r.reason ? `<br><i>Motiv: ${esc(r.reason)}</i>` : ''} <span class="muted">🙏 ${r.prayed_count}</span> <button class="btn-secondary" onclick="deleteReq(${r.id})">Șterge</button></li>`).join('') || '<li>Nicio cerere.</li>';
}
window.toggleUser = async (id, active) => { await api('/api/admin/users/' + id + '/active', { method: 'POST', body: JSON.stringify({ active }) }); loadAdmin(); };
window.deleteUser = async (id) => { if (confirm('Ștergi acest utilizator?')) { await api('/api/admin/users/' + id, { method: 'DELETE' }); loadAdmin(); } };
window.deleteReq = async (id) => { await api('/api/admin/prayer-requests/' + id, { method: 'DELETE' }); loadAdmin(); };
$('#saveSettingsBtn').onclick = async () => {
  try { await api('/api/admin/settings', { method: 'POST', body: JSON.stringify({ paypal_url: $('#setPaypal').value, section1_title: $('#setS1T').value, section1_content: $('#setS1C').value, section2_title: $('#setS2T').value, section2_content: $('#setS2C').value, button1_label: $('#setB1L').value, button1_url: $('#setB1U').value, button2_label: $('#setB2L').value, button2_url: $('#setB2U').value }) }); $('#settingsMsg').textContent = 'Setări salvate.'; loadPublic(); }
  catch (e) { alert(e.message); }
};
$('#saveDailyVerseBtn').onclick = async () => {
  if (!me || me.role !== 'admin') return alert('Doar administratorul poate seta versetul zilei.');
  try {
    const body = $('#dailyVerseRef').value.trim() && $('#dailyVerseText').value.trim()
      ? { reference: $('#dailyVerseRef').value, text: $('#dailyVerseText').value }
      : { verse_id: Number($('#dailyVerseSel').value) };
    await api('/api/admin/verse-of-the-day', { method: 'POST', body: JSON.stringify(body) });
    $('#dailyVerseMsg').textContent = 'Versetul zilei a fost setat. Toți vizitatorii îl văd acum.';
    $('#dailyVerseRef').value = ''; $('#dailyVerseText').value = '';
    loadPublic(); loadAdmin();
  } catch (e) { alert(e.message); }
};
$('#clearDailyVerseBtn').onclick = async () => {
  await api('/api/admin/verse-of-the-day', { method: 'DELETE' });
  $('#dailyVerseMsg').textContent = 'Revenit la rotația automată.'; loadPublic(); loadAdmin();
};
$('#uploadMusicBtn').onclick = async () => {
  if (!me || me.role !== 'admin') return alert('Doar administratorul poate încărca muzică.');
  const f = $('#musicFile').files[0]; if (!f) return alert('Alegeți un fișier audio.');
  const fd = new FormData(); fd.append('audio', f); fd.append('title', $('#musicTitle').value || f.name);
  const r = await fetch('/api/admin/music/upload', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: fd });
  const d = await r.json(); $('#uploadMsg').textContent = r.ok ? 'Melodie încărcată.' : (d.error || 'Eroare.'); if (r.ok) loadAll();
};
$('#addEventBtn').onclick = async () => { try { await api('/api/admin/events', { method: 'POST', body: JSON.stringify({ title: $('#evTitle').value, date: $('#evDate').value, description: $('#evDesc').value }) }); loadAll(); } catch (e) { alert(e.message); } };

// Init
(async () => {
  if (token) { try { me = (await api('/api/auth/me')).user; } catch { token = ''; localStorage.removeItem('token'); } }
  renderAuth(); loadPublic(); if (me) { await loadAll(); if (/^#biblie-\d+-\d+/.test(location.hash)) document.querySelector('#tabs button[data-tab="biblie"]').click(); }
})();
