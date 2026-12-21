'use strict';
const $ = id => document.getElementById(id);
const dialog = document.querySelector('dialog');
const cache = new ArchiveCache();
const engines = { chess: new ChessEngine(cache), lichess: new LichessEngine() };
const names = { chess: 'Chess.com', lichess: 'Lichess' };
const examples = { chess: ['Hikaru', 'GothamChess', 'Erik'], lichess: ['DrNykterstein', 'penguingim1', 'alireza2003'] };
const num = value => value.toLocaleString('en-US');
const gameCount = count => num(count) + (count === 1 ? ' game' : ' games');
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const date = new Intl.DateTimeFormat('en-US', { day:'numeric', month:'short', year:'numeric' });
const opponent = g => g.oppTitle + ' ' + g.oppUsername;
const gap = g => g.oppRating - g.userRating;
const selected = () => $('scan').elements.platform.value;
const element = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
};
function button(text, action, style) {
  const node = element('button', text, style);
  node.type = 'button';
  node.onclick = action;
  return node;
}
function openPanel(title, ...content) {
  $('dialogTitle').textContent = title;
  $('panel').replaceChildren(...content);
  dialog.showModal();
  dialog.scrollTop = 0;
}
$('dismiss').onclick = () => dialog.close();
dialog.onclick = event => {
  const rect = dialog.getBoundingClientRect();
  if (event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom)) dialog.close();
};
let active = null;
let current = null;
let games = [], filtered = [], page = 1;
let historyItems = [];
try {
  const items = JSON.parse(localStorage.getItem('recent') || '[]');
  historyItems = items.filter(x => Object.hasOwn(names, x.site) && typeof x.user === 'string');
} catch { /* Optional storage. */ }
function saveHistory(items) {
  historyItems = items;
  try { localStorage.setItem('recent', JSON.stringify(items)); } catch {}
}
function updatePlatform() {
  const site = selected();
  $('username').placeholder = 'Enter ' + names[site] + ' username';
  $('error').hidden = true;
  $('examples').replaceChildren('Try', ...examples[site].map(user => {
    const pick = button(user, () => start(site, user, { max: 100 }));
    pick.title = 'Preview 100 recent games';
    return pick;
  }));
}
$('scan').onchange = event => { if (event.target.name === 'platform') updatePlatform(); };
$('scan').onsubmit = event => {
  event.preventDefault();
  start(selected(), $('username').value.trim());
};
updatePlatform();

$('help').onclick = () => {
  openPanel('How it works',
    element('strong','Choose a platform'),
    element('p','Enter a public username to scan completed games, newest first. The example names preview 100 games. Large histories can take several minutes.'),
    element('strong','Who counts as titled?'),
    element('p','Chess.com games are matched against ' + num(Object.keys(engines.chess.titledPlayers).length) + ' titled accounts as of ' + window.TITLE_DATE + '. Lichess exports include honorary Lichess Masters (LM). Bots are excluded. A player may have earned their title after your game.'),
    element('strong','Your data'),
    element('p','Requests go directly to the selected chess site. Recent searches and cached games stay in this browser. Refresh a result to download it again.'),
    button('Clear local history and cache', async event => {
      saveHistory([]);
      await cache.clear();
      event.target.textContent = 'Local history cleared';
    },'outline')
  );
};
$('recent').onclick = () => {
  const items = historyItems.map(({site,user}) => {
    const item = button(user, () => { dialog.close(); start(site,user); }, 'history');
    item.append(element('small', names[site]));
    return item;
  });
  openPanel('Recent searches', ...items,
    items.length ? button('Clear recent searches', () => { saveHistory([]); dialog.close(); }, 'back')
      : element('p','Your last five searches will appear here on this device.'));
};

function home(message) {
  if (active) engines[active.site].abort();
  active = null;
  $('recent').disabled = false;
  $('home').hidden = false;
  $('results').hidden = true;
  $('error').textContent = message || '';
  $('error').hidden = !message;
  $('username').focus({ preventScroll:true });
  $('username').select();
  window.scrollTo(0,0);
}
$('back').onclick = () => home();

