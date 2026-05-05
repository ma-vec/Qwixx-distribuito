// ─── QWIXX CLIENT ─────────────────────────────────────────────────────────────

const socket = io();

// Configurazione righe (uguale al server)
const ROWS_CONFIG = {
  red:    { direction: 'asc',  numbers: [2,3,4,5,6,7,8,9,10,11,12] },
  yellow: { direction: 'asc',  numbers: [2,3,4,5,6,7,8,9,10,11,12] },
  green:  { direction: 'desc', numbers: [12,11,10,9,8,7,6,5,4,3,2] },
  blue:   { direction: 'desc', numbers: [12,11,10,9,8,7,6,5,4,3,2] },
};
const COLORS = ['red', 'yellow', 'green', 'blue'];

// ─── STATE ────────────────────────────────────────────────────────────────────
let myId = null;
let currentState = null;
let timerInterval = null;
let timerSeconds = 30;

// ─── LOBBY ────────────────────────────────────────────────────────────────────
document.getElementById('joinBtn').addEventListener('click', () => {
  const name = document.getElementById('nameInput').value.trim() || 'Giocatore';
  socket.emit('join', { name });
  document.getElementById('lobbyMsg').textContent = 'Connessione in corso...';
});

document.getElementById('nameInput').addEventListener('keydown', e => {
  if (e.key === 'Enter') document.getElementById('joinBtn').click();
});

// ─── GAME ACTIONS ─────────────────────────────────────────────────────────────
document.getElementById('rollBtn').addEventListener('click', () => {
  socket.emit('rollDice');
});

document.getElementById('passBtn').addEventListener('click', () => {
  socket.emit('pass');
});

document.getElementById('resetBtn').addEventListener('click', () => {
  socket.emit('reset');
  location.reload();
});

// ─── SOCKET EVENTS ────────────────────────────────────────────────────────────
socket.on('state', (state) => {
  myId = state.myId;
  currentState = state;
  renderState(state);
});

socket.on('message', ({ text }) => {
  const log = document.getElementById('messageLog');
  log.textContent = text;
});

socket.on('gameOver', ({ scores, winnerId }) => {
  clearTimer();
  const el = document.getElementById('gameOver');
  const finalEl = document.getElementById('finalScores');
  finalEl.innerHTML = '';

  // Ordina per punteggio
  const sorted = Object.entries(scores).sort((a, b) => b[1].score - a[1].score);
  for (const [id, data] of sorted) {
    const isWinner = id === winnerId;
    const row = document.createElement('div');
    row.className = 'final-score-row' + (isWinner ? ' winner' : '');
    row.innerHTML = `
      <span class="fname">${data.name}${isWinner ? '<span class="winner-badge">🏆</span>' : ''}</span>
      <span class="fscore">${data.score} pt</span>
    `;
    finalEl.appendChild(row);
  }

  el.classList.remove('hidden');
});

socket.on('reset', () => {
  location.reload();
});

socket.on('error', ({ message }) => {
  document.getElementById('messageLog').textContent = '⚠️ ' + message;
});

socket.on('joinError', ({ message }) => {
  document.getElementById('lobbyMsg').textContent = '⚠️ ' + message;
});

// ─── RENDER ───────────────────────────────────────────────────────────────────
function renderState(state) {
  // Passa alla schermata di gioco
  document.getElementById('lobby').classList.add('hidden');
  document.getElementById('game').classList.remove('hidden');

  const isMyTurn = state.activePlayerId === myId;
  const oppId = state.playerOrder.find(id => id !== myId);

  // Turn banner
  const banner = document.getElementById('turnBanner');
  if (state.phase === 'waiting') {
    banner.textContent = 'In attesa di un altro giocatore...';
  } else if (state.phase === 'rolling') {
    banner.textContent = isMyTurn ? '🎲 È il tuo turno — lancia i dadi!' : `Attendi... ${state.players[state.activePlayerId]?.name} sta per lanciare`;
  } else if (state.phase === 'marking') {
    banner.textContent = isMyTurn ? '✏️ Scegli cosa segnare' : '✏️ Scegli cosa segnare (o passa)';
  }

  // Bottone lancio dadi
  const rollBtn = document.getElementById('rollBtn');
  if (state.phase === 'rolling' && isMyTurn) {
    rollBtn.classList.remove('hidden');
  } else {
    rollBtn.classList.add('hidden');
  }

  // Bottone passa
  const passBtn = document.getElementById('passBtn');
  if (state.phase === 'marking') {
    passBtn.classList.remove('hidden');
  } else {
    passBtn.classList.add('hidden');
  }

  // Dadi
  if (state.dice) {
    renderDice(state.dice);
  }

  // Boards
  if (myId && state.players[myId]) {
    renderBoard('mine', state.players[myId].board, state.validMoves, state.closedRows);
    renderPenalties('mine', state.players[myId].penalties);
  }
  if (oppId && state.players[oppId]) {
    renderBoard('opp', state.players[oppId].board, [], state.closedRows);
    renderPenalties('opp', state.players[oppId].penalties);
  }

  // Punteggi
  renderScores(state);

  // Timer
  if (state.phase === 'marking') {
    startTimer(30);
  } else {
    clearTimer();
  }
}

