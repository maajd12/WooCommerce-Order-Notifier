const $ = (id) => document.getElementById(id);

const STATUS_LABELS = {
  pending: 'Pending payment',
  processing: 'Processing',
  'on-hold': 'On hold',
  completed: 'Completed',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
  failed: 'Failed',
  trash: 'Trash',
  draft: 'Draft'
};

let storeUrl = '';

function formatDate(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const now = new Date();
  const diff = (now - d) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)}d ago`;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function statusClass(status) {
  const s = status || 'pending';
  return s.replace(/[^a-z-]/g, '');
}

function render(orders, lastSeen) {
  const list = $('ordersList');
  list.innerHTML = '';

  $('emptyState').hidden = orders.length > 0;
  if (orders.length === 0) {
    $('emptyMsg').textContent = storeUrl
      ? 'No orders found in the API.'
      : 'Connect your store to see orders.';
  }

  const frag = document.createDocumentFragment();
  for (const o of orders) {
    const li = document.createElement('li');
    li.className = 'order';

    const top = document.createElement('div');
    top.className = 'o-top';

    const num = document.createElement('span');
    num.className = 'o-num';
    num.textContent = `#${o.number || o.id}`;
    if (lastSeen && o.id > lastSeen) {
      const nb = document.createElement('span');
      nb.className = 'badge new';
      nb.textContent = 'NEW';
      num.appendChild(nb);
    }

    const st = document.createElement('span');
    st.className = `st st-${statusClass(o.status)}`;
    st.textContent = STATUS_LABELS[o.status] || (o.status || '').toUpperCase();

    top.append(num, st);

    const customer = document.createElement('div');
    customer.className = 'o-customer';
    const name =
      o.billing && (o.billing.first_name || o.billing.last_name)
        ? `${o.billing.first_name} ${o.billing.last_name}`.trim()
        : o.billing && o.billing.email
          ? o.billing.email
          : 'Guest';
    const items = (o.line_items && o.line_items.length) || 0;
    customer.textContent = `${name}  ·  ${items} items`;

    const meta = document.createElement('div');
    meta.className = 'o-meta';
    const tot = document.createElement('span');
    tot.textContent = `Total: ${o.currency || ''} ${o.total ?? '—'}`;
    const when = document.createElement('span');
    when.textContent = formatDate(o.date_created);
    meta.append(tot, when);

    li.append(top, customer, meta);

    li.addEventListener('click', () => openOrder(o));
    frag.appendChild(li);
  }
  list.appendChild(frag);
}

function openOrder(order) {
  if (!storeUrl) return;
  const base = storeUrl.replace(/\/+$/, '');
  chrome.tabs.create({ url: `${base}/wp-admin/post.php?post=${order.id}&action=edit` });
}

async function load() {
  const { config = {}, lastSeenOrderId = 0, lastCheck = 0, lastError = null } =
    await chrome.storage.local.get(['config', 'lastSeenOrderId', 'lastCheck', 'lastError']);
  storeUrl = config.storeUrl || '';
  $('storeName').textContent = storeUrl.replace(/^https?:\/\//, '') || 'Not configured';

  $('metaCard').hidden = true;
  $('footerStatus').textContent = '';

  if (!config.storeUrl || !config.consumerKey || !config.consumerSecret) {
    render([], 0);
    $('emptyMsg').textContent = 'Configure your store in Settings first.';
    $('footerStatus').textContent = 'Settings → then refresh';
    return;
  }

  $('footerStatus').textContent = 'Loading orders…';
  try {
    const res = await wcApiRequest(config, 'orders', {
      per_page: 20,
      orderby: 'id',
      order: 'desc'
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} — see Settings for details`);
    const orders = await res.json();

    render(orders, lastSeenOrderId);

    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    $('metaCard').hidden = false;
    $('metaCard').querySelector('.pulse').classList.add('on');
    $('metaCard').querySelector('.status').textContent = 'Polling active — notifications on for new orders';
    $('updated').textContent = `Updated ${now}`;
    $('footerStatus').textContent = lastError
      ? `Last poll error: ${lastError}`
      : lastCheck
        ? `Last checked ${formatDate(new Date(lastCheck).toISOString())}. Auto-checks every few min.`
        : 'Background polling active';
  } catch (e) {
    render([], 0);
    $('emptyMsg').textContent = `Failed to load orders: ${e.message}`;
    $('footerStatus').textContent = 'Check Settings / connection';
  }
}

$('refreshBtn').addEventListener('click', async () => {
  $('footerStatus').textContent = 'Checking for new orders…';
  try {
    const res = await chrome.runtime.sendMessage({ type: 'checkNow' });
    if (res && res.ok) $('footerStatus').textContent = res.message;
    else $('footerStatus').textContent = (res && res.message) || 'Check failed';
  } catch (e) {
    $('footerStatus').textContent = 'Check failed';
  }
  load();
});
$('settingsBtn').addEventListener('click', () => chrome.runtime.openOptionsPage());
$('testNotifyLink').addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'testNotification' }, () => {});
  $('footerStatus').textContent = 'Test notification sent';
});

document.addEventListener('DOMContentLoaded', load);