async function start(site, user, options = {}) {
  if (!/^[a-z0-9_-]+$/i.test(user)) return home('Enter a username using letters, numbers, underscores or hyphens.');
  if (active) engines[active.site].abort();
  const scan = { site, user, options, example: examples[site].some(name => name.toLowerCase() === user.toLowerCase()) };
  active = current = scan;
  $('recent').disabled = true;
  $('scan').elements.platform.value = site;
  updatePlatform();
  $('username').value = user;
  $('home').hidden = true;
  $('results').hidden = false;
  $('handle').textContent = user;
  $('handle').focus({ preventScroll:true });
  window.scrollTo(0,0);
  $('platform').textContent = names[site];
  $('progress').hidden = false;
  $('progress').removeAttribute('value');
  $('status').textContent = 'Connecting to ' + names[site] + '…';
  $('action').textContent = 'Stop scan';
  $('action').onclick = () => engines[site].abort();
  games = [];
  resetFilters();
  toggleFilters(false);
  const key = 'lichess-v2/' + user.toLowerCase();
  let lastPaint = 0;
  const progress = data => {
    if (active !== scan) return;
    if (data.totalArchives && !options.max) {
      $('progress').max = data.totalArchives;
      $('progress').value = data.currentIndex;
    }
    $('status').textContent = 'Scanning · ' + gameCount(data.scannedGamesTotal) + ' checked · ' + num(data.titledFound) + (data.titledFound === 1 ? ' match' : ' matches');
    if (data.titledFound && (Date.now() - lastPaint > 1500)) {
      lastPaint = Date.now();
      display(data.games);
    }
  };
  try {
    const previous = site === 'lichess' && !options.max && !options.forceRefresh && await cache.get(key);
    if (active !== scan) return;
    const cached = previous && Date.now() - previous.time < 6 * 3600000;
    const result = cached ? previous.result : await engines[site].fetchTitledGames(user, options, progress);
    if (active !== scan) return;
    active = null;
    $('recent').disabled = false;
    const { scannedGamesTotal, failed, interrupted, limited, isAborted } = result;
    const incomplete = interrupted || failed?.length || isAborted;
    if (!cached && site === 'lichess' && !incomplete && !options.max) {
      cache.put(key, { time: Date.now(), result });
    }
    if (!options.max && scannedGamesTotal) {
      saveHistory([{site,user}, ...historyItems.filter(x => x.site !== site || x.user.toLowerCase() !== user.toLowerCase())].slice(0,5));
    }
    scan.incomplete = incomplete;
    scan.limited = limited;
    $('progress').hidden = true;
    const message = isAborted ? 'Stopped · Partial results' :
      failed?.length ? 'Incomplete · Could not load ' + failed.join(', ') :
      interrupted ? 'Incomplete · Connection interrupted' : limited ? 'Preview' :
      cached ? 'Saved scan · ' + new Date(previous.time).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}) : 'Scan complete';
    $('status').textContent = message + ' · ' + gameCount(scannedGamesTotal) + ' checked';
    $('action').textContent = incomplete ? 'Retry scan' : limited ? 'Scan full history' : 'Refresh';
    $('action').onclick = () => start(site, user, incomplete ? options : { forceRefresh: !limited });
    display(result.games);
  } catch (error) {
    if (active !== scan) return;
    active = null;
    home(error instanceof TypeError ? 'Could not connect to ' + names[site] + '. Please try again.' : error.message);
  }
}

