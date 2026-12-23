// =====================================================================
//  CAREER SCREENS: sign-up, events, garage, rating, results
// =====================================================================
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
const carName = (i) => CAR_CLASSES[i].name[0] + CAR_CLASSES[i].name.slice(1).toLowerCase();
const coins = (n) => `<span class="coin">${num(n)}</span>`;
const starSvg = (on, cls) => `<svg class="star ${on ? 'on' : ''} ${cls || ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.5 2.9 6.3 6.8.8-5 4.7 1.3 6.8L12 17.7l-6 3.4 1.3-6.8-5-4.7 6.8-.8z"/></svg>`;
const starRow = (mask) => `<span class="stars" aria-label="Зірок: ${starCount(mask)} з 3">${[0, 1, 2].map(i => starSvg(mask >> i & 1)).join('')}</span>`;
const swatch = (c, attrs, cls) => `<button class="sw ${cls || ''}" ${attrs} style="background:linear-gradient(135deg,${cssHex(c.p)} 55%,${cssHex(c.a)} 55%)"></button>`;
const placeText = (e, round) => { const s = e.rounds[round || 0], many = e.field ? `, ${e.field + 1} авто` : ''; return s.mode === 'arena' ? `${s.rule === 'doom' ? 'Судний день, ' : ''}${ARENAS[s.arena].full || `${ARENAS[s.arena].name} арена`}, ${s.laps} хв${many}` : s.mode === 'knockout' ? `Вибування, ${TRACK_DEFS[s.track].name}${many}` : `${TRACK_DEFS[s.track].name}, ${s.laps} ${s.laps < 5 ? 'кола' : 'кіл'}${many}`; };
const TOD_NAMES = { day: 'день', sunset: 'захід', night: 'ніч' };

const CUI = { tab: 'events', event: null, rival: null, car: null, resetArmed: false, league: null };
const DRAFT = { name: '', team: '', num: 77, car: 1, color: 0 };
const careerTab = () => SETTINGS.tab === 'career';

// what the player's car looks like right now: quick race, sign-up form, own career car, or a rival looked at in the rating
function playerSpec() {
  const make = (car, color, extra, up) => { const c = PLAYER_COLORS[color] || PLAYER_COLORS[0]; return { prof: { name: 'Ви', primary: c.p, accent: c.a, hex: '#ff6b2c', ...extra }, cls: tunedClass(CAR_CLASSES[car], up), key: JSON.stringify([car, color, extra, up]) }; };
  if (NET.race) { const f = NET.race.me; return make(f.cls, f.color, { name: f.name, team: f.name, num: f.nid + 1 }); }
  if (!careerTab()) return make(SETTINGS.carClass, SETTINGS.color, {});
  if (!CAREER) return make(DRAFT.car, DRAFT.color, { num: DRAFT.num, team: DRAFT.team });
  if (STATE.phase === 'menu' && CUI.tab === 'rating' && CUI.rival) { const p = rivalProfile(CUI.rival); return { prof: p, cls: p.cls, key: 'rival-' + p.id }; }
  const id = (STATE.phase === 'menu' && CUI.car) || CAREER.car, look = { name: CAREER.name, team: CAREER.team, num: CAREER.num, livery: CAREER.livery };
  return make(CAR_CLASSES.findIndex(c => c.id === id), CAREER.color, look, CAREER.cars[id] || noUpgrades());
}
function refreshPlayerCar() { if (player && player.specKey !== playerSpec().key) rebuildPlayer(); }

function openCareer() {
  SETTINGS.tab = 'career'; saveSettings(); syncMenu(); renderCareer(); refreshPlayerCar();
}
function closeCareer(mode) { // to quick races: bring back the player's own choice of map, time and rules
  SETTINGS.tab = 'quick';
  pickMode(mode); applyTimeOfDay(SETTINGS.tod); refreshPlayerCar();
  if (TRACK.id !== SETTINGS.track) setTrack(SETTINGS.track);
}

