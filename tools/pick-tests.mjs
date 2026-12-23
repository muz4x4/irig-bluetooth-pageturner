// Picks the small or the big test for a change, from the files it touches.
//   small = the core tests + the tests for the parts of the app that were touched
//   big   = every test
// Anything this file does not know about gets the big test.
// See what a change needs: node tools/pick-tests.mjs   (compares your files with origin/main)
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, readdirSync } from 'node:fs';

const root = new URL('..', import.meta.url).pathname;

// Always run: every screen opens, pedal, no internet, updates, saving, backups.
const CORE = ['stage', 'offline', 'update', 'saving', 'backup'];

// A mistake here could lose songs, or stop the app opening or updating: always the big test.
const BIG = [
  /^js\/(app|db|store|backup|backupstate|sync|drive|send|gigs|standard|ui)\.js$/,
  /^(index\.html|sw\.js|manifest\.webmanifest)$/, /^vendor\//, /^\.github\//, /^tools\/(?!build-help)/,
  /^tests\/(?!.*\.spec\.js$)/,
];

// Can't break the app. sw-files.js and HELP.md are generated, and GitHub checks them on every pull request.
const HARMLESS = [/\.md$/, /^help\//, /^icons\//, /^sw-files\.js$/, /^tools\/build-help\.mjs$/, /^js\/(help|helpshots)\.js$/];

// Which tests cover which file. Tests that name a file (such as '/js/play.js') are added to it by themselves.
const AREAS = {
  'css/app.css': ['phone', 'dragbars', 'play-bar', 'slide', 'youtube', 'zoomhint'],
  'js/annot.js': ['banner', 'export', 'play-edit'],
  'js/artists.js': ['artist-picker', 'library'],
  'js/checkview.js': ['zoom', 'zoomhint', 'use-original'],
  'js/chordpro.js': ['chords', 'cursor', 'repeats', 'use-original'],
  'js/editor.js': ['play-edit', 'banner', 'slide', 'zoom', 'zoomhint', 'use-original', 'youtube', 'phone', 'play-bar'],
  'js/export.js': ['export', 'banner'],
  'js/floatwin.js': ['youtube', 'phone', 'zoomhint'],
  'js/paste.js': ['cursor', 'repeats', 'dragbars', 'slide', 'artist-picker', 'zoom', 'zoomhint', 'use-original', 'play-edit'],
  'js/pdfrender.js': ['half-page', 'half-page-shapes', 'play-problems', 'banner', 'export', 'zoom', 'cursor'],
  'js/pedal.js': ['play-bar', 'play-edit', 'play-problems', 'half-page', 'slide', 'zoom', 'zoomhint'],
  'js/pinch.js': ['zoom', 'zoomhint', 'cursor'],
  'js/play.js': ['half-page', 'half-page-shapes', 'play-bar', 'play-edit', 'play-problems', 'resume', 'youtube', 'zoom', 'zoomhint', 'banner', 'phone'],
  'js/playmode.js': ['half-page', 'play-bar', 'library'],
  'js/resume.js': ['resume'],
  'js/runsheet.js': ['zoomhint', 'phone'],
  'js/setlists.js': ['library', 'top-sets', 'dragbars', 'resume'],
  'js/setpicker.js': ['top-sets', 'library'],
  'js/sheetzoom.js': ['cursor', 'zoom', 'zoomhint'],
  'js/shorthand.js': ['repeats'],
  'js/songfilter.js': ['library', 'artist-picker'],
  'js/taptext.js': ['cursor', 'repeats'],
  'js/transpose.js': ['chords', 'cursor', 'repeats'],
  'js/uimode.js': ['library', 'play-edit'],
  'js/youtube.js': ['youtube', 'phone'],
  'js/ytlayout.js': ['youtube', 'phone'],
  'js/zoomhint.js': ['zoomhint', 'zoom'],
};

// changed: file names. onlyVersion(file): true when nothing but its version line changed. specs: { name: text }.
export function pick(changed, onlyVersion, specs) {
  const all = Object.keys(specs), chosen = new Set(CORE), big = [];
  const listed = new Set([...CORE, ...Object.values(AREAS).flat(), 'drive']);   // drive.js always gets the big test
  for (const name of all) if (!listed.has(name)) chosen.add(name);   // not in any list above: run it to be safe
  for (const file of changed) {
    if (HARMLESS.some(r => r.test(file)) || onlyVersion(file)) continue;
    const spec = /^tests\/([\w-]+)\.spec\.js$/.exec(file)?.[1];
    if (spec && specs[spec] !== undefined) chosen.add(spec);
    else if (!spec && AREAS[file] && !BIG.some(r => r.test(file))) {
      AREAS[file].forEach(a => chosen.add(a));
      for (const name of all) if (specs[name].includes('/' + file)) chosen.add(name);
    } else big.push(file);
  }
  return { big, chosen: big.length ? all : all.filter(n => chosen.has(n)) };
}

const VERSION_LINE = { 'js/app.js': /^export const APP_VERSION = '[\d.]+';$/, 'sw.js': /^\/\/ build: \w+$/ };

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
  const lines = text => text.split('\n').filter(Boolean);
  const onGitHub = !!process.env.GITHUB_OUTPUT;
  // On a pull request GitHub checks out the change already merged into main, so its first parent is main.
  const range = onGitHub ? ['HEAD^1', 'HEAD'] : [git('merge-base', 'origin/main', 'HEAD').trim()];
  const everything = process.env.EVENT && process.env.EVENT !== 'pull_request' ? 'this is not a pull request'
    : /\[big test\]/i.test(process.env.TITLE || '') ? 'the title asks for the big test' : '';
  const specs = Object.fromEntries(readdirSync(root + 'tests').filter(f => /^[\w-]+\.spec\.js$/.test(f))
    .map(f => [f.replace('.spec.js', ''), readFileSync(root + 'tests/' + f, 'utf8')]));

  let result = { big: [everything], chosen: Object.keys(specs) };
  if (!everything) {
    const changed = ['js/app.js', 'js/youtube.js', 'css/app.css'];   // TIMING ONLY, reverted next commit
    if (!onGitHub) changed.push(...lines(git('ls-files', '--others', '--exclude-standard')));
    const onlyVersion = file => file === 'js/app.js' || !!VERSION_LINE[file] && lines(git('diff', '-U0', ...range, '--', file))
      .filter(l => /^[+-](?!--|\+\+)/.test(l)).every(l => VERSION_LINE[file].test(l.slice(1)));
    result = pick(changed, onlyVersion, specs);
  }
  const isBig = result.big.length > 0;
  const files = isBig ? '' : result.chosen.map(n => n + '.spec.js').join(' ');
  console.log(isBig ? `BIG test: everything, because of ${result.big.join(', ')}` : `SMALL test: ${files}`);

  if (onGitHub) {
    // Safari is slower, so it gets more computers. A small test that covers a lot is split like the big one.
    const wide = result.chosen.length > Object.keys(specs).length / 2;
    const split = (project, engine, parts) => Array.from({ length: parts }, (_, i) => ({ project, engine, part: i + 1, parts }));
    const matrix = { include: [...split('chrome', 'chromium', wide ? 3 : 2), ...split('safari', 'webkit', wide ? 5 : 2)] };
    appendFileSync(process.env.GITHUB_OUTPUT, `size=${isBig ? 'big' : 'small'}\nfiles=${files}\nmatrix=${JSON.stringify(matrix)}\n`);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY,
      isBig ? `**Big test**: everything, because of ${result.big.join(', ')}\n` : `**Small test**: ${result.chosen.join(', ')}\n`);
  }
}
