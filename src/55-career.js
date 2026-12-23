// =====================================================================
//  CAREER: the living league. Rivals, tuning, events, money, rating, save.
//  Rules only, no DOM: the screens are in 68-career-ui.js
// =====================================================================

// ---------- tuning ----------
const UP_MAX = 5, UP_COST = [400, 800, 1400, 2200, 3200];
const UPGRADES = [
  { k: 'e', name: 'Двигун', gain: 'розгін і максимальна швидкість' },
  { k: 't', name: 'Шини', gain: 'зчеплення на будь-якому покритті' },
  { k: 'b', name: 'Гальма', gain: 'коротший гальмівний шлях' },
  { k: 'a', name: 'Броня', gain: 'менше шкоди від ударів' },
  { k: 'n', name: 'Нітро', gain: 'сильніший поштовх, більший запас, швидше набирається' }
];
const noUpgrades = () => ({ e: 0, t: 0, b: 0, a: 0, n: 0 });
const upSum = (up) => UPGRADES.reduce((s, u) => s + (up[u.k] || 0), 0);
// a car class with its upgrades built in; `pace` tells the bots how much faster they may corner
function tunedClass(base, up) {
  if (!up || !upSum(up)) return base;
  const grip = 1 + 0.022 * up.t;
  return { ...base, power: base.power * (1 + 0.045 * up.e), accel: base.accel * (1 + 0.04 * up.e), top: base.top * (1 + 0.014 * up.e),
    grip: base.grip * grip, brake: 1 + 0.07 * up.b, armor: base.armor * (1 + 0.09 * up.a), turboUse: 1 - 0.07 * up.n, turboFill: 1 + 0.14 * up.n, nitro: 1 + 0.1 * up.n, pace: Math.sqrt(grip) };
}

// ---------- paint ----------
const LIVERIES = [
  { id: 'stripe', name: 'Смуга', cost: 0 }, { id: 'twin', name: 'Подвійна', cost: 400 },
  { id: 'check', name: 'Шахівниця', cost: 700 }, { id: 'bolt', name: 'Блискавка', cost: 1000 }
];