// ---------- the panel ----------
let renderedTab = '';
function renderCareer() {
  const box = $('career'), body = box.querySelector('.c-body'), key = CAREER ? CUI.tab : 'join', top = body && renderedTab === key ? body.scrollTop : 0;
  renderedTab = key;
  box.innerHTML = CAREER ? careerHead() + `<div class="c-body">${{ events: eventsHtml, garage: garageHtml, rating: ratingHtml, me: profileHtml }[CUI.tab]()}</div>` + careerFoot() : joinHtml();
  const nb = box.querySelector('.c-body'); if (nb) nb.scrollTop = top;
}
function joinHtml() {
  return `<div class="c-body join">
    <h2>Ваша кар'єра</h2>
    <p class="mut">У лізі вже ${ROSTER.length} гонщиків. Кожен має свою автівку, характер і рейтинг, заробляє й прокачується, як і ви. Починаєте з останнього місця.</p>
    <div class="crew">${ROSTER.map(r => faceHtml(r.id)).join('')}</div>
    <label class="fld">Ім'я або прізвисько<input id="j-name" maxlength="14" autocomplete="off" enterkeyhint="next" placeholder="Як вас бачитимуть суперники" value="${esc(DRAFT.name)}"></label>
    <div class="fld2"><label class="fld">Назва команди, напис на дверях<input id="j-team" maxlength="18" autocomplete="off" enterkeyhint="done" placeholder="Наприклад, Сніговий десант" value="${esc(DRAFT.team)}"></label>
    <label class="fld num">Номер<input id="j-num" inputmode="numeric" maxlength="2" value="${DRAFT.num}"></label></div>
    <div><div class="sec-t">Перше авто</div><div class="cars">${CAR_CLASSES.map((c, i) => `<button data-act="draft-car" data-arg="${i}" class="${i === DRAFT.car ? 'on' : ''}">${carName(i)}</button>`).join('')}</div>
    <p class="mut c-note">${CAR_CLASSES[DRAFT.car].desc}</p></div>
    <div class="swatches">${PLAYER_COLORS.map((c, i) => c.cost ? '' : swatch(c, `data-act="draft-color" data-arg="${i}" aria-label="Колір ${i + 1}"`, i === DRAFT.color ? 'on' : '')).join('')}</div>
  </div><div class="cta"><button class="primary" data-act="join">Почати кар'єру</button></div>`;
}
function careerHead() {
  const C = CAREER;
  return `<div class="c-head"><button class="c-me ${CUI.tab === 'me' ? 'on' : ''}" data-act="tab" data-arg="me" aria-label="Профіль">${faceHtml()}<b>${esc(C.name)}</b><span>${esc(C.team)}</span></button>
    <div class="c-nums">${coins(C.money)}<span class="c-st">${starSvg(true)}${totalStars()}</span><span>${playerPlace()}-е місце</span></div></div>
    <div class="seg c-tabs">${[['events', 'Етапи'], ['garage', 'Гараж'], ['rating', 'Рейтинг']].map(([id, n]) => `<button data-act="tab" data-arg="${id}" class="${CUI.tab === id ? 'on' : ''}">${n}</button>`).join('')}</div>`;
}
const setupIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" width="18" height="18"><path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/></svg>';
function careerFoot() {
  const e = currentEvent(), cup = CAREER.cup && CAREER.cup.id === e.id ? CAREER.cup : null, lock = eventLock(e);
  return `<div class="cta"><button class="ghost" data-act="setup" aria-label="Налаштування">${setupIcon}</button>
    <button class="primary" data-act="go" ${lock ? 'disabled' : ''}>${lock || (cup ? `${e.name}: заїзд ${cup.round + 1} з ${e.rounds.length}` : `Старт: ${e.name}`)}</button></div>`;
}

