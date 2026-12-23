// =====================================================================
//  PICTURES: made with an image generator, cut and compressed in src/img, inlined by tools/build.sh
// =====================================================================
import facesUrl from './img/faces.webp';
import cupsUrl from './img/cups.webp';
import sponsorsUrl from './img/sponsors.webp';
import ringUrl from './img/ring.webp';
import thawUrl from './img/thaw.webp';
import springUrl from './img/spring.webp';
import ovalUrl from './img/oval.webp';
import arenaUrl from './img/arena.webp';
import ironUrl from './img/iron.webp';
import cityUrl from './img/city.webp';
import novoUrl from './img/novo.webp';
import winUrl from './img/win.webp';
import wreckUrl from './img/wreck.webp';

{ // every picture lives in one CSS rule, so the markup stays small
  const css = document.createElement('style');
  css.textContent = `.face{background-image:url(${facesUrl})}.cup{background-image:url(${cupsUrl})}` +
    Object.entries({ ring: ringUrl, thaw: thawUrl, spring: springUrl, oval: ovalUrl, arena: arenaUrl, iron: ironUrl, city: cityUrl, novo: novoUrl, win: winUrl, wreck: wreckUrl }).map(([k, u]) => `.art-${k}{background-image:url(${u})}`).join('');
  document.head.appendChild(css);
}
// 4x4 sheet of portraits; anyone who is not in the league (the player) wears the helmet
const FACE_ORDER = ['ponchyk', 'snizhynka', 'tsap', 'forsazh', 'halya', 'gudzyk', 'kishka', 'skala', 'lavyna', 'buran', 'vovk', 'strila', 'hrizli', 'shtorm', 'khuha', null];
const sheetPos = (i, n) => `background-position:${(i % n) / (n - 1) * 100}% ${Math.floor(i / n) / (n - 1) * 100}%`;
const faceHtml = (id, cls) => { const i = FACE_ORDER.indexOf(id || null); return `<i class="face ${cls || ''}" style="${sheetPos(i < 0 ? 15 : i, 4)}" aria-hidden="true"></i>`; };
const cupHtml = (league, cls) => `<i class="cup ${cls || ''}" style="${sheetPos(league, 2)}" aria-hidden="true"></i>`;

// roadside advertising: [name, line under it], in the order of the 3x3 emblem sheet
const SPONSORS = [
  ['ВАРЕННЯ БАБИ ГАЛІ', 'додає обертів'], ['ЧАЙ «ОКРІП»', 'гріє до фінішу'], ['ПОНЧИКИ Й ШИНИ', 'усе кругле'],
  ['ТЕПЛІ ЛАПИ', 'рукавиці для керма'], ['СТО «ЗАМЕТ»', 'відкопаємо й полагодимо'], ['БУКСИР «ГАК»', 'витягнемо всіх'],
  ['ШИНИ «СНІЖОК»', 'тримають до весни'], ['ПОВНИЙ БАК', 'пальне без черги'], ['БОРЩ НА ФІНІШІ', 'їдальня за поворотом']
];
const sponsorSheet = new Image();
const artReady = new Promise((done) => { sponsorSheet.onload = sponsorSheet.onerror = done; sponsorSheet.src = sponsorsUrl; });
function drawSponsor(ctx, i, x, y, size) {
  if (!sponsorSheet.naturalWidth) return;
  const s = sponsorSheet.naturalWidth / 3; ctx.drawImage(sponsorSheet, i % 3 * s, Math.floor(i / 3) * s, s, s, x, y, size, size);
}
