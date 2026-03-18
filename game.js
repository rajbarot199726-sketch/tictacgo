const WINNING_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6]
];

const rtcConfig = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
};

const boardElement = document.getElementById('board');
const createBtn = document.getElementById('create-btn');
const joinBtn = document.getElementById('join-btn');
const joinCodeInput = document.getElementById('join-code');
const generatedCodeElement = document.getElementById('generated-code');
const answerCodeInput = document.getElementById('answer-code');
const applyAnswerBtn = document.getElementById('apply-answer-btn');
const copyCodeBtn = document.getElementById('copy-code-btn');
const shareCodeHelpElement = document.getElementById('share-code-help');
const connectionStatusElement = document.getElementById('connection-status');
const roleStatusElement = document.getElementById('role-status');
const playerSymbolElement = document.getElementById('player-symbol');
const turnStatusElement = document.getElementById('turn-status');
const boardMessageElement = document.getElementById('board-message');
const resetBtn = document.getElementById('reset-btn');
const disconnectBtn = document.getElementById('disconnect-btn');
const activityLogElement = document.getElementById('activity-log');

const state = {
  peerConnection: null,
  dataChannel: null,
  role: null,
  playerSymbol: null,
  board: Array(9).fill(''),
  turn: 'X',
  winner: null,
  isDraw: false,
  matchReady: false,
  pendingCode: ''
};

const cells = Array.from({ length: 9 }, (_, index) => {
  const button = document.createElement('button');
  button.className = 'cell';
  button.type = 'button';
  button.dataset.index = String(index);
  button.disabled = true;
  button.addEventListener('click', () => handleCellClick(index));
  boardElement.appendChild(button);
  return button;
});

function logActivity(message) {
  const item = document.createElement('li');
  item.textContent = `${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} — ${message}`;
  activityLogElement.prepend(item);

  while (activityLogElement.children.length > 6) {
    activityLogElement.removeChild(activityLogElement.lastChild);
  }
}

function setConnectionStatus(message) {
  connectionStatusElement.textContent = message;
}

function updateBoardMessage(message) {
  boardMessageElement.textContent = message;
}

function encodeSignal(payload) {
  return btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
}

function decodeSignal(value) {
  return JSON.parse(decodeURIComponent(escape(atob(value.trim()))));
}

function waitForIceGatheringComplete(peerConnection) {
  if (peerConnection.iceGatheringState === 'complete') {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    const handleChange = () => {
      if (peerConnection.iceGatheringState === 'complete') {
        peerConnection.removeEventListener('icegatheringstatechange', handleChange);
        resolve();
      }
    };

    peerConnection.addEventListener('icegatheringstatechange', handleChange);
  });
}

function updateControls() {
  const connected = Boolean(state.dataChannel && state.dataChannel.readyState === 'open' && state.matchReady);

  roleStatusElement.textContent = state.role ? state.role[0].toUpperCase() + state.role.slice(1) : 'Not selected';
  playerSymbolElement.textContent = state.playerSymbol ?? '—';
  copyCodeBtn.disabled = !state.pendingCode;
  resetBtn.disabled = !connected;
  disconnectBtn.disabled = !state.peerConnection;
  applyAnswerBtn.disabled = state.role !== 'host' || !state.peerConnection;

  if (!state.matchReady) {
    turnStatusElement.textContent = 'Waiting for match';
  } else if (state.winner) {
    turnStatusElement.textContent = `${state.winner} won`;
  } else if (state.isDraw) {
    turnStatusElement.textContent = 'Draw';
  } else {
    turnStatusElement.textContent = `${state.turn}'s move`;
  }

  cells.forEach((cell, index) => {
    const symbol = state.board[index];
    const isPlayerTurn = state.matchReady && state.turn === state.playerSymbol;
    cell.textContent = symbol;
    cell.dataset.symbol = symbol;
    cell.disabled = Boolean(symbol) || !isPlayerTurn || Boolean(state.winner) || state.isDraw;
  });
}

function evaluateBoard(board) {
  for (const [a, b, c] of WINNING_LINES) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], isDraw: false };
    }
  }

  return { winner: null, isDraw: board.every(Boolean) };
}

function setGeneratedCode(code, helpText) {
  state.pendingCode = code;
  generatedCodeElement.value = code;
  shareCodeHelpElement.textContent = helpText;
  updateControls();
}

function applyGameState(nextState, message) {
  state.board = [...nextState.board];
  state.turn = nextState.turn;
  state.winner = nextState.winner;
  state.isDraw = nextState.isDraw;
  state.matchReady = true;

  if (message) {
    updateBoardMessage(message);
  } else if (state.winner) {
    updateBoardMessage(`Player ${state.winner} wins this round.`);
  } else if (state.isDraw) {
    updateBoardMessage('Round ended in a draw. Start a new round to play again.');
  } else {
    updateBoardMessage(state.turn === state.playerSymbol ? 'Your turn.' : 'Waiting for your friend to move.');
  }

  updateControls();
}