function setOptions(id, label, choices) {
  const select = $(id);
  const old = select.value;
  select.replaceChildren(new Option(label, ''), ...choices.map(value => new Option(cap(value), value)));
  if (choices.includes(old)) select.value = old;
}
function display(matches) {
  games = matches.slice();
  const unique = fn => [...new Set(games.map(fn))];
  const counts = new Map();
  for (const game of games) counts.set(game.oppTitle, (counts.get(game.oppTitle) || 0) + 1);
  const focus = document.activeElement.dataset.title;
  const titleOrder = ['', 'GM','IM','FM','NM','CM','WGM','WIM','WFM','WNM','WCM','LM'];
  $('titles').replaceChildren(...titleOrder.filter(t => !t || counts.has(t)).map(t => {
    const pick = button(t || 'All', () => {
      selectedTitle = t;
      filter();
    });
    pick.dataset.title = t;
    pick.append(element('span', num(t ? counts.get(t) : games.length)));
    if (t) pick.title = new Set(games.filter(g => g.oppTitle === t).map(g => g.oppUsername.toLowerCase())).size + ' distinct opponents';
    return pick;
  }));
  if (focus !== undefined) [...$('titles').children].find(b => b.dataset.title === focus)?.focus({preventScroll:true});
  setOptions('year', 'All years', unique(g => String(g.date.getFullYear())).sort().reverse());
  setOptions('speed','All speeds', unique(g => g.timeClass).sort());
  filter(false);
}
const phone = matchMedia('(max-width:720px)');
function closeSheet() {
  toggleFilters(false);
  $('filterBtn').focus();
}
$('done').onclick = $('shade').onclick = closeSheet;
document.addEventListener('keydown', event => {
  if (!phone.matches || $('filters').hidden || dialog.open) return;
  if (event.key === 'Escape') closeSheet();
  if (event.key === 'Tab') {
    const end = event.shiftKey ? $('outcome') : $('done');
    if (document.activeElement === end) {
      event.preventDefault();
      (event.shiftKey ? $('done') : $('outcome')).focus();
    }
  }
});
function toggleFilters(show) {
  $('filters').hidden = $('shade').hidden = !show;
  if (show && phone.matches) $('outcome').focus();
  $('filterBtn').setAttribute('aria-expanded', String(show));
}
$('filterBtn').onclick = () => toggleFilters($('filters').hidden);
let selectedTitle = '';
const controls = ['outcome','color','speed','year'];
function resetFilters() {
  selectedTitle = '';
  for (const id of controls) $(id).value = '';
  $('keyword').value = '';
  $('sort').value = 'timestamp';
  filter();
}
$('reset').onclick = resetFilters;
$('filters').onchange = $('keyword').oninput = () => filter();
function filter(reset = true) {
  if (reset) page = 1;
  const term = $('keyword').value.trim().toLowerCase();
  const title = selectedTitle;
  for (const b of $('titles').children) b.setAttribute('aria-pressed',String(b.dataset.title === title));
  const [outcome, color, speed, year] = controls.map(id => $(id).value);
  const n = controls.filter(id => $(id).value).length;
  $('filterBtn').querySelector('span').textContent = n ? 'Filters (' + n + ')' : 'Filters';
  $('filterBtn').classList.toggle('active', !!n);
  filtered = games.filter(g =>
    (!title || g.oppTitle === title) && (!outcome || g.result === outcome) &&
    (!color || g.userColor === color) && (!speed || g.timeClass === speed) &&
    (!year || String(g.date.getFullYear()) === year) &&
    (!term || [g.oppUsername,g.eco,g.openingName].some(v => v.toLowerCase().includes(term)) || g.oppTitle.toLowerCase() === term));
  const sort = $('sort').value;
  const key = sort.replace(/^-/, '');
  const value = g => key === 'upset' ? gap(g) : g[key];
  filtered.sort((a,b) => {
    const x = value(a), y = value(b);
    return (sort.startsWith('-') ? 1 : -1) * (typeof x === 'number' ? x-y : x.localeCompare(y));
  });
  $('games').hidden = !games.length;
  $('count').textContent = num(filtered.length);
  $('done').textContent = 'Show ' + gameCount(filtered.length);
  $('export').disabled = !filtered.length;
  $('empty').replaceChildren();
  if (!filtered.length && (games.length || !active)) {
    if (games.length) $('empty').append(element('p','No games match those filters.'), button('Clear filters', resetFilters, 'outline'));
    else if (current.incomplete) $('empty').append(element('p','No matches yet. Retry to finish the search.'));
    else $('empty').append(element('h2','No titled opponents found'), element('p',current.limited ? 'Try scanning the full history.' : 'Try another username or platform.'), button('New search', () => home(), 'outline'));
  }
  metrics();
  renderPage();
}
function metrics() {
  const target = $('summary');
  target.replaceChildren();
  if (!filtered.length) return;
  function stat(label, main, sub, game) {
    const item = game ? button('', () => {
      if (label !== 'Most played') return preview(game);
      $('keyword').value = game.oppUsername;
      filter();
      $('games').scrollIntoView();
    }, 'stat') : element('div', '', 'stat');
    item.append(label, element('strong', main), element('small', sub));
    target.append(item);
  }
  const opponents = new Map();
  let wins = 0, draws = 0, best, upset, frequent;
  for (const g of filtered) {
    if (g.result === 'win') {
      wins++;
      if (!best || best.oppRating < g.oppRating) best = g;
      if (gap(g) > 0 && (!upset || gap(g) > gap(upset))) upset = g;
    }
    if (g.result === 'draw') draws++;
    const key = g.oppUsername.toLowerCase();
    const record = opponents.get(key) || { count:0, game:g };
    record.count++;
    opponents.set(key, record);
    if (!frequent || record.count > frequent.count) frequent = record;
  }
  const total = filtered.length;
  stat('Titled opponents', num(opponents.size), num(total) + (total === 1 ? ' game' : ' games'));
  stat('Win rate', +(100*wins/total).toFixed(1) + '%', num(wins) + 'W · ' + num(draws) + 'D · ' + num(total-wins-draws) + 'L');
  if (best) stat('Highest-rated win',opponent(best),best.oppRating + ' · ' + date.format(best.date),best);
  else {
    const top = filtered.reduce((a,b) => a.oppRating >= b.oppRating ? a : b);
    stat('Strongest opponent',opponent(top),top.oppRating + ' · ' + date.format(top.date),top);
  }
  if (upset && upset !== best) stat('Biggest upset','+' + gap(upset),opponent(upset),upset);
  else if (frequent.count > 1) stat('Most played',opponent(frequent.game),num(frequent.count) + ' games',frequent.game);
  else {
    const first = filtered.reduce((a,b) => a.timestamp < b.timestamp ? a : b);
    stat('Earliest match',opponent(first),date.format(first.date),first);
  }
}

