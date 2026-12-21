const test = require('node:test');
const assert = require('node:assert/strict');
const LichessEngine = require('../js/lichess-engine');

const game = {
  id: '0123abcd', variant: 'standard', speed: 'blitz', lastMoveAt: 1700000000123,
  clock: { initial: 180, increment: 2 },
  players: {
    white: { user: { id: 'alice', name: 'Alice', title: 'GM' }, rating: 2600 },
    black: { user: { id: 'bob', name: 'Bob', title: 'IM' }, rating: 2400 }
  },
  winner: 'white', status: 'resign', moves: 'e4 e5 Nf3',
  opening: { name: 'Réti', eco: 'A04' }, pgn: '1. e4 e5 2. Nf3 1-0',
  lastFen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2'
};

test('streams split UTF-8, blank lines, and an unterminated final record', async () => {
  const bytes = new TextEncoder().encode(JSON.stringify(game) + '\r\n\n' +
    JSON.stringify({ ...game, id: 'abcdef12', winner: undefined, status: 'stalemate' }));
  const engine = new LichessEngine(async (url, options) => {
    assert.equal(url.pathname, '/api/games/user/bob');
    assert.equal(options.headers.Accept, 'application/x-ndjson');
    const cut = bytes.indexOf(0xc3) + 1;
    return new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(bytes.slice(0, cut));
        controller.enqueue(bytes.slice(cut));
        controller.close();
      }
    }));
  });
  const result = await engine.fetchTitledGames(' BoB ');
  assert.equal(result.scannedGamesTotal, 2);
  assert.equal(result.isAborted, false);
  const [first, second] = result.games;
  assert.equal(first.oppTitle, 'GM');
  assert.equal(first.userColor, 'black');
  assert.equal(first.openingName, 'Réti');
  assert.equal(first.result, 'loss');
  assert.equal(first.fen, game.lastFen);
  assert.equal(first.pgn, game.pgn);
  assert.equal(first.moves, 2);
  assert.equal(first.timestamp, 1700000000);
  assert.equal(second.result, 'draw');
});

test('only counts titled human opponents in scored games', () => {
  const engine = new LichessEngine();
  assert.equal(engine.processGame(game, 'alice').result, 'win');
  assert.equal(engine.processGame(game, 'someone'), null);
  assert.equal(engine.processGame({ ...game, status: 'aborted', winner: undefined }, 'alice'), null);
  for (const title of [undefined, 'BOT', 'LM', 'WGM', 'NM']) {
    const black = { user: { ...game.players.black.user, title } };
    const match = engine.processGame({ ...game, players: { ...game.players, black } }, 'alice');
    if (!title || title === 'BOT') assert.equal(match, null);
    else assert.equal(match.oppTitle, title);
  }
});

test('stopping preserves only games already scanned and allows a fresh search', async () => {
  const engine = new LichessEngine(async () => new Response((JSON.stringify(game) + '\n').repeat(2)));
  const result = await engine.fetchTitledGames('alice', {}, () => engine.abort());
  assert.equal(result.games.length, 1);
  assert.equal(result.isAborted, true);
  assert.equal((await engine.fetchTitledGames('alice')).games.length, 2);
});

test('a rate limit blocks immediate retries', async () => {
  let calls = 0;
  const engine = new LichessEngine(async () => {
    calls++;
    return new Response(null, { status: 429 });
  });
  await assert.rejects(engine.fetchTitledGames('alice'), /minute/);
  await assert.rejects(engine.fetchTitledGames('bob'), /minute/);
  assert.equal(calls, 1);
});

test('invalid users and truncated exports do not look like empty histories', async () => {
  const missing = new LichessEngine(async () => new Response(null, { status: 404 }));
  await assert.rejects(missing.fetchTitledGames('alice'), /not found/);
  await assert.rejects(missing.fetchTitledGames('../alice'), /valid/);
  const partial = new LichessEngine(async () => new Response(JSON.stringify(game) + '\n{"id":'));
  const scan = await partial.fetchTitledGames('alice');
  assert.equal(scan.interrupted, true);
  assert.equal(scan.games.length, 1);
  const malformed = new LichessEngine(async () => new Response('{"id":'));
  await assert.rejects(malformed.fetchTitledGames('alice'), SyntaxError);
});
