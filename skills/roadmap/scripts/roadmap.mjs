#!/usr/bin/env node
// The /roadmap skill's helper. Node 18 or newer, no dependencies, no network.
//   init [--name N] [--lang en|id|..] [--timezone TZ] [--rules FILE]   set up .roadmap/ and the project rule (safe to repeat)
//   check                          DUE, OK or NOT SET UP, from the schedule and the time in the project rule
//   build                          .roadmap/data.json -> .roadmap/roadmap.html
//   done [version] [--url URL]     record the update time; run it only after the page was really updated
//   palette [name | #done #waiting]    logo [light [dark] [--by NAME] | default | none]
//   schedule 7,15,23 [--timezone TZ]   set name|lang|footer VALUE   status   off
// Every command takes --dir PROJECT (default: the nearest parent folder that has .roadmap/).
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, rmSync, appendFileSync, realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { basename, dirname, extname, join, resolve } from 'node:path';

const SCRIPT = fileURLToPath(import.meta.url);
const ASSETS = join(dirname(SCRIPT), '..', 'assets');
const START = '<!-- roadmap:start (managed by the /roadmap skill) -->';
const END = '<!-- roadmap:end -->';
const BLOCK = /<!-- roadmap:start[^\n]*-->[\s\S]*?<!-- roadmap:end -->/;
const LAST = /^- Last updated: (\d{4}-\d\d-\d\d \d\d:\d\d) \((.+)\)$/m;
const STATUSES = ['done', 'doing', 'waiting', 'todo'];

export const PALETTES = {
  emerald: ['#00bb77', '#e69500'],
  fate: ['#1673d1', '#f5a300'],
  orchid: ['#b457d0', '#eda100'],
  coral: ['#f0604a', '#4f8df5'],
  teal: ['#0f9d9d', '#f2703d'],
  graphite: ['#7b7f86', '#e8453c'],
};

const LABELS = {
  en: { roadmap: 'Roadmap', supported: 'Supported by', updated: 'Updated', done: 'Done', doing: 'In progress', waiting: 'Waiting for you', todo: 'Not started', of: '{done} of {total}', hint: 'Select a stage to see what is in it', next: 'Up next', dates: 'Key dates', recent: 'Recently done', later: 'Postponed' },
  id: { roadmap: 'Roadmap', supported: 'Supported by', updated: 'Diperbarui', done: 'Selesai', doing: 'Sedang dikerjakan', waiting: 'Menunggu Anda', todo: 'Belum dikerjakan', of: '{done} dari {total}', hint: 'Ketuk nama tahap untuk melihat isinya', next: 'Dikerjakan berikutnya', dates: 'Tanggal penting', recent: 'Baru selesai', later: 'Ditunda' },
};

/* ---------- schedule ---------- */

/** Local wall-clock time as "YYYY-MM-DD HH:MM". Comparing these strings stays right across daylight saving changes. */
export function clock(now, timezone) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: timezone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(now).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}
/** The latest scheduled time that has already passed. Before today's first one, that is yesterday's last one. */
export function lastSlot(local, schedule) {
  const [day, time] = local.split(' ');
  const passed = schedule.filter((s) => s <= time);
  if (passed.length) return `${day} ${passed.at(-1)}`;
  return `${new Date(Date.parse(`${day}T00:00:00Z`) - 864e5).toISOString().slice(0, 10)} ${schedule.at(-1)}`;
}
export function parseSchedule(text) {
  const list = String(text).split(/[\s,]+/).filter(Boolean).map((s) => {
    const m = /^(\d{1,2})(?:[:.](\d\d))?$/.exec(s);
    if (!m || +m[1] > 23 || +(m[2] ?? 0) > 59) throw new Error(`Not a time: ${s}. Use hours such as 7,15,23 or 07:30.`);
    return `${m[1].padStart(2, '0')}:${m[2] ?? '00'}`;
  });
  if (!list.length) throw new Error('The schedule needs at least one time, for example 7,15,23.');
  return [...new Set(list)].sort();
}
const checkTimezone = (tz) => { try { clock(0, tz); return tz; } catch { throw new Error(`Unknown timezone: ${tz}. Use a name such as Asia/Jakarta.`); } };