const columns = { timestamp:'Date',oppUsername:'Opponent',oppRating:'Rating',result:'Result',timeClass:'Speed',openingName:'Opening',moves:'Moves' };
for (const [key, label] of Object.entries(columns)) {
  const heading = button(label, () => {
    $('sort').value = $('sort').value === key ? '-' + key : key;
    filter();
  });
  heading.dataset.sort = key;
  $('columns').append(heading);
  for (const prefix of ['', '-']) {
    if (![...$('sort').options].some(opt => opt.value === prefix + key)) {
      $('sort').add(new Option(label + (prefix ? ' ↑' : ' ↓'), prefix + key));
    }
  }
}
function renderPage() {
  const size = Number($('size').value);
  const pages = Math.max(Math.ceil(filtered.length / size), 1);
  page = Math.min(page, pages);
  const offset = (page - 1) * size;
  $('pages').textContent = page + ' / ' + pages;
  $('prev').disabled = page === 1;
  $('next').disabled = page === pages;
  document.querySelector('.paging').hidden = filtered.length <= 25;
  $('columns').hidden = !filtered.length;
  for (const [key,label] of Object.entries(columns)) {
    const heading = $('columns').querySelector('[data-sort="' + key + '"]');
    const sort = $('sort').value;
    const indicator = sort === key ? ' ↓' : sort === '-' + key ? ' ↑' : '';
    heading.textContent = label + indicator;
    heading.setAttribute('aria-label',label + (indicator ? (sort === key ? ', descending' : ', ascending') : ''));
  }
  const focusId = document.activeElement.dataset.game;
  const rows = filtered.slice(offset, offset + size).map(g => {
    const row = button('', () => preview(g), 'gameRow');
    row.dataset.game = g.id;
    const who = element('span', '', 'who');
    who.append(element('span','Playing as ' + g.userColor + ' against ', 'sr'),element('i', '', 'piece ' + g.userColor), element('b',g.oppTitle),g.oppUsername);
    const arrow = $('scan').querySelector('button svg').cloneNode(true);
    row.append(element('span',date.format(g.date),'date'), who, element('span', g.oppRating || '—', 'rating'),
      element('span',cap(g.result),'score ' + g.result),element('span',cap(g.timeClass),'speed'),
      element('span',g.openingName),element('span',g.moves || '—'),arrow);
    return row;
  });
  $('list').replaceChildren(...rows);
  if (focusId) (rows.find(row => row.dataset.game === focusId) || rows[0])?.focus({preventScroll:true});
}
function changePage(delta) {
  page += delta;
  renderPage();
  $('games').scrollIntoView();
}
$('prev').onclick = () => changePage(-1);
$('next').onclick = () => changePage(1);
$('size').onchange = () => { page = 1; changePage(0); };

