// Lichess streams finished games newest first. Player titles come from the
// accounts at export time, so they cannot establish the title on the game date.
class LichessEngine {
  static titles = new Set(['GM', 'IM', 'FM', 'CM', 'NM', 'WGM', 'WIM', 'WFM', 'WCM', 'WNM', 'LM']);

  constructor(request = (url, options) => fetch(url, options)) {
    this.request = request;
    this.controller = null;
    this.retryAfter = 0;
  }

  abort() {
    this.controller?.abort();
  }

  async fetchTitledGames(username, options = {}, onProgress) {
    const user = username.trim().toLowerCase();
    if (!/^[a-z0-9_-]+$/.test(user)) throw new Error('Enter a valid Lichess username.');
    if (this.controller) throw new Error('A Lichess scan is already in progress.');
    if (Date.now() < this.retryAfter) throw new Error('Lichess rate limit reached. Wait a minute and retry.');

    const url = new URL('https://lichess.org/api/games/user/' + user);
    // Keep moves for PGN export and final positions for the board preview.
    url.search = new URLSearchParams({
      opening: 'true', pgnInJson: 'true', lastFen: 'true', evals: 'false', clocks: 'false'
    });
    if (options.max !== undefined) {
      if (!Number.isSafeInteger(options.max) || options.max < 1) throw new Error('Invalid game limit.');
      url.searchParams.set('max', options.max);
    }

    const controller = new AbortController();
    this.controller = controller;
    const games = [];
    let scannedGamesTotal = 0;
    const report = () => onProgress?.({ games, scannedGamesTotal, titledFound: games.length });
    let interrupted = false;
    try {
      const response = await this.request(url, {
        headers: { Accept: 'application/x-ndjson' },
        signal: controller.signal
      });
      if (response.status === 404) throw new Error('Lichess player not found or unavailable.');
      if (response.status === 429) {
        this.retryAfter = Date.now() + 60000;
        throw new Error('Lichess rate limit reached. Wait a minute and retry.');
      }
      if (!response.ok || !response.body) {
        throw new Error(`Could not download Lichess games (HTTP ${response.status}).`);
      }
      for await (const raw of this.readGames(response.body)) {
        if (controller.signal.aborted) break;
        const game = this.processGame(raw, user);
        scannedGamesTotal++;
        if (game) games.push(game);
        if (scannedGamesTotal === 1 || scannedGamesTotal % 10 === 0) report();
        if (controller.signal.aborted) break;
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        if (!scannedGamesTotal) throw error;
        interrupted = true;
      }
    } finally {
      this.controller = null;
    }
    report();
    return { games, scannedGamesTotal, interrupted, limited: scannedGamesTotal === options.max, isAborted: controller.signal.aborted };
  }

  async *readGames(body) {
    const reader = body.pipeThrough(new TextDecoderStream()).getReader();
    let buffered = '';
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const lines = (buffered + value).split('\n');
        buffered = lines.pop();
        for (const line of lines) {
          if (line.trim()) yield JSON.parse(line);
        }
      }
      if (buffered.trim()) yield JSON.parse(buffered);
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }

  processGame(raw, user) {
    if (!raw.players || !/^[a-zA-Z0-9]{8}$/.test(raw.id ?? '')) {
      throw new Error('Unexpected game data from Lichess.');
    }
    const { white, black } = raw.players;
    const isWhite = white?.user?.id === user;
    if (!isWhite && black?.user?.id !== user) return null;
    const player = isWhite ? white : black;
    const opponent = isWhite ? black : white;
    const title = opponent?.user?.title;
    if (!LichessEngine.titles.has(title)) return null;

    const userColor = isWhite ? 'white' : 'black';
    let result;
    if (raw.winner) result = raw.winner === userColor ? 'win' : 'loss';
    else if (['draw', 'stalemate', 'timeout', 'outoftime'].includes(raw.status)) result = 'draw';
    else return null; // Skip aborted, unfinished and unscored games.

    const reasons = {
      mate: 'Checkmate', resign: 'Resignation', stalemate: 'Stalemate',
      outoftime: 'Time expired', timeout: 'Timeout', draw: 'Draw',
      cheat: 'Fair play', variantEnd: 'Variant end'
    };
    const { clock, daysPerTurn, opening } = raw;
    const end = raw.lastMoveAt ?? raw.createdAt;
    const plies = raw.moves?.trim().split(/\s+/).filter(Boolean).length ?? 0;
    return {
      id: raw.id, url: 'https://lichess.org/' + raw.id,
      date: new Date(end), timestamp: Math.floor(end / 1000),
      timeClass: raw.speed,
      timeControl: clock ? `${clock.initial}+${clock.increment}` : daysPerTurn ? `${daysPerTurn}d/move` : 'Unlimited',
      userTitle: player.user.title || null, userColor, userRating: player.rating ?? 0, oppRating: opponent.rating ?? 0,
      oppUsername: opponent.user.name || opponent.user.id, oppTitle: title,
      result, resultText: reasons[raw.status] || result,
      eco: opening?.eco ?? 'Unknown', openingName: opening?.name ?? 'Unknown',
      moves: Math.ceil(plies / 2), fen: raw.lastFen ?? '', pgn: raw.pgn ?? '',
      rules: raw.variant === 'standard' ? 'chess' : raw.variant
    };
  }
}

if (typeof window !== 'undefined') window.LichessEngine = LichessEngine;
if (typeof module !== 'undefined') module.exports = LichessEngine;