// ---------- events ----------
// the event on the start button: the chosen one, else the cup under way, else the first open one that is not finished
function currentEvent() {
  if (CUI.event) return eventById[CUI.event];
  if (CAREER.cup) return eventById[CAREER.cup.id];
  const open = EVENTS.filter(e => !eventLock(e));
  return open.find(e => !CAREER.stars[e.id]) || open.find(e => CAREER.stars[e.id] !== 7) || open[open.length - 1];
}
const rivalLine = (id) => {
  const r = rivalById[id], s = CAREER.rivals[id], a = attitude(s.feel);
  return `<li>${faceHtml(id)}<b>${r.name}</b><span>${carName(r.cls)}, ${a ? `<em class="${s.feel < 0 ? 'bad' : 'good'}">${a}</em>` : styleName(r)}</span><u>${s.rating}</u></li>`;
};
function eventsHtml() {
  const cur = currentEvent(), stars = totalStars();
  return LEAGUES.map((lg, i) => {
    const locked = stars < lg.need;
    const head = `<div class="lg-h"><b>${lg.name}</b><span>${locked ? `Відкриється за ${lg.need} ${starSvg(true)}, у вас ${stars}` : ''}</span></div>`;
    if (locked) return `<section class="lg off">${head}</section>`;
    return `<section class="lg">${head}${EVENTS.filter(e => e.lg === i).map(e => eventHtml(e, e === cur)).join('')}</section>`;
  }).join('');
}
// the place of the race, tinted when the race is at another time of day than the picture
const artOf = (e, round) => { const s = e.rounds[round] || e.rounds[0], k = s.mode === 'arena' ? (s.arena === 'snow' ? 'arena' : s.arena) : s.track; return `art-${k} tod-${s.tod}`; };
function eventHtml(e, open) {
  const mask = CAREER.stars[e.id] || 0, lock = eventLock(e), cup = CAREER.cup && CAREER.cup.id === e.id ? CAREER.cup : null;
  const where = isCup(e) ? `Кубок, заїздів: ${e.rounds.length}` : `${placeText(e)}, ${TOD_NAMES[e.rounds[0].tod]}`;
  const row = `<button class="ev ${open ? 'on' : ''}" data-act="event" data-arg="${e.id}" aria-expanded="${open}">${isCup(e) ? cupHtml(e.lg) : ''}<span class="ev-n"><b>${e.name}</b><small>${where}</small></span>${starRow(mask)}</button>`;
  if (!open) return row;
  const goals = starGoals(e).map((g, i) => `<li>${starSvg(mask >> i & 1)}${g}</li>`).join('');
  const rounds = isCup(e) ? `<ol class="rounds">${e.rounds.map((s, i) => `<li class="${cup && i < cup.round ? 'done' : ''}">${placeText(e, i)}, ${TOD_NAMES[s.tod]}</li>`).join('')}</ol>` : '';
  const table = cup ? `<p class="mut">Після ${cup.round}-го заїзду: ${Object.entries(cup.pts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, p]) => `${id === 'me' ? 'ви' : rivalById[id].name} ${p}`).join(', ')}</p>` : '';
  const other = CAREER.cup && isCup(e) && !cup ? `<p class="mut">Розпочатий «${eventById[CAREER.cup.id].name}» буде скасовано.</p>` : '';
  return `<div class="ev-box"><div class="ev-art ${artOf(e, cup ? cup.round : 0)}"></div>${row}<div class="ev-more">${rounds}${table}${lock ? `<p class="mut">${lock}.</p>` : ''}${other}
    <ul class="goals">${goals}</ul><p class="prize">Приз за перемогу ${coins(eventPrize(e))}${mask ? '<span class="mut">, за повтор половина</span>' : ''}</p>
    ${e.field ? `<div class="crew" aria-label="Суперники: ${eventField(e).map(id => rivalById[id].name).join(', ')}">${eventField(e).map(id => faceHtml(id)).join('')}</div>` : `<ul class="grid5" aria-label="Суперники">${eventField(e).map(rivalLine).join('')}</ul>`}</div></div>`;
}

