const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const {
  createGame, createBoard, rollDice,
  getValidMoves, applyMark, addPenalty,
  checkEndGame, getActivePlayerId, nextTurn,
  getPublicState, calculateScore,
} = require('./gameEngine');

const app = express();
const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: { origin: '*' }
});

// Servi i file statici del client
app.use(express.static(path.join(__dirname, '../client')));

// ─── STATO GLOBALE ────────────────────────────────────────────────────────────
let game = createGame();
let markingTimers = {}; // timer per fase marking

// ─── HELPER ───────────────────────────────────────────────────────────────────
function broadcast(event, data) {
  io.emit(event, data);
}

function broadcastState() {
  const state = getPublicState(game);
  // Invia a ogni giocatore anche le sue mosse valide
  for (const socketId of game.playerOrder) {
    const socket = io.sockets.sockets.get(socketId);
    if (!socket) continue;
    const isActive = socketId === getActivePlayerId(game);
    const validMoves = game.phase === 'marking'
      ? getValidMoves(game, socketId, isActive)
      : [];
    socket.emit('state', { ...state, validMoves, myId: socketId });
  }
}

function endGame() {
  game.phase = 'end';
  const scores = {};
  for (const id of game.playerOrder) {
    scores[id] = {
      name: game.players[id].name,
      score: calculateScore(game, id),
      penalties: game.players[id].penalties,
    };
  }
  const winnerId = game.playerOrder.reduce((a, b) => scores[a].score >= scores[b].score ? a : b);
  broadcast('gameOver', { scores, winnerId });
}

// Timeout marking: se un giocatore non ha agito entro 15s → passa
function startMarkingTimer() {
  clearAllTimers();
  markingTimers.global = setTimeout(() => {
    const activeId = getActivePlayerId(game);
    if (!game.turnState.activeHasMarked) {
      addPenalty(game, activeId);
      broadcast('message', { text: `${game.players[activeId].name} non ha segnato nulla: penalità!` });
      broadcastState();
    }
    advanceRound();
  }, 15000);
}

function clearAllTimers() {
  Object.values(markingTimers).forEach(clearTimeout);
  markingTimers = {};
}

function advanceRound() {
  clearAllTimers();
  if (checkEndGame(game)) {
    endGame();
    return;
  }
  nextTurn(game);
  game.phase = 'rolling';
  broadcastState();
  broadcast('message', { text: `Turno di ${game.players[getActivePlayerId(game)].name}` });
}

// ─── SOCKET EVENTS ────────────────────────────────────────────────────────────
io.on('connection', (socket) => {
  console.log('Connesso:', socket.id);

  // ── JOIN ──────────────────────────────────────────────────────────────────
  socket.on('join', ({ name }) => {
    const requestedName = (name || '').trim();
    const normalizedName = requestedName.toLowerCase();

    if (game.playerOrder.length >= 2) {
      socket.emit('error', { message: 'Partita piena!' });
      return;
    }
    if (game.phase !== 'waiting') {
      socket.emit('error', { message: 'Partita già in corso!' });
      return;
    }
    if (requestedName && Object.values(game.players).some(player => player.name.trim().toLowerCase() === normalizedName)) {
      socket.emit('joinError', { message: 'Nome già in uso! Scegline un altro.' });
      return;
    }

    game.players[socket.id] = {
      name: requestedName || `Giocatore ${game.playerOrder.length + 1}`,
      penalties: 0,
      board: createBoard(),
    };
    game.playerOrder.push(socket.id);

    broadcast('message', { text: `${game.players[socket.id].name} si è unito!` });

    // Quando ci sono 2 giocatori → inizia
    if (game.playerOrder.length === 2) {
      game.phase = 'rolling';
      broadcastState();
      broadcast('message', { text: `La partita inizia! Turno di ${game.players[getActivePlayerId(game)].name}` });
    } else {
      socket.emit('state', { ...getPublicState(game), validMoves: [], myId: socket.id });
      broadcast('message', { text: 'In attesa di un altro giocatore...' });
    }
  });

  // ── ROLL DICE ─────────────────────────────────────────────────────────────
  socket.on('rollDice', () => {
    if (game.phase !== 'rolling') return;
    if (socket.id !== getActivePlayerId(game)) return;

    game.dice = rollDice();
    game.phase = 'marking';
    game.actions = {};
    game.turnState = {
      whiteUsed: {},
      activeHasMarked: false,
    };
    broadcastState();
    startMarkingTimer();
    broadcast('message', { text: 'Dadi lanciati! Scegli cosa segnare (15 secondi)' });
  });

  // ── MARK ──────────────────────────────────────────────────────────────────
  socket.on('mark', ({ color, number }) => {
    if (game.phase !== 'marking') return;
    if (!game.players[socket.id]) return;
    const isActive = socket.id === getActivePlayerId(game);

    const validMoves = getValidMoves(game, socket.id, isActive);
    const isValid = validMoves.some(m => m.color === color && m.number === number);

    if (!isValid) {
      socket.emit('error', { message: 'Mossa non valida!' });
      return;
    }

    const move = validMoves.find(m => m.color === color && m.number === number);
    const result = applyMark(game, socket.id, color, number);

    if (move.type === 'white') {
      game.turnState.whiteUsed[socket.id] = true;
    }
    if (isActive) {
      game.turnState.activeHasMarked = true;
    }

    if (result.rowClosed) {
      broadcast('message', { text: `🔒 Riga ${result.rowClosed.toUpperCase()} chiusa da ${game.players[socket.id].name}!` });
    }

    if (move.type === 'color' && isActive) {
      advanceRound();
      return;
    }

    broadcastState();
  });

  // ── PASS ──────────────────────────────────────────────────────────────────
  // Il giocatore attivo passa (prende penalità), il passivo può sempre passare
  socket.on('pass', () => {
    if (game.phase !== 'marking') return;
    if (!game.players[socket.id]) return;
    if (socket.id !== getActivePlayerId(game)) return;

    const hadToMark = !game.turnState.activeHasMarked;
    if (hadToMark) {
      addPenalty(game, socket.id);
      broadcast('message', { text: `${game.players[socket.id].name} passa senza segnare: penalità! (${game.players[socket.id].penalties}/4)` });
    } else {
      broadcast('message', { text: `${game.players[socket.id].name} passa.` });
    }

    broadcastState();
    advanceRound();
  });

  // ── RESET ─────────────────────────────────────────────────────────────────
  socket.on('reset', () => {
    clearAllTimers();
    game = createGame();
    broadcast('reset', {});
    broadcast('message', { text: 'Partita resettata. In attesa di giocatori...' });
  });

  // ── DISCONNECT ────────────────────────────────────────────────────────────
  socket.on('disconnect', () => {
    if (game.players[socket.id]) {
      const name = game.players[socket.id].name;
      broadcast('message', { text: `${name} si è disconnesso. Partita interrotta.` });
      clearAllTimers();
      game = createGame();
      broadcast('reset', {});
    }
  });
});

// ─── START ────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
httpServer.listen(PORT, () => {
  console.log(`Qwixx server in ascolto su http://localhost:${PORT}`);
});
