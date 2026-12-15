// Blessed Lady Skincare — interface
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const money = n => Number(n).toLocaleString('fr-FR') + ' FCFA';
const date = d => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
let S = null, installEvt = null;
// Photos d'ambiance libres (licence Unsplash), remplacées dès que la boutique ajoute les siennes
const AMBIANCE = ['1616394584738-fc6e612e71b9', '1763503834047-ac85c4105c0b', '1619451427882-6aaaded0cc61'].map(i => `https://images.unsplash.com/photo-${i}?auto=format&fit=crop&w=1400&q=70`);
const src = p => p.images[0] ? `/img/${p.images[0]}` : p.photo;
// Panier conservé sur l'appareil ; la commande part sur WhatsApp
const cart = () => { try { return JSON.parse(localStorage.getItem('panier')) || {}; } catch { return {}; } };
const saveCart = c => { try { localStorage.setItem('panier', JSON.stringify(c)); } catch {} floating(); };
const cartLines = () => Object.entries(cart()).map(([id, n]) => ({ p: S.products.find(x => x.id == id), n })).filter(l => l.p);
function floating() {
  const n = cartLines().reduce((a, l) => a + l.n, 0);
  $('#float').innerHTML = `${n ? `<a class="cartbtn" href="/panier" aria-label="Mon panier">🛍<b>${n}</b></a>` : ''}<button class="aibtn" data-do="chat" aria-label="Assistant">💬</button><a class="wabtn" target="_blank" rel="noopener" href="https://wa.me/${waNumber()}" aria-label="WhatsApp">✆</a>`;
}
// Installation de l'application : Android (bouton direct), iPhone et autres (consignes)
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
function installSheet(force) {
  let later = 0; try { later = +localStorage.getItem('plusTard') || 0; } catch {}
  if (installed() || (!force && Date.now() < later)) return;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  $('#sheet').innerHTML = `<div class="sheet"><img src="/icon-192.png" alt=""><div><b>Installez Blessed Lady</b><p>${installEvt ? 'Ajoutez la boutique à votre téléphone, comme une application.' : ios ? 'Sur iPhone : touchez Partager <b>⬆</b> puis « Sur l’écran d’accueil ».' : 'Ouvrez le menu <b>⋮</b> du navigateur puis « Installer l’application » ou « Ajouter à l’écran d’accueil ».'}</p><div class="row">${installEvt ? '<button class="btn small shine" data-do="install">Installer</button>' : ''}<button class="act" data-do="later">Plus tard</button></div></div></div>`;
}
function toggleChat() {
  const box = $('#chat');
  if (box.innerHTML) return box.innerHTML = '';
  box.innerHTML = `<div class="chat"><div class="chead"><b>Assistant de la boutique</b><button data-do="chat" aria-label="Fermer">✕</button></div><div class="msgs"><p class="bot">Bonjour ! Je réponds à partir de nos fiches produits. Exemple : « lait corps », « moins de 5000 », « promotions ».</p></div><form data-form="ask"><input name="q" required maxlength="200" placeholder="Votre question" autocomplete="off"><button class="btn small">➤</button></form></div>`;
}
function ask(question) {
  const id = location.pathname.startsWith('/p/') ? +location.pathname.split('/')[2] : 0;
  const r = answer(question, S, S.products.find(p => p.id === id)), m = $('#chat .msgs');
  m.insertAdjacentHTML('beforeend', `<p class="me">${esc(question)}</p><p class="bot">${esc(r.text)}</p>${(r.products || []).map(p => `<a class="hit" href="/p/${p.id}">${src(p) ? `<img src="${src(p)}" alt="">` : ''}<span><b>${esc(p.name)}</b><br>${money(p.promo ?? p.price)}</span></a>`).join('')}`);
  m.scrollTop = m.scrollHeight;
}
const postCard = p => `<article class="post">${p.has_image ? `<div class="ph"><img src="/post-img/${p.id}" alt="" loading="lazy"></div>` : ''}<div class="txt"><i>${esc(p.type)}</i><h3>${esc(p.title)}</h3><p class="pre">${esc(p.body)}</p><p class="meta">${date(p.created_at)}</p></div></article>`;

