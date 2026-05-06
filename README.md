# Qwixx-distribuito

Per avviare una volta installato node, dal server: & '[percorso eseguibile di node.exe]' index.js (& 'C:\Program Files\nodejs\node.exe' index.js)

## Mappa completa del protocollo

### Evento `join`
- **Client invia:** `game.js:23`  
  Payload: `{ name }`
- **Server riceve:** `index.js:96`

---

### Evento `rollDice`
- **Client invia:** `game.js:33`  
  Payload: nessuno
- **Server riceve:** `index.js:134`

---

### Evento `mark`
- **Client invia:** `game.js:194`  
  Payload: `{ color, number }`
- **Server riceve:** `index.js:151`

---

### Evento `pass`
- **Client invia:** `game.js:37`  
  Payload: nessuno
- **Server riceve:** `index.js:188`

---

### Evento `reset` (client → server)
- **Client invia:** `game.js:41`
- **Server riceve:** `index.js:206`

---

### Evento `state`
- **Server invia (al singolo giocatore):** `index.js:42`, `index.js:128`
- **Client riceve:** `game.js:46`  
  Payload tipico: stato pubblico + `validMoves` + `myId`

---

### Evento `message`
- **Server invia (broadcast):** `index.js:120`, `index.js:147`, `index.js:198`
- **Client riceve:** `game.js:52`  
  Payload: `{ text }`

---

### Evento `gameOver`
- **Server invia (broadcast):** `index.js:57`
- **Client riceve:** `game.js:57`  
  Payload: `{ scores, winnerId }`

---

### Evento `reset` (server → client)
- **Server invia (broadcast):** `index.js:209`, `index.js:217`
- **Client riceve:** `game.js:79`

---

### Evento `error`
- **Server invia (al singolo client):** `index.js:101`, `index.js:105`, `index.js:160`
- **Client riceve:** `game.js:83`  
  Payload: `{ message }`

---

### Evento `joinError`
- **Server invia (al singolo client):** `index.js:109`
- **Client riceve:** `game.js:87`  
  Payload: `{ message }`
