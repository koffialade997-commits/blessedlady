// Blessed Lady Skincare — serveur (API + fichiers statiques)
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { Pool } = require('pg');
const db = new Pool({ connectionString: process.env.DATABASE_URL });
const q = async (sql, p) => (await db.query(sql, p)).rows;
const ADMIN_CODE = process.env.ADMIN_CODE || '';

const SCHEMA = `
create table if not exists users(id serial primary key, name text not null, email text not null unique, pass text not null, is_admin boolean not null default false, created_at timestamptz not null default now());
create table if not exists sessions(token text primary key, user_id int not null references users on delete cascade, expires timestamptz not null);
create table if not exists categories(id serial primary key, name text not null unique);
create table if not exists products(id serial primary key, name text not null, description text not null default '', price int not null check(price>=0), promo int check(promo>=0 and promo<price), category_id int references categories on delete set null, available boolean not null default true, visible boolean not null default true, featured boolean not null default false, views int not null default 0, shares int not null default 0, created_at timestamptz not null default now());
create table if not exists images(id serial primary key, product_id int not null references products on delete cascade, mime text not null, data bytea not null);
create table if not exists likes(user_id int references users on delete cascade, product_id int references products on delete cascade, primary key(user_id,product_id));
create table if not exists favorites(user_id int references users on delete cascade, product_id int references products on delete cascade, primary key(user_id,product_id));
create table if not exists comments(id serial primary key, product_id int not null references products on delete cascade, user_id int not null references users on delete cascade, parent_id int references comments on delete cascade, body text not null check(length(body) between 1 and 1000), hidden boolean not null default false, created_at timestamptz not null default now());
create table if not exists settings(key text primary key, value text not null);
create table if not exists posts(id serial primary key, type text not null, title text not null, body text not null default '', mime text, data bytea, created_at timestamptz not null default now());
create table if not exists heroes(id serial primary key, mime text not null, data bytea not null);
alter table products add column if not exists photo text;
alter table products add column if not exists demo boolean not null default false;
alter table products add column if not exists info text not null default '';
create table if not exists orders(id serial primary key, name text not null, phone text not null, address text not null default '', note text not null default '', items jsonb not null, total int not null, status text not null default 'Nouvelle', created_at timestamptz not null default now());
create index if not exists images_product on images(product_id);
create index if not exists comments_product on comments(product_id);`;

const DEFAULTS = { welcome_title: 'Révélez la beauté de votre peau', welcome_text: 'Bienvenue chez Blessed Lady Skincare, votre boutique beauté et soins corporels à Lomé.', banner: '', faq: '', whatsapp: '+22870569181', address: 'Lomé, Togo' };
const settings = async () => ({ ...DEFAULTS, ...Object.fromEntries((await q('select * from settings')).filter(r => r.key in DEFAULTS).map(r => [r.key, r.value])) });

// Code d'accès à l'espace boutique (variable ADMIN_CODE, sinon généré et affiché dans les journaux)
let ownerCode = ADMIN_CODE;
async function seed() {
  if (!ownerCode) {
    await q("insert into settings values('owner_code',$1) on conflict(key) do nothing", ['BL-' + crypto.randomBytes(6).toString('hex').toUpperCase()]);
    ownerCode = (await q("select value from settings where key='owner_code'"))[0].value;
    console.log('CODE ESPACE BOUTIQUE : ' + ownerCode);
  }
  // Produits d'exemple, une seule fois, sur une boutique vide
  if ((await q("select 1 from settings where key='seeded'")).length || (await q('select 1 from products limit 1')).length) return;
  for (const [name, cat, price, promo, photo] of require('./demo.json')) {
    await q('insert into categories(name) values($1) on conflict do nothing', [cat]);
    const c = (await q('select id from categories where name=$1', [cat]))[0].id;
    await q('insert into products(name,description,price,promo,category_id,photo,demo) values($1,$2,$3,$4,$5,$6,true)', [name, 'Produit d’exemple pour découvrir la boutique. Le nom, le prix et la photo sont fictifs.', price, promo, c, `https://images.unsplash.com/photo-${photo}?auto=format&fit=crop&w=900&q=70`]);
  }
  await q("insert into settings values('seeded','1') on conflict(key) do nothing");
}

// --- temps réel (Server-Sent Events) ---
const streams = new Set();
const broadcast = () => { for (const r of streams) r.write('data: maj\n\n'); };
setInterval(() => { for (const r of streams) r.write(': ping\n\n'); }, 25000).unref();