function toast(t) { const e = $('#toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(e.t); e.t = setTimeout(() => e.style.display = 'none', 3500); }
async function api(path, body, method = body ? 'POST' : 'GET') {
  const r = await fetch('/api' + path, { method, headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(body || {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Connexion impossible.');
  return j;
}
const load = async () => { S = await api('/boot'); };
function go(p) { history.pushState({}, '', p); render(); scrollTo(0, 0); }

const price = p => p.promo != null ? `<span class="price">${money(p.promo)}<s>${money(p.price)}</s></span>` : `<span class="price">${money(p.price)}</span>`;
const card = p => `<a class="card" href="/p/${p.id}">${p.demo ? '<i class="tag">Exemple</i>' : p.promo != null ? '<i class="tag">Promo</i>' : ''}<div class="ph">${src(p) ? `<img src="${src(p)}" alt="${esc(p.name)}" loading="lazy" onerror="this.remove()">` : 'Photo à venir'}</div><div class="txt"><h3>${esc(p.name)}</h3>${price(p)}<div class="meta">♥ ${p.likes} · 💬 ${p.comments}${p.available ? '' : ' · Rupture'}${p.visible ? '' : ' · Masqué'}</div></div></a>`;
const grid = (list, empty) => list.length ? `<div class="grid">${list.map(card).join('')}</div>` : `<p class="empty">${empty}</p>`;
const chips = on => S.categories.length ? `<div class="chips"><a href="/boutique" class="${on ? '' : 'on'}">Tout</a>${S.categories.map(c => `<a href="/boutique?c=${c.id}" class="${on == c.id ? 'on' : ''}">${esc(c.name)}</a>`).join('')}</div>` : '';
const waNumber = () => S.settings.whatsapp.replace(/\D/g, '');

const pages = {
  home() {
    const s = S.settings, shown = S.products.filter(p => p.visible), wa = `https://wa.me/${waNumber()}`;
    const score = p => p.likes * 3 + p.comments * 4 + p.favorites * 3 + p.shares * 5 + p.views / 10 + (p.featured ? 1000 : 0);
    const slides = S.heroes.length ? S.heroes.map(i => `/hero-img/${i}`) : AMBIANCE;
    const words = s.welcome_title.split(' ').map((w, i) => `<span style="--i:${i}">${esc(w)}</span>`).join(' ');
    return `${s.banner ? `<div class="banner">✦ ${esc(s.banner)}</div>` : ''}
    <section class="hero full"><div class="slides" >${slides.map((u, i) => `<img src="${u}" alt="" class="${i ? '' : 'on'}" onerror="this.remove()">`).join('')}</div>
    <div class="herotxt"><p class="kicker">Blessed Lady Skincare · Lomé</p><h1>${words}</h1><p class="pre">${esc(s.welcome_text)}</p><div class="row"><a class="btn shine" href="/boutique">Découvrir nos produits</a><a class="btn glass" target="_blank" rel="noopener" href="${wa}">Contacter sur WhatsApp</a>${installEvt ? '<button class="btn glass" data-do="install">Installer l’application</button>' : ''}</div></div></section>
    <div class="marquee full" aria-hidden="true"><div>${'<span>Soins du visage</span><span>✦</span><span>Soins du corps</span><span>✦</span><span>Commande en ligne</span><span>✦</span><span>Lomé, Togo</span><span>✦</span>'.repeat(4)}</div></div>
    ${S.categories.length ? '<section class="rv"><h2>Nos univers</h2>' + chips() + '</section>' : ''}
    <section class="rv"><h2>Nouveautés</h2>${grid(shown.slice(0, 8), 'Les premiers produits arrivent très bientôt. Revenez vite ✨')}</section>
    ${shown.length ? '<section class="rv"><h2>Les préférés</h2>' + grid([...shown].sort((a, b) => score(b) - score(a)).slice(0, 4), '') + '</section>' : ''}
    ${S.posts.length ? '<section class="rv"><h2>Actualités & conseils</h2><div class="posts">' + S.posts.slice(0, 6).map(postCard).join('') + '</div></section>' : ''}
    <section class="rv"><h2>Commander en 3 gestes</h2><div class="steps">${[['Choisissez', 'Parcourez la boutique et ouvrez le produit qui vous plaît.'], ['Commandez', 'Touchez « Commander » et laissez votre nom et votre numéro.'], ['Confirmez', 'La boutique vous contacte pour finaliser.']].map(([t, d], i) => `<div><b>${i + 1}</b><h3>${t}</h3><p>${d}</p></div>`).join('')}</div></section>`;
  },
  boutique(_, qs) {
    const c = qs.get('c'), term = (qs.get('q') || '').toLowerCase();
    const list = (term ? search(term, S) : [...S.products]).filter(p => !c || p.category_id == c);
    const t = qs.get('tri'), cost = p => p.promo ?? p.price;
    if (t === 'prix') list.sort((a, b) => cost(a) - cost(b));
    if (t === 'aimes') list.sort((a, b) => b.likes - a.likes);
    const link = v => { const u = new URLSearchParams(qs); u.set('tri', v); return `<a href="/boutique?${u}" class="${(t || 'new') === v ? 'on' : ''}">`; };
    return `<h2>${term ? 'Recherche : ' + esc(term) : 'Boutique'}</h2>${chips(c)}<div class="chips" style="margin-top:8px">${link('new')}Nouveaux</a>${link('prix')}Prix croissant</a>${link('aimes')}Les plus aimés</a></div><br>${grid(list, 'Aucun produit pour le moment.')}`;
  },
  panier(_, qs) {
    const lines = cartLines(), cost = p => p.promo ?? p.price;
    if (qs.get('ok')) return `<h2>Merci !</h2><div class="panel"><p>Votre commande n° <b>${esc(qs.get('ok'))}</b> est enregistrée. La boutique vous contactera bientôt.</p></div><p><br><a class="btn" href="/boutique">Continuer mes achats</a></p>`;
    if (!lines.length) return '<h2>Mon panier</h2><p class="empty">Votre panier est vide.</p><p style="text-align:center"><a class="btn" href="/boutique">Voir la boutique</a></p>';
    const total = lines.reduce((a, l) => a + cost(l.p) * l.n, 0);
    return `<h2>Mon panier</h2>${lines.map(l => `<div class="line"><span class="who">${src(l.p) ? `<img src="${src(l.p)}" alt="">` : ''}<span><b>${esc(l.p.name)}</b><br>${money(cost(l.p))}</span></span><span><button class="act" data-do="less" data-id="${l.p.id}" aria-label="Retirer un">−</button> ${l.n} <button class="act" data-do="add" data-id="${l.p.id}" aria-label="Ajouter un">+</button></span></div>`).join('')}<h2>Total : ${money(total)}</h2><form class="stack panel" data-form="order"><h3>Vos coordonnées</h3><input name="name" required maxlength="60" placeholder="Votre nom" value="${esc(S.me?.name || '')}"><input name="phone" type="tel" required placeholder="Votre numéro de téléphone"><input name="address" required maxlength="200" placeholder="Votre quartier / adresse"><textarea name="note" rows="2" maxlength="500" placeholder="Précision (facultatif)"></textarea><button class="btn shine">Valider ma commande</button></form><p class="meta">Aucun paiement en ligne : la boutique vous contacte pour confirmer.</p>`;
  },
  gestion() {
    if (S.me?.is_admin) return '<h2>Espace boutique</h2><p><a class="btn" href="/admin">Ouvrir la gestion</a></p>';
    return '<h2>Espace boutique</h2><p class="meta">Réservé à la propriétaire.</p><form class="stack panel" data-form="owner"><label>Code d’accès<input name="code" type="password" required autocomplete="current-password"></label><button class="btn">Entrer</button></form>';
  },
  favoris() {
    if (!S.me) return pages.compte();
    return `<h2>Mes favoris</h2>${grid(S.products.filter(p => p.faved), 'Vous n’avez pas encore de favoris.')}`;
  },
  p(id) {
    const p = S.products.find(x => x.id == id);
    if (!p) return '<p class="empty">Ce produit n’est plus disponible.</p>';
    return `<div class="cols" style="margin-top:8px"><div class="gallery">${(p.images.length ? p.images.map(i => `/img/${i}`) : [p.photo]).map(u => `<div class="ph">${u ? `<img src="${u}" alt="${esc(p.name)}" onerror="this.remove()">` : 'Photo à venir'}</div>`).join('')}</div>
    <div><h1>${esc(p.name)}</h1><p style="font-size:22px">${price(p)}</p><p class="meta">Publié le ${date(p.created_at)} · 👁 ${p.views} vues · ${p.available ? 'Disponible' : 'En rupture de stock'}</p>
    <p class="pre" style="margin-top:12px">${esc(p.description)}</p>
    <div class="row">${p.available ? `<button class="btn shine" data-do="buy" data-id="${p.id}">Commander</button><button class="btn alt" data-do="add" data-id="${p.id}">Ajouter au panier</button>` : ''}${S.me?.is_admin ? `<a class="btn alt" href="/admin/produit/${p.id}">Modifier</a>` : ''}</div>
    <div class="row"><button class="act ${p.liked ? 'on' : ''}" data-do="like" data-id="${p.id}">♥ J’aime ${p.likes}</button><button class="act ${p.faved ? 'on' : ''}" data-do="fav" data-id="${p.id}">★ Favori</button><button class="act" data-do="share" data-id="${p.id}">↗ Partager</button><a class="act" target="_blank" rel="noopener" href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(location.origin + '/p/' + p.id)}">Facebook</a></div>
    <h2>Commentaires (${p.comments})</h2><div id="coms">…</div>
    ${S.me ? `<form class="stack" data-form="comment" data-id="${p.id}"><input type="hidden" name="parent"><textarea name="body" rows="2" maxlength="1000" required placeholder="Votre commentaire"></textarea><button class="btn small">Publier</button></form>` : '<p><a class="btn small" href="/compte">Connectez-vous pour commenter</a></p>'}</div></div>`;
  },
  compte() {
    if (S.me) return `<h2>Bonjour ${esc(S.me.name)}</h2><p class="meta">${esc(S.me.email)}</p><div class="row">${S.me.is_admin ? '<a class="btn" href="/admin">Gérer ma boutique</a>' : '<a class="btn alt" href="/favoris">Mes favoris</a>'}<button class="btn alt" data-do="logout">Se déconnecter</button></div>${S.me.is_admin ? '' : '<div class="row"><button class="act" data-do="delaccount">Supprimer mon compte</button></div>'}`;
    return `<div class="cols"><div><h2>Se connecter</h2><form class="stack" data-form="login"><input name="email" type="email" required placeholder="E-mail" autocomplete="email"><input name="password" type="password" required placeholder="Mot de passe" autocomplete="current-password"><button class="btn">Connexion</button></form></div>
    <div><h2>Créer un compte</h2><form class="stack" data-form="register"><input name="name" required maxlength="60" placeholder="Votre nom" autocomplete="name"><input name="email" type="email" required placeholder="E-mail" autocomplete="email"><input name="password" type="password" minlength="8" required placeholder="Mot de passe (8 caractères minimum)" autocomplete="new-password"><button class="btn">M’inscrire</button></form></div></div>`;
  },
  admin(sub, qs, id) {
    if (!S.me?.is_admin) return '<p class="empty">Accès réservé à la boutique.</p>';
    if (sub === 'produit') return productForm(S.products.find(p => p.id == id));
    const s = S.settings, tab = qs.get('t') || 'commandes';
    const nav = `<h2>Mon espace boutique</h2><div class="chips">${[['commandes', `Commandes${S.newOrders ? ' (' + S.newOrders + ')' : ''}`], ['bord', 'Tableau de bord'], ['produits', 'Produits'], ['publications', 'Publications'], ['commentaires', 'Commentaires'], ['reglages', 'Réglages']].map(([k, l]) => `<a href="/admin?t=${k}" class="${tab === k ? 'on' : ''}">${l}</a>`).join('')}</div>`;
    const bodies = {
      commandes: `<div class="row"><button class="act" data-do="alerts">🔔 Activer les alertes</button></div><div id="orders">…</div>`,
      bord: `<div class="actions"><a href="/admin/produit"><b>＋</b>Publier un produit</a><a href="/admin?t=publications"><b>✎</b>Publier une actualité</a><a href="/admin?t=reglages"><b>▣</b>Changer les photos d’accueil</a></div><div class="stats" id="stats">…</div>`,
      produits: `<div class="row"><a class="btn" href="/admin/produit">+ Publier un produit</a>${S.products.some(p => p.demo) ? '<button class="act" data-do="nodemo">Supprimer les produits d’exemple</button>' : ''}</div>${S.products.map(p => `<div class="line"><span class="who">${p.images[0] ? `<img src="/img/${p.images[0]}" alt="">` : ''}<span><b>${esc(p.name)}</b><br>${money(p.promo ?? p.price)}${p.visible ? '' : ' · masqué'}${p.available ? '' : ' · rupture'}</span></span><span><a class="btn alt small" href="/admin/produit/${p.id}">Modifier</a> <button class="act" data-do="del" data-kind="product" data-id="${p.id}">Supprimer</button></span></div>`).join('') || '<p class="empty">Aucun produit pour le moment.</p>'}
        <h2>Catégories</h2>${S.categories.map(c => `<div class="line"><span>${esc(c.name)}</span><button class="act" data-do="del" data-kind="category" data-id="${c.id}">Supprimer</button></div>`).join('')}<form class="stack" data-form="category"><input name="name" required maxlength="40" placeholder="Nouvelle catégorie"><button class="btn small">Ajouter</button></form>`,
      publications: `<form class="stack panel" data-form="post"><label>Type<select name="type"><option>Actualité</option><option>Annonce</option><option>Conseil beauté</option></select></label><label>Titre<input name="title" required maxlength="120"></label><label>Texte<textarea name="body" rows="4" required maxlength="3000"></textarea></label><label>Photo (facultative)<input type="file" name="photo" accept="image/*"></label><div class="preview"></div><button class="btn">Publier maintenant</button></form>${S.posts.map(p => `<div class="line"><span><b>${esc(p.title)}</b><br><span class="meta">${esc(p.type)} · ${date(p.created_at)}</span></span><button class="act" data-do="del" data-kind="post" data-id="${p.id}">Supprimer</button></div>`).join('')}`,
      commentaires: `<div id="modo">…</div>`,
      reglages: `<h2>Photos d’accueil</h2><p class="meta">Jusqu’à 5 photos qui défilent. Sans photo de votre part, des images d’ambiance sont affichées.</p><div class="row">${S.heroes.map(i => `<div class="thumb"><img src="/hero-img/${i}" alt=""><button class="act" data-do="del" data-kind="hero" data-id="${i}">✕</button></div>`).join('')}</div><form class="stack" data-form="hero"><input type="file" name="photo" accept="image/*" required><div class="preview"></div><button class="btn small">Ajouter la photo</button></form>
        <h2>Textes et contact</h2><form class="stack panel" data-form="settings"><label>Bannière promotionnelle (vide = masquée)<input name="banner" value="${esc(s.banner)}"></label><label>Titre d’accueil<input name="welcome_title" value="${esc(s.welcome_title)}"></label><label>Présentation<textarea name="welcome_text" rows="4">${esc(s.welcome_text)}</textarea></label><label>Réponses de l’assistant : une par ligne, « mots-clés | réponse »<textarea name="faq" rows="5" maxlength="4000" placeholder="livraison | (écrivez ici vos conditions de livraison)">${esc(s.faq)}</textarea></label><label>Numéro WhatsApp<input name="whatsapp" value="${esc(s.whatsapp)}"></label><label>Adresse<input name="address" value="${esc(s.address)}"></label><button class="btn">Enregistrer</button></form>`
    };
    return nav + (bodies[tab] || bodies.bord);
  }
};
function productForm(p = { name: '', description: '', price: '', promo: null, available: true, visible: true, featured: false, images: [] }) {
  const box = (n, l) => `<label class="check"><input type="checkbox" name="${n}" ${p[n] ? 'checked' : ''}>${l}</label>`;
  return `<h2>${p.id ? 'Modifier le produit' : 'Publier un produit'}</h2><form class="stack" data-form="product"><input type="hidden" name="id" value="${p.id || ''}">
  <label>Nom<input name="name" required maxlength="120" value="${esc(p.name)}"></label><label>Description<textarea name="description" rows="4">${esc(p.description)}</textarea></label><label>Informations pour l’assistant (utilisation, ingrédients, type de peau…)<textarea name="info" rows="4" maxlength="2000">${esc(p.info || '')}</textarea></label>
  <label>Prix (FCFA)<input name="price" type="number" inputmode="numeric" min="0" step="1" required value="${p.price}"></label><label>Prix promo (facultatif)<input name="promo" type="number" inputmode="numeric" min="0" step="1" value="${p.promo ?? ''}"></label>
  <label>Catégorie<select name="category_id"><option value="">Aucune</option>${S.categories.map(c => `<option value="${c.id}" ${c.id === p.category_id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
  ${p.images.length ? `<div class="row">${p.images.map(i => `<label class="thumb"><img src="/img/${i}" alt=""><span class="check"><input type="checkbox" name="rm" value="${i}" style="width:auto"> Retirer</span></label>`).join('')}</div>` : ''}
  <label>Ajouter des photos (6 maximum)<input type="file" name="photos" accept="image/*" multiple></label><div class="preview"></div>
  ${box('available', 'Disponible')}${box('visible', 'Visible sur le site')}${box('featured', 'En vedette')}<button class="btn">${p.id ? 'Enregistrer' : 'Publier'}</button></form>`;
}
// Réduit les photos sur le téléphone avant l'envoi
async function shrink(file) {
  const bmp = await createImageBitmap(file), k = Math.min(1, 1200 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = bmp.width * k; c.height = bmp.height * k;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.82);
}

async function fillAsync() {
  const coms = $('#coms'), f = $('[data-form=comment]');
  if (coms) {
    const id = location.pathname.split('/')[2], list = await api(`/p/${id}/comments`).catch(() => []);
    const one = c => `<div class="com ${c.parent_id ? 'reply' : ''}"><b>${c.is_admin ? 'Blessed Lady ✓' : esc(c.name)}</b> <span class="meta">${date(c.created_at)}${c.hidden ? ' · masqué' : ''}</span><p class="pre">${esc(c.body)}</p>${S.me ? `<button data-do="reply" data-id="${c.id}" data-name="${esc(c.name)}">Répondre</button>` : ''}</div>`;
    coms.innerHTML = list.filter(c => !c.parent_id).map(c => one(c) + list.filter(r => r.parent_id === c.id).map(one).join('')).join('') || '<p class="meta">Soyez la première à commenter.</p>';
  }
  if ($('#stats') || $('#modo') || $('#orders')) {
    const o = await api('/admin/overview');
    if ($('#stats')) $('#stats').innerHTML = Object.entries(o.stats).map(([k, v]) => `<div><b>${v}</b>${esc(k)}</div>`).join('');
    if ($('#orders')) $('#orders').innerHTML = o.orders.map(c => `<div class="panel"><b>Commande n° ${c.id}</b> · <span class="meta">${new Date(c.created_at).toLocaleString('fr-FR')}</span> <i class="st">${esc(c.status)}</i><p>${esc(c.name)} · <a href="tel:${esc(c.phone)}"><u>${esc(c.phone)}</u></a><br>${esc(c.address)}${c.note ? '<br><i>' + esc(c.note) + '</i>' : ''}</p><p>${c.items.map(x => `${x.qty} × ${esc(x.name)} — ${money(x.qty * x.price)}`).join('<br>')}<br><b>Total : ${money(c.total)}</b></p><div class="row">${['Nouvelle', 'Confirmée', 'Livrée', 'Annulée'].filter(v => v !== c.status).map(v => `<button class="act" data-do="status" data-id="${c.id}" data-name="${v}">${v}</button>`).join('')}</div></div>`).join('') || '<p class="empty">Aucune commande pour le moment.</p>';
    if ($('#modo')) $('#modo').innerHTML = o.comments.map(c => `<div class="line"><span><b>${esc(c.name)}</b> sur <a href="/p/${c.product_id}"><u>${esc(c.product)}</u></a> : ${esc(c.body)}</span><span><button class="act" data-do="hide" data-id="${c.id}">${c.hidden ? 'Afficher' : 'Masquer'}</button> <button class="act" data-do="del" data-kind="comment" data-id="${c.id}">Supprimer</button></span></div>`).join('') || '<p class="meta">Aucun commentaire.</p>';
  }
}

const observer = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); observer.unobserve(e.target); } }), { threshold: 0.08 });
function render(quiet) {
  const [, a, b, c] = location.pathname.split('/'), page = a || 'home', qs = new URLSearchParams(location.search);
  $('header').innerHTML = `<a class="logo" href="/"><img src="/logo.webp" alt="Blessed Lady Skincare"></a><form data-form="search"><input name="q" type="search" placeholder="Rechercher un produit" value="${esc(qs.get('q') || '')}"></form><nav class="menu"><a href="/">Accueil</a><a href="/boutique">Boutique</a><a href="/favoris">Favoris</a>${S.me?.is_admin ? '<a href="/admin">Gestion</a>' : ''}<a href="/compte">${S.me ? 'Mon compte' : 'Connexion'}</a></nav>`;
  $('main').innerHTML = (pages[page] || pages.home)(b, qs, c);
  $('footer').innerHTML = `<div class="wrap"><p><b>Blessed Lady Skincare</b> · ${esc(S.settings.address)} · ${esc(S.settings.whatsapp)}</p><p><i>Votre beauté. Votre univers. Votre communauté.</i></p><p><a href="/gestion">🔒 Espace boutique</a><a href="#" data-do="showinstall">Installer l’application</a></p></div>`;
  floating();
  $('main').className = quiet === true ? '' : 'enter';
  document.querySelectorAll('.rv').forEach(el => quiet === true ? el.classList.add('in') : observer.observe(el));
  const tab = (h, i, l) => `<a href="${h}" class="${location.pathname === h ? 'on' : ''}"><span>${i}</span>${l}</a>`;
  $('#tabs').innerHTML = tab('/', '⌂', 'Accueil') + tab('/boutique', '▦', 'Boutique') + (S.me?.is_admin ? tab('/admin/produit', '⊕', 'Publier') : '') + tab('/favoris', '★', 'Favoris') + tab('/compte', '☺', 'Profil');
  if (page === 'p' && S.products.some(p => p.id == b)) api(`/p/${b}/view`, {}).catch(() => {});
  fillAsync().catch(e => toast(e.message));
}

document.addEventListener('click', async e => {
  const a = e.target.closest('a[href^="/"]');
  if (a && !e.ctrlKey && !e.metaKey) { e.preventDefault(); $('#chat').innerHTML = ''; return go(a.getAttribute('href')); }
  const b = e.target.closest('[data-do]');
  if (!b) return;
  const { do: what, id, kind, name } = b.dataset;
  try {
    if (what === 'add' || what === 'less') {
      const c = cart(); c[id] = Math.min(20, (c[id] || 0) + (what === 'add' ? 1 : -1)); if (c[id] < 1) delete c[id]; saveCart(c);
      if (location.pathname === '/panier') render(true); else toast('Ajouté au panier ✓');
      return;
    }
    if (what === 'buy') { const c = cart(); c[id] ||= 1; saveCart(c); return go('/panier'); }
    if (what === 'chat') return toggleChat();
    if (what === 'status') { await api('/admin/order/' + id, { status: name }); await load(); return render(true); }
    if (what === 'alerts') { const r = 'Notification' in window ? await Notification.requestPermission() : 'denied'; return toast(r === 'granted' ? 'Alertes activées ✓' : 'Alertes refusées ou non prises en charge sur cet appareil.'); }
    if (what === 'later') { try { localStorage.setItem('plusTard', Date.now() + 3 * 864e5); } catch {} $('#sheet').innerHTML = ''; return; }
    if (what === 'showinstall') { e.preventDefault(); return installed() ? toast('Application déjà installée ✓') : installSheet(true); }
    if (what === 'like' || what === 'fav') { if (!S.me) return go('/compte'); await api(`/p/${id}/${what}`, {}); }
    else if (what === 'share') {
      const p = S.products.find(x => x.id == id), url = `${location.origin}/p/${id}`;
      if (navigator.share) await navigator.share({ title: p.name, url });
      else window.open(`https://wa.me/?text=${encodeURIComponent(p.name + ' ' + url)}`, '_blank');
      await api(`/p/${id}/share`, {});
    }
    else if (what === 'reply') { const f = $('[data-form=comment]'); f.parent.value = id; f.body.placeholder = 'Réponse à ' + name; return f.body.focus(); }
    else if (what === 'logout') await api('/logout', {});
    else if (what === 'install') { installEvt.prompt(); installEvt = null; $('#sheet').innerHTML = ''; return; }
    else if (what === 'nodemo') { if (!confirm('Supprimer tous les produits d’exemple ?')) return; await api('/admin/demo', {}, 'DELETE'); }
    else if (what === 'delaccount') { if (!confirm('Supprimer définitivement votre compte ?')) return; await api('/account', {}, 'DELETE'); }
    else if (what === 'del') { if (!confirm('Supprimer définitivement ?')) return; await api(`/admin/${kind}/${id}`, {}, 'DELETE'); }
    else if (what === 'hide') await api(`/admin/comment/${id}/toggle`, {});
    await load(); render(true);
  } catch (err) { if (err.name !== 'AbortError') toast(err.message); }
});
document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, kind = f.dataset.form, data = Object.fromEntries(new FormData(f)), btn = f.querySelector('button');
  if (kind === 'search') return go('/boutique?q=' + encodeURIComponent(data.q));
  if (btn) btn.disabled = true;
  try {
    if (kind === 'login' || kind === 'register') { await api('/' + kind, data); await load(); return render(); }
    if (kind === 'order') { const r = await api('/order', { ...data, items: cart() }); saveCart({}); return go('/panier?ok=' + r.id); }
    if (kind === 'ask') { ask(data.q); f.reset(); return; }
    if (kind === 'owner') { await api('/owner', data); await load(); return go('/admin'); }
    if (kind === 'comment') await api(`/p/${f.dataset.id}/comments`, data);
    if (kind === 'category') await api('/admin/category', data);
    if (kind === 'post') { await api('/admin/post', { ...data, photo: undefined, image: f.photo.files[0] ? await shrink(f.photo.files[0]) : null }); toast('Publié ✓'); }
    if (kind === 'hero') { await api('/admin/hero', { image: await shrink(f.photo.files[0]) }); toast('Photo ajoutée ✓'); }
    if (kind === 'settings') { await api('/admin/settings', data); toast('Enregistré.'); }
    if (kind === 'product') {
      const fd = new FormData(f);
      for (const k of ['available', 'visible', 'featured']) data[k] = fd.has(k);
      data.removeImages = fd.getAll('rm'); delete data.photos; delete data.rm;
      data.newImages = await Promise.all([...f.photos.files].slice(0, 6).map(shrink));
      const r = await api('/admin/product', data);
      await load(); toast('Produit enregistré.'); return go('/p/' + r.id);
    }
    await load(); render();
  } catch (err) { toast(err.message); } finally { if (btn) btn.disabled = false; }
});
// Diaporama d'accueil
setInterval(() => {
  const all = [...document.querySelectorAll('.slides img')];
  if (all.length < 2) return all[0]?.classList.add('on');
  const i = all.findIndex(x => x.classList.contains('on'));
  all[i]?.classList.remove('on'); all[(i + 1) % all.length].classList.add('on');
}, 5000);
addEventListener('popstate', () => render());
addEventListener('scroll', () => $('header').classList.toggle('small', scrollY > 30), { passive: true });
document.addEventListener('change', e => {
  if (e.target.type !== 'file') return;
  const box = e.target.closest('form').querySelector('.preview');
  if (box) box.innerHTML = [...e.target.files].slice(0, 6).map(f => `<img src="${URL.createObjectURL(f)}" alt="">`).join('');
});
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if ($('.sheet')) installSheet(true); });
setTimeout(() => S && installSheet(), 2500);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
load().then(() => {
  render();
  // Temps réel : actualise sans effacer un formulaire en cours de saisie
  let t;
  new EventSource('/api/events').onmessage = () => { clearTimeout(t); t = setTimeout(async () => {
    const before = S.newOrders;
    await load();
    if (S.me?.is_admin && S.newOrders > before) {
      toast('🔔 Nouvelle commande !');
      try { const a = new AudioContext(), o = a.createOscillator(); o.frequency.value = 880; o.connect(a.destination); o.start(); o.stop(a.currentTime + 0.3); } catch {}
      try { if (Notification.permission === 'granted') navigator.serviceWorker.ready.then(r => r.showNotification('Nouvelle commande', { body: 'Ouvrez votre espace boutique.', icon: '/icon-192.png' })); } catch {}
      if (location.pathname === '/admin') render(true);
    }
    const typing = [...document.querySelectorAll('main textarea, main input:not([type=hidden])')].some(i => i === document.activeElement || (i.type !== 'checkbox' && i.value !== i.defaultValue));
    if (!typing && !location.pathname.startsWith('/admin')) { const y = scrollY; render(true); scrollTo(0, y); }
  }, 400); };
}).catch(() => { $('main').innerHTML = '<p class="empty">Connexion impossible. Vérifiez votre réseau puis actualisez.</p>'; });