/* ---------- colour ---------- */

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const luminance = (hex) => { const [r, g, b] = rgb(hex).map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const mix = (hex, to, k) => `#${rgb(hex).map((v, i) => Math.round(v + (rgb(to)[i] - v) * k).toString(16).padStart(2, '0')).join('')}`;
/** Moves a colour towards black or white until it is readable as text (4.5:1) on that background. */
export function readable(hex, background) {
  const to = luminance(background) > 0.5 ? '#000000' : '#ffffff';
  for (let k = 0; k < 1; k += 0.02) { const c = mix(hex, to, k); if (contrast(c, background) >= 4.6) return c; }
  return to;
}
export function normalizeHex(text) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text ?? '');
  if (!m) throw new Error(`Not a colour: ${text}. Use a hex colour such as #00bb77.`);
  return `#${m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]}`.toLowerCase();
}
export function colours(palette) {
  const [done, waiting] = Array.isArray(palette) ? palette : PALETTES[palette] ?? PALETTES.emerald;
  const onWaiting = contrast('#000000', waiting) >= contrast('#ffffff', waiting) ? '#000000' : '#ffffff';
  return { DONE: done, WAITING: waiting, ON_WAITING: onWaiting, WAITING_LIGHT: readable(waiting, '#ffffff'), WAITING_DARK: readable(waiting, '#000000') };
}

/* ---------- page ---------- */

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const MIME = { '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
const image = (file, cls) => `<img class="${cls}" alt="" src="data:${MIME[extname(file).toLowerCase()]};base64,${readFileSync(file).toString('base64')}">`;

export function validate(data) {
  const wrong = [];
  const pairs = (key) => (data[key] ?? []).forEach((x, i) => { if (!Array.isArray(x) || x.length !== 2) wrong.push(`${key}[${i}] must be [title, text]`); });
  if (!data.headline) wrong.push('headline is empty');
  if (!Array.isArray(data.stages) || !data.stages.length) wrong.push('stages is empty');
  else data.stages.forEach((s, i) => {
    if (!s.name) wrong.push(`stages[${i}] has no name`);
    if (!Array.isArray(s.items) || !s.items.length) return wrong.push(`stages[${i}] has no items`);
    s.items.forEach((x, j) => { if (!Array.isArray(x) || !x[0] || !STATUSES.includes(x[1])) wrong.push(`stages[${i}].items[${j}] must be [text, "${STATUSES.join('" | "')}"]`); });
  });
  ['waiting', 'dates', 'recent'].forEach(pairs);
  if (wrong.length) throw new Error(`data.json needs fixing:\n- ${wrong.join('\n- ')}`);
}

export function render(data, config, { now = Date.now(), dir } = {}) {
  validate(data);
  const lang = config.lang || 'en';
  const L = { ...LABELS.en, ...LABELS[lang.split('-')[0]], ...config.labels };
  const has = (stage, s) => stage.items.some((x) => x[1] === s);
  let open = data.stages.findIndex((s) => s.open);
  if (open < 0) open = data.stages.findIndex((s) => has(s, 'doing') || has(s, 'waiting'));
  if (open < 0) open = data.stages.findIndex((s) => has(s, 'todo'));

  const stages = data.stages.map((s, k) => {
    const done = s.items.filter((x) => x[1] === 'done').length;
    const dots = ['doing', 'waiting', 'todo'].flatMap((t) => s.items.filter((x) => x[1] === t)).map((x) => `<i class="${x[1]}"></i>`).join('');
    const items = s.items.map(([text, t]) => `<li><i class="${t}" role="img" aria-label="${esc(L[t])}"></i><span>${esc(text)}${t === 'waiting' ? `<small>${esc(L.waiting)}</small>` : ''}</span></li>`).join('');
    const count = esc(L.of).replace('{done}', `<strong>${done}</strong>`).replace('{total}', s.items.length);
    return `<details${k === open ? ' open' : ''}><summary><b>${k + 1}. ${esc(s.name)}${s.when ? `<small>${esc(s.when)}</small>` : ''}</b><span class="q" aria-hidden="true"><span style="--c:${s.items.length}">${done ? `<i class="done" style="--n:${done}"></i>` : ''}${dots}</span></span><span class="n">${count}</span></summary><ul class="i">${items}</ul></details>`;
  }).join('\n');
  const used = STATUSES.filter((t) => data.stages.some((s) => has(s, t)));
  const legend = used.map((t) => `<span><i class="${t}"></i>${esc(L[t])}</span>`).join('') + `<span>${esc(L.hint)}</span>`;

  const list = (key, two) => (data[key] ?? []).length ? `<section${two ? ' class="dt"' : ''}><h2>${esc(L[key])}</h2><ul>${data[key].map((x) => two ? `<li><b>${esc(x[0])}</b><span>${esc(x[1])}</span></li>` : `<li>${esc(x)}</li>`).join('')}</ul></section>` : '';
  const lists = list('next') + list('dates', true) + list('recent', true) + list('later');
  const waiting = (data.waiting ?? []).length ? `<section class="an"><div class="w"><h2>${esc(L.waiting)}</h2><ul>${data.waiting.map(([a, b]) => `<li><b>${esc(a)}</b><span>${esc(b)}</span></li>`).join('')}</ul></div></section>` : '';

  // Top right: who supports the project. Fate Studio unless the project sets its own logo.
  let support = '';
  if (config.logo !== 'none') {
    const { light, dark, by } = config.logo ?? { by: 'Fate Studio' };
    const first = light ? join(dir, light) : join(ASSETS, 'logo.svg');
    const marks = dark ? image(first, 'on-light') + image(join(dir, dark), 'on-dark') : image(first, '');
    support = `<div class="by"><span>${esc(L.supported)}</span><b>${marks}${by ? `<span>${esc(by)}</span>` : ''}</b></div>`;
  }
  const day = new Intl.DateTimeFormat(lang, { timeZone: config.timezone, day: 'numeric', month: 'long', year: 'numeric' }).format(now);
  const values = {
    ...colours(config.palette), LANG: esc(lang), DIR: /^(ar|fa|he|ur)\b/.test(lang) ? 'rtl' : 'ltr',
    TITLE: esc(`${L.roadmap} ${config.name}`), SEARCH: esc([`${L.roadmap} ${config.name}`, data.summary, data.stages.map((s) => s.name).join(', ')].filter(Boolean).join('. ')),
    FONT: readFileSync(join(ASSETS, 'Geist.woff2')).toString('base64'), NAME: esc(config.name), ROADMAP: esc(L.roadmap.toLocaleUpperCase(lang)), SUPPORT: support,
    UPDATED: `${esc(L.updated)} ${esc(day)}, ${clock(now, config.timezone).slice(11)}`,
    HEADLINE: esc(data.headline), SUMMARY: data.summary ? `<p class="lead">${esc(data.summary)}</p>` : '',
    STAGES: stages, LEGEND: legend, BAND: waiting, LISTS: lists ? `<div class="w d">${lists}</div>` : '',
    FOOTER: config.footer ? `<footer><div class="w">${esc(config.footer)}</div></footer>` : '',
  };
  return readFileSync(join(ASSETS, 'page.html'), 'utf8').replace(/@@(\w+)@@/g, (_, k) => { if (!(k in values)) throw new Error(`Unknown slot ${k}`); return values[k]; });
}

/* ---------- project files ---------- */

const git = (root, ...args) => { try { return execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };
const json = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch (e) { throw new Error(`${file}: ${e.message}`); } };
const save = (file, value) => writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);