// --- sécurité ---
const hits = new Map();
function limit(key, max, ms) {
  const now = Date.now(), a = (hits.get(key) || []).filter(t => now - t < ms);
  if (a.length >= max) throw [429, 'Trop de tentatives. Réessayez dans quelques minutes.'];
  a.push(now); hits.set(key, a);
}
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const scrypt = (pw, salt) => new Promise((ok, ko) => crypto.scrypt(pw, salt, 32, (e, k) => e ? ko(e) : ok(k)));
async function hashPw(pw) { const s = crypto.randomBytes(16).toString('hex'); return s + ':' + (await scrypt(pw, s)).toString('hex'); }
async function checkPw(pw, stored) { const [s, h] = stored.split(':'); return crypto.timingSafeEqual(await scrypt(pw, s), Buffer.from(h, 'hex')); }
const cookie = req => (/(?:^|; )sid=([a-f0-9]+)/.exec(req.headers.cookie || '') || [])[1];
function setCookie(req, res, v, age) {
  res.setHeader('Set-Cookie', `sid=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`);
}
async function openSession(req, res, id) {
  const t = crypto.randomBytes(32).toString('hex');
  await q("insert into sessions values($1,$2,now()+interval '30 days')", [sha(t), id]);
  setCookie(req, res, t, 2592000);
}
async function currentUser(req) {
  const t = cookie(req);
  if (!t) return null;
  return (await q('select u.id,u.name,u.email,u.is_admin from sessions s join users u on u.id=s.user_id where s.token=$1 and s.expires>now()', [sha(t)]))[0] || null;
}

// --- validation ---
const text = (v, max, label, required = true) => {
  v = String(v ?? '').trim();
  if (required && !v) throw [400, `${label} est obligatoire.`];
  if (v.length > max) throw [400, `${label} est trop long.`];
  return v;
};
const money = v => { const n = Number(v); if (!Number.isInteger(n) || n < 0 || n > 100000000) throw [400, 'Prix invalide (nombre entier en FCFA).']; return n; };

const picture = s => {
  const x = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(s);
  if (!x || x[2].length > 2800000) throw [400, 'Image invalide ou trop lourde.'];
  return [x[1], Buffer.from(x[2], 'base64')];
};

