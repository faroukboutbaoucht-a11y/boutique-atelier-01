const $ = id => document.getElementById(id);
const previewCatalogue = document.getElementById('embedded-catalogue');
const serverMode = document.querySelector('meta[name="boutique-runtime"]').content === 'server';
const currencyFallback = { locale: 'fr-MA', currency: 'MAD' };
const cartKey = `atelier-cart:${location.pathname}`;
const drawers = ['detail', 'cart', 'owner'].map($);
let catalogue;
let stock = new Map();
let category = '';
let cart = [];
let capabilities = { orders: false, mail: false };
let challenge = null;
let seller = false;
let checkoutId = null;
let cartStage = 'cart';
let money = new Intl.NumberFormat(currencyFallback.locale, { style: 'currency', currency: currencyFallback.currency });

function create(tag, text = '', className = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

const price = value => money.format(value / 100);
const fold = text => text.toLocaleLowerCase('fr').normalize('NFD').replace(/\p{Diacritic}/gu, '');

function popup(id) {
  for (const drawer of drawers) if (drawer.open && drawer.id !== id) drawer.close();
  if (!$(id).open) $(id).showModal();
}

function paintVisual(node, product) {
  if (product.image) {
    node.dataset.custom = '';
    node.style.setProperty('--item-image', `url(${JSON.stringify(product.image)})`);
  } else node.dataset.quadrant = product.quadrant;
  node.setAttribute('aria-label', product.imageAlt || product.name);
  return node;
}

function getCatalogue() {
  if (previewCatalogue) return JSON.parse(previewCatalogue.textContent);
  return fetch(new URL('./catalogue.json', import.meta.url)).then(response => {
    if (!response.ok) throw new Error('Catalogue indisponible.');
    return response.json();
  });
}

function loadCart() {
  try {
    const data = JSON.parse(localStorage.getItem(cartKey) ?? '[]');
    const seen = new Set();
    cart = Array.isArray(data) ? data.filter(line => {
      const product = stock.get(line?.id);
      const key = line && `${line.id}:${line.size}`;
      if (!product?.sizes.includes(line.size) || !Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 10 || seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 25) : [];
  } catch { cart = []; }
}

function saveCart() {
  checkoutId = null;
  try { localStorage.setItem(cartKey, JSON.stringify(cart)); }
  catch { /* Le panier en mémoire reste utilisable. */ }
  renderCart();
}

function addToCart(product, size) {
  const line = cart.find(item => item.id === product.id && item.size === size);
  if (line?.quantity >= 10 || (!line && cart.length >= 25)) return false;
  if (line) line.quantity++;
  else cart.push({ id: product.id, size, quantity: 1 });
  saveCart();
  return true;
}

function quantityControl(line, product) {
  const block = create('div', '', 'quantity');
  for (const [character, offset, label] of [['−', -1, 'Retirer'], ['+', 1, 'Ajouter']]) {
    const button = create('button', character);
    button.type = 'button';
    button.setAttribute('aria-label', `${label} un article, ${product.name}, ${line.size}`);
    button.disabled = offset > 0 && line.quantity >= 10;
    button.addEventListener('click', () => {
      if (offset > 0 && line.quantity >= 10) return;
      line.quantity += offset;
      if (!line.quantity) cart = cart.filter(item => item !== line);
      saveCart();
      const replacement = Array.from($('cart-lines').querySelectorAll('button')).find(item => item.getAttribute('aria-label') === button.getAttribute('aria-label'));
      (replacement && !replacement.disabled ? replacement : $('cart').querySelector('.close')).focus();
      $('cart-status').textContent = `${product.name} · Quantité ${line.quantity}`;
    });
    if (offset > 0) block.append(create('span', String(line.quantity)));
    block.append(button);
  }
  return block;
}

function renderCart() {
  const container = $('cart-lines');
  container.replaceChildren();
  let count = 0;
  let total = 0;
  for (const line of cart) {
    const product = stock.get(line.id);
    if (!product) continue;
    count += line.quantity;
    total += product.price * line.quantity;
    const item = create('div', '', 'cart-line');
    const visual = paintVisual(create('span', '', 'product-visual'), product);
    visual.setAttribute('aria-hidden', 'true');
    const label = create('div');
    label.append(create('strong', product.name, 'cart-name'), create('p', line.size === 'Unique' ? product.colour : `${product.colour} · ${line.size}`, 'cart-size'), quantityControl(line, product));
    item.append(visual, label, create('strong', price(product.price * line.quantity), 'price'));
    container.append(item);
  }
  $('cart-count').textContent = String(count);
  $('cart-bottom').hidden = count === 0;
  $('cart-steps').hidden = count === 0;
  $('empty-browse').hidden = count > 0;
  $('cart-price').textContent = price(total);
  if (!count) container.append(create('p', 'Ton panier est vide.'));
  setCartStage(count ? cartStage : 'cart');
}

function setCartStage(stage, focus = false) {
  cartStage = stage;
  const delivery = stage === 'delivery';
  $('cart-items').hidden = delivery;
  $('checkout-start').hidden = delivery;
  $('checkout-form').hidden = !delivery;
  $('cart-title').textContent = delivery ? 'Livraison' : 'Mon panier';
  $(delivery ? 'step-delivery' : 'step-cart').setAttribute('aria-current', 'step');
  $(delivery ? 'step-cart' : 'step-delivery').removeAttribute('aria-current');
  if (focus) {
    $('cart').scrollTop = 0;
    $('cart-title').focus({ preventScroll: true });
  }
}

function openCart() {
  setCartStage('cart');
  popup('cart');
}

function showProduct(product) {
  $('detail-title').textContent = product.name;
  const visual = paintVisual(create('div', '', 'product-visual'), product);
  visual.setAttribute('role', 'img');
  const picker = create('fieldset', '', 'size-picker');
  picker.append(create('legend', 'Taille'));
  let selected = product.sizes.length === 1 ? product.sizes[0] : '';
  const status = create('p', '', 'dialog-message');
  status.setAttribute('role', 'status');
  for (const size of product.sizes) {
    const button = create('button', size);
    button.type = 'button';
    button.setAttribute('aria-pressed', String(size === selected));
    button.addEventListener('click', () => {
      selected = size;
      for (const option of picker.querySelectorAll('button')) option.setAttribute('aria-pressed', String(option.textContent === size));
      status.textContent = '';
    });
    picker.append(button);
  }
  const add = create('button', 'Ajouter au panier', 'button primary wide');
  add.type = 'button';
  add.addEventListener('click', () => {
    if (!selected) { status.textContent = 'Choisis une taille.'; picker.querySelector('button').focus(); return; }
    if (!addToCart(product, selected)) { status.textContent = 'Le panier a atteint la quantité maximale pour cet ajout.'; return; }
    $('cart-status').textContent = `${product.name} a été ajouté au panier.`;
    openCart();
  });
  $('detail-body').replaceChildren(visual, create('p', price(product.price), 'detail-price'), create('p', `${product.colour}. ${product.description}`, 'detail-copy'), picker, add, status);
  popup('detail');
}

function renderProducts() {
  const query = fold($('search').value.trim());
  const matching = catalogue.products.filter(product => (!category || product.category === category) && fold(`${product.name} ${product.category} ${product.colour}`).includes(query));
  $('products').replaceChildren();
  $('collection-status').textContent = matching.length === 0 ? 'Aucun produit trouvé.' : `${matching.length} ${matching.length === 1 ? 'pièce' : 'pièces'}`;
  for (const product of matching) {
    const card = $('product-template').content.cloneNode(true);
    const preview = card.querySelector('button');
    preview.setAttribute('aria-label', `Voir ${product.name}`);
    preview.addEventListener('click', () => showProduct(product));
    paintVisual(card.querySelector('.product-visual'), product);
    card.querySelector('h3').textContent = product.name;
    card.querySelector('.product-meta p').textContent = product.colour;
    card.querySelector('.price').textContent = price(product.price);
    $('products').append(card);
  }
}

function renderBrand() {
  document.title = `${catalogue.name} — Boutique`;
  for (const label of document.querySelectorAll('[data-wordmark]')) {
    label.replaceChildren(document.createTextNode(catalogue.wordmark[0]), create('span', catalogue.wordmark[1] ?? ''));
    label.setAttribute('aria-label', `${catalogue.name}, accueil`);
  }
  $('hero-label').textContent = catalogue.hero.label;
  $('hero-title').replaceChildren(document.createTextNode(catalogue.hero.title[0]));
  if (catalogue.hero.title[1]) $('hero-title').append(create('br'), document.createTextNode(catalogue.hero.title[1]));
  $('hero-summary').textContent = catalogue.hero.summary;
  $('hero-credit').textContent = catalogue.hero.credit;
  $('studio-title').textContent = catalogue.studio.title;
  $('studio-copy').textContent = catalogue.studio.text;
  $('demo-notice').hidden = !catalogue.example;
  if (catalogue.hero.image) document.documentElement.style.setProperty('--hero-image', `url(${JSON.stringify(catalogue.hero.image)})`);

  for (const name of ['', ...new Set(catalogue.products.map(product => product.category))]) {
    const button = create('button', name || 'Tout');
    button.type = 'button';
    button.setAttribute('aria-pressed', String(!name));
    button.addEventListener('click', () => {
      category = name;
      for (const item of $('filters').children) item.setAttribute('aria-pressed', String(item === button));
      renderProducts();
    });
    $('filters').append(button);
  }
}

async function api(path, data) {
  const response = await fetch(`/api/${path}`, data === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.message ?? 'Le serveur n’a pas pu répondre.');
  return result;
}

function sellerView() {
  $('owner-intro').hidden = seller;
  $('owner-request').hidden = seller || !capabilities.mail;
  $('owner-verify').hidden = seller || !challenge;
  $('owner-orders').hidden = !seller;
}

async function showOrders() {
  let result;
  try { result = await api('seller/orders'); }
  catch { seller = false; sellerView(); return; }
  seller = true;
  sellerView();
  $('orders-list').replaceChildren();
  if (!result.orders.length) $('orders-list').append(create('p', 'Aucune demande pour le moment.'));
  for (const order of result.orders) {
    const line = create('article', '', 'order');
    const list = create('ul');
    for (const item of order.items) list.append(create('li', `${item.quantity} × ${item.name} · ${item.size}`));
    line.append(create('h4', `${order.number} · ${price(order.total)}`), create('p', order.name ? `${order.name} · ${order.email}` : order.email));
    if (order.phone) line.append(create('p', order.phone));
    if (order.address) line.append(create('p', [order.address, order.city, order.postalCode].filter(Boolean).join(', ')));
    if (order.notes) line.append(create('p', order.notes));
    line.append(list);
    if (order.emailStatus === 'pending') {
      const retry = create('button', 'Renvoyer l’e-mail', 'small-button');
      retry.type = 'button';
      retry.addEventListener('click', async () => {
        retry.disabled = true;
        try {
          const result = await api('seller/order-email', { number: order.number });
          $('owner-status').textContent = result.emailStatus === 'accepted' ? 'E-mail accepté par la messagerie.' : 'La messagerie n’a pas accepté l’envoi. Tu peux réessayer.';
          await showOrders();
        } catch (error) { $('owner-status').textContent = error.message; }
        finally { retry.disabled = false; }
      });
      line.append(retry);
    }
    $('orders-list').append(line);
  }
}

$('find').addEventListener('click', () => $('search').focus());
$('checkout-form').addEventListener('input', () => { checkoutId = null; });
$('search').addEventListener('input', () => { if (catalogue) renderProducts(); });
$('open-cart').addEventListener('click', () => { $('cart-status').textContent = ''; openCart(); });
$('checkout-start').addEventListener('click', () => {
  if (!cart.length) return;
  $('cart-status').textContent = '';
  setCartStage('delivery', true);
});
$('checkout-back').addEventListener('click', () => {
  $('cart-status').textContent = '';
  setCartStage('cart', true);
});
$('empty-browse').addEventListener('click', () => {
  $('cart').close();
  location.hash = 'collection';
  $('collection-title').focus({ preventScroll: true });
  $('collection').scrollIntoView();
});
$('owner-open').addEventListener('click', async () => {
  $('owner-status').textContent = capabilities.mail ? '' : 'L’envoi nécessite la configuration de la boîte e-mail du vendeur sur le serveur.';
  popup('owner');
  if (capabilities.mail) await showOrders();
});
$('checkout-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (!cart.length) return;
  const status = $('cart-status');
  const button = $('checkout-button');
  const form = event.currentTarget;
  const contact = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, value.trim()]));
  const digits = contact.phone.replace(/\D/g, '');
  if (!contact.name || !contact.address || !contact.city || !/^[+0-9(). -]+$/.test(contact.phone) || digits.length < 7 || digits.length > 15) {
    status.textContent = 'Vérifie le nom, l’adresse, la ville et le numéro de téléphone.';
    return;
  }
  if (!capabilities.orders) {
    status.textContent = 'Formulaire vérifié. L’envoi est simulé dans cette démo.';
    form.reset();
    status.scrollIntoView({ block: 'nearest' });
    return;
  }
  checkoutId ??= crypto.randomUUID();
  const submittedId = checkoutId;
  button.disabled = true;
  status.textContent = 'Envoi de la demande…';
  try {
    const result = await api('orders', { items: cart, requestId: submittedId, ...contact });
    if (checkoutId === submittedId) {
      cart = [];
      saveCart();
      form.reset();
    }
    status.textContent = result.emailStatus === 'accepted'
      ? `Commande ${result.number} enregistrée. Le récapitulatif a été transmis à la messagerie du vendeur.`
      : `Commande ${result.number} enregistrée. L’envoi du récapitulatif au vendeur est en attente.`;
  } catch (error) { status.textContent = error.message; }
  finally { button.disabled = false; }
});