function findRoot(from) {
  for (let d = resolve(from); ; d = dirname(d)) {
    if (existsSync(join(d, '.roadmap', 'config.json'))) return d;
    if (d === dirname(d)) return null;
  }
}
/** The rule holds a personal path and a time that changes often, so it never goes into a CLAUDE.md that git tracks. */
function pickRules(root) {
  return git(root, 'ls-files', '--', 'CLAUDE.md') ? 'CLAUDE.local.md' : 'CLAUDE.md';
}
function rule(root, config, last) {
  const zone = config.timezone;
  return [START, '## Roadmap page', '',
    `- Last updated: ${last ? `${last} (${zone})` : 'never'}`,
    `- Schedule: ${config.schedule.join(', ')} (${zone}). No cron and no watcher: the check rides along with whatever task comes in.`,
    `- Page: ${config.artifact?.url ?? '.roadmap/roadmap.html'}`, '',
    'At the start of every task, run:', '', '```sh', `node "${SCRIPT}" check --dir "${root}"`, '```', '',
    '- `OK`: carry on, and do not mention it.',
    '- `DUE`: do the task first. Then, before the final report or before stopping to ask the user something, run the `roadmap` skill with the argument `update`, so the result of this task is on the page too. No approval needed. One sentence about it in the report is enough.',
    '- If the script is missing, tell the user once and carry on. Sub-agents skip this check.', END].join('\n');
}
function readRules(root, config) {
  const file = join(root, config.rules);
  const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const block = BLOCK.exec(text)?.[0];
  const m = block && LAST.exec(block);
  return { file, text, block, last: m?.[1] ?? null, zone: m?.[2] ?? null };
}
function writeRules(root, config, last) {
  const r = readRules(root, config);
  const next = rule(root, config, last === undefined ? r.last : last);
  writeFileSync(r.file, r.block ? r.text.replace(BLOCK, () => next) : `${r.text.trimEnd()}${r.text.trim() ? '\n\n' : ''}${next}\n`);
}
/** Keeps a new rules file out of commits through .git/info/exclude, which is private, so the project's .gitignore stays untouched. */
function keepPrivate(root, name) {
  if (git(root, 'rev-parse', '--is-inside-work-tree') !== 'true' || git(root, 'check-ignore', '--', name)) return;
  const file = resolve(root, git(root, 'rev-parse', '--git-path', 'info/exclude'));
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, `${existsSync(file) && !readFileSync(file, 'utf8').endsWith('\n') ? '\n' : ''}${name}\n`);
}

