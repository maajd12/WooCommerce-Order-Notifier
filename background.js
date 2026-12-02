importScripts('wc-api.js');

const DEFAULTS = {
  storeUrl: '',
  consumerKey: '',
  consumerSecret: '',
  intervalMinutes: 5,
  notificationsEnabled: true
};

const NOTIFIED_STATUSES = new Set([
  'pending', 'processing', 'on-hold', 'completed', 'refunded'
]);

async function getConfig() {
  const { config = {} } = await chrome.storage.local.get('config');
  return { ...DEFAULTS, ...config };
}

async function getLastSeen() {
  const { lastSeenOrderId = 0 } = await chrome.storage.local.get('lastSeenOrderId');
  return lastSeenOrderId;
}

async function fetchOrders() {
  const cfg = await getConfig();
  const orders = [];
  let page = 1;
  while (true) {
    const res = await wcApiRequest(cfg, 'orders', {
      per_page: 50,
      page: page,
      orderby: 'id',
      order: 'desc'
    });
    if (!res.ok) {
      throw new Error(`API error ${res.status}: ${res.statusText}`);
    }
    const batch = await res.json();
    orders.push(...batch);
    if (batch.length === 0 || batch.length < 50) break;
    page++;
    if (page > 10) break;
  }
  return orders;
}

function isNotifiable(order) {
  return NOTIFIED_STATUSES.has(order.status);
}

async function performPoll({ notify }) {
  const result = { ok: false, newCount: 0, message: '', error: null };
  try {
    const cfg = await getConfig();
    if (!cfg.storeUrl || !cfg.consumerKey || !cfg.consumerSecret) {
      result.message = 'Store not configured.';
      result.error = result.message;
      await chrome.storage.local.set({ lastCheck: Date.now(), lastError: result.message });
      return result;
    }

    const orders = await fetchOrders();
    const maxId = orders.length ? orders[0].id : 0;
    const lastSeen = await getLastSeen();
    const newOrders =
      lastSeen > 0
        ? orders.filter((o) => o.id > lastSeen && isNotifiable(o))
        : [];

    if (notify && newOrders.length > 0 && cfg.notificationsEnabled) {
      for (const order of newOrders.slice(0, 5)) {
        showNotification(order, cfg);
      }
    }

    if (maxId) {
      await chrome.storage.local.set({ lastSeenOrderId: maxId });
    }
    result.ok = true;
    result.newCount = newOrders.length;
    result.message = `Checked ${orders.length} orders·` +
      (newOrders.length ? `${newOrders.length} new` : 'no new orders');
    await chrome.storage.local.set({ lastCheck: Date.now(), lastError: null });
  } catch (err) {
    result.message = 'Poll failed: ' + (err.message || String(err));
    result.error = result.message;
    console.error('[WooOrders] poll failed:', err);
    await chrome.storage.local.set({ lastCheck: Date.now(), lastError: result.message });
  }
  return result;
}

async function pollOrders({ notify }) {
  await performPoll({ notify });
}

function showNotification(order, cfg) {
  const total = order.total ? order.total : '—';
  const customer = order.billing?.first_name
    ? `${order.billing.first_name} ${order.billing.last_name || ''}`.trim()
    : (order.billing?.email || order.customer_id || 'Unknown');

  chrome.notifications.create(`order-${order.id}`, {
    type: 'basic',
    iconUrl: 'icons/icon48.png',
    title: `New order #${order.number}`,
    message: `${customer} — ${order.currency} ${total}`.slice(0, 250),
    contextMessage: order.status.toUpperCase(),
    priority: 2,
    buttons: [{ title: 'View Order' }]
  });
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === 'checkNow') {
    performPoll({ notify: true }).then((res) => sendResponse(res));
    return true; // keep channel open for async response
  }
  if (msg && msg.type === 'testNotification') {
    chrome.notifications.create('test-notification', {
      type: 'basic',
      iconUrl: 'icons/icon48.png',
      title: 'WooCommerce Notifier',
      message: 'Test — if you see this, desktop notifications are working.',
      priority: 2
    });
    sendResponse({ ok: true });
  }
});

chrome.notifications.onClicked.addListener((notificationId) => {
  openOrder(notificationId);
});
chrome.notifications.onButtonClicked.addListener((notificationId) => {
  openOrder(notificationId);
});

async function openOrder(notificationId) {
  if (!notificationId.startsWith('order-')) return;
  const orderId = notificationId.replace('order-', '');
  chrome.notifications.clear(notificationId);
  const cfg = await getConfig();
  if (cfg.storeUrl) {
    const base = cfg.storeUrl.replace(/\/+$/, '');
    chrome.tabs.create({ url: `${base}/wp-admin/post.php?post=${orderId}&action=edit` });
  }
}

async function scheduleAlarm() {
  const cfg = await getConfig();
  await chrome.alarms.clear('poll-orders');
  const minutes = Math.max(0.5, Number(cfg.intervalMinutes) || 5);
  chrome.alarms.create('poll-orders', { periodInMinutes: minutes });
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'poll-orders') {
    pollOrders({ notify: true });
  }
});

chrome.runtime.onInstalled.addListener((details) => {
  scheduleAlarm();
  if (details.reason === 'install') {
    // On first install just baseline, don't flood notifications.
    pollOrders({ notify: false });
  }
});

chrome.runtime.onStartup.addListener(() => {
  scheduleAlarm();
  pollOrders({ notify: true });
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.config) {
    scheduleAlarm();
  }
});