// ---------- rivals ----------
// style drives the AI: гонщик, мисливець, блокувальник, каскадер, берсерк, лихач, чистюля, збирач
// cut: knows the bog road of «Веснянка»
// love: upgrades this driver buys first. f: feminine verb forms. say: hit (you hit them), ko (they wreck you), out (you wreck them), win
const ROSTER = [
  { id: 'ponchyk', pupil: true, name: 'Пончик', full: 'Тарас Гнатюк', team: 'Гаражні', cls: 1, primary: 0xf59e0b, accent: 0x7c2d12, hex: '#f59e0b', livery: 'stripe', num: 88, rating: 900, up: 0, love: 'nte',
    agg: 0.3, skill: 0.905, rampBias: 0.4, chipBias: 0.9, grudge: 0.2, style: 'збирач', bio: 'Збирає фішки й радіє кожному фінішу.',
    say: { hit: 'Ой! Я ж нічого не зробив', ko: 'Вибач, гальма слабкі', out: 'Ну от, знову пішки', win: 'Мамо, я перший!' } },
  { id: 'snizhynka', f: true, name: 'Сніжинка', full: 'Оля Мороз', team: 'Білий слід', cls: 0, primary: 0xe0f2fe, accent: 0x0284c7, hex: '#7dd3fc', livery: 'check', num: 12, rating: 930, up: 1, love: 'tbe',
    agg: 0.06, skill: 0.925, rampBias: 0.15, chipBias: 0.5, grudge: 0.1, style: 'чистюля', bio: 'Їздить чисто й терпіти не може подряпин.',
    say: { hit: 'Обережно, свіжа фарба!', ko: 'Я навіть не хотіла', out: 'Грубо. Дуже грубо', win: 'Можна і без таранів' } },
  { id: 'tsap', name: 'Цап', full: 'Юрко Бойко', team: 'Роги й копита', cls: 2, primary: 0x57534e, accent: 0xfbbf24, hex: '#d6a45c', livery: 'bolt', num: 13, rating: 955, up: 1, love: 'aen',
    cut: true, agg: 0.95, skill: 0.90, rampBias: 0.3, chipBias: 0.2, grudge: 1.0, style: 'берсерк', bio: 'Спочатку б\'є, потім дивиться на трасу.',
    say: { hit: 'О, нарешті розмова!', ko: 'Бе-е-е! Наступний', out: 'Я тебе знайду', win: 'Впертість перемагає' } },
  { id: 'forsazh', pupil: true, name: 'Форсаж', full: 'Діма Лис', team: 'Повний бак', cls: 0, primary: 0xec4899, accent: 0x111827, hex: '#f472b6', livery: 'bolt', num: 99, rating: 985, up: 2, love: 'ene',
    agg: 0.35, skill: 0.915, wild: 1, rampBias: 0.8, chipBias: 0.4, grudge: 0.3, style: 'лихач', bio: 'Нітро тисне завжди, навіть у повороті.',
    say: { hit: 'Не чіпай, я розганяюсь!', ko: 'Не встиг загальмувати', out: 'Я майже злетів', win: 'Гальма для слабаків!' } },
  { id: 'halya', f: true, name: 'Баба Галя', full: 'Галина Коваль', team: 'Варення Рейсинг', cls: 2, primary: 0xbe123c, accent: 0xfef3c7, hex: '#fb7185', livery: 'check', num: 70, rating: 1020, up: 2, love: 'aab',
    cut: true, agg: 0.45, skill: 0.92, rampBias: 0.1, chipBias: 0.6, grudge: 0.8, style: 'блокувальник', bio: 'Дорогою не поступається нікому. На болоті збирає журавлину.',
    say: { hit: 'Куди преш, онучку?', ko: 'А я казала: не лізь', out: 'От я твоїй мамі розкажу', win: 'Досвід не проп\'єш' } },
  { id: 'gudzyk', name: 'Ґудзик', full: 'Назар Петрик', team: 'Копійка до копійки', cls: 1, primary: 0x14b8a6, accent: 0xfacc15, hex: '#2dd4bf', livery: 'twin', num: 5, rating: 1060, up: 3, love: 'ntb',
    agg: 0.25, skill: 0.935, rampBias: 0.7, chipBias: 1.1, grudge: 0.3, style: 'збирач', bio: 'Жодна фішка не лишиться на снігу.',
    say: { hit: 'Віддай, це мої фішки!', ko: 'Дрібниця, а приємно', out: 'Мої заощадження!', win: 'Копійка гонку береже' } },
  { id: 'kishka', pupil: true, f: true, name: 'Кішка', full: 'Іра Савчук', team: 'Дев\'ять життів', cls: 0, primary: 0x111827, accent: 0xa3e635, hex: '#a3e635', livery: 'twin', num: 9, rating: 1105, up: 4, love: 'eta',
    cut: true, agg: 0.6, skill: 0.94, rampBias: 0.5, chipBias: 0.5, grudge: 0.6, style: 'мисливець', bio: 'Тихо підходить ззаду і б\'є у двері.',
    say: { hit: 'Ш-ш-ш! Пошкодуєш', ko: 'Мур. Спіймала', out: 'Ще вісім лишилось', win: 'Полювання вдалося' } },
  { id: 'skala', name: 'Скала', full: 'Остап Дорош', team: 'Карпатський граніт', cls: 2, primary: 0x15803d, accent: 0xfacc15, hex: '#22c55e', livery: 'stripe', num: 9, rating: 1160, up: 5, love: 'abt',
    agg: 0.62, skill: 0.945, rampBias: 0.25, chipBias: 0.4, grudge: 0.6, style: 'блокувальник', bio: 'Мовчить, стоїть на своєму й не дає обігнати.',
    say: { hit: 'Не зрушиш', ko: 'Стіна', out: 'Тріснув...', win: 'Стояв і вистояв' } },
  { id: 'lavyna', f: true, name: 'Лавина', full: 'Марта Гук', team: 'Схил 45', cls: 1, primary: 0x7c3aed, accent: 0xf8fafc, hex: '#a78bfa', livery: 'bolt', num: 45, rating: 1215, up: 6, love: 'nea',
    agg: 0.7, skill: 0.95, rampBias: 1.0, chipBias: 0.7, grudge: 0.5, style: 'каскадер', bio: 'Жодного трампліна не пропустить. Приземляється на дахи.',
    say: { hit: 'Готуй дах!', ko: 'Накрило з головою', out: 'М\'яка посадка не вдалась', win: 'Зверху видно краще' } },
  { id: 'buran', pupil: true, name: 'Буран', full: 'Влад Сич', team: 'Північний вітер', cls: 1, primary: 0xf8fafc, accent: 0xf97316, hex: '#f97316', livery: 'stripe', num: 10, rating: 1270, up: 8, love: 'nte',
    agg: 0.66, skill: 0.955, rampBias: 0.95, chipBias: 0.75, grudge: 0.4, style: 'каскадер', bio: 'Грає на публіку, стрибає на камеру.',
    say: { hit: 'Глядачам сподобалось!', ko: 'Оплески, будь ласка', out: 'Трюк не вдався', win: 'На біс не їжджу' } },
  { id: 'vovk', pupil: true, name: 'Вовк', full: 'Роман Лісовий', team: 'Зграя', cls: 0, primary: 0x475569, accent: 0xfacc15, hex: '#eab308', livery: 'twin', num: 8, rating: 1335, up: 10, love: 'eta',
    cut: true, agg: 0.62, skill: 0.965, rampBias: 0.4, chipBias: 0.55, grudge: 0.7, style: 'мисливець', bio: 'Обирає слабшого й жене до кінця. Знає всі лісові стежки.',
    say: { hit: 'Я запам\'ятав запах', ko: 'Зграя сита', out: 'Ще завию', win: 'Ліс мій' } },
  { id: 'strila', f: true, name: 'Стріла', full: 'Соломія Яр', team: 'Апекс', cls: 0, primary: 0xdc2626, accent: 0xf8fafc, hex: '#f87171', livery: 'check', num: 1, rating: 1400, up: 12, love: 'teb',
    agg: 0.15, skill: 0.98, rampBias: 0.3, chipBias: 0.5, grudge: 0.2, style: 'гонщик', bio: 'Ідеальна траєкторія, нуль зайвих рухів.',
    say: { hit: 'Зіпсував мені апекс', ko: 'Ти був на траєкторії', out: 'Це не гонка, це бійка', win: 'По секундах, як завжди' } },
  { id: 'hrizli', name: 'Грізлі', full: 'Богдан Тур', team: 'Барліг', cls: 2, primary: 0x881337, accent: 0xfacc15, hex: '#e11d48', livery: 'bolt', num: 11, rating: 1460, up: 14, love: 'aen',
    cut: true, agg: 0.95, skill: 0.965, rampBias: 0.35, chipBias: 0.3, grudge: 0.9, style: 'берсерк', bio: 'Розбудили посеред зими. Дуже сердитий.',
    say: { hit: 'Р-р-р! Тепер ти', ko: 'Ще один у барліг', out: 'Засну... і повернусь', win: 'Хто тут цар лісу?' } },
  { id: 'shtorm', name: 'Шторм', full: 'Лев Чорний', team: 'Штормове попередження', cls: 1, primary: 0x2563eb, accent: 0xf8fafc, hex: '#3b82f6', livery: 'twin', num: 7, rating: 1530, up: 16, love: 'etb',
    agg: 0.3, skill: 0.99, rampBias: 0.55, chipBias: 0.95, grudge: 0.3, style: 'гонщик', bio: 'Швидкий, холодний, помиляється раз на сезон.',
    say: { hit: 'Це тобі не допоможе', ko: 'Прогноз справдився', out: 'Один раз не рахується', win: 'Попереджали ж' } },
  { id: 'khuha', f: true, name: 'Хуга', full: 'Віра Зима', team: 'Корона півночі', cls: 1, primary: 0x0f172a, accent: 0xe5e7eb, hex: '#e5e7eb', livery: 'check', num: 21, rating: 1610, up: 19, love: 'teabn',
    agg: 0.55, skill: 1.0, rampBias: 0.6, chipBias: 0.8, grudge: 0.8, style: 'мисливець', bio: 'Чемпіонка трьох зим. Уміє все й нічого не забуває.',
    say: { hit: 'Сміливо. І дурно', ko: 'Корону треба берегти', out: 'Цікаво. Побачимось', win: 'Четверта зима теж моя' } }
];
const rivalById = Object.fromEntries(ROSTER.map(r => [r.id, r]));
const STYLE_NAMES = { 'гонщик': 'швидкісник', 'лихач': 'лихач', 'чистюля': 'їздить чисто', 'збирач': 'збирає фішки' };
const styleName = (r) => STYLE_NAMES[r.style] || (r.f ? { 'мисливець': 'мисливиця', 'блокувальник': 'блокує дорогу', 'каскадер': 'каскадерка' }[r.style] : r.style) || r.style;
// the five opponents of quick races
const BOT_PROFILES = ['shtorm', 'vovk', 'skala', 'buran', 'hrizli'].map(id => rivalById[id]);
const QUICK_ORDER = [...BOT_PROFILES, ...ROSTER.slice().reverse().filter(r => !BOT_PROFILES.includes(r))]; // big fields: the rest join from the top of the league
const quickField = () => QUICK_ORDER.slice(0, MODE === 'arena' ? ARENAS[SETTINGS.arena].rivals || 5 : TRACK_DEFS[SETTINGS.track] && TRACK_DEFS[SETTINGS.track].grid ? SETTINGS.cars - 1 : 5);