function renderDice(dice) {
  const map = { w1: 'die-w1', w2: 'die-w2', r: 'die-r', y: 'die-y', g: 'die-g', b: 'die-b' };
  for (const [key, elId] of Object.entries(map)) {
    const el = document.getElementById(elId);
    el.textContent = dice[key];
    el.classList.add('rolling');
    setTimeout(() => el.classList.remove('rolling'), 400);
  }
}

function renderBoard(who, board, validMoves, closedRows) {
  for (const color of COLORS) {
    const rowEl = document.getElementById(`row-${color}-${who}`);
    rowEl.innerHTML = '';

    const isClosed = closedRows.includes(color);
    if (isClosed) rowEl.classList.add('row-closed');
    else rowEl.classList.remove('row-closed');

    const numbers = ROWS_CONFIG[color].numbers;
    for (let i = 0; i < numbers.length; i++) {
      const n = numbers[i];
      const isLast = i === numbers.length - 1;
      const cell = document.createElement('div');

      // L'ultima cella è sempre il lucchetto 🔒
      cell.className = 'cell' + (isLast ? ' lock-cell' : '');
      if (isLast) {
        cell.innerHTML = `${n} <span class="lock-ico">🔒</span>`;
      } else {
        cell.textContent = n;
      }

      if (board[color][n]) {
        cell.classList.add('marked');
      }

      // Mossa valida → cliccabile
      const isValid = validMoves.some(m => m.color === color && m.number === n);
      if (isValid && who === 'mine') {
        cell.classList.add('valid');
        cell.addEventListener('click', () => {
          socket.emit('mark', { color, number: n });
        });
      }

      rowEl.appendChild(cell);
    }
  }
}

function renderPenalties(who, penalties) {
  const el = document.getElementById(`penalties-${who}`);
  el.innerHTML = '';

  const label = document.createElement('span');
  label.className = 'penalty-label';
  label.textContent = 'Penalità';
  el.appendChild(label);

  for (let i = 0; i < 4; i++) {
    const box = document.createElement('div');
    box.className = 'penalty-box' + (i < penalties ? ' filled' : '');
    box.textContent = i < penalties ? '✕' : '';
    el.appendChild(box);
  }

  const val = document.createElement('span');
  val.className = 'penalty-value';
  val.textContent = `-${penalties * 5} pt`;
  el.appendChild(val);
}

function renderScores(state) {
  const bar = document.getElementById('scoresBar');
  bar.innerHTML = '';
  for (const id of state.playerOrder) {
    const p = state.players[id];
    if (!p) continue;
    const item = document.createElement('div');
    item.className = 'score-item';
    const isMe = id === myId;
    item.innerHTML = `
      <span class="score-name">${p.name}${isMe ? ' (tu)' : ''}</span>
      <span class="score-value">${p.score} pt</span>
    `;
    bar.appendChild(item);
  }
}

// ─── TIMER ────────────────────────────────────────────────────────────────────
function startTimer(seconds) {
  clearTimer();
  timerSeconds = seconds;
  const bar = document.getElementById('timerBar');
  const fill = document.getElementById('timerFill');
  bar.classList.remove('hidden');
  fill.style.width = '100%';
  fill.style.background = 'var(--accent)';

  timerInterval = setInterval(() => {
    timerSeconds--;
    const pct = (timerSeconds / seconds) * 100;
    fill.style.width = pct + '%';
    if (timerSeconds <= 10) fill.style.background = '#ff4444';
    if (timerSeconds <= 0) clearTimer();
  }, 1000);
}

function clearTimer() {
  clearInterval(timerInterval);
  document.getElementById('timerBar').classList.add('hidden');
}
