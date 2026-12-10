const training = {
  price: ['combien coute quel prix', 'tarif montant dirham', 'prix de cette piece', 'combien dh mad'],
  size: ['quelle taille choisir mesure', 'guide tailles centimetres', 'coupe ample ou ajustee', 'taille disponible tour tete', 'pointure dimensions'],
  shipping: ['comment livrer commande adresse', 'quand livraison delai', 'frais de livraison transport', 'expedition colis ville pays'],
  email: ['recevoir confirmation email', 'envoyer message mail gmail', 'commande recue par courriel', 'envoi simule formulaire'],
  cart: ['ajouter panier piece quantite', 'comment passer commander achat', 'modifier retirer un article panier', 'ou est mon panier valider'],
  returns: ['remboursement echange retour', 'renvoyer article retour', 'changer taille apres commande'],
  payment: ['moyen de paiement carte bancaire', 'comment payer carte especes', 'payer en ligne reglement'],
  film: ['voir video film lookbook', 'ou sont les clips', 'lancer lecteur montage', 'collection en video'],
  stock: ['stock disponible rupture', 'article en rupture existe', 'encore disponible acheter'],
  recommendations: ['je cherche une tenue', 'recommande propose suggere', 'budget moins de prix abordable', 'je veux voir une piece', 'quel modele pas cher'],
  greeting: ['bonjour salut hello', 'bonsoir salam slm', 'aide moi stp'],
};

const ignored = new Set('a ai au aux avec ca ce ces cet cette comment d dans de des du elle en est et fait il je l la le les ma me mon nous on ou par pour que quel quelle quelles quels qui quoi s se son sont ta te tes toi tu un une va vous y'.split(' '));
const usefulPrice = /\b(?:moins de|maximum|max|budget|jusqu\s+a|pas plus de|sous)\s*(?:de\s+)?(\d{1,5})(?:[.,](\d{1,2}))?\b/;
const categoryTerm = /\b(accessoires?|vetements?)\b/;
const groups = [
  [/\b(?:tee|t shirt|tshirt)\b/, /\btee\b/],
  [/\b(?:pull|sweat|hoodie)\b/, /\b(?:sweat|hoodie)\b/],
  [/\b(?:pantalon|pantalons|cargo|jean|jogger)\b/, /\b(?:pantalon|cargo|jean|jogger)\b/],
  [/\b(?:short|shorts|bermuda)\b/, /\b(?:short|bermuda)\b/],
  [/\b(?:casquette|casquettes|bonnet|bonnets|bob)\b/, /\b(?:casquette|bonnet|bob)\b/],
  [/\b(?:sac|sacs|tote|banane|pochette)\b/, /\b(?:sac|tote|banane|pochette)\b/],
  [/\b(?:chaussette|chaussettes)\b/, /\bchaussettes\b/],
];

const normalize = value => value.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^a-z0-9.,]+/g, ' ').trim();
const features = value => normalize(value).split(/[^a-z0-9]+/).filter(word => word.length > 1 && !ignored.has(word)).map(word => word.length > 4 ? word.replace(/s$/, '') : word);

function train(samples) {
  const vocabulary = new Set();
  const labels = Object.entries(samples).map(([intent, examples]) => {
    const counts = new Map();
    const words = examples.flatMap(features);
    for (const word of words) {
      vocabulary.add(word);
      counts.set(word, (counts.get(word) ?? 0) + 1);
    }
    return { intent, counts, total: words.length };
  });
  return { vocabulary, labels };
}

const model = train(training);

function classify(question) {
  const words = [...new Set(features(question).filter(word => model.vocabulary.has(word)))];
  if (!words.length) return '';
  const ranked = model.labels.map(({ intent, counts, total }) => ({
    intent,
    score: words.reduce((score, word) => score + Math.log((1 + (counts.get(word) ?? 0)) / (total + model.vocabulary.size)), 0),
  })).sort((a, b) => b.score - a.score);
  return ranked[0].score - ranked[1].score >= .28 ? ranked[0].intent : '';
}

function catalogueProduct(question, products) {
  const safe = ` ${normalize(question)} `;
  return products.find(product => safe.includes(` ${normalize(product.name)} `));
}

function productSuggestions(question, products) {
  const query = normalize(question);
  const cap = query.match(usefulPrice);
  const budget = cap ? Number(`${cap[1]}.${cap[2] ?? 0}`) * 100 : Infinity;
  const family = groups.find(([term]) => term.test(query));
  const category = query.match(categoryTerm)?.[0].replace(/s$/, '');
  const colour = query.match(/\b(?:noir|olive|ecru|ivoire|blanc|marine|gris|brun|bordeaux|rouille|vert|beige)\b/)?.[0];
  return products.filter(product => product.price <= budget &&
    (!category || normalize(product.category).startsWith(category)) &&
    (!family || family[1].test(normalize(product.name))) &&
    (!colour || normalize(product.colour).includes(colour)))
    .sort((a, b) => a.price - b.price)
    .slice(0, 3);
}

