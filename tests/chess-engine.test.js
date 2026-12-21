const test = require('node:test');
const assert = require('node:assert/strict');
const { ChessEngine } = require('../js/chess-engine');
const archive = 'https://api.chess.com/pub/player/alice/games/';
const sample = {
  white: {username:'Alice',result:'win',rating:2000},
  black: {username:'Bob',result:'resigned',rating:2350},
  url:'https://www.chess.com/game/live/123',
  end_time:1700000000, pgn:'[ECO "A00"]\n1. e4 {1. text} 1... c6 2. Nf3'
};

function setup(fetchMonth, months = ['2019/09']) {
  const data = new Map();
  const engine = new ChessEngine({get:k=>data.get(k), put:(k,v)=>data.set(k,v)}, (url, options) =>
    url === archive + 'archives' ? Response.json({ archives: months.map(m=>archive+m) }) : fetchMonth(url, options));
  engine.titledPlayers = { bob: 'GM', undefined: 'NM' };
  return { data, engine };
}

test('a transient failure is retried, never stored as an empty month', async () => {
  let calls = 0;
  const { data, engine } = setup(() => ++calls <= 2
    ? new Response(null,{status:503}) : Response.json({games:[sample]}));
  const failed = await engine.fetchTitledGames('Alice');
  assert.deepEqual(failed.failed,['2019/09']);
  assert.equal(data.size,0);
  const success = await engine.fetchTitledGames('Alice');
  assert.equal(success.games[0].oppTitle,'GM');
  assert.equal(success.games[0].moves,2);
  assert.equal(data.size,1);
  await engine.fetchTitledGames('Alice');
  assert.equal(calls,3);
  await engine.fetchTitledGames('Alice',{forceRefresh:true});
  assert.equal(calls,4);
});

test('a rejected archive cannot erase a good one on refresh', async () => {
  let ok = true;
  const { engine } = setup(() => Response.json(ok ? {games:[sample]} : {}));
  await engine.fetchTitledGames('alice');
  ok = false;
  assert.equal((await engine.fetchTitledGames('alice',{forceRefresh:true})).failed.length,1);
  assert.equal((await engine.fetchTitledGames('alice')).games.length,1);
});

test('newest month first, examples respect the cap and canceled scans return partial games', async () => {
  const seen = [];
  const { engine } = setup(url => {
    seen.push(url);
    return Response.json({games:[sample,sample]});
  }, ['2019/09','2020/03']);
  const preview = await engine.fetchTitledGames('ALICE',{max:1});
  assert.equal(preview.limited,true);
  assert.equal(preview.games.length,1);
  assert.deepEqual(seen,[archive+'2020/03']);
  const stopped = await engine.fetchTitledGames('alice',{},()=>engine.abort());
  assert.equal(stopped.isAborted,true);
  assert.equal(stopped.games.length,2);
  assert.equal(stopped.currentIndex,1);
});

test('current month is always refreshed', async () => {
  const month = new Date().toISOString().slice(0,7).replace('-','/');
  const { engine, data } = setup(() => Response.json({games:[]}),[month]);
  await engine.fetchTitledGames('alice');
  assert.equal(data.size,0);
});

test('handles renamed players, title checks, and invalid game links', () => {
  const { engine } = setup();
  const against = username => engine.processGame({...sample, black:{...sample.black, username}}, 'alice');
  assert.equal(against('undefined').oppTitle,'NM');
  assert.equal(against('constructor'),null);
  assert.equal(against('untitled'),null);
  assert.equal(engine.processGame({...sample,url:'https://example.org'},'alice'),null);
  assert.equal(engine.processGame({...sample,white:sample.black,black:sample.white},'alice').userColor,'black');
});

test('concurrent scans rejected, abort interrupts an active fetch', async () => {
  const {engine} = setup(null);
  engine.request = (_, {signal}) => new Promise((resolve,reject) => signal.addEventListener('abort',()=>reject(signal.reason)));
  const first = engine.fetchTitledGames('alice');
  await assert.rejects(engine.fetchTitledGames('bob'),/in progress/);
  engine.abort();
  assert.equal((await first).isAborted,true);
});