// --- API ---
async function api(req, res, url, body, me) {
  const route = `${req.method} ${url.pathname.slice(4)}`, ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0];
  const need = () => { if (!me) throw [401, 'Connectez-vous pour continuer.']; };
  const admin = () => { need(); if (!me.is_admin) throw [403, 'Accès réservé à la boutique.']; };
  let m;

  if (route === 'GET /boot') {
    const all = !!me?.is_admin, uid = me?.id || 0;
    const products = await q(`select p.*,
      (select count(*)::int from likes l where l.product_id=p.id) likes,
      (select count(*)::int from comments c where c.product_id=p.id and not c.hidden) comments,
      (select count(*)::int from favorites f where f.product_id=p.id) favorites,
      exists(select 1 from likes where product_id=p.id and user_id=$1) liked,
      exists(select 1 from favorites where product_id=p.id and user_id=$1) faved,
      coalesce((select array_agg(id order by id) from images where product_id=p.id),'{}') images
      from products p where p.visible or $2 order by p.created_at desc limit 300`, [uid, all]);
    return { me, newOrders: all ? (await q("select count(*)::int n from orders where status='Nouvelle'"))[0].n : 0, settings: await settings(), categories: await q('select * from categories order by name'), products,
      posts: await q('select id,type,title,body,created_at,(mime is not null) has_image from posts order by id desc limit 50'),
      heroes: (await q('select id from heroes order by id')).map(h => h.id) };
  }
  if (route === 'POST /order') {
    const name = text(body.name, 60, 'Votre nom'), phone = text(body.phone, 25, 'Votre numéro');
    if (!/^\+?[\d ]{8,20}$/.test(phone)) throw [400, 'Numéro de téléphone invalide.'];
    const address = text(body.address, 200, 'Le quartier'), note = text(body.note, 500, 'La note', false);
    limit('ord' + ip, 6, 3600000);
    // les prix sont toujours repris de la base, jamais du navigateur
    const items = [];
    for (const [id, n] of Object.entries(body.items || {}).slice(0, 30)) {
      const p = (await q('select id,name,price,promo from products where id=$1 and visible and available', [Number(id) || 0]))[0];
      const qty = Math.min(20, Math.max(0, parseInt(n, 10) || 0));
      if (p && qty) items.push({ id: p.id, name: p.name, qty, price: p.promo ?? p.price });
    }
    if (!items.length) throw [400, 'Votre panier est vide ou les produits ne sont plus disponibles.'];
    const total = items.reduce((a, i) => a + i.qty * i.price, 0);
    const r = await q('insert into orders(name,phone,address,note,items,total) values($1,$2,$3,$4,$5,$6) returning id', [name, phone, address, note, JSON.stringify(items), total]);
    broadcast(); return { id: r[0].id, total };
  }
  if ((m = /^POST \/admin\/order\/(\d{1,9})$/.exec(route))) {
    admin();
    if (!['Nouvelle', 'Confirmée', 'Livrée', 'Annulée'].includes(body.status)) throw [400, 'Statut inconnu.'];
    await q('update orders set status=$1 where id=$2', [body.status, m[1]]); broadcast(); return { ok: true };
  }
  if (route === 'POST /register') {
    limit('reg' + ip, 8, 3600000);
    const name = text(body.name, 60, 'Le nom'), email = text(body.email, 120, "L'e-mail").toLowerCase(), pw = String(body.password || '');
    if (!/^\S+@\S+\.\S+$/.test(email)) throw [400, 'E-mail invalide.'];
    if (pw.length < 8 || pw.length > 100) throw [400, 'Le mot de passe doit contenir au moins 8 caractères.'];
    let isAdmin = false;
    if (body.code) { limit('own' + ip, 5, 900000); if (sha(String(body.code)) !== sha(ownerCode)) throw [403, 'Code boutique incorrect.']; isAdmin = true; }
    const r = await q('insert into users(name,email,pass,is_admin) values($1,$2,$3,$4) on conflict(email) do nothing returning id', [name, email, await hashPw(pw), isAdmin]);
    if (!r.length) throw [409, 'Un compte existe déjà avec cet e-mail.'];
    await openSession(req, res, r[0].id); return { ok: true };
  }
  if (route === 'POST /login') {
    const email = String(body.email || '').trim().toLowerCase();
    limit('log' + ip, 20, 900000); limit('log' + email, 8, 900000);
    const u = (await q('select * from users where email=$1', [email]))[0];
    if (!u || !await checkPw(String(body.password || ''), u.pass)) throw [401, 'E-mail ou mot de passe incorrect.'];
    await openSession(req, res, u.id); return { ok: true };
  }
  if (route === 'POST /logout') { if (cookie(req)) await q('delete from sessions where token=$1', [sha(cookie(req))]); setCookie(req, res, '', 0); return { ok: true }; }
  if (route === 'POST /owner') {
    limit('own' + ip, 5, 900000); limit('own-all', 40, 900000);
    if (sha(String(body.code || '').trim()) !== sha(ownerCode)) throw [403, 'Code incorrect.'];
    await q("insert into users(name,email,pass,is_admin) values('Blessed Lady','boutique@interne','-:00',true) on conflict(email) do nothing");
    await openSession(req, res, (await q("select id from users where email='boutique@interne'"))[0].id); return { ok: true };
  }
  if (route === 'DELETE /admin/demo') { admin(); await q('delete from products where demo'); broadcast(); return { ok: true }; }
  if (route === 'DELETE /account') {
    need(); if (me.is_admin) throw [400, 'Le compte de la boutique ne peut pas être supprimé ici.'];
    await q('delete from users where id=$1', [me.id]); setCookie(req, res, '', 0); broadcast(); return { ok: true };
  }
  if ((m = /^(GET|POST) \/p\/(\d{1,9})\/(comments|like|fav|view|share)$/.exec(route))) {
    const [, method, id, what] = m;
    const p = (await q('select id from products where id=$1 and (visible or $2)', [id, !!me?.is_admin]))[0];
    if (!p) throw [404, 'Produit introuvable.'];
    if (method === 'GET' && what === 'comments')
      return q(`select c.id,c.parent_id,c.body,c.hidden,c.created_at,u.name,u.is_admin from comments c join users u on u.id=c.user_id where c.product_id=$1 and (not c.hidden or $2) order by c.id limit 500`, [id, !!me?.is_admin]);
    if (method !== 'POST') throw [404, 'Introuvable.'];
    if (what === 'view' || what === 'share') {
      try { limit(what + ip + ':' + id, 1, 3600000); } catch { return { ok: true }; }
      await q(`update products set ${what}s=${what}s+1 where id=$1`, [id]);
    } else if (what === 'comments') {
      need(); limit('com' + me.id, 5, 60000);
      let parent = null;
      if (body.parent) {
        const c = (await q('select id,parent_id from comments where id=$1 and product_id=$2', [Number(body.parent) || 0, id]))[0];
        if (!c) throw [400, 'Commentaire introuvable.'];
        parent = c.parent_id || c.id;
      }
      await q('insert into comments(product_id,user_id,parent_id,body) values($1,$2,$3,$4)', [id, me.id, parent, text(body.body, 1000, 'Le commentaire')]);
    } else {
      need(); limit('tog' + me.id, 60, 60000);
      const t = what === 'like' ? 'likes' : 'favorites';
      const del = await q(`delete from ${t} where user_id=$1 and product_id=$2 returning 1`, [me.id, id]);
      if (!del.length) await q(`insert into ${t} values($1,$2) on conflict do nothing`, [me.id, id]);
    }
    broadcast(); return { ok: true };
  }

  // --- administration ---
  if (route === 'GET /admin/overview') {
    admin();
    return {
      stats: (await q(`select (select count(*) from products) "Produits", (select count(*) from users where not is_admin) "Clientes", (select count(*) from likes) "J'aime", (select count(*) from comments) "Commentaires", (select count(*) from favorites) "Favoris", (select coalesce(sum(views),0) from products) "Vues"`))[0],
      orders: await q('select * from orders order by id desc limit 100'),
      comments: await q('select c.id,c.body,c.hidden,c.product_id,c.created_at,u.name,p.name product from comments c join users u on u.id=c.user_id join products p on p.id=c.product_id order by c.id desc limit 100')
    };
  }
  if (route === 'POST /admin/product') {
    admin();
    const price = money(body.price), promo = body.promo === '' || body.promo == null ? null : money(body.promo);
    if (promo !== null && promo >= price) throw [400, 'Le prix promo doit être inférieur au prix normal.'];
    const images = (Array.isArray(body.newImages) ? body.newImages : []).slice(0, 6).map(picture);
    const v = [text(body.name, 120, 'Le nom'), text(body.description, 4000, 'La description', false), price, promo, Number(body.category_id) || null, !!body.available, !!body.visible, !!body.featured, text(body.info, 2000, 'Les informations', false)];
    const c = await db.connect();
    try {
      await c.query('begin');
      let id = Number(body.id) || 0;
      if (id) {
        const r = await c.query('update products set name=$1,description=$2,price=$3,promo=$4,category_id=$5,available=$6,visible=$7,featured=$8,info=$9,demo=false where id=$10', [...v, id]);
        if (!r.rowCount) throw [404, 'Produit introuvable.'];
      } else id = (await c.query('insert into products(name,description,price,promo,category_id,available,visible,featured,info) values($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id', v)).rows[0].id;
      for (const d of body.removeImages || []) await c.query('delete from images where id=$1 and product_id=$2', [Number(d) || 0, id]);
      for (const [mime, data] of images) await c.query('insert into images(product_id,mime,data) values($1,$2,$3)', [id, mime, data]);
      await c.query('commit'); broadcast(); return { id };
    } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
  }
  if ((m = /^DELETE \/admin\/(product|category|comment)\/(\d{1,9})$/.exec(route))) {
    admin(); await q(`delete from ${{ product: 'products', category: 'categories', comment: 'comments' }[m[1]]} where id=$1`, [m[2]]); broadcast(); return { ok: true };
  }
  if ((m = /^POST \/admin\/comment\/(\d{1,9})\/toggle$/.exec(route))) { admin(); await q('update comments set hidden=not hidden where id=$1', [m[1]]); broadcast(); return { ok: true }; }
  if (route === 'POST /admin/post') {
    admin();
    const type = ['Actualité', 'Annonce', 'Conseil beauté'].includes(body.type) ? body.type : 'Actualité';
    const [mime, data] = body.image ? picture(body.image) : [null, null];
    await q('insert into posts(type,title,body,mime,data) values($1,$2,$3,$4,$5)', [type, text(body.title, 120, 'Le titre'), text(body.body, 3000, 'Le texte'), mime, data]);
    broadcast(); return { ok: true };
  }
  if (route === 'POST /admin/hero') {
    admin();
    if ((await q('select id from heroes')).length >= 5) throw [400, '5 photos maximum. Retirez-en une.'];
    await q('insert into heroes(mime,data) values($1,$2)', picture(body.image)); broadcast(); return { ok: true };
  }
  if ((m = /^DELETE \/admin\/(post|hero)\/(\d{1,9})$/.exec(route))) { admin(); await q(`delete from ${m[1] === 'post' ? 'posts' : 'heroes'} where id=$1`, [m[2]]); broadcast(); return { ok: true }; }
  if (route === 'POST /admin/category') { admin(); await q('insert into categories(name) values($1) on conflict do nothing', [text(body.name, 40, 'Le nom')]); broadcast(); return { ok: true }; }
  if (route === 'POST /admin/settings') {
    admin();
    for (const k of Object.keys(DEFAULTS)) if (k in body) await q('insert into settings values($1,$2) on conflict(key) do update set value=$2', [k, text(body[k], k === 'faq' ? 4000 : 600, k, false)]);
    broadcast(); return { ok: true };
  }
  throw [404, 'Introuvable.'];
}