/* ---------- commands ---------- */

function parse(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (/^--(dir|name|lang|timezone|rules|url|by)$/.test(a)) { if (argv[i + 1] === undefined) throw new Error(`${a} needs a value`); o[a.slice(2)] = argv[++i]; } else if (a.startsWith('--')) throw new Error(`Unknown option ${a}`);
    else o._.push(a);
  }
  return o;
}

export function main(argv, now = Date.now()) {
  const o = parse(argv);
  const [cmd, ...args] = o._;
  const from = resolve(o.dir ?? process.cwd());

  if (cmd === 'init') {
    const root = existsSync(from) ? realpathSync(from) : null;
    if (!root) throw new Error(`No such folder: ${from}`);
    const dir = join(root, '.roadmap');
    const file = join(dir, 'config.json');
    const fresh = !existsSync(file);
    const config = fresh ? { name: basename(root), lang: 'en', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, schedule: ['07:00', '15:00', '23:00'], palette: 'emerald', footer: '' } : json(file);
    if (o.name) config.name = o.name;
    if (o.lang) config.lang = Intl.getCanonicalLocales(o.lang)[0];
    if (o.timezone) config.timezone = checkTimezone(o.timezone);
    if (o.rules) config.rules = o.rules;
    config.rules ??= pickRules(root);
    mkdirSync(dir, { recursive: true });
    save(file, config);
    if (!existsSync(join(dir, '.gitignore'))) writeFileSync(join(dir, '.gitignore'), 'roadmap.html\nstate.json\n');
    if (!existsSync(join(root, config.rules))) keepPrivate(root, config.rules);
    writeRules(root, config);
    return `${fresh ? 'Set up' : 'Refreshed'} ${dir}\nRule written to ${join(root, config.rules)}\n${existsSync(join(dir, 'data.json')) ? 'data.json kept as it was' : 'Next: write .roadmap/data.json, then run build'}`;
  }

  const root = findRoot(from);
  if (!root) { if (cmd === 'check') return 'NOT SET UP'; if (cmd) throw new Error('No .roadmap/ here. Run init first.'); }
  const dir = root && join(root, '.roadmap');
  const config = root && json(join(dir, 'config.json'));
  const store = () => { save(join(dir, 'config.json'), config); };
  const built = (msg) => { store(); return existsSync(join(dir, 'data.json')) ? `${msg}\n${main(['build', '--dir', root], now)}` : msg; };

  switch (cmd) {
    case 'check': {
      const r = readRules(root, config);
      const slot = lastSlot(clock(now, config.timezone), config.schedule);
      const due = !r.last || r.zone !== config.timezone || r.last < slot;
      return `${due ? 'DUE' : 'OK'} (last ${r.last ?? 'never'}, slot ${slot} ${config.timezone})`;
    }
    case 'build': {
      const out = join(dir, 'roadmap.html');
      writeFileSync(out, render(json(join(dir, 'data.json')), config, { now, dir }));
      return `Built ${out}`;
    }
    case 'done': {
      if (!existsSync(join(dir, 'roadmap.html'))) throw new Error('Nothing built yet. Run build first.');
      if (!readRules(root, config).block) throw new Error(`The rule is not in ${config.rules}. Run init to put it back.`);
      if (o.url) { config.artifact = { url: o.url }; store(); }
      if (args[0]) save(join(dir, 'state.json'), { version: args[0] });
      const t = clock(now, config.timezone);
      writeRules(root, config, t);
      return `Recorded ${t} (${config.timezone})`;
    }
    case 'palette': {
      if (!args.length) return `Now: ${[config.palette].flat().join(' ')}\n${Object.entries(PALETTES).map(([k, v]) => `${k.padEnd(10)} done ${v[0]}  waiting ${v[1]}`).join('\n')}\nOr two colours of your own: palette "#00bb77" "#e69500"`;
      if (args.length === 1 && PALETTES[args[0]]) config.palette = args[0];
      else if (args.length === 2) config.palette = args.map(normalizeHex);
      else throw new Error(`Unknown palette. Choose ${Object.keys(PALETTES).join(', ')}, or give two hex colours (done, waiting).`);
      const [a, b] = [colours(config.palette).DONE, colours(config.palette).WAITING];
      const notes = [];
      for (const c of [a, b]) for (const [bg, n] of [['#ffffff', 'light'], ['#000000', 'dark']]) if (contrast(c, bg) < 2) notes.push(`${c} is hard to see on the ${n} theme (${contrast(c, bg).toFixed(1)}:1)`);
      if (Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i])) < 90) notes.push(`${a} and ${b} look alike, so done and waiting are hard to tell apart`);
      return [built(`Palette: ${[config.palette].flat().join(' ')}`), ...notes.map((n) => `Warning: ${n}`)].join('\n');
    }
    case 'logo': {
      if (!args.length) return `Logo: ${config.logo === 'none' ? 'none' : config.logo?.light ?? 'default (Fate Studio)'}`;
      if (args[0] === 'none') config.logo = 'none';
      else if (args[0] === 'default') delete config.logo;
      else {
        const files = args.slice(0, 2).map((p) => resolve(p));
        for (const f of files) { if (!existsSync(f)) throw new Error(`No such file: ${f}`); if (!MIME[extname(f).toLowerCase()]) throw new Error('A logo must be SVG, PNG, JPG or WebP.'); }
        const copy = (f, n) => { const to = `${n}${extname(f).toLowerCase()}`; if (resolve(dir, to) !== f) copyFileSync(f, join(dir, to)); return to; };
        config.logo = { light: copy(files[0], 'logo'), ...(files[1] && { dark: copy(files[1], 'logo-dark') }), ...(o.by && { by: o.by }) };
      }
      return built(`Logo: ${args[0]}`);
    }
    case 'schedule': {
      if (args.length) config.schedule = parseSchedule(args.join(','));
      if (o.timezone) config.timezone = checkTimezone(o.timezone);
      store();
      if (readRules(root, config).block) writeRules(root, config);
      return `Schedule: ${config.schedule.join(', ')} (${config.timezone})`;
    }
    case 'set': {
      const [key, ...rest] = args;
      if (!['name', 'lang', 'footer'].includes(key)) throw new Error('set takes name, lang or footer.');
      const value = rest.join(' ');
      if (key !== 'footer' && !value) throw new Error(`${key} cannot be empty.`);
      config[key] = key === 'lang' ? Intl.getCanonicalLocales(value)[0] : value;
      return built(`${key}: ${config[key]}`);
    }
    case 'status': {
      const r = readRules(root, config);
      if (config.artifact && existsSync(join(dir, 'state.json'))) config.artifact.version = json(join(dir, 'state.json')).version;
      return JSON.stringify({ root, ...config, rulesFile: r.file, ruleActive: !!r.block, lastUpdated: r.last }, null, 2);
    }
    case 'off': {
      const r = readRules(root, config);
      if (!r.block) return 'The rule was already off.';
      const rest = r.text.replace(BLOCK, '').replace(/\n{3,}/g, '\n\n').trim();
      if (rest) writeFileSync(r.file, `${rest}\n`); else rmSync(r.file);
      return `Rule removed from ${r.file}. .roadmap/ is kept; run init to switch it on again.`;
    }
    default: throw new Error('Commands: init, check, build, done, palette, logo, schedule, set, status, off');
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(SCRIPT)) {
  try { console.log(main(process.argv.slice(2))); } catch (e) { console.error(e.message); process.exitCode = 1; }
}
