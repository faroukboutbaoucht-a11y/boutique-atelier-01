import { readFile, writeFile } from 'node:fs/promises';
import { additionalPages, categories, films, piecePages } from './docs/assets/pages-data.mjs';

const directory = new URL('./docs/', import.meta.url);
const catalogue = JSON.parse(await readFile(new URL('assets/catalogue.json', directory), 'utf8'));
const products = new Map(catalogue.products.map(product => [product.id, product]));
const format = new Intl.NumberFormat(catalogue.locale, { currency: catalogue.currency, style: 'currency' });
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const productHref = id => Object.hasOwn(piecePages, id) ? `./piece-${id}.html` : `./produit.html?produit=${encodeURIComponent(id)}`;
const wordmark = '<a href="./" class="wordmark" data-wordmark aria-label="ATELIER 01, accueil">ATELIER<span>01</span></a>';

function navigation(active) {
  return '<a href="./">Accueil</a>' + [['collection', 'Collection'], ['lookbook', 'Lookbook'], ['studio', 'Le studio'], ['aide', 'Aide']]
    .map(([id, text]) => `<a href="./${id}.html"${id === active ? ' aria-current="page"' : ''}>${text}</a>`).join('');
}

function shell({ title, description, active, content, data = '' }) {
  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${escape(description)}">
  <meta name="boutique-runtime" content="preview">
  <meta name="theme-color" content="#f5f1e7">
  <link rel="icon" href="./assets/favicon-atelier.png" type="image/png" sizes="64x64">
  <link rel="apple-touch-icon" href="./assets/apple-icon-atelier.png" sizes="180x180">
  <title>ATELIER 01 — ${escape(title)}</title>
  <link rel="stylesheet" href="./assets/shop.css?v=7">
  <link rel="stylesheet" href="./assets/editorial.css?v=10">
  <script type="module" src="./assets/site.mjs?v=10"></script>
</head>
<body data-page="edition" data-page-title="${escape(title)}"${data}>
  <a class="skip" href="#contenu">Aller au contenu</a>
  <header class="site-header">
    <div class="frame topbar">
      ${wordmark}
      <nav aria-label="Navigation principale">${navigation(active)}</nav>
      <div class="nav-actions"><a href="./collection.html?panier=1" class="cart-toggle cart-link">Panier</a></div>
    </div>
  </header>
  <main id="contenu" tabindex="-1">
${content}
  </main>
  <footer><div class="frame footer-inner editorial-footer">
    ${wordmark}
    <nav aria-label="Navigation de pied de page">${navigation()}</nav>
    <a href="./vendeur.html" class="footer-action">Espace vendeur</a>
  </div></footer>
</body>
</html>
`;
}

function crumbs(...links) {
  return `<nav class="breadcrumbs" aria-label="Fil d’Ariane"><a href="./">Accueil</a>${links.map(([label, href]) => `<a href="./${href}.html">${escape(label)}</a>`).join('')}</nav>`;
}

function pageHeading(title, intro, trail) {
  return `    <header class="frame interior-heading">
      ${trail}
      <h1>${escape(title)}</h1>
      <p>${escape(intro)}</p>
    </header>`;
}

function pieceList(ids) {
  return `<ul class="inline-link-list" data-live-pieces>${ids.map(id => `<li><a href="${productHref(id)}" data-piece-link="${escape(id)}">${escape(products.get(id).name)}</a></li>`).join('')}</ul>`;
}

const pages = new Map();
for (const category of categories) {
  const selected = catalogue.products.filter(product => product.category === category.title);
  const other = categories.find(item => item !== category);
  pages.set(category.id, shell({
    title: category.title, description: category.intro, active: 'collection', data: ` data-category="${escape(category.title)}"`,
    content: `    <section class="category-hero">
      ${pageHeading(category.title, category.intro, crumbs(['Collection', 'collection']))}
      <div class="category-photo"><img src="./assets/${category.photo}.jpg" alt="" fetchpriority="high"></div>
    </section>
    <section class="frame editorial-section" aria-labelledby="category-pieces">
      <div class="section-heading"><h2 id="category-pieces">Les pièces</h2></div>
      <div class="featured-grid category-grid" id="featured-products">
${selected.map(product => {
  const visual = product.image
    ? `<img class="catalogue-photo" src="${escape(product.image)}" alt="${escape(product.imageAlt)}" loading="lazy" decoding="async">`
    : `<span class="product-visual" role="img" aria-label="${escape(product.imageAlt)}" data-quadrant="${escape(product.quadrant)}"></span>`;
  return `        <a class="featured-product" href="${productHref(product.id)}">${visual}<span class="featured-product-details"><strong>${escape(product.name)}</strong><span>${escape(format.format(product.price / 100))}</span></span></a>`;
}).join('\n')}
      </div>
      <p id="category-empty" hidden>Aucune pièce dans cette catégorie pour le moment.</p>
    </section>
    <aside class="frame related-strip"><div><h2>Explorer la collection</h2></div><a class="button outline" href="./${other.id}.html">${other.title}</a></aside>`,
  }));
}

for (const [id, spec] of Object.entries(piecePages)) {
  const product = products.get(id);
  if (!product) throw Error(`Pièce introuvable dans le catalogue de démonstration : ${id}`);
  const category = categories.find(item => item.id === spec.category);
  const film = films.find(item => item.id === spec.film);
  const other = catalogue.products.filter(item => item.category === product.category && item.id !== id).slice(0, 3).map(item => item.id);
  pages.set(`piece-${id}`, shell({
    title: product.name, description: product.description, active: 'collection', data: ` data-product-id="${id}"`,
    content: `    <section class="frame detail-page">
      ${crumbs(['Collection', 'collection'], [category.title, category.id])}
      <div class="product-page-grid" id="product-page-detail">
        <div class="product-visual" id="page-product-image" role="img" aria-label="${escape(product.imageAlt)}" data-quadrant="${product.quadrant}"></div>
        <div class="product-page-copy">
          <p class="kicker" id="page-product-category">${category.title}</p>
          <h1 id="page-product-title">${escape(product.name)}</h1>
          <p class="product-page-price" id="page-product-price">${escape(format.format(product.price / 100))}</p>
          <p id="page-product-description">${escape(product.description)}</p>
          <dl class="piece-facts"><div><dt>Couleur</dt><dd id="page-product-colour">${escape(product.colour)}</dd></div><div><dt>Tailles proposées</dt><dd id="page-product-sizes">${escape(product.sizes.join(' · '))}</dd></div></dl>
          <div class="interior-actions"><a class="button primary" href="./collection.html?produit=${id}">Choisir une taille</a><a class="button outline" href="./guide-des-tailles.html">Guide des tailles</a></div>
        </div>
      </div>
      <p id="product-unavailable" hidden>Cette pièce est actuellement indisponible. <a href="./collection.html">Voir la collection</a></p>
    </section>
    <section class="frame detail-notes" data-product-related>
      <article><h2>Repère de taille</h2><p>${escape(spec.fit)}</p></article>
      <article><h2>Dans le lookbook</h2><p><a href="./film-${film.id}.html">${escape(film.title)}</a></p></article>
      <article data-piece-group><h2>À associer</h2>${pieceList(other)}</article>
    </section>`,
  }));
}

for (const [index, film] of films.entries()) {
  const following = films[(index + 1) % films.length];
  pages.set(`film-${film.id}`, shell({
    title: film.title, description: film.description, active: 'lookbook',
    content: `    <section class="lookbook-hero individual-film">
      ${pageHeading(film.title, film.description, crumbs(['Lookbook', 'lookbook']))}
      <div class="frame">
        <div class="lookbook-player">
          <video controls playsinline preload="none" width="720" height="404" poster="./assets/film-${film.id}.jpg" aria-label="${escape(film.title)}">
            <source src="./assets/film-${film.id}.mp4" type="video/mp4">
          </video>
          <div class="player-caption"><p>${film.theme} · Film muet</p><a class="player-file" href="./assets/film-${film.id}.mp4">Ouvrir le fichier MP4</a></div>
        </div>
      </div>
    </section>
    <section class="frame detail-notes">
      <article data-piece-group><h2>Les pièces du film</h2>${pieceList(film.pieces)}</article>
      <article><h2>Film suivant</h2><p><a href="./film-${following.id}.html">${escape(following.title)}</a></p></article>
      <article><h2>Tous les films</h2><p><a href="./lookbook.html">Retour au lookbook</a></p></article>
    </section>`,
  }));
}

pages.set('aide', shell({
  title: 'Aide à l’achat', description: 'Mesurer une tenue, préparer le panier et comprendre le formulaire de livraison.', active: 'aide',
  content: `${pageHeading('Aide à l’achat', 'Prépare ta taille, compose ton panier et retrouve les étapes du formulaire de livraison.', crumbs())}
    <div class="frame help-hub">
      <article><h2>Guide des tailles</h2><p>Mesure un vêtement à plat ou prends ton tour de tête pour comparer les modèles.</p><a class="button outline" href="./guide-des-tailles.html">Consulter le guide</a></article>
      <article><h2>Questions fréquentes</h2><p>Retrouve les réponses sur le panier, l’envoi et la disponibilité des pièces.</p><a class="button outline" href="./questions-frequentes.html">Lire les réponses</a></article>
      <article><h2>Assistant boutique</h2><p>Pose une question sur une pièce, un prix, une taille ou la livraison.</p><a class="button primary" href="./assistant.html">Ouvrir l’assistant</a></article>
    </div>`,
}));

pages.set('guide-des-tailles', shell({
  title: 'Guide des tailles', description: 'Mesure un tee-shirt, un sweat ou une casquette pour comparer les tailles et les coupes.', active: 'aide',
  content: `${pageHeading('Guide des tailles', 'Pour comparer deux tailles, mesure un vêtement qui te va et relève ses dimensions en centimètres.', crumbs(['Aide', 'aide']))}
    <div class="frame help-guide">
      <section><h2>Mesurer un sweat ou un tee-shirt</h2>
        <ol><li>Pose le vêtement à plat, sans étirer le tissu.</li><li>Mesure la largeur d’une aisselle à l’autre.</li><li>Mesure la longueur entre le haut de l’épaule et l’ourlet.</li><li>Mesure la manche depuis la couture de l’épaule jusqu’au bord.</li></ol>
        <a class="button outline" href="./vetements.html">Explorer les vêtements</a>
      </section>
      <section><h2>Vérifier la taille des accessoires</h2><p>Pour une casquette, mesure ton tour de tête au-dessus des sourcils avec un mètre souple. Pour un sac, compare la largeur de l’ouverture avec l’objet que tu veux y glisser.</p><a class="button outline" href="./accessoires.html">Explorer les accessoires</a></section>
      <aside><h2>Dimensions de la collection</h2><p>Le catalogue de démonstration affiche des tailles et des coupes. Les mesures spécifiques de chaque article seront à renseigner pour le catalogue réel.</p></aside>
    </div>`,
}));

const questions = [
  ['Comment ajouter une pièce au panier ?', 'Ouvre sa fiche, sélectionne une taille et utilise « Ajouter au panier ». Les boutons + et − du panier permettent de modifier la quantité.'],
  ['Quelles informations demande le formulaire ?', 'Le formulaire demande un nom, un e-mail, un téléphone, une adresse et une ville. Tu peux aussi indiquer un code postal ou des instructions de livraison. Utilise des coordonnées fictives pour essayer la démo.'],
  ['Est-ce que ma demande part par e-mail ?', 'Sur cette vitrine publique, le bouton « Simuler l’envoi » valide le formulaire à titre de démonstration.'],
  ['Quels sont les délais et frais de livraison ?', 'Les frais et les délais seront à renseigner pour la boutique réelle. Le panier calcule le sous-total des pièces.'],
  ['Comment retrouver un film ou une fiche ?', 'Ouvre la page du film ou de la pièce, puis copie son adresse dans la barre du navigateur. Tu peux aussi utiliser « Copier le lien de la fiche » dans la fenêtre de choix de taille.'],
];
pages.set('questions-frequentes', shell({
  title: 'Questions fréquentes', description: 'Réponses sur les produits, le panier, le formulaire et la livraison.', active: 'aide',
  content: `${pageHeading('Questions fréquentes', 'Le parcours d’achat et le fonctionnement de la démonstration.', crumbs(['Aide', 'aide']))}
    <div class="frame faq-list">
${questions.map(([question, answer]) => `      <details><summary>${escape(question)}</summary><p>${escape(answer)}</p></details>`).join('\n')}
    </div>`,
}));

pages.set('produit', shell({
  title: 'Fiche produit', description: 'Détail d’une pièce ATELIER 01, tailles proposées et ajout au panier.', active: 'collection', data: ' data-dynamic-product',
  content: `    <section class="frame detail-page">
      ${crumbs(['Collection', 'collection'])}
      <div class="product-page-grid" id="product-page-detail" hidden>
        <div class="product-visual" id="page-product-image" role="img"></div>
        <div class="product-page-copy">
          <p class="kicker" id="page-product-category"></p>
          <h1 id="page-product-title"></h1>
          <p class="product-page-price" id="page-product-price"></p>
          <p id="page-product-description"></p>
          <dl class="piece-facts"><div><dt>Couleur</dt><dd id="page-product-colour"></dd></div><div><dt>Tailles proposées</dt><dd id="page-product-sizes"></dd></div></dl>
          <div class="interior-actions"><a class="button primary" id="page-product-order" href="./collection.html">Choisir une taille</a><a class="button outline" href="./guide-des-tailles.html">Guide des tailles</a></div>
        </div>
      </div>
      <p id="product-page-loading" role="status">Chargement de la fiche…</p>
      <p id="product-unavailable" hidden>Cette pièce est actuellement indisponible. <a href="./collection.html">Voir la collection</a></p>
      <noscript><a href="./collection.html">Retrouver les pièces dans la collection</a></noscript>
    </section>`,
}));

pages.set('assistant', shell({
  title: 'Assistant boutique', description: 'Recherche et réponses sur le catalogue, les tailles, le panier et la livraison.', active: 'aide',
  content: `${pageHeading('Assistant boutique', 'Pose une question sur les pièces, les tailles ou le parcours d’achat. Les réponses s’appuient sur le catalogue et l’aide de la boutique.', crumbs(['Aide', 'aide']))}
    <div class="frame assistant-frame" data-assistant data-assistant-page>
      <p>Tu peux essayer « Quel est le prix du Cargo Nuit ? » ou « Comment choisir ma taille ? »</p>
      <noscript><p>L’assistant utilise JavaScript. <a href="./questions-frequentes.html">Lire les questions fréquentes</a>.</p></noscript>
    </div>`,
}));

await Promise.all(additionalPages.map(id => {
  const html = pages.get(id);
  if (!html) throw Error(`Page non générée : ${id}`);
  return writeFile(new URL(`${id}.html`, directory), html);
}));