export function answerQuestion(question, catalogue, previousId = '') {
  const query = normalize(question);
  const products = catalogue?.products ?? [];
  const intent = classify(question);
  const explicit = catalogueProduct(question, products);
  const reference = /\b(?:et|cette piece|ce modele|celle ci|celui ci|sa taille|son prix)\b/.test(query);
  const product = explicit ?? (reference ? products.find(item => item.id === previousId) : null);
  const money = catalogue ? new Intl.NumberFormat(catalogue.locale, { style: 'currency', currency: catalogue.currency }) : null;
  const link = (label, path) => ({ label, path });
  const publish = (text, links = [], productId = '') => ({ text, links, productId });
  const productLink = item => ({ label: item.name, productId: item.id });

  if (product && ['price', 'size', 'stock', ''].includes(intent)) {
    const sizes = product.sizes.join(', ');
    if (intent === 'size') return publish(`${product.name} propose les tailles suivantes dans le catalogue : ${sizes}.`, [productLink(product), link('Guide des tailles', 'guide-des-tailles.html')], product.id);
    if (intent === 'stock') return publish(`${product.name} figure au catalogue. Tu peux ouvrir sa fiche pour voir les tailles proposées.`, [productLink(product)], product.id);
    return publish(`${product.name} est affiché à ${money.format(product.price / 100)}. Tailles proposées : ${sizes}.`, [productLink(product)], product.id);
  }

  if (intent === 'recommendations' || usefulPrice.test(query) || (!intent && (categoryTerm.test(query) || groups.some(([term]) => term.test(query))))) {
    const matches = productSuggestions(question, products);
    if (!matches.length) return publish('Je ne trouve pas de pièce correspondant à ces critères dans le catalogue. Essaie une autre couleur ou un autre budget.', [link('Ouvrir le catalogue', 'collection.html')]);
    return publish(`Voici les pièces qui correspondent : ${matches.map(item => `${item.name} (${money.format(item.price / 100)})`).join(', ')}.`, matches.map(productLink), matches[0].id);
  }

  switch (intent) {
    case 'price': return publish('Indique le nom de la pièce pour connaître son prix, ou un budget en DH pour voir quelques options.', [link('Voir les prix', 'collection.html')]);
    case 'size': return publish('Compare les mesures d’un vêtement qui te va et vérifie les tailles indiquées sur la fiche. Donne-moi le nom de la pièce si tu veux connaître les tailles proposées.', [link('Guide des tailles', 'guide-des-tailles.html')]);
    case 'shipping': return publish('Les frais et les délais de livraison sont à renseigner pour la boutique réelle. Le panier affiche le sous-total des articles.', [link('Livraison et panier', 'questions-frequentes.html')]);
    case 'email': return publish(catalogue?.example !== false
      ? 'Le bouton « Simuler l’envoi » permet d’essayer le formulaire de la boutique avec des coordonnées fictives.'
      : 'Le formulaire indique l’état de la demande après sa validation. Tu peux le retrouver depuis le panier.', [link('Ouvrir le panier', 'collection.html?panier=1')]);
    case 'cart': return publish('Ouvre une fiche, choisis une taille et ajoute la pièce au panier. Tu peux modifier la quantité avant de passer au formulaire de livraison.', [link('Ouvrir le panier', 'collection.html?panier=1')]);
    case 'returns': return publish('Les conditions de retour et d’échange sont à renseigner pour la boutique réelle.', [link('Questions fréquentes', 'questions-frequentes.html')]);
    case 'payment': return publish('Le formulaire sert à préparer une demande de commande. Le panier affiche le prix des pièces, sans débit de paiement.', [link('Voir le panier', 'collection.html?panier=1')]);
    case 'film': return publish('Le lookbook regroupe six films. Chaque film propose un lien vers les pièces qui apparaissent dans les images.', [link('Ouvrir le lookbook', 'lookbook.html')]);
    case 'stock': return publish('Donne-moi le nom de la pièce pour vérifier si elle figure au catalogue.', [link('Ouvrir le catalogue', 'collection.html')]);
    case 'greeting': return publish('Bonjour ! Pose une question sur une pièce, une taille, un budget ou le panier.');
    default: return publish('Je peux t’aider avec le catalogue, les tailles, le panier et la livraison. Essaie par exemple « des accessoires à moins de 150 DH ».', [link('Voir les questions fréquentes', 'questions-frequentes.html')]);
  }
}
