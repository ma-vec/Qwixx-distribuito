// ─── QWIXX GAME ENGINE ───────────────────────────────────────────────────────

const ROWS = {
  red:    { color: 'red',    direction: 'asc',  numbers: [2,3,4,5,6,7,8,9,10,11,12] },
  yellow: { color: 'yellow', direction: 'asc',  numbers: [2,3,4,5,6,7,8,9,10,11,12] },
  green:  { color: 'green',  direction: 'desc', numbers: [12,11,10,9,8,7,6,5,4,3,2] },
  blue:   { color: 'blue',   direction: 'desc', numbers: [12,11,10,9,8,7,6,5,4,3,2] },
};

const SCORE_TABLE = [0, 1, 3, 6, 10, 15, 21, 28, 36, 45, 55, 66, 78];
// index = numero di croci segnate → punteggio

function createGame() {
  return {
    players: {},        // { socketId: { name, penalties, board } }
    playerOrder: [],    // [socketId, socketId]
    activePlayerIndex: 0,
    dice: null,         // { w1, w2, r, y, g, b }
    phase: 'waiting',   // waiting | rolling | marking | end
    closedRows: [],     // colori chiusi
    actions: {},        // { socketId: action } raccolte nel round
    turnState: {
      whiteUsed: {},
      activeHasMarked: false,
    },
    round: 0,
  };
}

function createBoard() {
  // board[color][number] = false (non segnato) | true (segnato)
  const board = {};
  for (const [color, row] of Object.entries(ROWS)) {
    board[color] = {};
    for (const n of row.numbers) board[color][n] = false;
  }
  return board;
}

function rollDice() {
  const d6 = () => Math.ceil(Math.random() * 6);
  return { w1: d6(), w2: d6(), r: d6(), y: d6(), g: d6(), b: d6() };
}

// Calcola le mosse valide per un giocatore dato lo stato
// isActive: true = giocatore di turno, false = giocatore passivo
function getValidMoves(game, socketId, isActive) {
  const { dice, closedRows } = game;
  const board = game.players[socketId].board;
  const moves = [];
  const white = dice.w1 + dice.w2;

  if (isActive) {
    // Mossa bianca: disponibile solo finché non è stata già usata da questo giocatore in questo turno
    if (!game.turnState.whiteUsed[socketId]) {
      for (const color of ['red', 'yellow', 'green', 'blue']) {
        if (closedRows.includes(color)) continue;
        if (canMark(board, color, white)) {
          moves.push({ type: 'white', color, number: white });
        }
      }
    }

    // Mossa colorata: chiude subito il turno dell'attivo
    const colorDice = { red: dice.r, yellow: dice.y, green: dice.g, blue: dice.b };
    for (const [color, colorDie] of Object.entries(colorDice)) {
      if (closedRows.includes(color)) continue;
      const sum1 = dice.w1 + colorDie;
      const sum2 = dice.w2 + colorDie;
      for (const sum of [sum1, sum2]) {
        if (canMark(board, color, sum)) {
          // evita duplicati
          if (!moves.find(m => m.type === 'color' && m.color === color && m.number === sum)) {
            moves.push({ type: 'color', color, number: sum });
          }
        }
      }
    }
  } else {
    // Passivo: solo somma dei due bianchi
    if (!game.turnState.whiteUsed[socketId]) {
      for (const color of ['red', 'yellow', 'green', 'blue']) {
        if (closedRows.includes(color)) continue;
        if (canMark(board, color, white)) {
          moves.push({ type: 'white', color, number: white });
        }
      }
    }
  }

  return moves;
}

// Controlla se un numero può essere segnato in una riga
// (deve essere a destra dell'ultimo segnato)
function canMark(board, color, number) {
  const row = ROWS[color];
  if (!row.numbers.includes(number)) return false;
  if (board[color][number]) return false; // già segnato

  const idx = row.numbers.indexOf(number);
  // Controlla il requisito del 12/2 finale (serve almeno 5 croci)
  const isLast = idx === row.numbers.length - 1;
  const marked = countMarked(board, color);
  if (isLast && marked < 5) return false;

  // Tutti i numeri a sinistra di questo devono essere non segnati
  // (non si può tornare indietro)
  for (let i = 0; i < idx; i++) {
    if (board[color][row.numbers[i]]) {
      // c'è un segnato prima → ok solo se questo è più a destra
      // (già garantito dall'ordine, dobbiamo solo verificare che non ci siano
      // numeri segnati DOPO quello che vogliamo segnare)
    }
  }
  // Verifica: non ci devono essere numeri segnati dopo idx
  for (let i = idx + 1; i < row.numbers.length; i++) {
    if (board[color][row.numbers[i]]) return false;
  }
  // Verifica: il numero deve essere a destra dell'ultimo segnato
  let lastMarkedIdx = -1;
  for (let i = 0; i < row.numbers.length; i++) {
    if (board[color][row.numbers[i]]) lastMarkedIdx = i;
  }
  if (idx <= lastMarkedIdx) return false;

  return true;
}

function countMarked(board, color) {
  return Object.values(board[color]).filter(Boolean).length;
}

// Applica una mossa al board di un giocatore
function applyMark(game, socketId, color, number) {
  const board = game.players[socketId].board;
  board[color][number] = true;

  // Se ha segnato il numero finale (12 per asc, 2 per desc), chiude la riga
  const row = ROWS[color];
  const lastNumber = row.numbers[row.numbers.length - 1];
  if (number === lastNumber && !game.closedRows.includes(color)) {
    game.closedRows.push(color);
    return { rowClosed: color };
  }
  return {};
}

function addPenalty(game, socketId) {
  game.players[socketId].penalties += 1;
}

function calculateScore(game, socketId) {
  const { board, penalties } = game.players[socketId];
  let total = 0;
  for (const color of ['red', 'yellow', 'green', 'blue']) {
    const count = countMarked(board, color);
    total += SCORE_TABLE[count];
  }
  total -= penalties * 5;
  return total;
}

function checkEndGame(game) {
  // Fine se 2+ righe chiuse
  if (game.closedRows.length >= 2) return true;
  // Fine se qualcuno ha 4 penalità
  for (const p of Object.values(game.players)) {
    if (p.penalties >= 4) return true;
  }
  return false;
}

function getActivePlayerId(game) {
  return game.playerOrder[game.activePlayerIndex];
}

function nextTurn(game) {
  game.activePlayerIndex = (game.activePlayerIndex + 1) % game.playerOrder.length;
  game.round += 1;
  game.actions = {};
  game.dice = null;
  game.turnState = {
    whiteUsed: {},
    activeHasMarked: false,
  };
}

// Serializza lo stato da inviare al client (senza info private)
function getPublicState(game) {
  const players = {};
  for (const [id, p] of Object.entries(game.players)) {
    players[id] = {
      name: p.name,
      penalties: p.penalties,
      board: p.board,
      score: calculateScore(game, id),
    };
  }
  return {
    players,
    playerOrder: game.playerOrder,
    activePlayerId: getActivePlayerId(game),
    dice: game.dice,
    phase: game.phase,
    closedRows: game.closedRows,
    round: game.round,
  };
}

module.exports = {
  createGame,
  createBoard,
  rollDice,
  getValidMoves,
  applyMark,
  addPenalty,
  calculateScore,
  checkEndGame,
  getActivePlayerId,
  nextTurn,
  getPublicState,
  canMark,
  countMarked,
  ROWS,
};
