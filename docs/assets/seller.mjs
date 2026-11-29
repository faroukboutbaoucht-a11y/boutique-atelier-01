const $ = id => document.getElementById(id);
const sections = ['orders', 'products', 'settings'];
const statusNames = { new: 'Nouvelle', preparing: 'En préparation', shipped: 'Expédiée', cancelled: 'Annulée' };
const serverMode = document.querySelector('meta[name="boutique-runtime"]').content === 'server';
let demo = true;
let catalogue;
let orders = [];
let challenge = null;
let editing = null;

function element(tag, value = '', className = '') {
  const node = document.createElement(tag);
  node.textContent = value;
  if (className) node.className = className;
  return node;
}

function button(value, listener, className = 'button quiet') {
  const node = element('button', value, className);
  node.type = 'button';
  node.addEventListener('click', listener);
  return node;
}

function money(value, currency = catalogue.currency) {
  return new Intl.NumberFormat(catalogue.locale, { style: 'currency', currency }).format(value / 100);
}

function pill(value, state) {
  const node = element('span', value, 'pill');
  node.dataset.state = state;
  return node;
}

function status(message) { $('dashboard-status').textContent = message; }

async function api(path, payload) {
  const options = payload === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) };
  const response = await fetch(`/api/${path}`, options);
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.message ?? 'Le serveur n’a pas pu répondre.'), { status: response.status });
  return result;
}

function displayIdentity() {
  $('seller-brand').replaceChildren(document.createTextNode(catalogue.wordmark[0] + ' '), element('b', catalogue.wordmark[1] ?? ''));
  document.title = `Espace vendeur — ${catalogue.name}`;
}

function renderOrders() {
  const scope = $('order-filter').value;
  const query = $('order-search').value.trim().toLocaleLowerCase('fr');
  const found = orders.filter(order => (!scope || scope === order.status) && `${order.number} ${order.name ?? ''} ${order.email ?? ''}`.toLocaleLowerCase('fr').includes(query));
  $('order-metrics').replaceChildren();
  for (const state of ['new', 'preparing', 'shipped']) {
    const card = element('div', '', 'card');
    card.append(element('span', statusNames[state]), element('strong', String(orders.filter(order => order.status === state).length), 'metric-value'));
    $('order-metrics').append(card);
  }
  $('orders-list').replaceChildren();
  for (const order of found) {
    const row = element('article', '', 'order-row');
    const main = element('div', '', 'row-main');
    main.append(element('strong', order.number), element('p', order.name || 'Client', 'muted'));
    const secondary = element('div', '', 'row-secondary');
    secondary.append(pill(statusNames[order.status] ?? statusNames.new, order.status), element('strong', money(order.total, order.currency)));
    const open = button('Détail', () => showOrder(order), 'button quiet row-action');
    open.setAttribute('aria-label', `Détail de ${order.number}`);
    row.append(main, secondary, open);
    $('orders-list').append(row);
  }
  if (!found.length) $('orders-list').append(element('p', 'Aucune commande ne correspond.', 'empty'));
}

function showOrder(order) {
  $('order-detail-title').textContent = order.number;
  const box = $('order-detail-content');
  const content = element('div', '', 'order-details');
  const products = element('div');
  const items = element('ul');
  for (const item of order.items) items.append(element('li', `${item.quantity} × ${item.name} · ${item.size}`));
  products.append(element('h3', 'Articles'), items, element('strong', `Sous-total ${money(order.total, order.currency)}`));
  const contact = element('div', '', 'contact');
  contact.append(element('h3', 'Coordonnées'));
  for (const value of [order.name, order.email, order.phone, order.address, [order.postalCode, order.city].filter(Boolean).join(' '), order.notes]) if (value) contact.append(element('p', value));
  const controls = element('div', '', 'order-controls');
  const label = element('label', 'Statut de la commande');
  const select = element('select');
  for (const [value, text] of Object.entries(statusNames)) {
    const option = element('option', text);
    option.value = value;
    select.append(option);
  }
  select.value = order.status;
  label.append(select);
  const message = element('p', '', 'message');
  message.setAttribute('role', 'status');
  const update = button('Enregistrer le statut', async () => {
    const next = select.value;
    update.disabled = true;
    try {
      if (!demo) await api('seller/order-status', { number: order.number, status: next });
      order.status = next;
      renderOrders();
      message.textContent = 'Statut enregistré.';
    } catch (error) { message.textContent = error.message; }
    finally { update.disabled = false; }
  });
  controls.append(label, update);
  if (!demo && order.emailStatus === 'pending') {
    const retry = button('Renvoyer le récapitulatif', async () => {
      retry.disabled = true;
      try {
        const result = await api('seller/order-email', { number: order.number });
        order.emailStatus = result.emailStatus;
        message.textContent = result.emailStatus === 'accepted' ? 'Récapitulatif accepté par la messagerie.' : 'Envoi en attente. Réessaie plus tard.';
        if (result.emailStatus === 'accepted') retry.hidden = true;
      } catch (error) { message.textContent = error.message; }
      finally { retry.disabled = false; }
    });
    controls.append(retry);
  }
  controls.append(message);
  content.append(products, contact, controls);
  box.replaceChildren(content);
  $('order-detail').showModal();
}

