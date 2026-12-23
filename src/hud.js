import { units } from './plan.js';
import { MAIL } from './config.js';

const $ = (id) => document.getElementById(id), NS = 'http://www.w3.org/2000/svg';
const num = (v) => v.toFixed(2).replace('.', ',');
export const word = (u) => (u.status === 'free' ? 'Frei' : 'Besetzt');

// Kleiner Lageplan aus denselben Maßen wie das Modell (1 Einheit = 1 m)
export function buildMap({ hover, select }) {
  const g = 0.22;
  for (const u of units) {
    const [ox, oz] = u.b.origin, r = document.createElementNS(NS, 'rect'), li = document.createElement('li'), row = document.createElement('button');
    const za = oz + u.front, zb = za + u.dir * u.depth;
    const at = { x: 38 - ox + u.s0 + g, y: 26.2 - Math.max(za, zb) + g, width: u.s1 - u.s0 - 2 * g, height: u.depth - 2 * g, rx: .3 };
    for (const k in at) r.setAttribute(k, at[k]);
    r.addEventListener('pointerenter', (e) => e.pointerType !== 'touch' && hover(u)); r.addEventListener('pointerleave', () => hover(null)); r.addEventListener('click', () => select(u));
    u.cellEl = r; $('map').append(r);
    row.type = 'button'; row.innerHTML = `<b>${u.label}</b><span>${num(u.area)} m²</span><span><i class="${u.status}"></i>${word(u)}</span>`;
    row.onpointerenter = (e) => e.pointerType !== 'touch' && hover(u); row.onpointerleave = () => hover(null); row.onclick = () => select(u);
    li.append(row); $('list').append(li); u.rowEl = row;
  }
  $('n-all').textContent = units.length;
  for (const s of ['free', 'taken']) $('n-' + s).textContent = units.filter((u) => u.status === s).length;
}
export function drawMap({ hover, sel, filter }) {
  for (const u of units) u.cellEl.setAttribute('class', [u.status, u === hover && 'hot', u === sel && 'sel', filter && u.status !== filter && 'dim'].filter(Boolean).join(' ')), u.rowEl.classList.toggle('hot', u === hover), u.rowEl.parentNode.hidden = !!filter && u.status !== filter;
}
// Vorausgefüllte Mietanfrage: Einheit steht in Betreff und Text
export function request(u) {
  const subject = `Mietanfrage Einheit ${u.label}, Upstallstraße`;
  const body = ['Guten Tag,', '', 'ich interessiere mich für folgende Lagereinheit in der Upstallstraße, Brandenburg an der Havel:', '',
    `Einheit: ${u.label}`, `Fläche: ${num(u.area)} m²`, '', 'Gewünschter Mietbeginn: ', 'Geplante Nutzung: ', '', 'Name: ', 'Telefon: ', '', 'Bitte senden Sie mir Informationen zu Miete und Verfügbarkeit.', '', 'Mit freundlichen Grüßen'].join('\r\n');
  return { href: `mailto:${MAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`, text: `An: ${MAIL}\nBetreff: ${subject}\n\n${body.replaceAll('\r\n', '\n')}` };
}
let copied;
$('u-copy').onclick = async (e) => {
  const b = e.currentTarget; let ok = true;
  try { await navigator.clipboard.writeText(b.dataset.text); } catch { ok = false; }
  b.textContent = ok ? 'Kopiert' : 'Kopieren nicht möglich'; clearTimeout(copied); copied = setTimeout(() => { b.textContent = 'Text kopieren'; }, 2000);
};
export function showUnit(u) {
  $('unit').hidden = !u; $('browse').hidden = !!u; document.body.classList.toggle('picked', !!u); if (!u) return;
  $('unit').className = u.status; $('u-no').textContent = u.label; $('u-state').textContent = word(u); $('ask').hidden = u.status !== 'free';
  if (u.status === 'free') { const r = request(u); $('u-mail').href = r.href; $('u-copy').dataset.text = r.text; }
  $('u-area').textContent = num(u.area) + ' m²';
  // lichte Tiefe aus den Grundrissen; R2.22 ist wegen des WCs nicht rechteckig
  const depth = u.b.name === 'R1' ? 8 : u.depth < 8 ? 7 : 10;
  $('u-dimrow').hidden = u.gate === null; $('u-dim').textContent = `${num(u.area / depth)} × ${num(depth)} m`;
  $('u-gate').textContent = u.gate === null ? 'Tür an der Südseite' : 'Sektionaltor 3,00 m';
}
export function showTip(u) {
  const t = $('tip'); t.hidden = !u; if (!u) return;
  t.className = u.status; t.children[0].textContent = u.label; t.children[1].textContent = `${word(u)}, ${num(u.area)} m²`;
}
export function moveTip(x, y) {
  const t = $('tip'), w = t.offsetWidth; t.style.transform = `translate(${Math.round(x - w / 2)}px,${Math.round(y - t.offsetHeight - 14)}px)`;
}
