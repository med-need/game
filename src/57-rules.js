// =====================================================================
//  RULES ON TOP OF A RACE: qualifying with the starting grid, and the knockout
// =====================================================================
const isKnockout = () => SETTINGS.mode === 'knockout';
const raceLaps = () => (isKnockout() ? Infinity : SETTINGS.laps);
const clearsWrecks = () => MODE === 'race' && (!!TRACK.grid || isKnockout());
const fmtLap = (t) => { const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`; };

// ---------- qualifying ----------
// The rivals' laps are worked out from the racing line, the way the bots drive it. A lap starts from rest QUALI_RUNUP metres
// before the line, for them and for the player.
const QUALI_RUNUP = 90, QUALI_TRIES = 2;
let GRID = null;  // { runs: racer id -> { t, at }, pole, mine: best time or null, tries }
let QUALI = null; // { t0, place, delta, done } while the player is on the qualifying lap
function qualiRun(r) {
  const c = r.cls, P = r.profile, N = TRACK_SAMPLES, k = DIFFICULTY[SETTINGS.difficulty].pace * P.skill * Math.sqrt(c.top / 44.5) * (c.pace || 1);
  const pull = 300 * c.power, drag = (pull / c.top - 0.3) / (c.top * c.top), at = new Float32Array(N + 1); let v = 0, t = 0;
  for (let i = -Math.round(QUALI_RUNUP / SAMPLE_LEN); i < N; i++) {
    if (i === 0) t = 0;
    if (i >= 0) at[i] = t;
    const a = Math.min(c.accel, pull / Math.max(v, 1)) - drag * v * v, w = Math.min(RL.vmax[idxWrap(i + 1)] * k, Math.sqrt(Math.max(1, v * v + 2 * a * SAMPLE_LEN)));
    t += 2 * SAMPLE_LEN / (v + w); v = w;
  }
  at[N] = t;
  const form = TRACK_DEFS[TRACK.id].lapK * (1 + gauss() * 0.004 - (P.cut && TRACK.cut ? 0.02 : 0)); // nobody drives the same lap twice; some know a shorter way
  return { t: t * form, at: at.map(x => x * form) };
}
function makeGrid() {
  const runs = {}; for (const r of allRacers) if (!r.isPlayer) runs[r.id] = qualiRun(r);
  return { runs, pole: Object.values(runs).sort((a, b) => a.t - b.t)[0], mine: null, tries: 0 };
}
// without qualifying the player starts from the middle, with a failed one from the back
function gridOrder() {
  const order = allRacers.filter(r => !r.isPlayer).sort((a, b) => GRID.runs[a.id].t - GRID.runs[b.id].t), n = order.length + 1;
  const i = GRID.mine ? order.filter(r => GRID.runs[r.id].t <= GRID.mine).length : GRID.tries ? n - 1 : n >> 1;
  order.splice(i, 0, player); return order;
}
function lineUp() {
  if (NET.race) return lineUpNet();
  if (GRID && MODE === 'race' && STATE.phase !== 'menu') gridOrder().forEach((r, i) => { r.grid = i; }); else for (const r of allRacers) r.grid = r.id;
}
function openGrid(fresh) {
  if (fresh) GRID = fresh;
  QUALI = null; STATE.phase = 'grid'; lineUp(); clearRaceVisuals(); clearPickups(); camInit = false;
  for (const r of allRacers) { r.brain = null; r.reset(); r.setLights(currentTod.night); }
  $('hud').style.display = 'none'; showTouchControls(false);
  ['menu', 'finish-modal', 'pause-modal'].forEach(id => $(id).style.display = 'none');
  const order = gridOrder(), place = order.indexOf(player) + 1, left = GRID.tries < QUALI_TRIES, done = GRID.tries > 0;
  $('grid-sub').textContent = GRID.mine ? `Ваш час ${fmtLap(GRID.mine)}, старт із ${place}-го місця.${left ? ' Є ще одна спроба, зарахується краща.' : ''}`
    : done ? `Час не зараховано, старт з останнього місця.${left ? ' Є ще одна спроба.' : ''}`
    : `Швидке коло наодинці визначить, звідки ви стартуєте. Без нього починаєте ${place}\u2011м.`;
  $('grid-list').innerHTML = order.map((r, i) => `<li class="${r.isPlayer ? 'me' : ''}"><u>${i + 1}</u>${faceHtml(r.isPlayer ? null : r.profile.id)}<b>${esc(r.profile.name)}</b><span>${r.isPlayer ? (GRID.mine ? fmtLap(GRID.mine) : '—') : fmtLap(GRID.runs[r.id].t)}</span></li>`).join('');
  $('btn-quali').hidden = !left; $('btn-quali').textContent = done ? 'Ще спроба' : 'Кваліфікація'; $('btn-quali').className = done ? 'ghost' : 'primary';
  $('btn-grid-go').textContent = done ? 'На старт' : `Старт ${place}\u2011м`; $('btn-grid-go').className = done ? 'primary' : 'ghost';
  $('grid-modal').style.display = 'flex'; $('grid-list').scrollTop = 0;
}
const gridPrimary = () => (GRID.tries ? launchRace() : startQuali());
function startQuali() {
  if (!QUALI) GRID.tries++; // "again" from the pause menu repeats the same try
  QUALI = { t0: null, place: '–', delta: null, done: false };
  clearRaceVisuals(); clearPickups();
  player.slot = { idx: idxWrap(-Math.round(QUALI_RUNUP / SAMPLE_LEN)), lat: 0 };
  for (const r of allRacers) { r.brain = null; r.reset(); r.setLights(currentTod.night); if (!r.isPlayer) { r.gone = true; r.model.root.visible = r.model.shadowMesh.visible = false; } }
  player.slot = null;
  startCountdown(); showToast('Розгін, а від лінії старту коло на час', '', 3400);
}
function qualiProgress(prevIdx) {
  if (QUALI.done) return;
  if (QUALI.t0 === null) { if (prevIdx > TRACK_SAMPLES * 0.85 && player.trackIdx < TRACK_SAMPLES * 0.15) { QUALI.t0 = player.lapStart = STATE.elapsed; showToast('Час пішов', 'good'); } return; }
  const s = player.trackS, i = Math.floor(s) % TRACK_SAMPLES, at = (run) => lerp(run.at[i], run.at[i + 1], s - Math.floor(s)), now = STATE.elapsed - QUALI.t0;
  if (s > TRACK_SAMPLES * 0.9 && player.maxIdxThisLap < TRACK_SAMPLES * 0.5) return; // rolled back over the line
  QUALI.delta = now - at(GRID.pole); QUALI.place = 1 + Object.values(GRID.runs).filter(r => at(r) < now).length;
}
function finishQuali() {
  if (QUALI.done || QUALI.t0 === null) return;
  const t = STATE.elapsed - QUALI.t0, best = !GRID.mine || t < GRID.mine; if (best) GRID.mine = t;
  player.bestLap = t; QUALI.delta = t - GRID.pole.t; QUALI.place = 1 + Object.values(GRID.runs).filter(r => r.t <= t).length;
  showToast(best ? `${fmtLap(t)}, ${QUALI.place}-й час` : `${fmtLap(t)}, перша спроба була кращою`, 'gold', 2600);
  audio.playBonus(); player.finished = true; player.brain = new BotBrain(player, AUTOPILOT); endQuali(2000);
}
function failQuali() { showToast('Авто розбито, час не зараховано', '', 2400); endQuali(1800); }
function endQuali(ms) {
  const q = QUALI; q.done = true; STATE.phase = 'finished'; showTouchControls(false);
  setTimeout(() => { if (QUALI === q && STATE.phase === 'finished') openGrid(); }, ms);
}
const AUTOPILOT = { agg: 0, skill: 0.95, rampBias: 0, chipBias: 0, grudge: 0, style: 'гонщик' };

// ---------- knockout ----------
// The first lap is free. Then everybody who is still short of the line when all but the last two (one, once four are left)
// have crossed it is out. A wreck only makes the field smaller.
const koCut = (n) => (n > 4 ? 2 : 1);
const koIntro = () => `Перше коло без вибування, далі щокола ${koCut(allRacers.length) > 1 ? 'вилітають двоє останніх' : 'вилітає останній'}`;
// how many cars at the end of the order are about to go
function koRisk(order) {
  if (!isKnockout() || QUALI || STATE.phase !== 'racing') return 0;
  const alive = order.filter(r => r.alive); return alive.length > 1 && alive[0].lap >= STATE.koLap ? koCut(alive.length) : 0;
}
function knockoutCheck() {
  if (!isKnockout() || STATE.phase !== 'racing') return;
  for (;;) {
    const alive = allRacers.filter(r => r.alive), behind = alive.filter(r => r.lap <= STATE.koLap).sort((a, b) => a.totalProgress - b.totalProgress);
    if (alive.length < 2 || behind.length > koCut(alive.length)) return;
    STATE.koLap++;
    behind.forEach((r, i) => dropOut(r, alive.length - i));
    const left = alive.filter(r => r.alive);
    if (left.length === 1) {
      left[0].ptsSurvival += PTS.lastAlive;
      return endRace(left[0].isPlayer ? 'Ви останні на трасі!' : `Останнє авто на трасі: ${left[0].profile.name}.`);
    }
  }
}
function dropOut(r, rank) {
  r.alive = false; r.dropped = true; r.turboActive = false; r.placeOut(rank);
  addKillfeed(`${r.profile.name}: вибуває, ${rank}-е місце`, 'bonus');
  if (r.isPlayer) { r.spectate(`Ви вибули, ${rank}-е місце`, 'Ви вибули', `${rank}-е місце`, 3.5); audio.playCrash(0.5); }
  r.vanish();
}

// ---------- HUD of both ----------
function updateRulesHUD(order) {
  if (STATE.frame % 4) return;
  const timed = QUALI && QUALI.delta !== null, risk = koRisk(order);
  $('delta').hidden = !timed;
  if (timed) { const d = QUALI.delta; setText($('delta'), 'delta', `<b class="${d <= 0 ? 'good' : 'bad'}">${d <= 0 ? '\u2212' : '+'}${Math.abs(d).toFixed(2)}</b> до найкращого`); }
  let warn = '';
  if (risk && player.alive) {
    const alive = order.filter(r => r.alive), i = alive.indexOf(player), safe = alive[alive.length - risk - 1];
    if (i >= alive.length - risk && safe) warn = `Вибуваєте! До авто «${esc(safe.profile.name)}» ${Math.max(1, Math.round((safe.totalProgress - player.totalProgress) * TRACK_LENGTH))} м`;
  }
  $('ko-warn').hidden = !warn; if (warn) setText($('ko-warn'), 'kow', warn);
}
// the list in the corner: lap times in qualifying, the running order in the knockout; otherwise null (points)
function rulesBoard(order) {
  const row = (r, i, v, cls) => `<div class="lb ${r.isPlayer ? 'me' : ''} ${cls || ''}"><span>${i + 1}. ${esc(r.profile.name)}</span><span>${v}</span></div>`;
  if (QUALI) return allRacers.filter(r => !r.isPlayer).sort((a, b) => GRID.runs[a.id].t - GRID.runs[b.id].t).slice(0, 8).map((r, i) => row(r, i, fmtLap(GRID.runs[r.id].t))).join('');
  if (isDoom()) return doomBoard();
  if (!isKnockout()) return null;
  const alive = order.filter(r => r.alive), risk = koRisk(order);
  return alive.map((r, i) => row(r, i, r.kos ? `KO ${r.kos}` : '', i >= alive.length - risk ? 'risk' : '')).join('');
}
