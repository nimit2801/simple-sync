// Simple Sync — content script
// PeerJS is loaded before this file (see manifest.json content_scripts order)

const PEER_PREFIX = 'simplesync-';
const SYNC_TOLERANCE_S = 2;
const HEARTBEAT_INTERVAL_MS = 5000;

let peer = null;
let conn = null;
let heartbeatTimer = null;
let video = null;
let isApplyingRemote = false;

let state = {
  status: 'disconnected', // disconnected | waiting | connecting | connected | error
  roomCode: null,
};

// ─── Room code ────────────────────────────────────────────────────────────────

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

// ─── Video discovery ──────────────────────────────────────────────────────────

function findVideo() {
  video = document.querySelector('video');
  return !!video;
}

function waitForVideo(cb) {
  if (findVideo()) { cb(); return; }
  const observer = new MutationObserver(() => {
    if (findVideo()) {
      observer.disconnect();
      cb();
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
}

// ─── Sync helpers ─────────────────────────────────────────────────────────────

function sendSync(msg) {
  if (conn && conn.open) {
    conn.send(msg); // PeerJS serialises objects automatically
  }
}

function applyRemote(msg) {
  if (!video) return;
  isApplyingRemote = true;

  if (msg.type === 'PLAY') {
    video.currentTime = msg.time;
    video.play().catch(() => {});
  } else if (msg.type === 'PAUSE') {
    video.currentTime = msg.time;
    video.pause();
  } else if (msg.type === 'SEEK') {
    video.currentTime = msg.time;
  } else if (msg.type === 'HEARTBEAT') {
    const timeDiff = Math.abs(video.currentTime - msg.time);
    const playingMismatch = msg.playing !== !video.paused;
    if (timeDiff > SYNC_TOLERANCE_S) video.currentTime = msg.time;
    if (playingMismatch) {
      if (msg.playing) video.play().catch(() => {});
      else video.pause();
    }
  }

  setTimeout(() => { isApplyingRemote = false; }, 0);
}

function attachVideoListeners() {
  if (!video) return;

  video.addEventListener('play', () => {
    if (isApplyingRemote) return;
    sendSync({ type: 'PLAY', time: video.currentTime });
  });

  video.addEventListener('pause', () => {
    if (isApplyingRemote) return;
    sendSync({ type: 'PAUSE', time: video.currentTime });
  });

  video.addEventListener('seeked', () => {
    if (isApplyingRemote) return;
    sendSync({ type: 'SEEK', time: video.currentTime });
  });

  heartbeatTimer = setInterval(() => {
    sendSync({ type: 'HEARTBEAT', time: video.currentTime, playing: !video.paused });
  }, HEARTBEAT_INTERVAL_MS);
}

// ─── PeerJS connection setup ──────────────────────────────────────────────────

function setupConnection(connection) {
  conn = connection;

  conn.on('open', () => {
    console.log('[SimpleSync] data channel open');
    state.status = 'connected';
    notifyPopup({ type: 'STATUS_UPDATE', status: 'connected', roomCode: state.roomCode });
    waitForVideo(attachVideoListeners);
  });

  conn.on('data', (data) => {
    applyRemote(data);
  });

  conn.on('close', () => {
    console.log('[SimpleSync] connection closed');
    state.status = 'disconnected';
    clearInterval(heartbeatTimer);
    notifyPopup({ type: 'STATUS_UPDATE', status: 'disconnected' });
  });

  conn.on('error', (err) => {
    console.error('[SimpleSync] connection error', err);
    notifyPopup({ type: 'STATUS_UPDATE', status: 'error', message: err.message });
  });
}

function createRoom() {
  const code = generateRoomCode();
  state.roomCode = code;

  peer = new Peer(PEER_PREFIX + code);

  peer.on('open', () => {
    console.log('[SimpleSync] peer ready, room:', code);
    state.status = 'waiting';
    notifyPopup({ type: 'STATUS_UPDATE', status: 'waiting', roomCode: code });
  });

  // Host waits for guest to connect
  peer.on('connection', (connection) => {
    setupConnection(connection);
  });

  peer.on('error', (err) => {
    const msg = err.type === 'unavailable-id' ? 'Room code taken, try again' : err.message;
    notifyPopup({ type: 'STATUS_UPDATE', status: 'error', message: msg });
  });
}

function joinRoom(code) {
  peer = new Peer(); // guest gets auto-generated ID

  peer.on('open', () => {
    console.log('[SimpleSync] connecting to room:', code);
    state.roomCode = code;
    state.status = 'connecting';
    notifyPopup({ type: 'STATUS_UPDATE', status: 'connecting' });
    const connection = peer.connect(PEER_PREFIX + code, { reliable: true });
    setupConnection(connection);
  });

  peer.on('error', (err) => {
    const msg = err.type === 'peer-unavailable' ? 'Room not found — check the code' : err.message;
    notifyPopup({ type: 'STATUS_UPDATE', status: 'error', message: msg });
  });
}

function disconnect() {
  clearInterval(heartbeatTimer);
  if (conn) { conn.close(); conn = null; }
  if (peer) { peer.destroy(); peer = null; }
  state = { status: 'disconnected', roomCode: null };
}

// ─── Popup communication ──────────────────────────────────────────────────────

function notifyPopup(msg) {
  try { chrome.runtime.sendMessage(msg); } catch { /* popup closed */ }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  switch (msg.action) {
    case 'GET_STATUS':
      sendResponse({ status: state.status, roomCode: state.roomCode });
      break;
    case 'CREATE_ROOM':
      disconnect();
      createRoom();
      sendResponse({ ok: true });
      break;
    case 'JOIN_ROOM':
      disconnect();
      joinRoom(msg.code);
      sendResponse({ ok: true });
      break;
    case 'DISCONNECT':
      disconnect();
      notifyPopup({ type: 'STATUS_UPDATE', status: 'disconnected' });
      sendResponse({ ok: true });
      break;
  }
  return true;
});

console.log('[SimpleSync] content script loaded');