// ---------- events ----------
// goal: hp / drift / chips / ko at the end of the race, pole = first in qualifying. field: rivals, when not five. Cups are several races with the same opponents
const LEAGUES = [
  { name: 'Дворова ліга', need: 0, prize: 600, field: [8, 15] },
  { name: 'Обласна ліга', need: 5, prize: 1000, field: [5, 12] },
  { name: 'Національна серія', need: 13, prize: 1600, field: [2, 9] },
  { name: 'Еліта', need: 22, prize: 2400, field: [0, 6] }
];
const race = (track, laps, tod) => ({ mode: 'race', track, laps, tod });
const knockoutRound = (track, tod) => ({ mode: 'knockout', track, laps: 3, tod });
const arenaRound = (min, tod, arena, rule) => ({ mode: 'arena', arena: arena || 'snow', rule: rule || 'battle', track: null, laps: min, tod });
const EVENTS = [
  { id: 'e1', lg: 0, name: 'Перший сніг', rounds: [race('ring', 2, 'day')], goal: { k: 'hp', v: 50 } },
  { id: 'e2', lg: 0, name: 'Весна прийшла рано', rounds: [race('thaw', 2, 'day')], goal: { k: 'drift', v: 120 } },
  { id: 'e3', lg: 0, name: 'Бійка за гаражами', rounds: [arenaRound(2, 'sunset')], goal: { k: 'ko', v: 1 } },
  { id: 'c1', lg: 0, name: 'Кубок двору', rounds: [race('ring', 2, 'sunset'), race('thaw', 2, 'day')] },
  { id: 'e4', lg: 1, name: 'Вечірня відлига', rounds: [race('thaw', 3, 'sunset')], goal: { k: 'chips', v: 200 } },
  { id: 'e5', lg: 1, name: 'Нічне кільце', rounds: [race('ring', 3, 'night')], goal: { k: 'hp', v: 60 } },
  { id: 'e6', lg: 1, name: 'Під прожекторами', rounds: [arenaRound(3, 'night')], goal: { k: 'ko', v: 2 } },
  { id: 'e13', lg: 1, name: 'Перші проліски', rounds: [race('spring', 3, 'day')], goal: { k: 'drift', v: 200 } },
  { id: 'e15', lg: 1, name: 'Останній іде пішки', field: 7, rounds: [knockoutRound('oval', 'day')], goal: { k: 'pole' } },
  { id: 'e18', lg: 1, name: 'Залізом по залізу', rounds: [arenaRound(3, 'sunset', 'iron')], goal: { k: 'chips', v: 300 } },
  { id: 'e22', lg: 1, name: 'Головна вулиця', rounds: [race('novo', 3, 'day')], goal: { k: 'smash', v: 25 } },
  { id: 'c2', lg: 1, name: 'Кубок області', rounds: [race('thaw', 2, 'day'), arenaRound(2, 'sunset'), race('ring', 3, 'night')] },
  { id: 'e7', lg: 2, name: 'Болотний марафон', rounds: [race('thaw', 5, 'day')], goal: { k: 'drift', v: 400 } },
  { id: 'e8', lg: 2, name: 'Кільце на витривалість', rounds: [race('ring', 5, 'sunset')], goal: { k: 'ko', v: 1 } },
  { id: 'e9', lg: 2, name: 'Остання хуртовина', rounds: [arenaRound(3, 'day')], goal: { k: 'ko', v: 2 } },
  { id: 'e16', lg: 2, name: 'Дванадцять на овалі', field: 11, rounds: [race('oval', 5, 'sunset')], goal: { k: 'pole' } },
  { id: 'e20', lg: 2, name: 'Площа не ділиться', field: 7, rounds: [arenaRound(3, 'day', 'city')], goal: { k: 'ko', v: 2 } },
  { id: 'c3', lg: 2, name: 'Кубок країни', rounds: [race('spring', 3, 'day'), arenaRound(3, 'night'), race('thaw', 3, 'sunset')] },
  { id: 'e10', lg: 3, name: 'Нічна відлига', rounds: [race('thaw', 3, 'night')], goal: { k: 'hp', v: 60 } },
  { id: 'e11', lg: 3, name: 'Битва чемпіонів', rounds: [arenaRound(5, 'sunset')], goal: { k: 'ko', v: 3 } },
  { id: 'e12', lg: 3, name: 'Чистий лід', rounds: [race('ring', 3, 'day')], goal: { k: 'chips', v: 250 } },
  { id: 'e14', lg: 3, name: 'Прощавай, зимо', rounds: [race('spring', 5, 'sunset')], goal: { k: 'hp', v: 50 } },
  { id: 'e17', lg: 3, name: 'Лишиться один', field: 15, rounds: [knockoutRound('oval', 'night')], goal: { k: 'ko', v: 1 } },
  { id: 'e19', lg: 3, name: 'Хто тримає другий поверх', rounds: [arenaRound(5, 'night', 'iron')], goal: { k: 'ko', v: 3 } },
  { id: 'e21', lg: 3, name: 'Судний день', field: 7, rounds: [arenaRound(3, 'sunset', 'city', 'doom')], goal: { k: 'ko', v: 2 } },
  { id: 'c4', lg: 3, name: 'Гран-прі Зими', rounds: [race('spring', 3, 'day'), race('thaw', 3, 'sunset'), arenaRound(3, 'night'), race('thaw', 3, 'night')] }
];
const eventById = Object.fromEntries(EVENTS.map(e => [e.id, e]));
const isCup = (e) => e.rounds.length > 1;
const PLACE_SHARE = [1, 0.65, 0.45, 0.3, 0.2, 0.12], placeShare = (place) => PLACE_SHARE[place] || 0.08, CUP_POINTS = [10, 7, 5, 3, 2, 1];
const PRIZE_DIFF = { easy: 0.8, normal: 1, hard: 1.25 };
const goalText = (g) => ({ hp: `доїхати зі станом від ${g.v}`, drift: `${g.v} очок за дрифт`, chips: `${g.v} очок за фішки й тарани`, ko: g.v === 1 ? 'знищити суперника' : `знищити суперників: ${g.v}`, pole: 'виграти кваліфікацію', smash: `зруйнувати в місті: ${g.v}` })[g.k];
const starGoals = (e) => isCup(e) ? ['підсумкове місце в трійці', 'виграти кубок', 'виграти два заїзди'] : ['місце в трійці', e.rounds[0].rule === 'doom' ? 'вижити до кінця' : e.rounds[0].mode === 'knockout' ? 'лишитися на трасі останнім' : 'перемога за очками', goalText(e.goal)];
function goalMet(g, r) { return g.k === 'hp' ? r.alive && r.hp >= g.v : g.k === 'drift' ? r.ptsDrift >= g.v : g.k === 'chips' ? r.ptsChips >= g.v : g.k === 'smash' ? r.smashed >= g.v : g.k === 'pole' ? !!GRID && GRID.mine > 0 && r.grid === 0 : r.kos >= g.v; }

