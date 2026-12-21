// Only cache successful, validated downloads. A new namespace ignores old
// empty archives written by versions that cached HTTP errors as successes.
class ArchiveCache {
  constructor() {
    this.ready = new Promise(resolve => {
      if (!globalThis.indexedDB) return resolve(null);
      const open = indexedDB.open('TitledTracker', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('history');
      open.onsuccess = () => resolve(open.result);
      open.onerror = open.onblocked = () => resolve(null);
    }).catch(() => null);
  }

  async run(mode, action) {
    try {
      const db = await this.ready;
      if (!db) return;
      return await new Promise(resolve => {
        const tx = db.transaction('history', mode);
        const request = action(tx.objectStore('history'));
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = tx.onerror = () => resolve(undefined);
      });
    } catch { /* Scanning still works without browser storage. */ }
  }

  get(key) { return this.run('readonly', store => store.get(key)); }
  put(key, value) { return this.run('readwrite', store => store.put(value, key)); }
  clear() { return this.run('readwrite', store => store.clear()); }
}

class ChessEngine {
  constructor(cache = new ArchiveCache(), request = (...args) => fetch(...args)) {
    this.cache = cache;
    this.request = request;
    this.titledPlayers = globalThis.PRELOADED_TITLED_PLAYERS || {};
    this.controller = null;
  }

  abort() { this.controller?.abort(); }

