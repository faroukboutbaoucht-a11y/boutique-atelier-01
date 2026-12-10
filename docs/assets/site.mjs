import { piecePages } from './pages-data.mjs?v=9';

export const serverMode = document.querySelector('meta[name="boutique-runtime"]').content === 'server';
const page = document.body.dataset.page;
const directory = new URL('./', location.href);
const catalogueFile = new URL('./catalogue.json', import.meta.url);

export const cataloguePromise = fetch(serverMode ? '/api/catalogue' : catalogueFile).then(response => {
  if (!response.ok) throw Error('Catalogue indisponible.');
  return response.json();
});

export function productLink(id) {
  if (Object.hasOwn(piecePages, id)) return new URL(`piece-${id}.html`, directory);
  const url = new URL('produit.html', directory);
  url.searchParams.set('produit', id);
  return url;
}

export function paintVisual(node, product, eager = false) {
  if (product.image) {
    node.dataset.custom = '';
    const image = document.createElement('img');
    image.src = product.image;
    image.alt = '';
    image.loading = eager ? 'eager' : 'lazy';
    image.decoding = 'async';
    node.replaceChildren(image);
  } else {
    delete node.dataset.custom;
    node.replaceChildren();
    node.dataset.quadrant = product.quadrant;
  }
  node.setAttribute('aria-label', product.imageAlt || product.name);
}

function renderWordmarks(brand) {
  document.title = `${brand.name} — ${document.body.dataset.pageTitle}`;
  for (const label of document.querySelectorAll('[data-wordmark]')) {
    const word = document.createElement('span');
    word.className = 'wordmark-label';
    word.textContent = brand.wordmark[0];
    const suffix = document.createElement('span');
    suffix.textContent = brand.wordmark[1] ?? '';
    label.replaceChildren(word, suffix);
    label.setAttribute('aria-label', `${brand.name}, accueil`);
  }
}

function renderStudio(brand) {
  const title = document.getElementById('studio-title');
  const copy = document.getElementById('studio-copy');
  if (!title || !copy) return;
  title.textContent = brand.studio.title;
  copy.textContent = brand.studio.text;
}

function renderHome(brand) {
  const title = document.getElementById('hero-title');
  const [first, second] = brand.hero.title;
  title.replaceChildren(document.createTextNode(first));
  if (second) title.append(document.createElement('br'), document.createTextNode(second));
  document.getElementById('hero-label').textContent = brand.hero.label;
  document.getElementById('hero-summary').textContent = brand.hero.summary;
  document.getElementById('hero-credit').textContent = brand.hero.credit;
  if (brand.hero.image) {
    const image = document.getElementById('home-hero-image');
    image.src = brand.hero.image;
    image.alt = '';
  }
  for (const count of document.querySelectorAll('[data-category-count]')) {
    const quantity = brand.products.filter(product => product.category === count.dataset.categoryCount).length;
    count.textContent = `${quantity} ${quantity === 1 ? 'pièce' : 'pièces'}`;
  }
  const selected = ['tee-maree', 'hoodie-piste', 'cargo-nuit', 'sac-escale'];
  const available = new Map(brand.products.map(product => [product.id, product]));
  const highlights = brand.example ? selected.map(id => available.get(id)).filter(Boolean) : [];
  const remaining = brand.products.filter(product => !highlights.includes(product));
  renderFeatured(brand, [...highlights, ...remaining].slice(0, 4));
}

function renderFeatured(brand, products) {
  const format = new Intl.NumberFormat(brand.locale, { style: 'currency', currency: brand.currency });
  const grid = document.getElementById('featured-products');
  grid.replaceChildren();
  for (const product of products) {
    const link = document.createElement('a');
    link.className = 'featured-product';
    link.href = productLink(product.id);
    const visual = document.createElement('span');
    visual.className = 'product-visual';
    visual.setAttribute('role', 'img');
    paintVisual(visual, product);
    const details = document.createElement('span');
    details.className = 'featured-product-details';
    const name = document.createElement('strong');
    name.textContent = product.name;
    const price = document.createElement('span');
    price.textContent = format.format(product.price / 100);
    details.append(name, price);
    link.append(visual, details);
    grid.append(link);
  }
}

function renderCategory(brand, category) {
  const selected = brand.products.filter(product => product.category === category);
  renderFeatured(brand, selected);
  document.getElementById('category-empty').hidden = selected.length > 0;
}

function renderPiece(brand, product) {
  const loading = document.getElementById('product-page-loading');
  if (loading) loading.hidden = true;
  if (!product) {
    document.getElementById('product-page-detail').hidden = true;
    const related = document.querySelector('[data-product-related]');
    if (related) related.hidden = true;
    document.getElementById('product-unavailable').hidden = false;
    return;
  }
  document.title = `${brand.name} — ${product.name}`;
  paintVisual(document.getElementById('page-product-image'), product, true);
  const format = new Intl.NumberFormat(brand.locale, { style: 'currency', currency: brand.currency });
  for (const [field, value] of Object.entries({
    title: product.name, category: product.category, price: format.format(product.price / 100),
    description: product.description, colour: product.colour, sizes: product.sizes.join(' · '),
  })) document.getElementById(`page-product-${field}`).textContent = value;
  const order = document.getElementById('page-product-order');
  if (order) {
    const url = new URL('collection.html', directory);
    url.searchParams.set('produit', product.id);
    order.href = url;
  }
  document.getElementById('product-page-detail').hidden = false;
}

if (page === 'home') {
  const product = new URLSearchParams(location.search).get('produit');
  if (product) location.replace(productLink(product));
}

cataloguePromise.then(brand => {
  renderWordmarks(brand);
  renderStudio(brand);
  if (page === 'home') renderHome(brand);
  const available = new Map(brand.products.map(product => [product.id, product]));
  if (document.body.dataset.category) renderCategory(brand, document.body.dataset.category);
  if (document.body.dataset.productId) renderPiece(brand, available.get(document.body.dataset.productId));
  if (document.body.hasAttribute('data-dynamic-product')) renderPiece(brand, available.get(new URLSearchParams(location.search).get('produit')));
  for (const list of document.querySelectorAll('[data-live-pieces]')) {
    for (const link of list.querySelectorAll('[data-piece-link]')) {
      const product = available.get(link.dataset.pieceLink);
      if (product) link.textContent = product.name;
      else link.closest('li').remove();
    }
    list.hidden = list.children.length === 0;
    const group = list.closest('[data-piece-group]');
    if (group) group.hidden = list.hidden;
  }
}).catch(() => {
  const grid = document.getElementById('featured-products');
  if (grid && page === 'home') grid.hidden = true;
  const loading = document.getElementById('product-page-loading');
  if (loading) loading.textContent = 'Le catalogue n’a pas pu être chargé. Réessaie dans un instant.';
});

const assistantTarget = document.querySelector('[data-assistant]');
import('./assistant.mjs?v=9').then(({ setupAssistant }) => setupAssistant(assistantTarget, cataloguePromise, productLink)).catch(() => {
  if (!assistantTarget) return;
  const fallback = document.createElement('a');
  fallback.href = './questions-frequentes.html';
  fallback.textContent = 'Consulter les questions fréquentes';
  assistantTarget.append(fallback);
});

if ('IntersectionObserver' in window && matchMedia('(prefers-reduced-motion: no-preference)').matches) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('is-visible');
      observer.unobserve(entry.target);
    }
  }, { threshold: 0.15 });
  for (const block of document.querySelectorAll('[data-reveal]')) observer.observe(block);
}