// ---------- save ----------
const CAREER_KEY = 'zr3d-career';
let CAREER = null; // null until the player signs up
function loadCareer() {
  try {
    const c = JSON.parse(localStorage.getItem(CAREER_KEY) || 'null');
    if (!c || c.v !== 1 || !c.name || !c.cars || !c.rivals) return null;
    for (const r of ROSTER) if (!c.rivals[r.id]) c.rivals[r.id] = newRival(r); // a rival added in a later version joins the league
    return c;
  } catch (e) { return null; }
}
function saveCareer() { try { localStorage.setItem(CAREER_KEY, JSON.stringify(CAREER)); return true; } catch (e) { return false; } }
function resetCareer() { CAREER = null; try { localStorage.removeItem(CAREER_KEY); } catch (e) {} }
function buyOrder(r, up) { // next upgrade this driver wants: favourites first, but never far ahead of the rest
  let best = null, bestS = -1e9;
  for (const u of UPGRADES) {
    if (up[u.k] >= UP_MAX) continue;
    const i = r.love.indexOf(u.k), s = (i < 0 ? 0 : 3 - i) - up[u.k] * 1.2;
    if (s > bestS) { bestS = s; best = u.k; }
  }
  return best;
}
function newRival(r) {
  const up = noUpgrades(); for (let i = 0; i < r.up; i++) { const k = buyOrder(r, up); if (k) up[k]++; }
  return { rating: r.rating, prev: r.rating, money: 200, up, feel: 0, w: 0, l: 0 };
}
function newCareer({ name, team, num, car, color }) {
  const cls = CAR_CLASSES[car].id;
  CAREER = { v: 1, name, team, num, car: cls, cars: { [cls]: noUpgrades() }, color, livery: 'stripe', colors: [], liveries: ['stripe'],
    money: 300, rating: 880, prev: 880, week: 1, races: 0, wins: 0, kos: 0, stars: {}, cup: null, news: [],
    rivals: Object.fromEntries(ROSTER.map(r => [r.id, newRival(r)])) };
  addNews(`${name} приєднується до ліги.`);
  saveCareer();
}
function addNews(t) { CAREER.news.unshift({ w: CAREER.week, t }); CAREER.news.length = Math.min(CAREER.news.length, 14); }

