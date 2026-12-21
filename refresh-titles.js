// Run with Node 20+ before publication. Never replace a good list with a partial one.
const fs = require('node:fs/promises');
const path = require('node:path');
const previous = require('./data/titled_players.json');

async function refresh() {
  const registry = Object.create(null);
  for (const title of ['GM','WGM','IM','WIM','FM','WFM','CM','WCM','NM','WNM']) {
    const response = await fetch('https://api.chess.com/pub/titled/' + title, {
      headers: { 'User-Agent': 'TitledTracker/1.0 (registry refresh)' },
      signal: AbortSignal.timeout(20000)
    });
    if (!response.ok) throw new Error(title + ' returned HTTP ' + response.status);
    const { players } = await response.json();
    const oldCount = Object.values(previous).filter(value => value === title).length;
    if (!Array.isArray(players) || !players.length || players.length < oldCount * 0.9) {
      throw new Error('Unexpected player count for ' + title);
    }
    for (const player of players) {
      if (typeof player !== 'string' || !player.trim()) throw new Error('Invalid player');
      registry[player.toLowerCase()] ??= title;
    }
    console.log(title,players.length);
  }
  const total = Object.keys(registry).length;
  if (total < Object.keys(previous).length * 0.95) throw new Error('Too few distinct players');
  const data = JSON.stringify(registry);
  const date = new Date().toISOString().slice(0, 10);
  const file = path.join(__dirname,'data','titled_players');
  await fs.writeFile(file + '.json.tmp', data);
  await fs.writeFile(file + '.js.tmp', 'window.PRELOADED_TITLED_PLAYERS = ' + data + ';\nwindow.TITLE_DATE = "' + date + '";\n');
  await fs.rename(file + '.json.tmp',file + '.json');
  await fs.rename(file + '.js.tmp',file + '.js');
  console.log('Updated',total,'titled accounts on',date);
}
refresh().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
