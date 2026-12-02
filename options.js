const DEFAULTS = {
  storeUrl: '',
  consumerKey: '',
  consumerSecret: '',
  intervalMinutes: 5,
  notificationsEnabled: true
};

const $ = (id) => document.getElementById(id);

async function load() {
  const { config = {} } = await chrome.storage.local.get('config');
  const cfg = { ...DEFAULTS, ...config };
  $('storeUrl').value = cfg.storeUrl;
  $('consumerKey').value = cfg.consumerKey;
  $('consumerSecret').value = cfg.consumerSecret;
  $('intervalMinutes').value = cfg.intervalMinutes;
  $('notificationsEnabled').checked = cfg.notificationsEnabled;
}

function showStatus(msg, type) {
  const el = $('status');
  el.textContent = msg;
  el.className = type || '';
}

function readForm() {
  const cfg = {
    storeUrl: $('storeUrl').value.trim(),
    consumerKey: $('consumerKey').value.trim(),
    consumerSecret: $('consumerSecret').value.trim(),
    intervalMinutes: Math.max(1, parseInt($('intervalMinutes').value, 10) || 5),
    notificationsEnabled: $('notificationsEnabled').checked
  };
  return cfg;
}

function validate(cfg) {
  if (!cfg.storeUrl) return 'Store URL is required.';
  if (!cfg.consumerKey || !cfg.consumerSecret) return 'Consumer key and secret are required.';
  return null;
}

async function save() {
  const cfg = readForm();
  const err = validate(cfg);
  if (err) {
    showStatus(err, 'err');
    return;
  }
  await chrome.storage.local.set({ config: cfg });
  showStatus('Settings saved. Polling has been rescheduled.', 'ok');
}

async function testConnection() {
  const cfg = readForm();
  const err = validate(cfg);
  $('debug').hidden = true;
  if (err) {
    showStatus(err, 'err');
    return;
  }
  showStatus('Testing connection…', '');
  try {
    const res = await wcApiRequest(cfg, 'orders', {
      per_page: 3,
      orderby: 'id',
      order: 'desc'
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      let detail = body?.code ? `${body.code}: ${body.message}` : '';
      let hint = '';
      if (res.status === 401) {
        hint =
          'The server rejected the credentials. Verify the Consumer Key/Secret are copied exactly ' +
          '(regenerate: WooCommerce → Settings → Advanced → REST API), set permission to Read, save, and retry.\n' +
          'You can also test directly in a terminal:\n' +
          `curl -u "CKEY:CSECRET" "${cfg.storeUrl.replace(/\/+$/, '')}/wp-json/wc/v3/orders?per_page=5"`;
      }
      $('debug').textContent = [detail, hint].filter(Boolean).join('\n\n') || `${res.status} ${res.statusText}`;
      $('debug').hidden = false;
      showStatus(`Connection failed (HTTP ${res.status}).`, 'err');
      return;
    }
    const orders = Array.isArray(body) ? body : [];
    showStatus(`Connected! Latest order #${orders[0]?.number || '—'} (${orders.length} of last 3 retrieved).`, 'ok');
  } catch (e) {
    showStatus(`Connection failed: ${e.message}`, 'err');
  }
}

$('saveBtn').addEventListener('click', save);
$('testBtn').addEventListener('click', testConnection);
$('testNotifyBtn').addEventListener('click', async () => {
  showStatus('Sending test notification…', '');
  try {
    await chrome.runtime.sendMessage({ type: 'testNotification' });
    showStatus('Test notification sent — check your desktop (see note below).', 'ok');
  } catch (e) {
    showStatus(`Could not send: ${e.message}`, 'err');
  }
});

document.addEventListener('DOMContentLoaded', load);