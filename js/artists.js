// Artists: one name per artist, picked from a type-ahead list so spellings stay the same (Muz).
// Also the "Tidy names & artists" suggestions: split "Title - Artist - G" names, fix spellings, and fill in
// the artist for well-known songs that came from The Pints without one. Suggestions are only applied after review.
import { h, modal, toast } from './ui.js';
import { state, saveSong, sortSongs } from './store.js';

// Different spellings of the same artist -> one name.
const ALIAS = {
  'ccr': 'Creedence Clearwater Revival', 'creedence': 'Creedence Clearwater Revival',
  'beatles': 'The Beatles', 'rolling stones': 'The Rolling Stones', 'the eagles': 'Eagles',
  'jcm': 'John Mellencamp', 'john couger melloncamp': 'John Mellencamp', 'john cougar mellencamp': 'John Mellencamp', 'john cougar': 'John Mellencamp',
  'byran adams': 'Bryan Adams', 'fast ball': 'Fastball', 'blue bros': 'The Blues Brothers', 'blues brothers': 'The Blues Brothers',
  'eddie rabbit': 'Eddie Rabbitt', 'jimmy buffet': 'Jimmy Buffett', 'suzie q smokie': 'Suzi Quatro & Chris Norman',
  'pretenders': 'The Pretenders', 'angels': 'The Angels', 'church': 'The Church', 'badloves': 'The Badloves', 'wallflowers': 'The Wallflowers',
  'black sorrows': 'The Black Sorrows',
};
// Well-known songs: normalised title -> [clean title, artist, check?]. "check" = more than one well-known version.
const KNOWN = {
  '500 miles': ['500 Miles', 'The Proclaimers'], 'all of me': ['All of Me', 'John Legend', 1],
  'already gone': ['Already Gone', 'Eagles'], 'baby i got you on my mind': ['Baby I Got You on My Mind', 'Powderfinger'],
  'before to long': ['Before Too Long', 'Paul Kelly'], 'before too long': ['Before Too Long', 'Paul Kelly'],
  'better be home soon': ['Better Be Home Soon', 'Crowded House'], 'boot scootin boogie': ['Boot Scootin’ Boogie', 'Brooks & Dunn'],
  'brown eyed girl': ['Brown Eyed Girl', 'Van Morrison'], 'cant take my eyes off you': ['Can’t Take My Eyes Off You', 'Frankie Valli'],
  'closing time': ['Closing Time', 'Semisonic'], 'concrete and clay': ['Concrete and Clay', 'Unit 4 + 2'],
  'copperhead road': ['Copperhead Road', 'Steve Earle'], 'cruel to be kind': ['Cruel to Be Kind', 'Nick Lowe'],
  'dream lover': ['Dream Lover', 'Bobby Darin'], 'dreams': ['Dreams', 'Fleetwood Mac', 1], 'dumb things': ['Dumb Things', 'Paul Kelly'],
  'folsom prison': ['Folsom Prison Blues', 'Johnny Cash'], 'from me to you': ['From Me to You', 'The Beatles'],
  'give me a home among the gum trees': ['Give Me a Home Among the Gum Trees', 'John Williamson'],
  'have you ever seen the rain': ['Have You Ever Seen the Rain', 'Creedence Clearwater Revival'],
  'heard it through the grapevine': ['Heard It Through the Grapevine', 'Marvin Gaye', 1], 'hit run': ['Hit & Run', 'Jo Jo Zep & The Falcons', 1],
  'honky tonk woman': ['Honky Tonk Women', 'The Rolling Stones'], 'i can help': ['I Can Help', 'Billy Swan'],
  'i saw her standing there': ['I Saw Her Standing There', 'The Beatles'], 'i wont back down': ['I Won’t Back Down', 'Tom Petty'],
  'im a believer': ['I’m a Believer', 'The Monkees'], 'jack and diane': ['Jack and Diane', 'John Mellencamp'],
  'lay your love on me': ['Lay Your Love on Me', 'Racey'], 'learn to fly': ['Learn to Fly', 'Foo Fighters'],
  'lido': ['Lido Shuffle', 'Boz Scaggs', 1], 'longcool woman in a black dress': ['Long Cool Woman in a Black Dress', 'The Hollies'],
  'long cool woman in a black dress': ['Long Cool Woman in a Black Dress', 'The Hollies'],
  'most people i know': ['Most People I Know', 'Billy Thorpe'], 'my girl': ['My Girl', 'The Temptations'],
  'on the road again': ['On the Road Again', 'Willie Nelson'], 'one of these nights': ['One of These Nights', 'Eagles'],
  'only to be with you': ['Only to Be with You', 'Roachford', 1], 'peaceful easy feeling': ['Peaceful Easy Feeling', 'Eagles'],
  'queen of hearts': ['Queen of Hearts', 'Juice Newton', 1], 'six days on the road': ['Six Days on the Road', 'Dave Dudley'],
  'spooky': ['Spooky', 'Classics IV', 1], 'stray cat strut': ['Stray Cat Strut', 'Stray Cats'],
  'streets of your town': ['Streets of Your Town', 'The Go-Betweens'], 'summer of 69': ['Summer of ’69', 'Bryan Adams'],
  'sweet caroline': ['Sweet Caroline', 'Neil Diamond'], 'take a long line': ['Take a Long Line', 'The Angels'],
  'take me home country roads': ['Take Me Home, Country Roads', 'John Denver'],
  'the boys are back in town': ['The Boys Are Back in Town', 'Thin Lizzy'], 'the gambler': ['The Gambler', 'Kenny Rogers'],
  'ticket to ride': ['Ticket to Ride', 'The Beatles'], 'tip of my tongue': ['Tip of My Tongue', 'Diesel', 1],
  'to love somebody': ['To Love Somebody', 'Bee Gees'], 'wagon wheel': ['Wagon Wheel', 'Old Crow Medicine Show', 1],
  'way out west': ['Way Out West', 'James Blundell & James Reyne'],
  'we gotta get outa this place': ['We Gotta Get Out of This Place', 'The Animals'],
  'who can it be now': ['Who Can It Be Now?', 'Men at Work'], 'you got it': ['You Got It', 'Roy Orbison'],
  'you may be right': ['You May Be Right', 'Billy Joel'],
  // spelling fixes in titles that do have an artist
  'ballad or john yoko': ['The Ballad of John & Yoko'], 'taking care of buisness': ['Takin’ Care of Business'],
  'rubbleseat': ['Rumbleseat'], 'its still rock nroll to me': ['It’s Still Rock and Roll to Me'],
  'under the milkyway': ['Under the Milky Way'], 'come as you are': ['Come As You Are'],
};
// Bits after the title that are not an artist: a key, capo, "NEW", "chords", version numbers...
const KEYISH = /^(?:[A-G][#b]?m?(?:\s*capo.*)?|capo.*|no capo|new|chords?|the pints|\d+(?:st|nd|rd|th)?)$/i;

export const norm = t => (t || '').toLowerCase().replace(/[’'`.,!?()]/g, '').replace(/&/g, ' ').replace(/\s+/g, ' ').trim();
// One spelling per artist: aliases first, then any artist we already know (ignoring case and punctuation).
const KNOWN_ARTISTS = () => {
  const m = new Map();
  for (const v of Object.values(ALIAS)) m.set(norm(v), v);
  for (const v of Object.values(KNOWN)) if (v[1]) m.set(norm(v[1]), v[1]);
  for (const s of state.songs) if (s.artist) m.set(norm(s.artist), s.artist);
  return m;
};
export const cleanArtist = a => { const t = (a || '').replace(/\s+/g, ' ').trim(); if (!t) return ''; return ALIAS[norm(t)] || KNOWN_ARTISTS().get(norm(t)) || t; };
// Song-title style for every title: capitals on the main words, small words lower case (Fly Me to the Moon).
const SMALL = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'to', 'in', 'on', 'at', 'by', 'for', 'with', 'from', 'but', 'as']);
const titleCase = t => t.split(' ').map((w, i, all) => {
  if (/[A-Z].*[A-Z]/.test(w.slice(1)) && w !== w.toUpperCase()) return w;                 // McDonald, iPod-style words stay
  const l = w.toLowerCase();
  if (i > 0 && i < all.length - 1 && SMALL.has(l)) return l;
  return l.replace(/^([("'‘“]?)(\p{L})/u, (m, p, c) => p + c.toUpperCase());
}).join(' ');

// A suggestion for one song: { title, artist, extra, check, why } or null when nothing would change.
export function suggest(song) {
  const raw = song.name.replace(/\s+/g, ' ').trim();
  let parts = raw.split(/\s+[-–—]\s+/), title = parts.shift();
  let artist = '', extra = [];
  for (const p of parts) { if (!artist && !KEYISH.test(p.trim())) artist = p.trim(); else extra.push(p.trim()); }
  // "Already Gone chords INTRO E B A A X2", "Dream Lover chords", "Dreams 3", "Jet Airliner - Steve Miller Band E"
  const m = title.match(/^(.*?)\s+chords\b(.*)$/i); if (m) { title = m[1]; if (m[2].trim()) extra.push(m[2].trim()); }
  const v = title.match(/^(.*\D)\s+(\d)$/); if (v && !/^\d+$/.test(v[1])) title = v[1];
  const ak = artist.match(/^(.*?)\s+([A-G][#b]?m?)$/); if (ak) { artist = ak[1]; extra.push(ak[2]); }
  title = titleCase(title.trim());
  const k = KNOWN[norm(title)];
  let check = false;
  if (k) { title = k[0]; if (!artist && k[1]) { artist = k[1]; check = !!k[2]; } }
  artist = cleanArtist(song.artist || artist);
  const keep = extra.filter(x => !/^(new|chords?|the pints|\d)$/i.test(x));
  if (keep.length && state.songs.some(o => o !== song && suggestTitleOnly(o) === norm(title))) title += ` (${keep.join(', ')})`;   // two versions: keep what tells them apart
  if (title === song.name && artist === (song.artist || '')) return null;
  return { title, artist, check };
}
const suggestTitleOnly = s => { const t = s.name.split(/\s+[-–—]\s+/)[0].replace(/\s+chords\b.*$/i, '').replace(/^(.*\D)\s+\d$/, '$1'); const k = KNOWN[norm(t)]; return norm(k ? k[0] : t); };

export function allArtists() {
  const c = new Map();
  for (const s of state.songs) if (s.artist) c.set(s.artist, (c.get(s.artist) || 0) + 1);
  return [...c.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([name, n]) => ({ name, n }));
}

// Type-ahead artist box: shows matching artists as big rows; tap one, or keep typing for a new artist.
export function artistInput(value, onPick) {
  const inp = h('input', { class: 'text-input', value: value || '', placeholder: 'Start typing an artist', 'aria-label': 'Artist', autocomplete: 'off', autocapitalize: 'words' });
  const list = h('div', { class: 'ar-sugg' });
  const draw = () => {
    const t = norm(inp.value), all = allArtists();
    const hits = all.filter(a => !t || norm(a.name).includes(t)).slice(0, 8);
    const exact = all.find(a => norm(a.name) === t);
    list.replaceChildren(...hits.map(a => h('button', { class: 'ar-row' + (exact === a ? ' on' : ''), onclick: () => { inp.value = a.name; onPick(a.name); draw(); } },
      h('b', null, a.name), h('span', { class: 'chip' }, `${a.n} song${a.n === 1 ? '' : 's'}`))),
      inp.value.trim() && !exact ? h('button', { class: 'ar-row ar-new', onclick: () => onPick(cleanArtist(inp.value)) }, h('b', null, `+ New artist “${cleanArtist(inp.value)}”`)) : null);
  };
  inp.addEventListener('input', draw); draw();
  return { el: h('div', { class: 'ar-box' }, inp, list), input: inp };
}

export function editArtist(song, onDone) {
  modal((box, close) => {
    const save = async name => { song.artist = cleanArtist(name); await saveSong(song); close(); toast(song.artist ? `Artist: ${song.artist}` : 'Artist removed'); onDone && onDone(); };
    const ai = artistInput(song.artist, save);
    ai.input.addEventListener('keydown', e => { if (e.key === 'Enter') save(ai.input.value); });
    box.append(h('div', { class: 'modal-head' }, h('h2', null, 'Artist'), h('button', { class: 'btn', onclick: close }, 'Cancel')),
      h('p', { class: 'hint' }, `For “${song.name}”. Pick an artist you already have so the spelling matches, or add a new one.`),
      ai.el,
      h('div', { class: 'view-head' }, song.artist ? h('button', { class: 'btn', onclick: () => save('') }, 'Remove artist') : null,
        h('button', { class: 'btn primary', onclick: () => save(ai.input.value) }, 'Save')));
    setTimeout(() => ai.input.focus(), 50);
  });
}

// Review screen: every suggested change with a tick; nothing changes until "Apply".
export function tidyArtists(onDone) {
  const rows = state.songs.map(s => ({ s, g: suggest(s) })).filter(r => r.g);
  if (!rows.length) { toast('Names and artists already look tidy'); return; }
  modal((box, close) => {
    const items = rows.map(r => {
      const tick = h('input', { type: 'checkbox', checked: !r.g.check, 'aria-label': 'Apply to ' + r.s.name });
      const t = h('input', { class: 'name-input', value: r.g.title, 'aria-label': 'Title' });
      const a = h('input', { class: 'name-input', value: r.g.artist, 'aria-label': 'Artist', placeholder: 'Artist' });
      const row = h('label', { class: 'tidy-row' + (r.g.check ? ' check' : '') }, tick,
        h('span', { class: 'tidy-old' }, r.s.name), h('span', { class: 'tidy-arrow' }, '→'), t, a,
        r.g.check ? h('span', { class: 'chip tidy-flag' }, 'check artist') : null);
      return { r, tick, t, a, row };
    });
    const count = h('b');
    const upd = () => { count.textContent = `${items.filter(i => i.tick.checked).length} of ${items.length} ticked`; };
    items.forEach(i => i.tick.addEventListener('change', upd)); upd();
    box.classList.add('tidy-modal');
    box.append(h('div', { class: 'modal-head' }, h('h2', null, 'Tidy names & artists'), h('button', { class: 'btn', onclick: close }, 'Cancel')),
      h('p', { class: 'hint' }, 'Suggested titles (artist taken out) and artists. Fix anything by typing. Untick any you don’t want. Rows marked “check artist” have more than one well-known version, so they start unticked. Nothing changes until you tap Apply.'),
      h('div', { class: 'tidy-list' }, ...items.map(i => i.row)),
      h('div', { class: 'view-head' }, count,
        h('button', { class: 'btn', onclick: () => { items.forEach(i => { i.tick.checked = true; }); upd(); } }, 'Tick all'),
        h('button', { class: 'btn primary', onclick: async () => {
          const undo = [];
          for (const i of items) if (i.tick.checked) {
            undo.push([i.r.s, i.r.s.name, i.r.s.artist || '']);
            i.r.s.name = i.t.value.trim() || i.r.s.name; i.r.s.artist = cleanArtist(i.a.value); await saveSong(i.r.s);
          }
          sortSongs(); close(); onDone && onDone();
          toast(`Updated ${undo.length} song${undo.length === 1 ? '' : 's'}`, { label: 'Undo', ms: 20000, fn: async () => {
            for (const [s, n, a] of undo) { s.name = n; s.artist = a; await saveSong(s); } sortSongs(); onDone && onDone(); toast('Put back');
          } });
        } }, 'Apply')));
  });
}

// Artist filter for song lists (Library, Setlists library): big tiles, remembered per list.
const AKEY = where => 'mpt.artistFilter.' + where;
export const getArtistFilter = where => localStorage.getItem(AKEY(where)) || '';
export function setArtistFilter(where, a) { if (a) localStorage.setItem(AKEY(where), a); else localStorage.removeItem(AKEY(where)); }
export function pickArtistFilter(where, onChange) {
  modal((box, close) => {
    const search = h('input', { type: 'search', class: 'text-input', placeholder: 'Search artists', 'aria-label': 'Search artists' });
    const grid = h('div', { class: 'set-grid ar-grid' });
    const cur = getArtistFilter(where), none = state.songs.filter(s => !s.artist).length;
    const pick = a => { setArtistFilter(where, a); close(); onChange(); };
    const draw = () => {
      const t = norm(search.value);
      grid.replaceChildren(
        !t ? h('button', { class: 'set-tile' + (!cur ? ' cur' : ''), onclick: () => pick('') }, h('b', null, 'All artists'), h('span', { class: 'st-sub' }, `${state.songs.length} songs`)) : null,
        ...allArtists().filter(a => !t || norm(a.name).includes(t)).map(a => h('button', { class: 'set-tile' + (a.name === cur ? ' cur' : ''), onclick: () => pick(a.name) },
          h('b', null, a.name), h('span', { class: 'st-sub' }, `${a.n} song${a.n === 1 ? '' : 's'}`))),
        !t && none ? h('button', { class: 'set-tile' + (cur === '\u0000none' ? ' cur' : ''), onclick: () => pick('\u0000none') }, h('b', null, 'No artist yet'), h('span', { class: 'st-sub' }, `${none} songs`)) : null);
    };
    search.addEventListener('input', draw); draw();
    box.append(h('div', { class: 'modal-head' }, h('h2', null, 'Show songs by'), h('button', { class: 'btn', onclick: close }, 'Close')), search, grid);
  });
}
export const artistTest = where => { const a = getArtistFilter(where); return !a ? () => true : a === '\u0000none' ? s => !s.artist : s => s.artist === a; };
export const artistLabel = a => a === '\u0000none' ? 'No artist' : a;