function onSellerSubmit(formId, operation) {
  $(formId).addEventListener('submit', async event => {
    event.preventDefault();
    const button = event.currentTarget.querySelector('button');
    button.disabled = true;
    $('owner-status').textContent = '';
    try { await operation(); }
    catch (error) { $('owner-status').textContent = error.message; }
    finally { button.disabled = false; }
  });
}

onSellerSubmit('owner-request', async () => {
  const result = await api('seller/code', {});
  challenge = result.challenge;
  sellerView();
  $('owner-status').textContent = 'Code envoyé à l’adresse e-mail du vendeur.';
  $('owner-code').focus();
});
onSellerSubmit('owner-verify', async () => {
  await api('seller/verify', { challenge, code: $('owner-code').value });
  challenge = null;
  $('owner-verify').reset();
  await showOrders();
});
$('logout').addEventListener('click', async () => {
  try { await api('seller/logout', {}); }
  catch (error) { $('owner-status').textContent = error.message; return; }
  seller = false;
  $('orders-list').replaceChildren();
  sellerView();
  $('owner-status').textContent = 'Session fermée.';
});

try {
  catalogue = await getCatalogue();
  stock = new Map(catalogue.products.map(product => [product.id, product]));
  money = new Intl.NumberFormat(catalogue.locale, { style: 'currency', currency: catalogue.currency });
  renderBrand();
  renderProducts();
  loadCart();
} catch { $('collection-status').textContent = 'La collection n’a pas pu être chargée.'; }
renderCart();
if (serverMode) {
  try { capabilities = await api('status'); }
  catch { /* Le catalogue et le panier restent utilisables. */ }
}
$('checkout-button').textContent = capabilities.orders ? 'Envoyer ma commande' : 'Simuler l’envoi';
if (capabilities.orders) $('checkout-note').textContent = 'Tes coordonnées et ton panier sont envoyés au vendeur pour traiter ta commande.';
sellerView();

const films = [...document.querySelectorAll('.film video')];
for (const video of films) video.addEventListener('play', () => {
  for (const other of films) if (other !== video && !other.paused) other.pause();
});
if ('IntersectionObserver' in window && window.matchMedia('(prefers-reduced-motion: no-preference)').matches) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) {
      entry.target.classList.add('is-visible');
      observer.unobserve(entry.target);
    }
  }, { threshold: 0.15 });
  for (const card of document.querySelectorAll('[data-reveal]')) observer.observe(card);
}
