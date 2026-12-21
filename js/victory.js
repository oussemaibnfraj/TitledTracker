// Only an opened win merits a profile lookup. No account login is needed.
async function qualifiesForGmCelebration(scan, game, registry, request = fetch) {
  if (scan.example || scan.options.max || game.result !== 'win' ||
      game.oppTitle !== 'GM' || game.userTitle) return false;
  if (scan.site === 'lichess') return game.userTitle === null;
  const name = scan.user.toLowerCase();
  if (scan.site !== 'chess' || Object.hasOwn(registry, name)) return false;
  // The bundled list can be a few days behind. Fail closed on unknown profiles.
  scan.untitled ??= (async () => {
    try {
      const response = await request('https://api.chess.com/pub/player/' + encodeURIComponent(name),
        {signal: AbortSignal.timeout(6000)});
      if (!response.ok) return false;
      const profile = await response.json();
      return profile.username?.toLowerCase() === name && !profile.title;
    } catch { return false; }
  })();
  return scan.untitled;
}
if (typeof module !== 'undefined') module.exports = qualifiesForGmCelebration;
