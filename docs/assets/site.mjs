export const serverMode = document.querySelector('meta[name="boutique-runtime"]').content === 'server';
const page = document.body.dataset.page;
const directory = new URL('./', location.href);
const catalogueFile = new URL('./catalogue.json', import.meta.url);

export const cataloguePromise = fetch(serverMode ? '/api/catalogue' : catalogueFile).then(response => {
  if (!response.ok) throw Error('Catalogue indisponible.');
  return response.json();
});

export function productLink(id) {
  const url = new URL('collection.html', directory);
  url.searchParams.set('produit', id);
  return url;
}

export function paintVisual(node, product) {
  if (product.image) {
    node.dataset.custom = '';
    node.style.setProperty('--item-image', `url(${JSON.stringify(product.image)})`);
  } else {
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
  if (brand.hero.image) document.documentElement.style.setProperty('--hero-image', `url(${JSON.stringify(brand.hero.image)})`);

  const format = new Intl.NumberFormat(brand.locale, { style: 'currency', currency: brand.currency });
  const grid = document.getElementById('featured-products');
  for (const product of brand.products.slice(0, 3)) {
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

if (page === 'home') {
  const product = new URLSearchParams(location.search).get('produit');
  if (product) location.replace(productLink(product));
}

cataloguePromise.then(brand => {
  renderWordmarks(brand);
  renderStudio(brand);
  if (page === 'home') renderHome(brand);
  const available = new Map(brand.products.map(product => [product.id, product.name]));
  for (const list of document.querySelectorAll('[data-look-products]')) {
    for (const link of list.querySelectorAll('a')) {
      const name = available.get(new URL(link.href).searchParams.get('produit'));
      if (name) link.textContent = name;
      else link.closest('li').remove();
    }
    list.hidden = list.children.length === 0;
  }
}).catch(() => {
  const grid = document.getElementById('featured-products');
  if (grid) grid.hidden = true;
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