// ---------- queries ----------
const starCount = (m) => (m & 1) + (m >> 1 & 1) + (m >> 2 & 1);
const totalStars = () => EVENTS.reduce((s, e) => s + starCount(CAREER.stars[e.id] || 0), 0);
function eventLock(e) { // '' when open, otherwise the reason
  const need = LEAGUES[e.lg].need; if (totalStars() < need) return `Потрібно зірок: ${need}`;
  const begun = CAREER.stars[e.id] || (CAREER.cup && CAREER.cup.id === e.id); // events added later do not lock a cup that is already under way
  if (isCup(e) && !begun && EVENTS.some(o => o.lg === e.lg && !isCup(o) && !CAREER.stars[o.id])) return 'Спершу зірка в кожному заїзді ліги';
  return '';
}
function standings(prev) { // everyone in the league by rating, the player has id null
  const key = prev ? 'prev' : 'rating';
  return [{ id: null, rating: CAREER[key] }, ...ROSTER.map(r => ({ id: r.id, rating: CAREER.rivals[r.id][key] }))].sort((a, b) => b.rating - a.rating);
}
const playerPlace = (prev) => standings(prev).findIndex(s => s.id === null) + 1;
const strHash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
// who comes to an event: drivers from its part of the table, new ones every week; a sworn enemy never misses a chance
function eventField(e) {
  if (CAREER.cup && CAREER.cup.id === e.id) return CAREER.cup.field;
  const rnd = mulberry32(strHash(e.id) + CAREER.week * 7919), n = e.field || 5; let [a, b] = LEAGUES[e.lg].field; while (b - a < n) { a = Math.max(0, a - 1); b = Math.min(ROSTER.length, b + 1); }
  const order = standings().filter(s => s.id).map(s => s.id), pool = order.slice(a, b);
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const field = pool.slice(0, n);
  const enemy = order.slice(Math.max(0, a - 2), b + 2).filter(id => CAREER.rivals[id].feel <= -40).sort((x, y) => CAREER.rivals[x].feel - CAREER.rivals[y].feel)[0];
  if (enemy && !field.includes(enemy)) field[n - 1] = enemy;
  return field.sort((x, y) => CAREER.rivals[y].rating - CAREER.rivals[x].rating);
}
const attitude = (f) => f <= -40 ? 'хоче реваншу' : f <= -15 ? 'точить на вас зуб' : f >= 25 ? 'поважає вас' : '';
const eventPrize = (e) => Math.round(LEAGUES[e.lg].prize * (isCup(e) ? 3 : 1) * (CAREER.stars[e.id] ? 0.5 : 1) * PRIZE_DIFF[SETTINGS.difficulty] / 10) * 10;
// the profile a rival brings to the grid: the character from the roster, the car and the mood from the save
function rivalProfile(id) { const r = rivalById[id], s = CAREER.rivals[id]; return { ...r, feel: s.feel, cls: tunedClass(CAR_CLASSES[r.cls], s.up) }; }

