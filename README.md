# TitledTracker

Search a public Chess.com or Lichess account for games against titled opponents. No account, API key, package installation or application backend is required.

## Local preview

On Windows, double-click **start.bat**. Alternatively, from the project folder run `node server.js` and open [the local site](http://127.0.0.1:3000/). Python 3 users can run `python server.py`. Stop a local server with Ctrl+C.

1. Choose Chess.com or Lichess. Select an example to check up to 100 recent games, or enter a username to scan all available completed games.
2. Choose a title above the games. Open **Filters** to choose result, speed, color, year and sort order. The record and exports reflect all filtered games across pages.
3. Open a game to see the final position, notation and head-to-head record. The small circle next to an opponent shows the searched player's color.
4. Use **Export** for PGN or CSV. PGN includes games with notation available.

## Data and limits

- Chess.com uses [monthly archives and title lists](https://www.chess.com/news/view/published-data-api). Completed past months are cached locally. Refresh bypasses that cache.
- [Lichess exports](https://lichess.org/api#tag/Games/operation/apiGamesUser) stream game by game. Full searches can take several minutes. Finished results are cached for six hours. Interrupted and example searches are not cached as full scans.
- Titles come from the latest bundled registry or the Lichess export. They can differ from the titles at the time of play. Accounts are matched by username. Renames and missing accounts may affect results. Ratings and records include different speeds, so use the speed filter when comparing them.
- Requests go directly from your browser to the selected site. Use **How it works** to clear this app's local cache and recent searches.
- TitledTracker is independent and is not affiliated with Chess.com or Lichess.

## Maintenance

Use Node.js 22 or newer. Run `node --test` for the offline tests. Run `node refresh-titles.js` to refresh all ten Chess.com title lists sequentially. The script validates responses before replacing the registry. The included GitHub Actions workflow refreshes the registry every Monday at 05:23 UTC once merged to main with Actions enabled and permission to push to main. It does not deploy the site.

The static app consists of `index.html`, `css/`, `js/`, `assets/` and `data/titled_players.js`. DM Sans and Source Serif 4 are self-hosted with their Open Font Licenses in `assets/`. The knight illustration and generation prompt are also in that folder.