function renderProducts() {
  const container = $('seller-products');
  container.replaceChildren();
  for (const product of catalogue.products) {
    const row = element('article', '', 'catalog-row');
    const info = element('div', '', 'product-info');
    const visual = element(product.image ? 'img' : 'span', '', 'thumb');
    if (product.image) { visual.dataset.photo = ''; visual.src = product.image; visual.alt = ''; }
    else { visual.dataset.quadrant = product.quadrant; visual.setAttribute('aria-hidden', 'true'); }
    const main = element('div', '', 'row-main');
    main.append(element('strong', product.name), element('p', product.category, 'muted'));
    info.append(visual, main);
    const secondary = element('div', '', 'row-secondary');
    secondary.append(element('strong', money(product.price)), pill(product.active === false ? 'Masqué' : 'En ligne', product.active === false ? 'cancelled' : 'shipped'));
    const edit = button('Modifier', () => editProduct(product), 'button quiet row-action');
    edit.setAttribute('aria-label', `Modifier ${product.name}`);
    row.append(info, secondary, edit);
    container.append(row);
  }
  if (!catalogue.products.length) container.append(element('p', 'Ajoute ton premier produit.', 'empty'));
}

function editProduct(product) {
  editing = product ?? null;
  const form = $('product-form');
  form.reset();
  if (product) {
    for (const field of ['name', 'category', 'colour', 'description']) form.elements.namedItem(field).value = product[field] ?? '';
    form.elements.namedItem('price').value = (product.price / 100).toFixed(2);
    form.elements.namedItem('sizes').value = product.sizes.join(', ');
  }
  form.elements.namedItem('active').checked = product?.active !== false;
  form.elements.namedItem('photo').required = !product;
  $('product-editor-title').textContent = product ? `Modifier ${product.name}` : 'Nouveau produit';
  $('product-editor-status').textContent = '';
  $('product-editor').showModal();
}

function setFields() {
  const values = { name: catalogue.name, wordmark: catalogue.wordmark[0], accent: catalogue.wordmark[1] ?? '', headline: catalogue.hero.title[0], headline2: catalogue.hero.title[1] ?? '', summary: catalogue.hero.summary, storyTitle: catalogue.studio.title, story: catalogue.studio.text };
  const form = $('store-settings');
  for (const [key, value] of Object.entries(values)) form.elements.namedItem(key).value = value;
  form.elements.namedItem('example').checked = catalogue.example;
}

async function saveCatalogue(next) {
  catalogue = demo ? next : (await api('seller/catalogue', next)).catalogue;
  displayIdentity();
  renderProducts();
  setFields();
}

function readPhoto(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 614_400) throw Error('Choisis une photo JPEG, PNG ou WebP de 600 Ko maximum.');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(Error('La photo n’a pas pu être lue.'));
    reader.readAsDataURL(file);
  });
}

$('product-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  const photo = data.get('photo');
  const trigger = form.querySelector('button[type="submit"]');
  const dialog = $('product-editor');
  const close = dialog.querySelector('.close');
  const original = editing;
  const message = $('product-editor-status');
  const sizes = [...new Set(data.get('sizes').split(',').map(size => size.trim()).filter(Boolean))];
  const price = Math.round(Number(data.get('price')) * 100);
  const name = data.get('name').trim();
  const category = data.get('category').trim();
  const description = data.get('description').trim();
  if (!name || !category || !description || !sizes.length || sizes.length > 15 || sizes.some(size => size.length > 24) || !Number.isSafeInteger(price) || price < 1 || price > 50_000_000) {
    message.textContent = 'Vérifie le nom, le prix, la description et les tailles.';
    return;
  }
  trigger.disabled = true;
  close.disabled = true;
  try {
    let image = original?.image;
    if (photo?.size) {
      const url = await readPhoto(photo);
      image = demo ? url : (await api('seller/photo', { encoded: url.split(',')[1] })).path;
    }
    if (!image && !original?.quadrant) throw Error('Ajoute une photo à ce produit.');
    const product = { id: original?.id ?? `p-${crypto.randomUUID()}`, name, category, colour: data.get('colour').trim(), price, sizes, description, active: data.has('active'), imageAlt: name, ...(image ? { image } : { quadrant: original.quadrant }) };
    const products = original ? catalogue.products.map(entry => entry.id === original.id ? product : entry) : [...catalogue.products, product];
    await saveCatalogue({ ...catalogue, products });
    dialog.close();
    status('Produit enregistré.');
  } catch (error) { message.textContent = error.message; }
  finally { trigger.disabled = false; close.disabled = false; }
});
$('product-editor').addEventListener('cancel', event => { if ($('product-editor').querySelector('.close').disabled) event.preventDefault(); });

