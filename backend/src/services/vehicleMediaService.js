const CATEGORIES = ['front', 'rear', 'side', 'interior', 'condition', 'extra'];

function parseMedia(input) {
  if (!Array.isArray(input) || input.length < 5 || input.length > 6) {
    const error = new Error('Add five or six vehicle media links.');
    error.status = 400;
    throw error;
  }
  const entries = input.map(item => {
    const category = String(item.category || '');
    const kind = String(item.kind || 'photo');
    let url;
    try { url = new URL(String(item.url || '').trim()); } catch {}
    if (!CATEGORIES.includes(category) || !['photo', 'video'].includes(kind) ||
        !url || url.protocol !== 'https:' || url.href.length > 1000) {
      const error = new Error('Each vehicle view needs a valid HTTPS media link and type.');
      error.status = 400;
      throw error;
    }
    return { category, kind, url: url.href };
  });
  if (CATEGORIES.slice(0, 5).some(category => !entries.some(item => item.category === category)) ||
      new Set(entries.map(item => item.category)).size !== entries.length ||
      new Set(entries.map(item => item.url)).size !== entries.length) {
    const error = new Error('Include front, rear, side, interior or seat, and condition views.');
    error.status = 400;
    throw error;
  }
  return entries;
}

async function listMedia(conn, userId) {
  const [rows] = await conn.execute(
    'SELECT category, kind, media_url AS url FROM driver_vehicle_media WHERE user_id = ? ORDER BY id',
    [userId]
  );
  return rows;
}
async function replaceMedia(conn, userId, entries) {
  await conn.execute('DELETE FROM driver_vehicle_media WHERE user_id = ?', [userId]);
  for (const item of entries) {
    await conn.execute(
      'INSERT INTO driver_vehicle_media (user_id, category, kind, media_url) VALUES (?, ?, ?, ?)',
      [userId, item.category, item.kind, item.url]
    );
  }
}
module.exports = { parseMedia, listMedia, replaceMedia };