// ---------- garage ----------
function garageHtml() {
  const C = CAREER, id = CUI.car || C.car, i = CAR_CLASSES.findIndex(c => c.id === id), up = C.cars[id];
  const cars = `<div class="cars">${CAR_CLASSES.map((c, k) => `<button data-act="car" data-arg="${c.id}" class="${c.id === id ? 'on' : ''}">${carName(k)}</button>`).join('')}</div><p class="mut c-note">${CAR_CLASSES[i].desc}</p>`;
  if (!up) return `${cars}<button class="buy wide" data-act="buy-car" data-arg="${id}" ${C.money < CAR_PRICE ? 'disabled' : ''}>Купити ${carName(i)} ${coins(CAR_PRICE)}</button><p class="mut">Прокачка в кожного авто своя.</p>`;
  const ups = UPGRADES.map(u => {
    const n = up[u.k], cost = UP_COST[n];
    return `<li><span><b>${u.name}</b><small>${u.gain}</small></span><span class="pips" aria-label="Рівень ${n} з ${UP_MAX}">${[0, 1, 2, 3, 4].map(p => `<i class="${p < n ? 'on' : ''}"></i>`).join('')}</span>
      ${n >= UP_MAX ? '<span class="max">Максимум</span>' : `<button class="buy" data-act="up" data-arg="${u.k}" ${C.money < cost ? 'disabled' : ''} aria-label="${u.name}, рівень ${n + 1}, ціна ${cost}">${coins(cost)}</button>`}</li>`;
  }).join('');
  const cols = PLAYER_COLORS.map((c, k) => `<span class="look">${swatch(c, `data-act="color" data-arg="${k}" aria-label="Колір ${k + 1}" ${c.cost && !C.colors.includes(k) && C.money < c.cost ? 'disabled' : ''}`, C.color === k ? 'on' : '')}<small>${c.cost && !C.colors.includes(k) ? num(c.cost) : ''}</small></span>`).join('');
  const livs = LIVERIES.map(l => { const own = C.liveries.includes(l.id); return `<button data-act="livery" data-arg="${l.id}" class="${C.livery === l.id ? 'on' : ''}" ${!own && C.money < l.cost ? 'disabled' : ''}>${l.name}${own ? '' : `<small>${num(l.cost)}</small>`}</button>`; }).join('');
  return `${cars}<ul class="ups">${ups}</ul><div class="sec-t">Колір</div><div class="looks">${cols}</div><div class="sec-t">Малюнок</div><div class="cars livs">${livs}</div>`;
}

// ---------- rating ----------
function ratingHtml() {
  const was = standings(true), rows = standings().map((x, i) => {
    const moved = was.findIndex(w => w.id === x.id) - i, arrow = moved > 0 ? `<em class="good">+${moved}</em>` : moved < 0 ? `<em class="bad">\u2212${-moved}</em>` : '<em></em>';
    if (x.id === null) return `<div class="rk me"><u>${i + 1}</u>${arrow}${faceHtml()}<span><b>${esc(CAREER.name)}</b><small>${esc(CAREER.team)}</small></span><strong>${x.rating}</strong></div>`;
    const r = rivalById[x.id], open = CUI.rival === x.id;
    return `<button class="rk ${open ? 'on' : ''}" data-act="rival" data-arg="${x.id}" aria-expanded="${open}"><u>${i + 1}</u>${arrow}${open ? '<i></i>' : faceHtml(r.id)}<span><b>${r.name}</b><small>${carName(r.cls)}, ${styleName(r)}</small></span><strong>${x.rating}</strong></button>${open ? rivalCard(r) : ''}`;
  }).join('');
  const news = CAREER.news.length ? `<div class="sec-t">Новини ліги</div><ul class="news">${CAREER.news.slice(0, 8).map(n => `<li>${esc(n.t)}</li>`).join('')}</ul>` : '';
  return `<div class="ranks">${rows}</div>${news}`;
}
function rivalCard(r) {
  const s = CAREER.rivals[r.id], a = attitude(s.feel), met = s.w + s.l;
  return `<div class="rv">${faceHtml(r.id)}<div><p>${r.full}, команда «${r.team}». ${r.bio}</p>
    <ul class="mini">${UPGRADES.map(u => `<li>${u.name}<b>${s.up[u.k]}</b></li>`).join('')}</ul>
    <p class="mut">${met ? `Ви попереду в ${s.l} з ${met} спільних заїздів.` : 'Ще не змагалися.'}${a ? ` Тепер ${a}.` : ''}</p></div></div>`;
}

