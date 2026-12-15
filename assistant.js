// Assistant de la boutique : répond uniquement à partir des fiches produits et de la FAQ (aucune invention)
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const STOP = new Set('le la les un une des de du d l je tu vous nous est ce que qui quoi pour avec mon ma mes au aux et ou a en sur dans avez votre vos cherche veux voudrais bonjour svp merci produit produits prix combien coute quel quelle comment il elle y'.split(' '));
const words = s => norm(s).split(/[^a-z0-9]+/).filter(w => w.length > 2 && !STOP.has(w)).map(w => w.replace(/[sx]$/, ''));
// tolère une faute de frappe sur les mots d'au moins 4 lettres
function near(a, b) {
  if (a === b || (a.length > 3 && b.startsWith(a))) return true;
  if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, miss = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++miss > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return true;
}
function search(question, S) {
  const q = words(question);
  return S.products.filter(p => p.visible).map(p => {
    const name = words(p.name), cat = words(S.categories.find(c => c.id === p.category_id)?.name), rest = words(p.description + ' ' + (p.info || ''));
    const score = q.reduce((n, w) => n + (name.some(x => near(w, x)) ? 5 : cat.some(x => near(w, x)) ? 3 : rest.some(x => near(w, x)) ? 1 : 0), 0);
    return { p, score };
  }).filter(x => x.score).sort((a, b) => b.score - a.score).map(x => x.p);
}
function answer(question, S, current) {
  const t = norm(question), cost = p => p.promo ?? p.price, fcfa = n => n.toLocaleString('fr-FR') + ' FCFA';
  const all = S.products.filter(p => p.visible);
  if (/(brul|allerg|enceinte|allait|bouton|acne|eczema|irrit|medic|infection|tache)/.test(t))
    return { text: 'Pour une question de santé ou de peau sensible, je préfère ne pas vous conseiller au hasard. Demandez à la boutique sur WhatsApp, et consultez un dermatologue ou un pharmacien en cas de doute.' };
  // FAQ de la boutique : une ligne « question ou mots-clés | réponse »
  const qw = words(question);
  for (const line of String(S.settings.faq || '').split('\n')) {
    const [k, r] = line.split('|');
    if (r && words(k).some(x => qw.some(w => near(w, x)))) return { text: r.trim() };
  }
  if (/livr|expedi/.test(t)) return { text: 'Je n’ai pas encore l’information sur la livraison. Indiquez votre quartier dans la commande : la boutique vous contactera.' };
  if (/pai|payer|flooz|tmoney|mobile money/.test(t)) return { text: 'Aucun paiement ne se fait sur ce site. La boutique vous contacte après votre commande pour convenir du règlement.' };
  if (/command|acheter|reserv/.test(t)) return { text: 'Ouvrez un produit, touchez « Commander », puis laissez votre nom et votre numéro. La boutique vous recontacte.' };
  if (/adresse|ou etes|situe|contact|numero|telephone/.test(t)) return { text: `Nous sommes à ${S.settings.address}. Contact : ${S.settings.whatsapp}.` };
  const max = t.match(/(?:moins de|budget|maximum|max|jusqu.?a)\D{0,12}(\d[\d ]{2,})/);
  if (max) {
    const n = +max[1].replace(/ /g, ''), list = all.filter(p => cost(p) <= n).sort((a, b) => cost(b) - cost(a)).slice(0, 4);
    return list.length ? { text: `Voici des produits à ${fcfa(n)} maximum :`, products: list } : { text: `Je n’ai rien à moins de ${fcfa(n)} pour le moment.` };
  }
  if (/promo|reduction|solde|offre/.test(t)) {
    const list = all.filter(p => p.promo != null);
    return list.length ? { text: 'Les produits en promotion :', products: list.slice(0, 4) } : { text: 'Aucune promotion en cours pour le moment.' };
  }
  let found = search(question, S);
  // « il / ce produit » désigne la fiche ouverte
  if (current && (!found.length || /\b(ce|cet|il|elle|celui)\b/.test(t))) found = [current];
  if (found.length) {
    const p = found[0];
    if (/utilis|appliqu|ingredient|composition|contient|type de peau|peau (seche|grasse|mixte|sensible)|quand|mode d/.test(t))
      return { text: p.info ? `${p.name} : ${p.info}` : `Je n’ai pas encore ce détail pour « ${p.name} ». Posez la question à la boutique sur WhatsApp.`, products: [p] };
    if (/prix|combien|coute/.test(t)) return { text: `${p.name} : ${fcfa(cost(p))}${p.promo != null ? ` au lieu de ${fcfa(p.price)}` : ''}.`, products: [p] };
    if (/dispo|stock|reste/.test(t)) return { text: `${p.name} est ${p.available ? 'disponible' : 'en rupture de stock'}.`, products: [p] };
    return { text: found.length > 1 ? 'Voici ce qui correspond à votre demande :' : `${p.name} : ${p.description}`, products: found.slice(0, 4) };
  }
  if (/^\s*(bonjour|bonsoir|salut|coucou|hello)/.test(t)) return { text: 'Bonjour ! Dites-moi ce que vous cherchez : un produit, un prix, un budget…' };
  return { text: 'Je n’ai pas trouvé la réponse dans nos fiches. Essayez un nom de produit ou un budget, ou écrivez à la boutique sur WhatsApp.' };
}
if (typeof module !== 'undefined') module.exports = { answer, search };