$('store-settings').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  const text = key => data.get(key).trim();
  if (['name', 'wordmark', 'headline', 'summary', 'storyTitle', 'story'].some(key => !text(key))) { status('Complète les champs obligatoires.'); return; }
  const trigger = form.querySelector('button[type="submit"]');
  const next = { ...catalogue, name: text('name'), wordmark: [text('wordmark'), text('accent')], example: data.has('example'), hero: { ...catalogue.hero, title: [text('headline'), text('headline2')], summary: text('summary') }, studio: { title: text('storyTitle'), text: text('story') } };
  trigger.disabled = true;
  try { await saveCatalogue(next); status('Personnalisation enregistrée.'); }
  catch (error) { status(error.message); }
  finally { trigger.disabled = false; }
});

function switchView(name) {
  for (const section of sections) $('view-' + section).hidden = name !== section;
  for (const link of document.querySelectorAll('[data-section]')) {
    if (link.dataset.section === name) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  status('');
}

function showDashboard() {
  $('loading').hidden = true;
  $('login').hidden = true;
  $('dashboard').hidden = false;
  $('mode-banner').hidden = !demo;
  $('sign-out').hidden = demo;
  displayIdentity();
  renderOrders();
  renderProducts();
  setFields();
}

function showLogin() {
  $('loading').hidden = true;
  $('dashboard').hidden = true;
  $('verify-code').hidden = true;
  $('verify-code').reset();
  $('orders-list').replaceChildren();
  $('order-detail-content').replaceChildren();
  $('seller-products').replaceChildren();
  $('store-settings').reset();
  $('login').hidden = false;
  orders = [];
  catalogue = null;
  challenge = null;
}

async function loadSeller() {
  const [orderResult, catalogueResult] = await Promise.all([api('seller/orders'), api('seller/catalogue')]);
  catalogue = catalogueResult.catalogue;
  orders = orderResult.orders;
  showDashboard();
}

function onLoginSubmit(id, handler) {
  $(id).addEventListener('submit', async event => {
    event.preventDefault();
    const control = event.currentTarget.querySelector('button');
    control.disabled = true;
    try { await handler(); }
    catch (error) { $('login-status').textContent = error.message; }
    finally { control.disabled = false; }
  });
}

onLoginSubmit('request-code', async () => {
  challenge = (await api('seller/code', {})).challenge;
  $('verify-code').hidden = false;
  $('login-status').textContent = 'Code envoyé au vendeur.';
  $('verify-code').elements.namedItem('code').focus();
});
onLoginSubmit('verify-code', async () => {
  await api('seller/verify', { challenge, code: new FormData($('verify-code')).get('code') });
  challenge = null;
  $('verify-code').reset();
  await loadSeller();
});
$('sign-out').addEventListener('click', async () => {
  try { await api('seller/logout', {}); showLogin(); $('login-status').textContent = 'Session fermée.'; }
  catch (error) { status(error.message); }
});
$('refresh-orders').addEventListener('click', async () => {
  try { if (!demo) orders = (await api('seller/orders')).orders; renderOrders(); status('Commandes actualisées.'); }
  catch (error) { status(error.message); }
});
$('order-search').addEventListener('input', renderOrders);
$('order-filter').addEventListener('change', renderOrders);
$('new-product').addEventListener('click', () => editProduct(null));
for (const link of document.querySelectorAll('[data-section]')) link.addEventListener('click', () => switchView(link.dataset.section));

function demoOrder(number, status, product, quantity) {
  const size = product.sizes[0];
  return { number, status, name: 'Client de démonstration', email: 'client@example.com', city: 'Casablanca', total: product.price * quantity, items: [{ name: product.name, size, quantity }] };
}

try {
  if (serverMode) demo = !(await api('status')).mail;
  if (demo) {
    const response = await fetch(new URL('./catalogue.json', import.meta.url));
    if (!response.ok) throw Error('Le catalogue de démonstration est indisponible.');
    catalogue = await response.json();
    orders = ['new', 'preparing', 'shipped'].slice(0, catalogue.products.length).map((state, index) => demoOrder(`DEMO-00${index + 1}`, state, catalogue.products[index], index + 1));
    showDashboard();
  } else {
    try { await loadSeller(); }
    catch (error) { if (error.status !== 401) throw error; showLogin(); }
  }
} catch (error) { $('loading').textContent = error.message || 'L’espace vendeur est indisponible.'; }
