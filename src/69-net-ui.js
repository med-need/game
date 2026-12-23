// =====================================================================
//  SCREENS OF THE ONLINE ROOM: name and car, the room itself, waiting
// =====================================================================
const NET_ERRORS = {
  nosite: 'Гра з друзями працює лише на сайті. У завантаженому файлі або без room.php поруч її немає.',
  offline: 'Немає зв\'язку із сайтом. Перевірте інтернет.',
  noroom: 'Такої кімнати немає. Перевірте код або попросіть нове посилання.',
  full: 'У кімнаті вже четверо гравців.',
  busy: 'Забагато охочих одночасно. Спробуйте за хвилину.',
  nohost: 'Господар кімнати не відповів. Попросіть відкрити гру й зайдіть ще раз.',
  nat: 'Не вдалося з\'єднатися напряму. Так буває в мобільних мережах: спробуйте Wi-Fi або нехай кімнату створить хтось інший.',
  version: 'У вас і господаря різні версії гри. Оновіть сторінку обоє.',
  closed: 'Господар закрив кімнату.'
};
const NUI = { open: false, code: '', status: '', error: '', copied: false };
const inviteLink = () => `${location.origin}${location.pathname}?room=${NET.code}`;
function netNote(text) { $('net-note').textContent = text; $('net-note').hidden = !text; }
function openNet() { NUI.open = true; $('net-modal').style.display = 'flex'; renderNet(); }
function closeNet() { NUI.open = false; $('net-modal').style.display = 'none'; }
function netStatus(text) { NUI.error = ''; NUI.status = text; openNet(); }
function netFailed(why) { NET.joining = null; if (why === 'closed' || why === 'noroom') NUI.code = ''; NUI.error = NET_ERRORS[why] || 'Щось пішло не так. Спробуйте ще раз.'; openNet(); }
// a link with a room in it opens the right screen at once
function openInvite() {
  const code = (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
  if (code) { NUI.code = code; openNet(); }
}

const segHtml = (act, list, on) => `<div class="seg">${list.map(([v, name]) => `<button data-act="${act}" data-arg="${v}" class="${String(v) === String(on) ? 'on' : ''}">${name}</button>`).join('')}</div>`;
const myCarHtml = () => segHtml('car', CAR_CLASSES.map((c, i) => [i, carName(i)]), SETTINGS.carClass) + `<div class="swatches">${PLAYER_COLORS.map((c, i) => c.cost ? '' : swatch(c, `data-act="color" data-arg="${i}" aria-label="Колір ${i + 1}"`, i === ((NET.players.find(p => p.seat === NET.seat) || {}).color ?? SETTINGS.color) ? 'on' : '')).join('')}</div>`;
function renderNet() {
  if (!NUI.open) return;
  const typed = $('net-name'); if (typed) SETTINGS.netName = typed.value;
  const box = $('net-card'), top = box.scrollTop, focus = document.activeElement && document.activeElement.id;
  box.innerHTML = NET.role ? lobbyHtml() : NET.joining ? `<div class="m-head"><h2>Гра з друзями</h2><p class="sub">${NUI.status}</p></div><div class="btns"><button class="ghost" data-act="cancel">Скасувати</button></div>` : doorHtml();
  box.scrollTop = top; if (focus && $(focus) && box.contains($(focus))) $(focus).focus();
}
function doorHtml() {
  const name = SETTINGS.netName === undefined ? (CAREER ? CAREER.name : '') : SETTINGS.netName, code = NUI.code;
  return `<div class="m-head"><h2>Гра з друзями</h2><p class="sub">${code ? `Вас запросили в кімнату ${esc(code)}.` : 'Перегони на 2–4 гравців, без реєстрації. Створіть кімнату й надішліть друзям посилання.'}</p></div>
    <div class="net-side">${NUI.error ? `<p class="net-err">${NUI.error}</p>` : ''}
    <label class="fld">Ваше ім'я<input id="net-name" maxlength="14" autocomplete="off" enterkeyhint="done" placeholder="Як вас бачитимуть друзі" value="${esc(name)}"></label>
    ${myCarHtml()}
    <div class="net-code"><input id="net-code" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Код кімнати" placeholder="Код кімнати" value="${esc(code)}"><button class="${code ? 'primary' : 'ghost'}" data-act="join">Зайти</button></div></div>
    <div class="btns"><button class="${code ? 'ghost' : 'primary'}" data-act="create">Створити кімнату</button><button class="ghost" data-act="close">Назад</button></div>`;
}
function lobbyHtml() {
  const c = NET.cfg, host = isHost(), P = NET.players, n = P.length;
  if (!c || !n) return `<div class="m-head"><h2>Кімната ${esc(NET.code)}</h2><p class="sub">Заходимо…</p></div><div class="btns"><button class="ghost" data-act="leave">Вийти</button></div>`;
  const rows = P.map(p => { const k = PLAYER_COLORS[p.color]; return `<li><i style="background:linear-gradient(135deg,${cssHex(k.p)} 55%,${cssHex(k.a)} 55%)"></i><b>${esc(p.name)}</b><span>${carName(p.cls)}${p.seat === 0 ? ', господар' : p.ping ? `, ${p.ping} мс` : ''}${p.seat === NET.seat ? ', ви' : ''}</span></li>`; }).join('');
  const bots = c.bots ? `${c.bots} ${c.bots === 1 ? 'бот' : 'боти'}` : 'без ботів', free = NET_SEATS - n;
  const rules = host ? `<div class="opts">
      <label>Траса</label>${segHtml('track', Object.entries(TRACK_DEFS).map(([id, t]) => [id, t.name.replace('Крижане Кільце', 'Кільце')]), c.track)}
      <label>Боти</label>${segHtml('bots', [0, 1, 2, 3, 4].map(k => [k, k]), c.bots)}
      <label>Кола</label>${segHtml('laps', [2, 3, 5].map(k => [k, k]), c.laps)}
      <label>Час доби</label>${segHtml('tod', [['day', 'День'], ['sunset', 'Захід'], ['night', 'Ніч']], c.tod)}
      <label>Складність</label>${segHtml('difficulty', [['easy', 'Легко'], ['normal', 'Норма'], ['hard', 'Хардкор']], c.difficulty)}</div>`
    : `<p class="mut">${TRACK_DEFS[c.track].name}, ${c.laps} ${c.laps < 5 ? 'кола' : 'кіл'}, ${bots}, ${TOD_NAMES[c.tod]}. Заїзд обирає господар.</p>`;
  return `<div class="m-head"><h2>Кімната ${esc(NET.code)}</h2><p class="sub">${host ? 'Не закривайте й не згортайте гру під час заїзду: кімната тримається на вас.' : NET.busy ? 'Заїзд уже триває, ви поїдете в наступному.' : 'Старт дає господар.'}</p></div>
    <div class="net-side"><ul class="net-l">${rows}${free ? `<li class="free"><i></i>Вільних місць: ${free}</li>` : ''}</ul>
    ${host && free ? `<div class="net-invite"><button class="${n > 1 ? 'ghost' : 'primary'}" data-act="invite">${NUI.copied ? 'Посилання скопійовано' : 'Запросити за посиланням'}</button></div>` : ''}
    ${rules}${myCarHtml()}</div>
    <div class="btns">${host ? `<button class="primary" data-act="start" ${n > 1 ? '' : 'disabled'}>${n > 1 ? 'Старт' : 'Чекаємо на друзів'}</button>` : ''}<button class="ghost" data-act="leave">Вийти</button></div>`;
}
async function invite() {
  const url = inviteLink();
  if (CONFIG.isTouch && navigator.share) { try { await navigator.share({ title: 'Зимове Ралі 3D', text: 'Заходь на перегони', url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(url); }
  catch (e) { const t = document.createElement('textarea'); t.value = url; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); }
  NUI.copied = true; renderNet(); setTimeout(() => { NUI.copied = false; renderNet(); }, 2500);
}
// the player's look goes to everybody in the room
function sendCard() { saveSettings(); syncMenu(); if (!careerTab()) refreshPlayerCar(); if (isHost()) shareRoom(); else if (NET.role) { tell(hostLink(), { k: 'card', card: myCard() }); renderNet(); } else renderNet(); }
function setRule(key, v) { NET.cfg[key] = v; SETTINGS.net = NET.cfg; saveSettings(); shareRoom(); }
function readDoor() {
  const n = $('net-name'); SETTINGS.netName = n.value.replace(/\s+/g, ' ').trim(); saveSettings();
  if (!SETTINGS.netName) { n.classList.add('miss'); n.placeholder = 'Спершу напишіть ім\'я'; n.focus(); return false; }
  audio.init(); audio.resume(); return true;
}
// closing the room brings the menu back to the player's own choice of map and rules
function backToMenu() { leaveRoom(); closeNet(); NUI.code = NUI.error = ''; if (location.search) history.replaceState(null, '', location.pathname); if (!careerTab()) { setMode(SETTINGS.mode); applyTimeOfDay(SETTINGS.tod); if (TRACK.id !== SETTINGS.track) setTrack(SETTINGS.track); } }
const NET_ACTS = {
  car(v) { SETTINGS.carClass = +v; sendCard(); }, color(v) { SETTINGS.color = +v; sendCard(); },
  create() { if (readDoor()) createRoom(); },
  join() {
    const c = $('net-code'), code = c.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!readDoor()) return;
    if (code.length !== 5) { c.classList.add('miss'); c.focus(); return; }
    NUI.code = code; joinRoom(code);
  },
  cancel() { leaveRoom(); NUI.error = ''; renderNet(); }, close: backToMenu, leave: backToMenu, invite, start: startNetRace,
  track: (v) => setRule('track', v), bots: (v) => setRule('bots', +v), laps: (v) => setRule('laps', +v), tod: (v) => setRule('tod', v), difficulty: (v) => setRule('difficulty', v)
};
$('btn-net').addEventListener('click', () => { NUI.error = ''; openNet(); });
$('net-card').addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) NET_ACTS[b.dataset.act](b.dataset.arg); });
$('net-card').addEventListener('keydown', (e) => { if (e.code === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); if (NUI.code || $('net-code').value) NET_ACTS.join(); else e.target.blur(); } });