function sendMessage(payload) {
  if (state.dataChannel?.readyState === 'open') {
    state.dataChannel.send(JSON.stringify(payload));
  }
}

function broadcastGameState(message) {
  const payload = {
    type: 'state-sync',
    board: state.board,
    turn: state.turn,
    winner: state.winner,
    isDraw: state.isDraw,
    message
  };

  sendMessage(payload);
  applyGameState(payload, message);
}

function resetRound(initiatedByRemote = false) {
  state.board = Array(9).fill('');
  state.turn = 'X';
  state.winner = null;
  state.isDraw = false;
  const message = initiatedByRemote ? 'Your friend started a new round.' : 'New round started. X goes first.';

  if (state.role === 'host') {
    broadcastGameState(message);
  } else {
    applyGameState({ board: state.board, turn: state.turn, winner: null, isDraw: false }, message);
  }
}

function teardownConnection(notify = false) {
  if (notify) {
    sendMessage({ type: 'disconnect' });
  }

  if (state.dataChannel) {
    try {
      state.dataChannel.close();
    } catch (error) {
      console.warn('Data channel close failed', error);
    }
  }

  if (state.peerConnection) {
    try {
      state.peerConnection.close();
    } catch (error) {
      console.warn('Peer connection close failed', error);
    }
  }

  state.peerConnection = null;
  state.dataChannel = null;
  state.role = null;
  state.playerSymbol = null;
  state.board = Array(9).fill('');
  state.turn = 'X';
  state.winner = null;
  state.isDraw = false;
  state.matchReady = false;
  state.pendingCode = '';

  generatedCodeElement.value = '';
  answerCodeInput.value = '';
  joinCodeInput.value = '';
  shareCodeHelpElement.textContent = 'Create or join a match to generate a code.';
  setConnectionStatus('Offline');
  updateBoardMessage('Create or join a match to begin.');
  updateControls();
}

function attachDataChannel(channel) {
  state.dataChannel = channel;

  channel.addEventListener('open', () => {
    setConnectionStatus('Connected');
    state.matchReady = true;

    if (state.role === 'host') {
      state.playerSymbol = 'X';
      logActivity('Guest connected. Match is ready.');
      resetRound();
    } else {
      state.playerSymbol = 'O';
      updateBoardMessage('Connected. Waiting for the host to start the round.');
      logActivity('Connected to host. Waiting for first move.');
      updateControls();
    }
  });

  channel.addEventListener('message', (event) => {
    handleIncomingMessage(JSON.parse(event.data));
  });

  channel.addEventListener('close', () => {
    logActivity('Connection closed.');
    teardownConnection(false);
  });

  channel.addEventListener('error', (error) => {
    console.error(error);
    setConnectionStatus('Connection error');
    logActivity('Data channel error occurred.');
  });
}

function createPeerConnection() {
  const peerConnection = new RTCPeerConnection(rtcConfig);

  peerConnection.addEventListener('connectionstatechange', () => {
    if (peerConnection.connectionState === 'failed') {
      setConnectionStatus('Connection failed');
      updateBoardMessage('Could not connect. Try generating fresh codes and try again.');
    }
  });

  peerConnection.addEventListener('datachannel', (event) => {
    if (state.role === 'guest') {
      attachDataChannel(event.channel);
    }
  });

  return peerConnection;
}

async function createInviteCode() {
  teardownConnection(false);
  state.role = 'host';
  state.playerSymbol = 'X';
  setConnectionStatus('Creating invite');
  updateBoardMessage('Generating invite code...');
  logActivity('Creating host invite code.');

  state.peerConnection = createPeerConnection();
  attachDataChannel(state.peerConnection.createDataChannel('tictacgo'));

  const offer = await state.peerConnection.createOffer();
  await state.peerConnection.setLocalDescription(offer);
  await waitForIceGatheringComplete(state.peerConnection);

  setGeneratedCode(
    encodeSignal({ type: 'offer', sdp: state.peerConnection.localDescription }),
    'Send this invite code to your friend, then wait for their answer code.'
  );
  setConnectionStatus('Invite ready');
  updateBoardMessage('Invite code ready. Share it with your friend.');
  updateControls();
}

async function generateAnswerCode() {
  const inviteCode = joinCodeInput.value.trim();

  if (!inviteCode) {
    updateBoardMessage('Paste the host invite code first.');
    return;
  }

  teardownConnection(false);
  state.role = 'guest';
  setConnectionStatus('Reading invite');
  updateBoardMessage('Processing host invite code...');
  logActivity('Joining host invite.');

  let invite;
  try {
    invite = decodeSignal(inviteCode);
  } catch (error) {
    console.error(error);
    updateBoardMessage('That invite code is not valid.');
    setConnectionStatus('Invalid invite');
    return;
  }

  state.peerConnection = createPeerConnection();
  await state.peerConnection.setRemoteDescription(invite.sdp);
  const answer = await state.peerConnection.createAnswer();
  await state.peerConnection.setLocalDescription(answer);
  await waitForIceGatheringComplete(state.peerConnection);

  setGeneratedCode(
    encodeSignal({ type: 'answer', sdp: state.peerConnection.localDescription }),
    'Send this answer code back to the host so they can finish the connection.'
  );
  setConnectionStatus('Answer ready');
  updateBoardMessage('Answer code ready. Send it back to the host.');
  updateControls();
}