// --- serveur ---
const WEB = new Set(['index.html','app.js','assistant.js','sw.js','style.css','logo.webp','icon-192.png','icon-512.png','manifest.webmanifest']);
const PUB = __dirname;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const readBody = req => new Promise((ok, ko) => {
  let size = 0; const chunks = [];
  req.on('data', d => { size += d.length; if (size > 18e6) { ko([413, 'Envoi trop volumineux.']); req.destroy(); } else chunks.push(d); });
  req.on('end', () => { try { ok(chunks.length ? JSON.parse(Buffer.concat(chunks)) || {} : {}); } catch { ko([400, 'Requête invalide.']); } });
});

async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  if (url.pathname === '/api/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' });
    res.write(': ok\n\n'); streams.add(res); req.on('close', () => streams.delete(res)); return;
  }
  if (url.pathname.startsWith('/api/')) {
    let body = {};
    if (req.method !== 'GET') {
      if (!String(req.headers['content-type']).startsWith('application/json')) throw [415, 'Format refusé.'];
      if (+req.headers['content-length'] > 100000 && !(await currentUser(req))?.is_admin) throw [413, 'Envoi trop volumineux.'];
      body = await readBody(req);
    }
    const out = await api(req, res, url, body, await currentUser(req));
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); return res.end(JSON.stringify(out));
  }
  let m;
  if ((m = /^\/img\/(\d{1,9})$/.exec(url.pathname))) {
    const i = (await q('select mime,data from images where id=$1', [m[1]]))[0];
    if (!i) throw [404, 'Image introuvable.'];
    res.writeHead(200, { 'Content-Type': i.mime, 'Cache-Control': 'public, max-age=31536000, immutable' }); return res.end(i.data);
  }
  if ((m = /^\/(post|hero)-img\/(\d{1,9})$/.exec(url.pathname))) {
    const i = (await q(`select mime,data from ${m[1] === 'post' ? 'posts' : 'heroes'} where id=$1 and data is not null`, [m[2]]))[0];
    if (!i) throw [404, 'Image introuvable.'];
    res.writeHead(200, { 'Content-Type': i.mime, 'Cache-Control': 'public, max-age=31536000, immutable' }); return res.end(i.data);
  }
  let file = path.join(PUB, path.normalize(url.pathname));
  if (path.dirname(file) !== PUB || !WEB.has(path.basename(file)) || !fs.existsSync(file)) file = path.join(PUB, 'index.html');
  const ext = path.extname(file);
  let data = fs.readFileSync(file);
  if (file.endsWith('index.html')) {
    // Aperçu de partage (WhatsApp, Facebook) propre à chaque produit
    const base = `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers.host}`;
    let title = 'Blessed Lady Skincare', desc = 'Beauté et soins corporels à Lomé, Togo.', img = `${base}/logo.webp`;
    if ((m = /^\/p\/(\d{1,9})$/.exec(url.pathname))) {
      const p = (await q('select p.*,(select id from images where product_id=p.id order by id limit 1) img from products p where id=$1 and visible', [m[1]]))[0];
      if (p) { title = `${p.name} — ${(p.promo ?? p.price).toLocaleString('fr-FR')} FCFA`; desc = p.description.slice(0, 160) || desc; if (p.img) img = `${base}/img/${p.img}`; else if (p.photo) img = p.photo; }
    }
    data = data.toString().replace('<!--OG-->', `<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:image" content="${esc(img)}"><meta property="og:url" content="${esc(base + url.pathname)}">`);
  }
  res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  res.end(data);
}

q(SCHEMA).then(seed).then(() => {
  http.createServer((req, res) => handle(req, res).catch(e => {
    const known = Array.isArray(e);
    if (!known) console.error(e);
    if (!res.headersSent) res.writeHead(known ? e[0] : 500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: known ? e[1] : 'Erreur du serveur. Réessayez.' }));
  })).listen(process.env.PORT || 3000, '0.0.0.0', () => console.log('Boutique démarrée'));
}).catch(e => { console.error('Base de données inaccessible', e); process.exit(1); });
