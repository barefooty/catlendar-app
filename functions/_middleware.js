// Catlendar 站台密碼閘門（Cloudflare Pages Functions）— v67，2026-11-03
// 作法照抄交接工作站 handover-desk/functions/_middleware.js，只改 cookie 名與登入頁外觀。
// 密碼放在 Pages 的環境變數 SITE_PASSWORD（Settings → Variables and Secrets，Production），不進 git。
// 流程：沒有合法 cookie → 顯示登入頁 → 密碼對了發 30 天的簽章 cookie → 放行；/logout 清 cookie。
// /api/* 沒登入時回 401 JSON（不回登入頁），讓前端能顯示「登入已過期，請重新整理」。
// 這個檔案在 GitHub Pages 上只是一個靜態檔、不會執行，所以同一個 repo 可以同時供兩個入口。
const COOKIE = 'cl_auth';
const DAYS = 30;

export async function onRequest(context) {
  const { request, env, next } = context;
  const url = new URL(request.url);
  const secret = env.SITE_PASSWORD;
  if (!secret) return page('尚未設定站台密碼', '請到 Cloudflare Pages → 這個專案 → Settings → Variables and Secrets，新增 SITE_PASSWORD（Production），然後 Deployments → Retry deployment 一次。', '', 503);

  if (url.pathname === '/logout') {
    return new Response(null, { status: 302, headers: { Location: '/', 'Set-Cookie': `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax` } });
  }

  if (request.method === 'POST' && url.pathname === '/__login') {
    const form = await request.formData();
    const pw = String(form.get('password') || '');
    const back = safePath(String(form.get('back') || '/'));
    if (await equal(pw, secret)) {
      const exp = Date.now() + DAYS * 86400e3;
      const token = `${exp}.${await sign(String(exp), secret)}`;
      return new Response(null, { status: 302, headers: { Location: back, 'Set-Cookie': `${COOKIE}=${token}; Path=/; Max-Age=${DAYS * 86400}; HttpOnly; Secure; SameSite=Lax` } });
    }
    await new Promise(r => setTimeout(r, 800));
    return page('密碼不對', '再試一次喵。', back, 401);
  }

  if (await authed(request, secret)) return next();
  if (url.pathname.startsWith('/api/')) {
    return new Response(JSON.stringify({ ok: false, site: 'catlendar', err: 'login' }), { status: 401, headers: { 'Content-Type': 'application/json;charset=utf-8', 'Cache-Control': 'no-store' } });
  }
  if (request.method !== 'GET') return new Response('unauthorized', { status: 401 });
  return page('Catlendar', '可憐上班族的貓貓日曆。請輸入站台密碼。', url.pathname + url.search, 401);
}

function safePath(p) { return p.startsWith('/') && !p.startsWith('//') ? p : '/'; }

async function authed(request, secret) {
  const m = (request.headers.get('Cookie') || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!m) return false;
  const [exp, sig] = m[1].split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return equal(sig, await sign(exp, secret));
}

async function sign(msg, secret) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function equal(a, b) {
  const ha = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(a)));
  const hb = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(b)));
  let d = 0; for (let i = 0; i < ha.length; i++) d |= ha[i] ^ hb[i];
  return d === 0;
}

function page(title, msg, back, status) {
  const form = status === 503 ? '' : `
  <form method="post" action="/__login">
    <input type="hidden" name="back" value="${esc(back)}">
    <label>站台密碼<input type="password" name="password" autofocus autocomplete="current-password" required></label>
    <button type="submit">進入</button>
  </form>`;
  const html = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#fbf7f0;color:#4a3b30;font-family:"Jf open 粉圓 2.1","Noto Sans TC","Microsoft JhengHei",system-ui,sans-serif}
.box{background:#fff;border:1px solid #eadfd0;border-radius:18px;padding:28px 32px 24px;width:min(380px,90vw);box-shadow:0 8px 24px rgba(74,59,48,.08);text-align:center}
.paw{width:44px;height:44px;margin:0 auto 8px;display:block}
h1{font-size:1.3rem;margin:0 0 6px}p{color:#7a6a5c;margin:0 0 16px;font-size:.95rem;line-height:1.6}
label{display:block;font-size:.85rem;color:#7a6a5c;text-align:left}input{display:block;width:100%;box-sizing:border-box;margin:4px 0 14px;padding:11px;border:1px solid #eadfd0;border-radius:10px;font:inherit;font-size:16px}
button{width:100%;padding:11px;border:0;border-radius:10px;background:#b98a63;color:#fff;font:inherit;font-weight:700;cursor:pointer}
button:hover{background:#a97a53}
</style></head><body><div class="box"><svg class="paw" viewBox="0 0 64 64" fill="#8a6d52" aria-hidden="true"><ellipse cx="19" cy="22" rx="7" ry="9"/><ellipse cx="45" cy="22" rx="7" ry="9"/><ellipse cx="9" cy="36" rx="6" ry="7.5"/><ellipse cx="55" cy="36" rx="6" ry="7.5"/><path d="M32 30c9 0 17 8 17 17 0 6-4 9-9 9-3 0-5-1.5-8-1.5S27 56 24 56c-5 0-9-3-9-9 0-9 8-17 17-17z"/></svg><h1>${esc(title)}</h1><p>${esc(msg)}</p>${form}</div></body></html>`;
  return new Response(html, { status, headers: { 'Content-Type': 'text/html;charset=utf-8', 'Cache-Control': 'no-store' } });
}
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