  async download(url, signal) {
    for (let attempt = 0; ; attempt++) {
      signal.throwIfAborted();
      let response;
      try {
        response = await this.request(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]) });
        if (response.ok) return await response.json();
      } catch (error) {
        if (signal.aborted || attempt) throw error;
      }
      const status = response?.status;
      if (attempt || (status && status < 500 && status !== 429)) {
        throw Object.assign(new Error('Chess.com could not load this archive.'), { status });
      }
      const delay = status === 429 ? Math.max(2, Number(response.headers.get('Retry-After')) || 0) : 1;
      await new Promise((resolve, reject) => {
        const stop = () => { clearTimeout(timer); reject(signal.reason); };
        const timer = setTimeout(() => {
          signal.removeEventListener('abort', stop);
          resolve();
        }, delay * 1000);
        signal.addEventListener('abort', stop, { once: true });
      });
    }
  }

  async fetchTitledGames(username, options = {}, onProgress) {
    const user = username.trim().toLowerCase();
    if (!/^[a-z0-9_-]+$/.test(user)) throw new Error('Enter a valid Chess.com username.');
    if (this.controller) throw new Error('A scan is already in progress.');
    if (!Object.keys(this.titledPlayers).length) throw new Error('The title list is unavailable. Reload the page and try again.');
    this.controller = new AbortController();
    const { signal } = this.controller;
    const base = 'https://api.chess.com/pub/player/' + user + '/games/';
    const games = [], failed = [];
    let scannedGamesTotal = 0, currentIndex = 0, totalArchives = 0, limited = false;
    try {
      const { archives } = await this.download(base + 'archives', signal);
      if (!Array.isArray(archives)) throw new Error('Invalid list of archives from Chess.com.');
      const months = [...new Set(archives.map(url => {
        const match = /\/(\d{4}\/\d{2})$/.exec(url);
        if (!match) throw new Error('Invalid Chess.com archive date.');
        return match[1];
      }))].sort().reverse();
      totalArchives = months.length;
      const current = new Date().toISOString().slice(0, 7).replace('-', '/');
      for (const month of months) {
        if (signal.aborted) break;
        const key = 'chess/' + user + '/' + month;
        let monthly = month !== current && !options.forceRefresh && await this.cache.get(key);
        if (!Array.isArray(monthly)) {
          try {
            const data = await this.download(base + month, signal);
            if (!Array.isArray(data.games)) throw new Error('Incomplete archive');
            monthly = data.games;
            if (month !== current) await this.cache.put(key, monthly);
          } catch (error) {
            if (signal.aborted) break;
            failed.push(month);
            if (error.status === 429 || failed.length >= 3) break;
            monthly = [];
          }
        }
        // A quick example is bounded even for players with years of games.
        for (const raw of monthly.slice().reverse()) {
          if (options.max && scannedGamesTotal >= options.max) { limited = true; break; }
          scannedGamesTotal++;
          const game = this.processGame(raw, user);
          if (game) games.push(game);
        }
        currentIndex++;
        onProgress?.({ games, currentIndex, totalArchives, scannedGamesTotal, titledFound: games.length });
        if (limited || (options.max && scannedGamesTotal >= options.max && currentIndex < totalArchives)) {
          limited = true;
          break;
        }
      }
    } catch (error) {
      if (!signal.aborted) {
        if (error.status === 404) throw new Error('Chess.com player not found. Check the username or platform.');
        if (error.status === 429) throw new Error('Chess.com is limiting requests. Please try again in a minute.');
        throw new Error('Could not reach the Chess.com archives. Check your connection and try again.');
      }
    } finally {
      this.controller = null;
    }
    return { games, scannedGamesTotal, currentIndex, totalArchives, failed, limited, isAborted: signal.aborted };
  }

  processGame(rawGame, userHandle) {
    if (!rawGame.white || !rawGame.black) return null;

    const whiteUser = (rawGame.white.username || '').toLowerCase();
    const blackUser = (rawGame.black.username || '').toLowerCase();

    let userSide, userObj, oppObj;

    if (whiteUser === userHandle) {
      userSide = 'white';
      userObj = rawGame.white;
      oppObj = rawGame.black;
    } else if (blackUser === userHandle) {
      userSide = 'black';
      userObj = rawGame.black;
      oppObj = rawGame.white;
    } else {
      // User wasn't in this game (rare edge case)
      return null;
    }

    const oppUsername = oppObj.username || '';
    const oppClean = oppUsername.toLowerCase();

    // Check if opponent is titled (first check game object, then check our comprehensive titled map)
    const opponentTitle = oppObj.title || (Object.hasOwn(this.titledPlayers, oppClean) && this.titledPlayers[oppClean]);

    if (!/^(W?[GIFCN]M)$/.test(opponentTitle) || !/^https:\/\/(www\.)?chess\.com\//i.test(rawGame.url)) {
      return null; // Not a titled player game
    }

    // Determine result
    const userResult = (userObj.result || '').toLowerCase();
    const oppResult = (oppObj.result || '').toLowerCase();
    let result = 'loss';
    let resultText = 'Defeat';

    const drawResults = ['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'];

    if (userResult === 'win') {
      result = 'win';
      resultText = this.formatWinReason(oppResult);
    } else if (drawResults.includes(userResult) || drawResults.includes(oppResult)) {
      result = 'draw';
      resultText = this.formatDrawReason(userResult || oppResult);
    } else if (oppResult === 'win') {
      resultText = this.formatLossReason(userResult);
    } else return null;

    // Opening Name & ECO
    const ecoInfo = this.extractOpening(rawGame);

    // Moves count
    const movesCount = this.countMoves(rawGame.pgn);

    return {
      id: rawGame.uuid || rawGame.url,
      url: rawGame.url,
      date: new Date(rawGame.end_time * 1000),
      timestamp: rawGame.end_time,
      timeClass: rawGame.time_class || 'standard',
      timeControl: rawGame.time_control || '',
      userTitle: userObj.title || null,
      userColor: userSide,
      userRating: userObj.rating || 0,
      oppRating: oppObj.rating || 0,
      oppUsername: oppUsername,
      oppTitle: opponentTitle.toUpperCase(),
      result: result,
      resultText: resultText,
      userRawResult: userResult,
      oppRawResult: oppResult,
      eco: ecoInfo.eco,
      openingName: ecoInfo.name,
      moves: movesCount,
      fen: rawGame.fen || '',
      pgn: rawGame.pgn || '',
      rules: rawGame.rules || 'chess'
    };
  }

  formatWinReason(oppResult) {
    switch (oppResult) {
      case 'resigned': return 'Won by resignation';
      case 'checkmated': return 'Won by checkmate';
      case 'timeout': return 'Won on time';
      case 'abandoned': return 'Won by abandonment';
      default: return 'Victory';
    }
  }

  formatLossReason(userResult) {
    switch (userResult) {
      case 'resigned': return 'Lost by resignation';
      case 'checkmated': return 'Lost by checkmate';
      case 'timeout': return 'Lost on time';
      case 'abandoned': return 'Lost by abandonment';
      default: return 'Defeat';
    }
  }

  formatDrawReason(reason) {
    switch (reason) {
      case 'agreed': return 'Draw by agreement';
      case 'repetition': return 'Draw by repetition';
      case 'stalemate': return 'Draw by stalemate';
      case 'insufficient': return 'Draw by insufficient material';
      case '50move': return 'Draw by 50-move rule';
      case 'timevsinsufficient': return 'Draw: Timeout vs Insufficient';
      default: return 'Draw';
    }
  }

  extractOpening(game) {
    let eco = 'Unknown';
    let name = 'Standard Game';

    if (game.eco) {
      // Often a URL like https://www.chess.com/openings/Caro-Kann-Defense-2.Nf3
      try {
        const parts = game.eco.split('/openings/');
        if (parts.length > 1) {
          name = decodeURIComponent(parts[1])
            .replace(/-/g, ' ');
        }
      } catch (e) {}
    }

    // Try reading PGN headers for ECO code
    if (game.pgn) {
      const ecoMatch = game.pgn.match(/\[ECO "(.*?)"\]/);
      if (ecoMatch && ecoMatch[1]) {
        eco = ecoMatch[1];
      }
      const ecoUrlMatch = game.pgn.match(/\[ECOUrl ".*?\/openings\/(.*?)"\]/);
      if (ecoUrlMatch && ecoUrlMatch[1] && name === 'Standard Game') {
        try { name = decodeURIComponent(ecoUrlMatch[1]).replace(/-/g, ' '); } catch { /* malformed PGN */ }
      }
    }

    return { eco, name };
  }

  countMoves(pgn) {
    if (!pgn) return 0;
    const moves = pgn.replace(/^\[.*$/gm, '').replace(/\{[^}]*\}/g, '');
    return (moves.match(/\b\d+\.(?!\.)\s*[a-zA-Z0]/g) || []).length;
  }
}

if (typeof window !== 'undefined') window.ChessEngine = ChessEngine;
if (typeof module !== 'undefined') module.exports = { ChessEngine, ArchiveCache };