async function connectAnswerCode() {
  if (state.role !== 'host' || !state.peerConnection) {
    updateBoardMessage('Create an invite code first.');
    return;
  }

  const answerCode = answerCodeInput.value.trim();

  if (!answerCode) {
    updateBoardMessage('Paste your friend\'s answer code first.');
    return;
  }

  let answer;
  try {
    answer = decodeSignal(answerCode);
  } catch (error) {
    console.error(error);
    updateBoardMessage('That answer code is not valid.');
    setConnectionStatus('Invalid answer');
    return;
  }

  await state.peerConnection.setRemoteDescription(answer.sdp);
  setConnectionStatus('Connecting');
  updateBoardMessage('Answer code applied. Finishing the connection...');
  logActivity('Applied guest answer code.');
  updateControls();
}

function handleIncomingMessage(payload) {
  switch (payload.type) {
    case 'state-sync':
      if (state.role === 'guest') {
        applyGameState(payload, payload.message);
      }
      break;
    case 'move':
      if (state.role !== 'host') {
        return;
      }

      if (state.winner || state.isDraw || state.turn !== 'O' || state.board[payload.index]) {
        return;
      }

      state.board[payload.index] = 'O';
      {
        const result = evaluateBoard(state.board);
        state.winner = result.winner;
        state.isDraw = result.isDraw;
        state.turn = state.winner || state.isDraw ? state.turn : 'X';
      }
      logActivity(`Friend placed O in square ${payload.index + 1}.`);
      broadcastGameState(
        state.winner
          ? 'Your friend won the round.'
          : state.isDraw
            ? 'The round is a draw.'
            : 'Your turn.'
      );
      break;
    case 'reset-request':
      if (state.role === 'host') {
        logActivity('Friend requested a new round.');
        resetRound();
      }
      break;
    case 'disconnect':
      logActivity('Your friend disconnected.');
      teardownConnection(false);
      break;
    default:
      console.warn('Unknown message received', payload);
  }
}

function handleCellClick(index) {
  if (!state.matchReady || state.winner || state.isDraw || state.board[index] || state.turn !== state.playerSymbol) {
    return;
  }

  if (state.role === 'host') {
    state.board[index] = 'X';
    const result = evaluateBoard(state.board);
    state.winner = result.winner;
    state.isDraw = result.isDraw;
    state.turn = state.winner || state.isDraw ? state.turn : 'O';
    logActivity(`You placed X in square ${index + 1}.`);
    broadcastGameState(
      state.winner
        ? 'You won the round.'
        : state.isDraw
          ? 'The round is a draw.'
          : 'Waiting for your friend to move.'
    );
    return;
  }

  state.board[index] = 'O';
  applyGameState(
    { board: state.board, turn: 'X', winner: null, isDraw: false },
    'Move sent. Waiting for the host to confirm.'
  );
  sendMessage({ type: 'move', index });
  logActivity(`You placed O in square ${index + 1}.`);
}

createBtn.addEventListener('click', () => {
  createInviteCode().catch((error) => {
    console.error(error);
    setConnectionStatus('Error');
    updateBoardMessage('Could not create an invite code. Try again.');
  });
});

joinBtn.addEventListener('click', () => {
  generateAnswerCode().catch((error) => {
    console.error(error);
    setConnectionStatus('Error');
    updateBoardMessage('Could not generate an answer code.');
  });
});

applyAnswerBtn.addEventListener('click', () => {
  connectAnswerCode().catch((error) => {
    console.error(error);
    setConnectionStatus('Error');
    updateBoardMessage('Could not apply that answer code.');
  });
});

copyCodeBtn.addEventListener('click', async () => {
  if (!state.pendingCode) {
    return;
  }

  try {
    await navigator.clipboard.writeText(state.pendingCode);
    updateBoardMessage('Code copied to clipboard.');
    logActivity('Copied generated code to clipboard.');
  } catch (error) {
    console.error(error);
    updateBoardMessage('Could not copy automatically. Please copy the code manually.');
  }
});

resetBtn.addEventListener('click', () => {
  if (!state.matchReady) {
    return;
  }

  if (state.role === 'host') {
    logActivity('Started a new round.');
    resetRound();
    return;
  }

  sendMessage({ type: 'reset-request' });
  updateBoardMessage('Requested a new round. Waiting for host confirmation.');
  logActivity('Requested a new round from the host.');
});

disconnectBtn.addEventListener('click', () => {
  logActivity('Disconnected from the current session.');
  teardownConnection(true);
});

updateControls();