// ---------- running an event ----------
let RUN = null;  // { e, round, spec } while a career race is on
let HELD = null; // quick-race settings put aside while an event sets its own
function holdSettings(spec) {
  if (!HELD) HELD = { track: SETTINGS.track, arena: SETTINGS.arena, arenaRule: SETTINGS.arenaRule, laps: SETTINGS.laps, tod: SETTINGS.tod, mode: SETTINGS.mode, difficulty: SETTINGS.difficulty };
  Object.assign(SETTINGS, { track: spec.track || SETTINGS.track, arena: spec.arena || SETTINGS.arena, arenaRule: spec.rule || SETTINGS.arenaRule, laps: spec.laps, tod: spec.tod, mode: spec.mode });
}
function releaseSettings() { if (HELD) { Object.assign(SETTINGS, HELD); HELD = null; } RUN = null; }

const expected = (a, b) => 1 / (1 + Math.pow(10, (b - a) / 400));
function eloDeltas(order, k) { // order: [{ rating }] from first to last
  return order.map((a, i) => order.reduce((s, b, j) => i === j ? s : s + ((i < j ? 1 : 0) - expected(a.rating, b.rating)), 0) * k);
}
const gauss = () => { let s = 0; for (let i = 0; i < 6; i++) s += Math.random(); return (s - 3) / 0.707; };
const rivalIncome = (rating, place) => Math.round((150 + Math.max(0, rating - 850) * 0.45) * (0.5 + placeShare(place)));
function rivalShops(id) {
  const r = rivalById[id], s = CAREER.rivals[id], k = buyOrder(r, s.up);
  if (!k) return;
  const cost = UP_COST[s.up[k]]; if (s.money < cost) return;
  s.money -= cost; s.up[k]++;
  const what = k === 'a' ? 'броню' : UPGRADES.find(u => u.k === k).name.toLowerCase();
  addNews(`${r.name} ${r.f ? 'поставила' : 'поставив'} ${what} ${s.up[k]} рівня.`);
}
// the drivers who were not in your race had their own ones
function leagueWeek(busy) {
  const rest = ROSTER.map(r => r.id).filter(id => !busy.includes(id)).sort((a, b) => CAREER.rivals[a].rating - CAREER.rivals[b].rating);
  for (let g = 0; g < rest.length; g += 5) {
    const res = rest.slice(g, g + 5).map(id => { const r = rivalById[id], s = CAREER.rivals[id]; return { id, rating: s.rating, perf: 880 + (r.skill - 0.9) * 4500 + upSum(s.up) * 13 + gauss() * 110 }; }).sort((a, b) => b.perf - a.perf);
    const d = eloDeltas(res, 6);
    res.forEach((x, i) => { const s = CAREER.rivals[x.id]; s.rating = Math.round(x.rating + d[i]); s.money += rivalIncome(x.rating, i); });
    if (g + 5 >= rest.length && res.length) { const w = rivalById[res[0].id]; addNews(`${w.name} ${w.f ? 'виграла' : 'виграв'} заїзд без вас: «${w.say.win}».`); }
  }
}