// ---------- profile ----------
function profileHtml() {
  const C = CAREER;
  return `<label class="fld">Ім'я або прізвисько<input id="p-name" maxlength="14" autocomplete="off" value="${esc(C.name)}"></label>
    <div class="fld2"><label class="fld">Назва команди, напис на дверях<input id="p-team" maxlength="18" autocomplete="off" value="${esc(C.team)}"></label>
    <label class="fld num">Номер<input id="p-num" inputmode="numeric" maxlength="2" value="${C.num}"></label></div>
    <button class="ghost" data-act="save-me">Зберегти</button>
    <ul class="mini big"><li>Заїздів<b>${C.races}</b></li><li>Перемог<b>${C.wins}</b></li><li>Знищено<b>${C.kos}</b></li></ul>
    <div class="shelf">${EVENTS.filter(isCup).map(e => { const won = (C.stars[e.id] || 0) & 2; return `<div class="${won ? '' : 'off'}">${cupHtml(e.lg)}<small>${e.name}</small></div>`; }).join('')}</div>
    <p class="mut">Прогрес зберігається лише в цьому браузері. Якщо очистити його дані, кар'єра зникне.</p>
    <button class="ghost danger" data-act="reset">${CUI.resetArmed ? 'Точно стерти все? Натисніть ще раз' : 'Почати спочатку'}</button>`;
}

// ---------- actions ----------
const cleanName = (id, fallback) => ($(id).value.replace(/\s+/g, ' ').trim()) || fallback;
const cleanNum = (id) => clamp(parseInt($(id).value, 10) || 1, 1, 99);
function readDraft() { if ($('j-name')) Object.assign(DRAFT, { name: $('j-name').value, team: $('j-team').value, num: cleanNum('j-num') }); }
const bought = (ok) => { if (ok) { audio.init(); audio.resume(); audio.playBonus(); } };
const CAREER_ACTIONS = {
  'draft-car': (i) => { readDraft(); DRAFT.car = +i; },
  'draft-color': (i) => { readDraft(); DRAFT.color = +i; },
  join() {
    readDraft(); const name = DRAFT.name.replace(/\s+/g, ' ').trim();
    if (!name) { const f = $('j-name'); f.classList.add('miss'); f.placeholder = 'Впишіть ім\'я'; f.focus(); return false; }
    newCareer({ ...DRAFT, name, team: DRAFT.team.replace(/\s+/g, ' ').trim() || 'Без команди' }); CUI.tab = 'events';
  },
  tab(id) { CUI.tab = id; CUI.rival = CUI.car = null; CUI.resetArmed = false; },
  event(id) { CUI.event = id; },
  rival(id) { CUI.rival = CUI.rival === id ? null : id; },
  car(id) { if (CAREER.cars[id]) { CAREER.car = id; CUI.car = null; saveCareer(); } else CUI.car = id; },
  'buy-car': (id) => { bought(buyCar(id)); CUI.car = null; },
  up: (k) => bought(buyUpgrade(k)),
  color: (i) => { buyLook('color', +i); },
  livery: (id) => { buyLook('livery', id); },
  'save-me': () => { Object.assign(CAREER, { name: cleanName('p-name', CAREER.name), team: cleanName('p-team', CAREER.team), num: cleanNum('p-num') }); saveCareer(); },
  reset() { if (!CUI.resetArmed) { CUI.resetArmed = true; return; } resetCareer(); Object.assign(CUI, { tab: 'events', event: null, rival: null, car: null, resetArmed: false }); },
  setup() { openSetup(true); return false; },
  go() { startEvent(currentEvent().id); return false; }
};
$('career').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-act]'); if (!b || b.disabled) return;
  if (CAREER_ACTIONS[b.dataset.act](b.dataset.arg) === false) return;
  const act = b.dataset.act, arg = b.dataset.arg;
  renderCareer(); refreshPlayerCar();
  const again = document.querySelector(`#career [data-act="${act}"]${arg ? `[data-arg="${arg}"]` : ''}`); if (again) again.focus({ preventScroll: true }); // the panel was redrawn
});
$('career').addEventListener('keydown', (ev) => {
  if (ev.key !== 'Enter' || ev.target.tagName !== 'INPUT') return;
  ev.preventDefault();
  if (ev.target.id === 'j-name' && !DRAFT.team && !$('j-team').value) $('j-team').focus();
  else { ev.target.blur(); document.querySelector('#career [data-act="join"], #career [data-act="save-me"]').click(); }
});

