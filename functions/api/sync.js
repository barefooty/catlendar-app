// Catlendar 雲端同步 API（Cloudflare Pages Functions ＋ D1）— v67，2026-11-03
// 路徑 /api/sync；資料整包存 D1 一張表一列（id='main'）：id | updated | json
// GET  → {ok, site:'catlendar', updated, data}         data＝整包備份 JSON（跟 📤 匯出備份同格式），沒有就 null
// POST {data, base, force?} → {ok, updated}            base＝這台上次看到的 updated；
//      雲端已被別台改過（updated≠base）且沒帶 force → 409 {ok:false, conflict:true, updated, data}，前端先合併再推
// 綁定：Pages 專案 → Settings → Bindings → D1 database，變數名 DB。沒綁會回 503 並說明。
// 登入由 _middleware.js 把關，這裡不再驗密碼。
const ID = 'main';
const MAX_BYTES = 1800000;   // D1 單一欄位上限 2MB，留餘裕

function out(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json;charset=utf-8', 'Cache-Control': 'no-store' } });
}
async function ensure(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS sync (id TEXT PRIMARY KEY, updated INTEGER NOT NULL, json TEXT NOT NULL)').run();
}
async function current(db) {
  return db.prepare('SELECT updated, json FROM sync WHERE id = ?').bind(ID).first();
}
function noDb() {
  return out({ ok: false, site: 'catlendar', err: '這個網站還沒綁 D1 資料庫：Cloudflare Pages → Settings → Bindings → D1 database，變數名 DB，然後 Retry deployment' }, 503);
}

export async function onRequestGet({ env }) {
  if (!env.DB) return noDb();
  try {
    await ensure(env.DB);
    const row = await current(env.DB);
    return out({ ok: true, site: 'catlendar', updated: row ? Number(row.updated) : 0, data: row ? JSON.parse(row.json) : null });
  } catch (err) { return out({ ok: false, site: 'catlendar', err: String(err) }, 500); }
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return noDb();
  let body;
  try { body = await request.json(); } catch { return out({ ok: false, err: '不是 JSON' }, 400); }
  if (!body || typeof body.data !== 'object' || body.data === null) return out({ ok: false, err: '缺 data' }, 400);
  const json = JSON.stringify(body.data);
  if (json.length > MAX_BYTES) return out({ ok: false, err: '資料超過 1.8MB，請先封存或刪掉一些說明書內容' }, 413);
  try {
    await ensure(env.DB);
    const row = await current(env.DB);
    const base = Number(body.base || 0);
    if (row && Number(row.updated) !== base && !body.force) {
      return out({ ok: false, conflict: true, site: 'catlendar', updated: Number(row.updated), data: JSON.parse(row.json) }, 409);
    }
    const updated = Math.max(Date.now(), (row ? Number(row.updated) : 0) + 1);
    await env.DB.prepare('INSERT INTO sync (id, updated, json) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET updated = excluded.updated, json = excluded.json')
      .bind(ID, updated, json).run();
    return out({ ok: true, site: 'catlendar', updated });
  } catch (err) { return out({ ok: false, err: String(err) }, 500); }
}
