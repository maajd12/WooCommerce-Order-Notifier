# WooCommerce Order Notifier

A lightweight Chrome extension that connects directly to your WordPress/WooCommerce store and tells you the moment a new order comes in — no dashboard tab required.

It talks to the WooCommerce REST API (`wc/v3`) using your store's own API keys, so it works with any WooCommerce store, including local development sites.

---

## Features

- **Desktop notifications** for new orders, with customer name, order total and status.
- **Click to open** — clicking a notification (or its "View Order" button) opens the order in your WordPress admin.
- **Live order list** in the toolbar popup: latest 20 orders, status, customer, item count, total and relative time.
- **NEW badges** mark orders that arrived since the last check.
- **Background polling** on a configurable interval (default every 5 minutes).
- **Manual refresh** and a **Test Connection** button for quick setup checks.
- **Read-only access** — the extension only ever performs `GET` requests.
- **Handles both auth styles**: HTTP Basic auth, with an automatic OAuth 1.0a (HMAC-SHA1) fallback for servers that strip the `Authorization` header.

---

## Requirements

- Google Chrome, Microsoft Edge, Brave or another Chromium browser that supports Manifest V3.
- A WordPress site with **WooCommerce** installed and active.
- HTTPS is strongly recommended (WooCommerce requires it for REST API keys on non-localhost sites).

---

## Installation

The extension is not published to the Chrome Web Store, so load it unpacked:

1. Download or clone this repository:

   ```bash
   git clone https://github.com/maajd12/WooCommerce-Order-Notifier.git
   ```

2. Open your browser's extensions page:
   - Chrome: `chrome://extensions`
   - Edge: `edge://extensions`
   - Brave: `brave://extensions`
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the folder containing `manifest.json`.
5. Pin the extension to the toolbar so you can see the order count at a glance.

---

## Setup

### 1. Create WooCommerce API keys

1. In WordPress admin, go to **WooCommerce → Settings → Advanced → REST API**.
2. Click **Add key**.
3. Fill in:
   - **Description**: anything, e.g. `Order Notifier extension`
   - **User**: an administrator or shop manager
   - **Permissions**: **Read** (that is all this extension needs)
4. Click **Generate API key**.
5. Copy the **Consumer key** and **Consumer secret** — the secret is shown only once.

### 2. Configure the extension

1. Click the extension icon, then the **⚙ settings** button.
2. Enter:
   - **Store URL** — your site root, e.g. `https://myshop.com`. If WordPress lives in a subfolder, include it (`https://myshop.com/shop`). No trailing slash.
   - **Consumer Key** and **Consumer Secret** from the previous step.
   - **Check interval** in minutes (1–60).
   - Leave **Show desktop notifications** checked.
3. Click **Save**.
4. Click **Test Connection** — you should see `Connected! Latest order #...`.
5. Click **Send Test Notification** to confirm desktop notifications work.

> If the test notification does not appear, allow notifications for your browser in
> **System Settings → Notifications** (macOS) or **Settings → System → Notifications** (Windows),
> and make sure the site is not blocked in `chrome://settings/content/notifications`.

---

## Usage

- **Toolbar popup** — click the extension icon to see the latest orders. New orders since the previous check carry a red `NEW` badge. Click any order to open it in WP Admin.
- **Refresh (↻)** — triggers an immediate check and reloads the list.
- **Notifications** — when polling finds an order with a status of *pending*, *processing*, *on-hold*, *completed* or *refunded*, a desktop notification is shown (up to 5 per check). Click it to open the order editor.
- **Auto-checking** — the extension polls in the background at your configured interval and also on browser startup. The very first check after installation only records a baseline so you are not flooded with old orders.

---

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `Connection failed (HTTP 401)` | Keys are wrong or lack permission. Regenerate them with **Read** permission and paste them exactly, with no extra spaces. |
| `Connection failed (HTTP 404)` | Wrong Store URL. Make sure it points at the WordPress root and includes any subdirectory. |
| Works on localhost but not production | The site likely blocks the `Authorization` header via server config; the extension falls back to OAuth automatically, but confirm the REST API is reachable at `/wp-json/wc/v3/orders`. |
| No desktop notifications | Check browser and OS notification permissions (see note above). |
| No new notifications at all | Confirm the order status is one of the notifiable statuses and that **Show desktop notifications** is enabled in settings. |

Quick manual check that your keys work (replace the placeholders):

```bash
curl -u "CKEY:CSECRET" "https://myshop.com/wp-json/wc/v3/orders?per_page=5"
```

An empty `[]` is a valid response and means the credentials are fine.

---

## Project structure

```
manifest.json    Extension manifest (Manifest V3)
background.js    Service worker: polling, alarms, desktop notifications
wc-api.js        Shared WooCommerce API client (Basic auth + OAuth 1.0a fallback)
popup.html/.js   Toolbar popup with the latest orders
options.html/.js Settings page for store URL, API keys and interval
icons/           Extension icons
```

---

## Privacy

Your API keys and settings are stored only in the browser's local extension storage (`chrome.storage.local`). The extension communicates solely with the Store URL you configure and sends no data to any third party.

---

## Author

**Majd Matar**

- LinkedIn: [linkedin.com/in/maaajd5](https://www.linkedin.com/in/maaajd5)
- Email: [maaajd5@gmail.com](mailto:maaajd5@gmail.com)
- Repository: [github.com/maajd12/WooCommerce-Order-Notifier](https://github.com/maajd12/WooCommerce-Order-Notifier)
