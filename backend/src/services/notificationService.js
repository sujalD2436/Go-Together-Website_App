const db = require('../config/database');

const sseClients = new Map(); // userId -> Set<res>

function subscribeSse(userId, res) {
  const key = Number(userId);
  if (!sseClients.has(key)) sseClients.set(key, new Set());
  sseClients.get(key).add(res);

  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, time: new Date().toISOString() })}\n\n`);

  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepAlive);
    }
  }, 25000);

  res.on('close', () => {
    clearInterval(keepAlive);
    const set = sseClients.get(key);
    if (set) {
      set.delete(res);
      if (set.size === 0) sseClients.delete(key);
    }
  });
}

function pushEventToUser(userId, eventName, payload) {
  const set = sseClients.get(Number(userId));
  if (!set || !set.size) return;
  const serialized = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of set) {
    try {
      res.write(serialized);
    } catch {
      // Connection closed
    }
  }
}

async function createNotification({ userId, type, title, body, linkScreen = null, linkId = null }) {
  const [res] = await db.execute(
    `INSERT INTO notifications (user_id, type, title, body, link_screen, link_id)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [userId, type, String(title).slice(0, 180), String(body).slice(0, 500), linkScreen, linkId]
  );
  const notification = {
    id: res.insertId,
    user_id: Number(userId),
    type,
    title,
    body,
    link_screen: linkScreen,
    link_id: linkId,
    is_read: false,
    created_at: new Date().toISOString(),
  };
  pushEventToUser(userId, 'notification', notification);
  return notification;
}

async function listNotifications(userId) {
  const [rows] = await db.execute(
    `SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 60`,
    [userId]
  );
  const unreadCount = rows.filter((n) => !n.is_read).length;
  return { notifications: rows.map((n) => ({ ...n, is_read: Boolean(n.is_read) })), unreadCount };
}

async function markRead(userId, id = null) {
  if (id) {
    await db.execute('UPDATE notifications SET is_read = TRUE WHERE id = ? AND user_id = ?', [id, userId]);
  } else {
    await db.execute('UPDATE notifications SET is_read = TRUE WHERE user_id = ?', [userId]);
  }
  return { ok: true };
}

module.exports = {
  subscribeSse,
  pushEventToUser,
  createNotification,
  listNotifications,
  markRead,
};