// Books the finished race. `sorted`: racers from first to last. Returns what the results screen shows
function careerFinish(sorted) {
  const { e, round } = RUN, me = sorted.find(r => r.isPlayer), place = sorted.indexOf(me), before = playerPlace();
  const C = CAREER, idOf = (r) => r.isPlayer ? null : r.profile.id, out = { e, round, place, lines: [], money: [], newStars: [], goals: starGoals(e) };
  C.week++; C.races++; if (place === 0) C.wins++; C.kos += me.kos;
  C.prev = C.rating; for (const id in C.rivals) C.rivals[id].prev = C.rivals[id].rating;

  // relations: hits and wrecks are remembered, clean racing earns respect
  for (const r of sorted) {
    if (r.isPlayer) continue;
    const s = C.rivals[r.profile.id], P = r.profile, hurt = r.tookFrom[me.id] || 0, hurtMe = me.tookFrom[r.id] || 0;
    s.feel *= 0.85;
    s.feel -= Math.min(45, hurt * 0.45) * (0.4 + P.grudge * 0.6);
    if (r.wreckedBy === me) { s.feel -= 25 * (0.4 + P.grudge * 0.6); }
    if (me.wreckedBy === r) s.feel += 15;
    if (hurt < 3 && hurtMe < 3) s.feel += 7;
    s.feel = Math.round(clamp(s.feel, -100, 100));
    if (sorted.indexOf(r) > place) s.l++; else s.w++;
  }

  // rating
  const table = sorted.map(r => ({ id: idOf(r), rating: r.isPlayer ? C.rating : C.rivals[idOf(r)].rating })), d = eloDeltas(table, 5 / (sorted.length - 1)); // a big field weighs as much as a small one
  table.forEach((x, i) => { if (x.id === null) C.rating = Math.max(100, Math.round(x.rating + d[i] * 13)); else { const s = C.rivals[x.id]; s.rating = Math.round(x.rating + d[i] * 6); s.money += rivalIncome(x.rating, i); } });

  // stars and money
  const lg = LEAGUES[e.lg], had = C.stars[e.id] || 0, k = (had ? 0.5 : 1) * PRIZE_DIFF[SETTINGS.difficulty], pay = (label, sum) => { sum = Math.round(sum / 10) * 10; if (sum > 0) { out.money.push([label, sum]); C.money += sum; } };
  let got = 0;
  if (!isCup(e)) {
    pay('Приз', lg.prize * placeShare(place) * k);
    got = (place < 3 ? 1 : 0) | (place === 0 ? 2 : 0) | (goalMet(e.goal, me) ? 4 : 0);
  } else {
    if (!C.cup || C.cup.id !== e.id) C.cup = { id: e.id, round: 0, field: sorted.filter(r => !r.isPlayer).map(idOf), pts: {}, wins: 0 };
    const cup = C.cup;
    sorted.forEach((r, i) => { const key = idOf(r) || 'me'; cup.pts[key] = (cup.pts[key] || 0) + CUP_POINTS[i]; });
    if (place === 0) cup.wins++;
    cup.round++;
    out.table = Object.entries(cup.pts).map(([id, p]) => ({ id: id === 'me' ? null : id, p })).sort((a, b) => b.p - a.p || (a.id === null ? -1 : b.id === null ? 1 : 0));
    out.cupLeft = e.rounds.length - cup.round;
    if (!out.cupLeft) {
      const cp = out.table.findIndex(x => x.id === null); out.cupPlace = cp;
      pay(`Приз кубка, ${cp + 1}-е місце`, lg.prize * 3 * PLACE_SHARE[cp] * k);
      got = (cp < 3 ? 1 : 0) | (cp === 0 ? 2 : 0) | (cup.wins >= 2 ? 4 : 0);
      const w = out.table[0].id; addNews(w ? `${e.name}: ${rivalById[w].f ? 'перемогла' : 'переміг'} ${rivalById[w].name}.` : `${e.name}: кубок ваш!`);
      C.cup = null;
    }
  }
  pay('За очки в заїзді', me.totalPoints * 0.2 * (1 + e.lg * 0.35) * k);
  const fresh = got & ~had; out.got = got; out.mask = C.stars[e.id] = had | got; if (!out.mask) delete C.stars[e.id];
  for (let b = 0; b < 3; b++) if (fresh >> b & 1) out.newStars.push(b);
  pay('Нові зірки', out.newStars.length * lg.prize * 0.4);

  leagueWeek(sorted.filter(r => !r.isPlayer).map(idOf));
  for (const r of ROSTER) rivalShops(r.id);
  // overtakes in the table next to the player
  const now = standings(), was = standings(true), pos = (t, id) => t.findIndex(x => x.id === id), mp = pos(now, null), mw = pos(was, null);
  for (const r of ROSTER) {
    const a = pos(was, r.id), b = pos(now, r.id);
    if (a < mw && b > mp) out.lines.push(`Ви обійшли в рейтингу: ${r.name}.`); else if (a > mw && b < mp) out.lines.push(`${r.name} ${r.f ? 'обійшла' : 'обійшов'} вас у рейтингу.`);
  }
  for (const t of out.lines) addNews(t);
  out.rating = [C.prev, C.rating]; out.table16 = [before, mp + 1];
  for (let i = e.lg + 1; i < LEAGUES.length; i++) if (totalStars() >= LEAGUES[i].need && totalStars() - out.newStars.length < LEAGUES[i].need) out.unlocked = LEAGUES[i].name;
  const win = sorted[0]; if (!win.isPlayer) out.quote = [win.profile.name, win.profile.say.win, win.profile.id];
  saveCareer();
  return out;
}