function preview(g) {
  const board = element('div');
  if (g.fen) {
    new BoardViewer().renderFen(g.fen,board,g.userColor === 'black');
    board.setAttribute('role','img');
    board.setAttribute('aria-label','Final position from ' + g.userColor + '’s side');
  }
  const text = element('details');
  text.append(element('summary','Game notation'),element('pre', g.pgn || 'PGN unavailable'));
  const actions = element('div',null,'actions');
  const link = element('a','Open on ' + names[current.site] + ' ↗','primary');
  link.href = g.url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  const copy = button('Copy PGN', async () => {
    try {
      await navigator.clipboard.writeText(g.pgn);
      copy.textContent = 'Copied';
    } catch {
      text.open = true;
      copy.textContent = 'Select notation above';
    }
  }, 'outline');
  copy.disabled = !g.pgn;
  actions.append(copy,link);
  const score = element('strong',g.resultText === cap(g.result) || g.resultText.startsWith('Won') || g.resultText.startsWith('Lost') || g.resultText.startsWith('Draw') ? g.resultText : cap(g.result) + ' · ' + g.resultText, g.result);
  const headToHead = games.filter(other => other.oppUsername.toLowerCase() === g.oppUsername.toLowerCase());
  const record = element('div');
  if (headToHead.length > 1) {
    const tally = type => headToHead.filter(match => match.result === type).length;
    record.append(element('small','Head-to-head in this scan · ' + tally('win') + 'W · ' + tally('draw') + 'D · ' + tally('loss') + 'L'));
  }
  const celebration = element('div');
  openPanel('vs ' + opponent(g), score,
    element('p', date.format(g.date) + ' · ' + cap(g.timeClass) + ' (' + gameClock(g.timeControl) + ') · ' + g.moves + ' moves'),
    celebration, board, element('strong',current.user + ' (' + g.userRating + ') as ' + g.userColor + ' vs ' + g.oppRating),
    element('p',g.openingName + ' · ' + g.eco), record, text, actions);
  qualifiesForGmCelebration(current, g, engines.chess.titledPlayers).then(show => {
    if (!show || !celebration.isConnected || !dialog.open) return;
    celebration.append(element('strong','BEAT THE GM!!','victory'));
  });
}

function gameClock(control) {
  const match = /^(\d+)(?:\+(\d+))?$/.exec(control);
  if (!match) return control.replace(/^1\/(\d+)$/, (_, seconds) => seconds / 86400 + ' days per move');
  const minutes = Number(match[1]) / 60;
  return (Number.isInteger(minutes * 100) ? minutes : match[1] + 's') + '+' + (match[2] || 0);
}

function download(blob, ext) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'TitledTracker-' + current.site + '-' + current.user + '.' + ext;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
function csvCell(value) {
  const safe = String(value).replace(/^([=+@\-\t\r])/, "'$1");
  return '"' + safe.replace(/"/g,'""') + '"';
}
$('export').onclick = () => {
  const snapshot = filtered.slice();
  const pgn = snapshot.filter(g => g.pgn);
  const actions = element('div',null,'actions');
  const notation = button('PGN (' + num(pgn.length) + ')', () => {
    download(new Blob([pgn.map(g => g.pgn.trim()).join('\n\n')], {type:'application/x-chess-pgn'}),'pgn');
    dialog.close();
  },'primary');
  notation.disabled = !pgn.length;
  actions.append(notation,button('CSV spreadsheet', () => {
    const rows = snapshot.map(g => [g.date.toISOString(),g.oppUsername,g.oppTitle,g.oppRating,g.userColor,g.userRating,
      g.result,g.resultText,g.timeClass,g.timeControl,g.openingName,g.eco,g.moves,g.url].map(csvCell).join(','));
    rows.unshift('Date UTC,Opponent,Title,Opponent Rating,Color,Rating,Result,Termination,Speed,Time Control,Opening,ECO,Moves,URL');
    download(new Blob([rows.join('\r\n')], {type:'text/csv;charset=utf-8'}),'csv');
    dialog.close();
  }, 'outline'));
  openPanel('Export games', element('p',gameCount(snapshot.length) + ' across all pages with the current filters.'), actions);
};
