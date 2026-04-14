// Simple Sync — popup script

const statusDot  = document.getElementById('status-dot');
const statusText = document.getElementById('status-text');
const createBtn  = document.getElementById('create-btn');
const roomCodeSection = document.getElementById('room-code-section');
const roomCodeDisplay = document.getElementById('room-code-display');
const copyBtn    = document.getElementById('copy-btn');
const codeInput  = document.getElementById('code-input');
const joinBtn    = document.getElementById('join-btn');
const messageEl  = document.getElementById('message');
const setupView  = document.getElementById('setup-view');
const connectedView = document.getElementById('connected-view');
const disconnectBtn = document.getElementById('disconnect-btn');

// ─── Status rendering ─────────────────────────────────────────────────────────

const STATUS_LABELS = {
  disconnected: 'Not connected',
  waiting:      'Waiting for peer…',
  connecting:   'Connecting…',
  connected:    'Connected',
  error:        'Error',
};

function renderStatus(status, roomCode, message) {
  statusDot.className = `dot ${status}`;
  statusText.innerHTML = STATUS_LABELS[status] || status;

  if (status === 'connected') {
    setupView.style.display = 'none';
    connectedView.style.display = 'block';
  } else {
    setupView.style.display = 'block';
    connectedView.style.display = 'none';
  }

  if (roomCode && (status === 'waiting' || status === 'connecting')) {
    roomCodeSection.style.display = 'block';
    roomCodeDisplay.textContent = roomCode;
  }

  if (message) {
    messageEl.textContent = message;
    messageEl.className = status === 'error' ? 'message error' : 'message';
  } else {
    messageEl.textContent = '';
  }
}

// ─── Messaging helpers ────────────────────────────────────────────────────────

async function getActiveNetflixTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];
  if (!tab || !tab.url?.includes('netflix.com/watch')) {
    return null;
  }
  return tab;
}

async function sendToContent(msg) {
  const tab = await getActiveNetflixTab();
  if (!tab) {
    renderStatus('error', null, 'Open a Netflix video first');
    return null;
  }
  return chrome.tabs.sendMessage(tab.id, msg);
}

// ─── Init: get current state ──────────────────────────────────────────────────

(async () => {
  const tab = await getActiveNetflixTab();
  if (!tab) {
    renderStatus('disconnected', null, 'Navigate to a Netflix video to use Simple Sync');
    createBtn.disabled = true;
    joinBtn.disabled = true;
    return;
  }

  try {
    const res = await chrome.tabs.sendMessage(tab.id, { action: 'GET_STATUS' });
    if (res) {
      renderStatus(res.status, res.roomCode);
    }
  } catch {
    // content script not yet injected — show default disconnected state
  }
})();

// ─── Listen for updates from content script ───────────────────────────────────

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'STATUS_UPDATE') {
    renderStatus(msg.status, msg.roomCode, msg.message);
  }
});

// ─── Buttons ──────────────────────────────────────────────────────────────────

createBtn.addEventListener('click', async () => {
  createBtn.disabled = true;
  messageEl.textContent = '';
  await sendToContent({ action: 'CREATE_ROOM' });
  renderStatus('waiting', null);
  // Actual room code arrives via STATUS_UPDATE from content script
});

codeInput.addEventListener('input', () => {
  codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
});

joinBtn.addEventListener('click', async () => {
  const code = codeInput.value.trim().toUpperCase();
  if (code.length !== 6) {
    messageEl.textContent = 'Enter a 6-character room code';
    messageEl.className = 'message error';
    return;
  }
  joinBtn.disabled = true;
  messageEl.textContent = '';
  await sendToContent({ action: 'JOIN_ROOM', code });
  renderStatus('connecting', null);
});

copyBtn.addEventListener('click', () => {
  const code = roomCodeDisplay.textContent;
  navigator.clipboard.writeText(code).then(() => {
    copyBtn.textContent = 'Copied!';
    setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1500);
  });
});

disconnectBtn.addEventListener('click', async () => {
  await sendToContent({ action: 'DISCONNECT' });
  createBtn.disabled = false;
  joinBtn.disabled = false;
  roomCodeSection.style.display = 'none';
  codeInput.value = '';
  renderStatus('disconnected');
});