// ---------- shop ----------
const CAR_PRICE = 2500;
function buyUpgrade(k) { const up = CAREER.cars[CAREER.car], cost = UP_COST[up[k]]; if (up[k] >= UP_MAX || CAREER.money < cost) return false; CAREER.money -= cost; up[k]++; saveCareer(); return true; }
function buyCar(id) { if (CAREER.cars[id] || CAREER.money < CAR_PRICE) return false; CAREER.money -= CAR_PRICE; CAREER.cars[id] = noUpgrades(); CAREER.car = id; saveCareer(); return true; }
function buyLook(kind, i) { // kind: 'color' (index) or 'livery' (id); an owned one is just put on
  const owned = CAREER[kind === 'color' ? 'colors' : 'liveries'], cost = kind === 'color' ? PLAYER_COLORS[i].cost || 0 : LIVERIES.find(l => l.id === i).cost;
  if (cost && !owned.includes(i)) { if (CAREER.money < cost) return false; CAREER.money -= cost; owned.push(i); }
  CAREER[kind] = i; saveCareer(); return true;
}

// ---------- characters speak up during a race ----------
let lastSay = -99;
function tagSay(r, text) { r.tagEl.innerHTML = `<span>${faceHtml(r.profile.id)}${text}</span>`; r.tagEl.classList.add('talk'); r.sayUntil = STATE.elapsed + 2.6; }
function rivalSays(r, what) {
  const say = r.profile.say; if (!say || r.isPlayer || STATE.phase !== 'racing' || (what === 'hit' && STATE.elapsed - lastSay < 5)) return;
  lastSay = STATE.elapsed;
  if (what === 'hit' && r.alive) tagSay(r, say.hit);
  else addKillfeed(`${r.profile.name}: «${say[what]}»`, '');
}
