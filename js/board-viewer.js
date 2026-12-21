/**
 * Interactive Board Preview & Game Modal
 * Renders final FEN position cleanly onto an 8x8 grid without external heavy dependencies.
 */

class BoardViewer {
  // Outlines use the same 40-unit grid for both colors, independent of OS fonts.
  static paths = {
    P: 'M9 34Q9 29 14 27L17 19A7 7 0 1 1 23 19L26 27Q31 29 31 34Z M13 27H27',
    R: 'M7 35V31L12 27V16L8 13V6H13V10H17V6H23V10H27V6H32V13L28 16V27L33 31V35Z M12 16H28M12 27H28M8 31H32',
    N: 'M7 35V31Q18 23 18 17L10 23L5 19L13 9L12 4L19 7Q32 8 32 30L34 35Z M14 13H15M8 31H32M21 11Q28 15 28 26',
    B: 'M6 35Q6 30 15 27L16 24Q6 19 18 9A3 3 0 1 1 22 9Q34 19 24 24L25 27Q34 30 34 35Z M15 24H25M14 28H26M25 12L20 18',
    Q: 'M7 35L10 29L5 10L13 19L12 7L18 18L20 4L22 18L28 7L27 19L35 10L30 29L33 35Z M10 29Q20 26 30 29M9 25Q20 22 31 25',
    K: 'M20 3V11M16 6H24 M8 35L10 27Q-1 13 10 12Q16 12 20 20Q24 12 30 12Q41 13 30 27L32 35Z M16 14Q15 9 20 9Q25 9 24 14L20 21Z M10 27Q20 23 30 27M10 31Q20 27 30 31'
  };

  /**
   * Render an 8x8 chessboard from FEN string into the target container
   */
  renderFen(fen, container, flipped = false) {
    container.innerHTML = '';
    const boardEl = document.createElement('div');
    boardEl.className = 'mini-chessboard';

    // Default starting FEN if none provided
    const fenString = (fen && fen.trim()) ? fen.trim().split(' ')[0] : 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
    const ranks = fenString.split('/');

    // 8 ranks, 8 files
    const rankOrder = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
    const fileOrder = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

    for (const rIndex of rankOrder) {
      const rankStr = ranks[rIndex] || '8';
      const rankPieces = this.expandRank(rankStr);

      for (const fIndex of fileOrder) {
        const piece = rankPieces[fIndex] || '';
        const sq = document.createElement('div');
        const isLight = (rIndex + fIndex) % 2 === 0;
        sq.className = `chess-sq ${isLight ? 'light' : 'dark'}`;

        const file = 'abcdefgh'[fIndex];
        const rank = 8 - rIndex;
        if (fIndex === fileOrder[0]) sq.dataset.rank = rank;
        if (rIndex === rankOrder[7]) sq.dataset.file = file;
        const type = piece.toUpperCase();
        if (BoardViewer.paths[type]) {
          const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          const path = document.createElementNS(svg.namespaceURI, 'path');
          const white = piece === type;
          const name = {K:'king',Q:'queen',B:'bishop',R:'rook',N:'knight',P:'pawn'}[type];
          svg.setAttribute('viewBox', '0 0 40 40');
          svg.setAttribute('role','img');
          svg.setAttribute('aria-label', (white ? 'White ' : 'Black ') + name + ' on ' + file + rank);
          if (!white) svg.classList.add('piece-black');
          path.setAttribute('d', BoardViewer.paths[type]);
          svg.append(path);
          sq.append(svg);
        }

        boardEl.appendChild(sq);
      }
    }

    container.appendChild(boardEl);
  }

  /**
   * Expand FEN numbers (e.g., '3p4' -> ['', '', '', 'p', '', '', '', ''])
   */
  expandRank(rankStr) {
    const pieces = [];
    for (const ch of rankStr) {
      if (ch >= '1' && ch <= '8') {
        const emptyCount = parseInt(ch, 10);
        for (let i = 0; i < emptyCount; i++) {
          pieces.push('');
        }
      } else {
        pieces.push(ch);
      }
    }
    return pieces;
  }
}

window.BoardViewer = BoardViewer;