function startEvent(id) {
  const e = eventById[id]; if (!e || eventLock(e)) return;
  const round = CAREER.cup && CAREER.cup.id === id ? CAREER.cup.round : 0;
  CUI.rival = CUI.car = null; RUN = { e, round }; holdSettings(e.rounds[round]);
  audio.init(); audio.resume(); // inside the tap, browsers insist on that
  const go = document.querySelector('#career [data-act="go"]'); if (go) go.textContent = 'Готуємо трасу';
  setTimeout(startRace, 30);
}

// ---------- results ----------
function finishArt(kind, cupLeague) { // 'win', 'wreck' or nothing
  const a = $('finish-art'); a.hidden = !kind; a.className = 'r-art art-' + kind; a.innerHTML = cupLeague === undefined ? '' : cupHtml(cupLeague);
}
function showCareerResult(out) {
  const { e } = out, n = out.rating[1] - out.rating[0], box = $('career-result');
  const sum = out.money.reduce((s, m) => s + m[1], 0);
  const cup = out.table ? `<ol class="cup-t">${out.table.map(x => `<li class="${x.id === null ? 'me' : ''}"><span>${x.id === null ? esc(CAREER.name) : rivalById[x.id].name}</span><b>${x.p}</b></li>`).join('')}</ol>` : '';
  box.hidden = false;
  box.innerHTML = `${out.cupLeft ? '' : `<div class="r-stars">${[0, 1, 2].map(i => `<span class="${out.newStars.includes(i) ? 'new' : ''}">${starSvg(out.mask >> i & 1)}<small>${out.goals[i]}</small></span>`).join('')}</div>`}
    ${cup}
    <div class="r-row"><span>Зароблено</span>${coins(sum)}</div>
    <div class="r-row"><span>Рейтинг</span><b>${out.rating[1]} <em class="${n < 0 ? 'bad' : 'good'}">${n < 0 ? '\u2212' + -n : '+' + n}</em></b></div>
    <div class="r-row"><span>Місце в лізі</span><b>${out.table16[1]}${out.table16[1] !== out.table16[0] ? ` <small>було ${out.table16[0]}</small>` : ''}</b></div>
    ${out.unlocked ? `<p class="r-new">Відкрито: ${out.unlocked}</p>` : ''}
    ${out.lines.slice(0, 2).map(t => `<p>${t}</p>`).join('')}
    ${out.quote ? `<p class="r-say">${faceHtml(out.quote[2])}<span><b>${out.quote[0]}</b>«${out.quote[1]}»</span></p>` : ''}`;
  if (out.cupPlace !== undefined) $('finish-title').textContent = out.cupPlace === 0 ? 'Кубок ваш!' : `${e.name}: ${out.cupPlace + 1}-е місце`; // otherwise the place on the road stays in the title
  $('finish-reason').textContent = out.cupPlace !== undefined ? `Останній заїзд: ${out.place + 1}-е місце за очками.` : isCup(e) ? `${e.name}, заїзд ${out.round + 1} з ${e.rounds.length}` : e.name;
  if (out.cupPlace === 0) finishArt('win', e.lg); else if (out.cupPlace) finishArt('');
  $('btn-rematch').textContent = out.cupLeft ? 'Наступний заїзд' : 'Далі';
  $('btn-finish-menu').textContent = out.cupLeft ? 'У гараж' : isCup(e) ? '' : 'Ще раз';
  $('btn-finish-menu').hidden = !out.cupLeft && isCup(e);
  CUI.event = out.cupLeft ? e.id : null; CUI.tab = out.cupLeft ? 'garage' : 'events';
}
// buttons of the results window: in the career the main one leads on, in quick races it is a rematch
function finishPrimary() { if (NET.race) { if (isHost()) startNetRace(); else toLobby(); } else if (!RUN) startRace(); else if (CAREER.cup && CAREER.cup.id === RUN.e.id) startEvent(RUN.e.id); else showMenu(); }
function finishSecondary() { if (NET.race) toLobby(); else if (RUN && !isCup(RUN.e)) startEvent(RUN.e.id); else showMenu(); }
function mainAction() { if (!careerTab()) startRace(); else { const b = document.querySelector('#career [data-act="go"], #career [data-act="join"]'); if (b) b.click(); } }
