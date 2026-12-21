/**
 * Interactive Board Preview & Game Modal
 * Renders final FEN position cleanly onto an 8x8 grid without external heavy dependencies.
 */

class BoardViewer {
  constructor() {
    this.pieceSymbols = {
      // White pieces
      'K': '♔',
      'Q': '♕',
      'R': '♖',
      'B': '♗',
      'N': '♘',
      'P': '♙',
      // Black pieces
      'k': '♚',
      'q': '♛',
      'r': '♜',
      'b': '♝',
      'n': '♞',
      'p': '♟︎'
    };
  }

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

        if (piece) {
          const pieceSpan = document.createElement('span');
          pieceSpan.textContent = this.pieceSymbols[piece] || piece;
          pieceSpan.className = piece === piece.toUpperCase() ? 'piece-white' : 'piece-black';
          
          // Style piece visually
          if (piece === piece.toUpperCase()) {
            pieceSpan.style.color = '#ffffff';
            pieceSpan.style.textShadow = '0 1px 2px rgba(0,0,0,0.8), 0 0 1px #000';
          } else {
            pieceSpan.style.color = '#111827';
            pieceSpan.style.textShadow = '0 1px 1px rgba(255,255,255,0.4)';
          }
          sq.appendChild(pieceSpan);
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
