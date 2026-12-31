import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PALETTES, clock, colours, contrast, lastSlot, main, parseSchedule, render } from '../skills/roadmap/scripts/roadmap.mjs';

const EXAMPLE = fileURLToPath(new URL('../examples/library.json', import.meta.url));
const example = () => JSON.parse(readFileSync(EXAMPLE, 'utf8'));
const at = (s) => Date.parse(s);
const S = ['07:00', '15:00', '23:00'];
const git = (d, ...a) => execFileSync('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { encoding: 'utf8' });
function project(t, { repo } = {}) {
  const d = mkdtempSync(join(tmpdir(), 'roadmap test $& '));
  t.after(() => rmSync(d, { recursive: true, force: true }));
  if (repo) git(d, 'init', '-q');
  return d;
}

test('the last slot is the latest one that has passed', () => {
  assert.equal(lastSlot('2026-03-10 08:00', S), '2026-03-10 07:00');
  assert.equal(lastSlot('2026-03-10 15:00', S), '2026-03-10 15:00');
  assert.equal(lastSlot('2026-03-10 06:59', S), '2026-03-09 23:00');
  assert.equal(lastSlot('2026-01-01 00:00', S), '2025-12-31 23:00');
  assert.equal(lastSlot('2026-03-01 01:00', ['09:30']), '2026-02-28 09:30');
});
test('local time follows the timezone, also at midnight and across daylight saving', () => {
  assert.equal(clock(at('2026-03-10T17:00:00Z'), 'Asia/Jakarta'), '2026-03-11 00:00');
  assert.equal(clock(at('2026-03-08T06:59:00Z'), 'America/New_York'), '2026-03-08 01:59');
  assert.equal(clock(at('2026-03-08T07:00:00Z'), 'America/New_York'), '2026-03-08 03:00');
});
test('schedules are sorted, cleaned and checked', () => {
  assert.deepEqual(parseSchedule('23, 7 15:30,7'), ['07:00', '15:30', '23:00']);
  for (const bad of ['', '24', '7:60', 'noon']) assert.throws(() => parseSchedule(bad));
});
test('check, done and the project rule', (t) => {
  const d = project(t);
  const run = (now, ...a) => main([...a, '--dir', d], at(now));
  assert.equal(run('2026-03-10T00:00:00Z', 'check'), 'NOT SET UP');
  writeFileSync(join(d, 'CLAUDE.md'), '# Mine\n\nKeep $& this.\n');
  run('2026-03-10T00:00:00Z', 'init', '--timezone', 'Asia/Jakarta', '--name', 'Library');
  assert.match(run('2026-03-10T01:00:00Z', 'check'), /^DUE \(last never/);
  assert.throws(() => run('2026-03-10T01:00:00Z', 'done'), /Nothing built/);
  copyFileSync(EXAMPLE, join(d, '.roadmap', 'data.json'));
  run('2026-03-10T01:00:00Z', 'build');
  run('2026-03-10T01:00:00Z', 'done', 'v1', '--url', 'https://example.com/a');
  const rules = readFileSync(join(d, 'CLAUDE.md'), 'utf8');
  assert.match(rules, /^# Mine\n\nKeep \$& this\.\n\n<!-- roadmap:start/);
  assert.match(rules, /Last updated: 2026-03-10 08:00 \(Asia\/Jakarta\)/);
  assert.match(rules, /Page: https:\/\/example\.com\/a/);
  assert.match(run('2026-03-10T07:59:00Z', 'check'), /^OK/);
  assert.deepEqual(JSON.parse(run('2026-03-10T07:59:00Z', 'status')).artifact, { url: 'https://example.com/a', version: 'v1' });
  const config = readFileSync(join(d, '.roadmap', 'config.json'), 'utf8');
  run('2026-03-10T01:00:00Z', 'done', 'v2');
  assert.equal(readFileSync(join(d, '.roadmap', 'config.json'), 'utf8'), config, 'an update leaves no change for git');
  assert.match(run('2026-03-10T08:00:00Z', 'check'), /^DUE/);
  run('2026-03-10T07:59:00Z', 'init');
  run('2026-03-10T07:59:00Z', 'schedule', '20');
  assert.match(run('2026-03-10T08:00:00Z', 'check'), /^OK/, 'init and schedule keep the time');
  assert.equal(readFileSync(join(d, 'CLAUDE.md'), 'utf8').match(/roadmap:start/g).length, 1);
  run('2026-03-10T08:00:00Z', 'off');
  assert.equal(readFileSync(join(d, 'CLAUDE.md'), 'utf8'), '# Mine\n\nKeep $& this.\n');
  assert.ok(existsSync(join(d, '.roadmap', 'data.json')));
});
test('a tracked CLAUDE.md is left alone and nothing private shows up in git', (t) => {
  const d = project(t, { repo: true });
  writeFileSync(join(d, 'CLAUDE.md'), 'team\n');
  git(d, 'add', 'CLAUDE.md'); git(d, 'commit', '-qm', 'x');
  main(['init', '--dir', d]);
  copyFileSync(EXAMPLE, join(d, '.roadmap', 'data.json'));
  main(['build', '--dir', d]);
  assert.equal(readFileSync(join(d, 'CLAUDE.md'), 'utf8'), 'team\n');
  assert.match(readFileSync(join(d, 'CLAUDE.local.md'), 'utf8'), /roadmap:start/);
  const status = git(d, 'status', '--porcelain', '-uall');
  assert.doesNotMatch(status, /CLAUDE|roadmap\.html/);
  assert.match(status, /data\.json/);
});
test('the command in the rule runs as written, from another folder', (t) => {
  const d = project(t);
  main(['init', '--dir', d]);
  const cmd = /```sh\n(.+)\n```/.exec(readFileSync(join(d, 'CLAUDE.md'), 'utf8'))[1];
  assert.match(execFileSync('sh', ['-c', cmd], { cwd: '/', encoding: 'utf8' }), /^DUE/);
});
test('text on the page is escaped and bad data is explained', () => {
  const config = { name: '<b>x</b>', lang: 'en', timezone: 'UTC', palette: 'emerald' };
  const d = example();
  d.headline = '<script>alert(1)</script>';
  const html = render(d, config);
  assert.doesNotMatch(html, /<script|<b>x|@@/);
  d.stages[0].items[0][1] = 'finished';
  assert.throws(() => render(d, config), /stages\[0\]\.items\[0\]/);
});
test('empty lists hide their sections, and a finished roadmap still builds', () => {
  const html = render({ headline: 'All done', stages: [{ name: 'One', items: [['A', 'done']] }] }, { name: 'X', timezone: 'UTC', footer: '' });
  assert.doesNotMatch(html, /<section|<footer|<details open/);
});
test('the header shows the project on the left and the supporter on the right', (t) => {
  const d = project(t);
  const page = () => readFileSync(join(d, '.roadmap', 'roadmap.html'), 'utf8');
  main(['init', '--dir', d, '--name', 'Library', '--lang', 'id']);
  copyFileSync(EXAMPLE, join(d, '.roadmap', 'data.json'));
  main(['build', '--dir', d]);
  assert.match(page(), /<span>ROADMAP<\/span> Library<\/p><small>Diperbarui /);
  assert.match(page(), /Supported by<\/span><b><img[^>]+><span>Fate Studio/);
  const logo = join(d, 'my.svg');
  writeFileSync(logo, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>');
  main(['logo', logo, '--by', 'Acme', '--dir', d]);
  assert.match(page(), /<span>Acme<\/span><\/b>/); assert.doesNotMatch(page(), /Fate Studio/);
  main(['logo', 'none', '--dir', d]);
  assert.doesNotMatch(page(), /Supported by/);
  assert.throws(() => main(['logo', EXAMPLE, '--dir', d]), /SVG, PNG/);
});
test('text stays readable in every palette and with any two colours', () => {
  for (const p of [...Object.values(PALETTES), ['#ffffff', '#000000'], ['#ffff00', '#777777']]) {
    const c = colours(p);
    assert.ok(contrast(c.ON_WAITING, c.WAITING) >= 4.5, `${p} band`);
    assert.ok(contrast(c.WAITING_LIGHT, '#ffffff') >= 4.5 && contrast(c.WAITING_DARK, '#000000') >= 4.5, `${p} text`);
  }
});
test('palette command', (t) => {
  const d = project(t);
  main(['init', '--dir', d]);
  assert.match(main(['palette', 'fate', '--dir', d]), /Palette: fate/);
  assert.match(main(['palette', '#0b7', 'E69500', '--dir', d]), /#00bb77 #e69500/);
  assert.match(main(['palette', '#ffffee', '#ffffdd', '--dir', d]), /hard to see[\s\S]*look alike/);
  assert.throws(() => main(['palette', 'nope', '--dir', d]), /Unknown palette/);
});
