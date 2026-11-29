import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { appendFile, mkdir, readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { loadCatalogue, mediaPath, orderStatuses, persistCatalogue, savePhoto, validateCatalogue } from './seller-data.mjs';

const mime = { '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const minute = 60_000;
const hour = 60 * minute;
const cookieName = 'atelier_seller';
const emailPattern = /^[^\s@,;<>]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const asset = /^\/assets\/[a-z0-9][a-z0-9_-]*\.(css|mjs|json|jpg|jpeg|png|webp|mp4)$/i;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const reply = (response, status, payload) => {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(payload));
};
const fail = (status, message) => { throw new HttpError(status, message); };
const isEmail = value => typeof value === 'string' && value.length <= 254 && emailPattern.test(value);
const opaque = bytes => randomBytes(bytes).toString('base64url');
const sha = value => createHash('sha256').update(value).digest('hex');

async function body(request, limit = 10_000) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] ?? '')) fail(415, 'Envoie des données JSON.');
  if (Number(request.headers['content-length']) > limit) fail(413, 'La demande est trop volumineuse.');
  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) { request.resume(); fail(413, 'La demande est trop volumineuse.'); }
    chunks.push(chunk);
  }
  let data;
  try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { fail(400, 'La demande contient des données invalides.'); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail(400, 'La demande contient des données invalides.');
  return data;
}

function validateItems(items) {
  if (!Array.isArray(items) || !items.length || items.length > 25) fail(400, 'Le panier est vide ou invalide.');
  const seen = new Set();
  return items.map(line => {
    const key = JSON.stringify([line?.id, line?.size]);
    if (typeof line?.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,59}$/.test(line.id) || typeof line.size !== 'string' || !line.size || line.size.length > 24 || !Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 10 || seen.has(key)) fail(400, 'Une pièce du panier est invalide.');
    if (line.listedPrice !== undefined && !Number.isSafeInteger(line.listedPrice)) fail(400, 'Le prix du panier est invalide.');
    seen.add(key);
    return { id: line.id, size: line.size, quantity: line.quantity, listedPrice: line.listedPrice };
  });
}

function currentItems(items, products) {
  return items.map(line => {
    const product = products.get(line.id);
    if (!product?.sizes.includes(line.size)) fail(400, 'Une pièce du panier est invalide ou indisponible.');
    if (line.listedPrice !== undefined && line.listedPrice !== product.price) fail(409, 'Un prix a changé. Actualise la boutique pour vérifier ton panier.');
    return { id: product.id, name: product.name, size: line.size, quantity: line.quantity, price: product.price };
  });
}

function validateContact(payload) {
  function text(field, limit, min = 0) {
    const input = typeof payload[field] === 'string' ? payload[field].trim() : '';
    if (input.length < min || input.length > limit || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(input)) fail(400, 'Vérifie les coordonnées de livraison.');
    return input;
  }
  const email = text('email', 254, 3);
  if (!isEmail(email)) fail(400, 'Vérifie ton adresse e-mail.');
  const phone = text('phone', 24, 7);
  const digits = phone.replace(/\D/g, '');
  if (!/^[+0-9(). -]+$/.test(phone) || digits.length < 7 || digits.length > 15) fail(400, 'Vérifie ton numéro de téléphone.');
  return { name: text('name', 90, 1), email, phone, address: text('address', 240, 1), city: text('city', 90, 1), postalCode: text('postalCode', 20), notes: text('notes', 300) };
}

async function readRecords(file) {
  if (!file) return [];
  try { return (await readFile(file, 'utf8')).trim().split('\n').filter(Boolean).map(line => JSON.parse(line)); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}

async function serveVideo(file, request, response) {
  const { size } = await stat(file);
  const range = request.headers.range;
  const headers = { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes' };
  let start = 0;
  let end = size - 1;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match?.[1]) {
      start = Number(match[1]);
      if (match[2]) end = Math.min(end, Number(match[2]));
    } else if (match?.[2]) start = Math.max(0, size - Number(match[2]));
    if (!match || (!match[1] && !match[2]) || !Number.isSafeInteger(start) || start > end) {
      response.writeHead(416, { ...headers, 'Content-Range': `bytes */${size}` });
      response.end();
      return;
    }
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }
  headers['Content-Length'] = end - start + 1;
  response.writeHead(range ? 206 : 200, headers);
  if (request.method === 'HEAD') response.end();
  else await pipeline(createReadStream(file, { start, end }), response);
}

export function orderEmail(order, catalogue, sender, recipient) {
  const { name: brand, locale, currency } = catalogue;
  const format = new Intl.NumberFormat(locale, { style: 'currency', currency: order.currency || currency });
  const products = order.items.map(item => `${item.quantity} × ${item.name} (${item.size}) — ${format.format(item.price * item.quantity / 100)}`);
  const text = [
    `Commande ${order.number}`, '', ...products, '', `Sous-total ${format.format(order.total / 100)}`, '',
    'Coordonnées de livraison', order.name, order.email, order.phone, order.address,
    [order.postalCode, order.city].filter(Boolean).join(' '), order.notes ? `Instructions de livraison\n${order.notes}` : '',
  ].join('\n').trim();
  return {
    from: { name: brand, address: sender }, to: recipient, replyTo: order.email,
    messageId: `<${order.number.toLowerCase()}@${sender.split('@').at(-1)}>`,
    subject: `Nouvelle commande ${order.number} — ${brand}`, text,
  };
}

function cookie(request) {
  const pair = request.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(`${cookieName}=`));
  const token = pair?.slice(cookieName.length + 1);
  return /^[a-zA-Z0-9_-]{43}$/.test(token ?? '') ? token : null;
}

export async function createShop({ origin, dataDir, sendCode = null, sendOrder = null, ordersEnabled = false, clock = Date.now }) {
  const secure = new URL(origin).protocol === 'https:';
  const source = await readFile(new URL('./docs/index.html', import.meta.url), 'utf8');
  const index = source.replace('content="preview"', 'content="server"');
  const sellerSource = await readFile(new URL('./docs/vendeur.html', import.meta.url), 'utf8');
  const sellerPage = sellerSource.replace('content="preview"', 'content="server"');
  const initialCatalogue = JSON.parse(await readFile(new URL('./docs/assets/catalogue.json', import.meta.url), 'utf8'));
  let catalogue = await loadCatalogue(initialCatalogue, dataDir);
  let savingCatalogue = false;
  const activeProducts = () => catalogue.products.filter(product => product.active !== false);
  const acceptingOrders = () => Boolean(ordersEnabled && sendCode && sendOrder && dataDir && !catalogue.example);
  const orderFile = dataDir && join(dataDir, 'orders.jsonl');
  const deliveryFile = dataDir && join(dataDir, 'order-email.jsonl');
  const statusFile = dataDir && join(dataDir, 'order-status.jsonl');
  const secret = randomBytes(32);
  const challenges = new Map();
  const sessions = new Map();
  const deliveryTimes = [];
  const orderTimes = [];
  const submitting = new Map();
  const delivering = new Map();
  let mailing = false;

  if (acceptingOrders()) await mkdir(dataDir, { recursive: true, mode: 0o700 });

  const digest = (id, code) => createHmac('sha256', secret).update(`${id}:${code}`).digest();
  const setSessionCookie = (response, token, duration) => response.setHeader('Set-Cookie', `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${duration}${secure ? '; Secure' : ''}`);
  const prune = (store, now) => { for (const [key, value] of store) if (value.expires <= now) store.delete(key); };
  const pruneTimes = (times, limit) => { while (times.length && times[0] <= limit) times.shift(); };

  async function requestCode() {
    if (!sendCode) fail(503, 'L’envoi du code doit être configuré sur le serveur.');
    const now = clock();
    pruneTimes(deliveryTimes, now - hour);
    if (mailing || deliveryTimes.length >= 6 || now - (deliveryTimes.at(-1) ?? -Infinity) < minute) fail(429, 'Attends avant de demander un autre code.');
    const id = opaque(18);
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    deliveryTimes.push(now);
    mailing = true;
    try { await sendCode(code, catalogue.name); }
    catch { fail(502, 'L’envoi a échoué. Réessaie dans une minute.'); }
    finally { mailing = false; }
    prune(challenges, clock());
    challenges.set(id, { expires: clock() + 8 * minute, tries: 5, digest: digest(id, code) });
    return { challenge: id };
  }

  function verifyCode(request, response, { challenge, code }) {
    if (typeof challenge !== 'string' || !/^[a-zA-Z0-9_-]{24}$/.test(challenge) || typeof code !== 'string' || !/^\d{6}$/.test(code)) fail(400, 'Entre le code à six chiffres.');
    const now = clock();
    prune(challenges, now);
    const pending = challenges.get(challenge);
    if (!pending) fail(401, 'Ce code a expiré ou a déjà été utilisé.');
    pending.tries--;
    const verified = timingSafeEqual(digest(challenge, code), pending.digest);
    if (verified || pending.tries <= 0) challenges.delete(challenge);
    if (!verified) fail(401, pending.tries ? 'Le code saisi est incorrect.' : 'Trop d’essais. Demande un autre code.');
    const previous = cookie(request);
    if (previous) sessions.delete(sha(previous));
    prune(sessions, now);
    const token = opaque(32);
    sessions.set(sha(token), { expires: now + 4 * hour });
    setSessionCookie(response, token, 4 * hour / 1000);
  }

  function requireSeller(request) {
    prune(sessions, clock());
    const token = cookie(request);
    const key = token && sha(token);
    if (!key || !sessions.has(key)) fail(401, 'Connecte-toi pour accéder à l’espace vendeur.');
    return key;
  }

  async function emailOrder(order) {
    if (delivering.has(order.number)) return delivering.get(order.number);
    const delivery = (async () => {
      const previous = (await readRecords(deliveryFile)).findLast(entry => entry.number === order.number);
      if (previous?.status === 'accepted') return 'accepted';
      try { await sendOrder(order, catalogue); }
      catch { return 'pending'; }
      try { await appendFile(deliveryFile, `${JSON.stringify({ number: order.number, status: 'accepted' })}\n`, { encoding: 'utf8', mode: 0o600 }); }
      catch { return 'pending'; }
      return 'accepted';
    })();
    delivering.set(order.number, delivery);
    try { return await delivery; }
    finally { delivering.delete(order.number); }
  }

  async function saveOrder({ contact, items, requestId, fingerprint }) {
    const previous = (await readRecords(orderFile)).find(order => order.requestId === requestId);
    if (previous) {
      if (previous.fingerprint !== fingerprint) fail(409, 'Cette référence correspond à une autre commande.');
      return { number: previous.number, emailStatus: await emailOrder(previous) };
    }
    if (!acceptingOrders()) fail(503, 'L’envoi de demandes est désactivé sur cet aperçu.');
    const verified = currentItems(items, new Map(activeProducts().map(product => [product.id, product])));
    const now = clock();
    pruneTimes(orderTimes, now - minute);
    if (orderTimes.length >= 20) fail(429, 'Réessaie dans une minute.');
    orderTimes.push(now);
    const number = `AT-${randomBytes(5).toString('hex').toUpperCase()}`;
    const total = verified.reduce((sum, line) => sum + line.price * line.quantity, 0);
    const order = { number, requestId, fingerprint, createdAt: new Date(now).toISOString(), ...contact, items: verified, total, currency: catalogue.currency };
    await appendFile(orderFile, `${JSON.stringify(order)}\n`, { encoding: 'utf8', mode: 0o600 });
    return { number, emailStatus: await emailOrder(order) };
  }

  async function submitOrder(payload) {
    if (!ordersEnabled || !sendCode || !sendOrder || !dataDir) fail(503, 'L’envoi de demandes est désactivé sur cet aperçu.');
    const contact = validateContact(payload);
    const items = validateItems(payload.items);
    const requestId = payload.requestId;
    if (typeof requestId !== 'string' || !uuid.test(requestId)) fail(400, 'Référence de commande invalide.');
    const fingerprint = sha(JSON.stringify({ contact, items: items.map(({ id, size, quantity }) => ({ id, size, quantity })) }));
    const pending = submitting.get(requestId);
    if (pending) {
      if (pending.fingerprint !== fingerprint) fail(409, 'Cette référence correspond à une autre commande.');
      return pending.result;
    }
    const result = saveOrder({ contact, items, requestId, fingerprint });
    submitting.set(requestId, { fingerprint, result });
    try { return await result; }
    finally { submitting.delete(requestId); }
  }

  async function listOrders() {
    const [orders, deliveries, statuses] = await Promise.all([readRecords(orderFile), readRecords(deliveryFile), readRecords(statusFile)]);
    const accepted = new Set(deliveries.filter(entry => entry.status === 'accepted').map(entry => entry.number));
    const latest = new Map(statuses.map(entry => [entry.number, entry]));
    return orders.slice(-80).reverse().map(({ requestId, fingerprint, ...order }) => ({
      ...order, status: latest.get(order.number)?.status || 'new', statusUpdatedAt: latest.get(order.number)?.updatedAt ?? null,
      emailStatus: accepted.has(order.number) ? 'accepted' : requestId ? 'pending' : 'legacy',
    }));
  }

  async function updateOrderStatus({ number, status }) {
    if (typeof number !== 'string' || !/^AT-[A-F0-9]{10}$/.test(number) || !orderStatuses.has(status)) fail(400, 'Vérifie la commande et son statut.');
    if (!(await readRecords(orderFile)).some(record => record.number === number)) fail(404, 'Commande introuvable.');
    const updatedAt = new Date(clock()).toISOString();
    await appendFile(statusFile, `${JSON.stringify({ number, status, updatedAt })}\n`, { encoding: 'utf8', mode: 0o600 });
    return { status, updatedAt };
  }

  async function updateCatalogue(payload) {
    if (savingCatalogue || payload.revision !== catalogue.revision) fail(409, 'Le catalogue a changé. Ouvre sa dernière version avant de réessayer.');
    const next = validateCatalogue(payload, catalogue, catalogue.revision + 1);
    savingCatalogue = true;
    try {
      if (!dataDir) fail(503, 'Configure le dossier de données du serveur.');
      const images = new Set(next.products.map(product => product.image).filter(image => image && mediaPath.test(image)));
      for (const file of images) {
        const info = await stat(join(dataDir, file.slice(1))).catch(error => { if (error.code === 'ENOENT') fail(400, 'Une photo du catalogue est introuvable.'); throw error; });
        if (!info.isFile()) fail(400, 'Une photo du catalogue est introuvable.');
      }
      await persistCatalogue(dataDir, next);
    }
    finally { savingCatalogue = false; }
    catalogue = next;
    return { catalogue };
  }

  async function retryOrderEmail({ number }) {
    if (!sendOrder) fail(503, 'Le serveur de messagerie doit être configuré.');
    if (typeof number !== 'string' || !/^AT-[A-F0-9]{10}$/.test(number)) fail(400, 'Référence de commande invalide.');
    const order = (await readRecords(orderFile)).find(record => record.number === number);
    if (!order?.requestId) fail(404, 'Commande introuvable.');
    return { emailStatus: await emailOrder(order) };
  }

  return createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'same-origin');
    response.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    try {
      const path = new URL(request.url, origin).pathname;
      if (!path.startsWith('/api/')) {
        if (!['GET', 'HEAD'].includes(request.method)) fail(405, 'Méthode non autorisée.');
        if (path === '/' || path === '/index.html' || path === '/vendeur.html') {
          response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          response.end(request.method === 'HEAD' ? undefined : path === '/vendeur.html' ? sellerPage : index);
          return;
        }
        const uploaded = mediaPath.test(path);
        if (!(uploaded && dataDir) && !asset.test(path)) fail(404, 'Page introuvable.');
        let bytes;
        const file = uploaded ? join(dataDir, path.slice(1)) : new URL(`./docs${path}`, import.meta.url);
        const extension = extname(path).toLowerCase();
        try {
          if (extension === '.mp4') { await serveVideo(file, request, response); return; }
          bytes = await readFile(file);
        } catch (error) { if (error.code === 'ENOENT') fail(404, 'Fichier introuvable.'); throw error; }
        response.writeHead(200, { 'Content-Type': mime[extension], 'Content-Length': bytes.length });
        response.end(request.method === 'HEAD' ? undefined : bytes);
        return;
      }
      if (request.method === 'GET' && path === '/api/status') return reply(response, 200, { orders: acceptingOrders(), mail: Boolean(sendCode) });
      if (request.method === 'GET' && path === '/api/catalogue') return reply(response, 200, { ...catalogue, products: activeProducts() });
      if (request.method === 'GET' && path === '/api/seller/catalogue') { requireSeller(request); return reply(response, 200, { catalogue }); }
      if (request.method === 'GET' && path === '/api/seller/orders') {
        requireSeller(request);
        return reply(response, 200, { orders: await listOrders() });
      }
      if (request.method !== 'POST') fail(405, 'Méthode non autorisée.');
      if (request.headers.origin !== origin) fail(403, 'La demande doit provenir du site de la boutique.');
      const largeSellerRequest = path === '/api/seller/photo' || path === '/api/seller/catalogue';
      if (largeSellerRequest) requireSeller(request);
      const payload = await body(request, path === '/api/seller/photo' ? 830_000 : path === '/api/seller/catalogue' ? 220_000 : undefined);
      switch (path) {
        case '/api/seller/code': return reply(response, 200, await requestCode());
        case '/api/seller/verify': verifyCode(request, response, payload); return reply(response, 200, { verified: true });
        case '/api/seller/logout': sessions.delete(requireSeller(request)); setSessionCookie(response, '', 0); return reply(response, 200, { signedOut: true });
        case '/api/seller/order-email': requireSeller(request); return reply(response, 200, await retryOrderEmail(payload));
        case '/api/seller/order-status': requireSeller(request); return reply(response, 200, await updateOrderStatus(payload));
        case '/api/seller/catalogue': return reply(response, 200, await updateCatalogue(payload));
        case '/api/seller/photo': return reply(response, 201, await savePhoto(dataDir, payload));
        case '/api/orders': return reply(response, 201, await submitOrder(payload));
        default: fail(404, 'Page introuvable.');
      }
    } catch (error) {
      if (!response.headersSent) reply(response, error.status ?? 500, { message: error.status ? error.message : 'Le serveur n’a pas pu terminer la demande.' });
      else response.destroy();
    }
  });
}

async function run() {
  const host = process.env.HOST || '127.0.0.1';
  const port = Number(process.env.PORT || 4173);
  const origin = new URL(process.env.PUBLIC_ORIGIN || `http://${host}:${port}`).origin;
  if (!origin.startsWith('https://') && !['127.0.0.1', 'localhost'].includes(new URL(origin).hostname)) throw Error('PUBLIC_ORIGIN doit utiliser HTTPS pour un site public.');
  const sender = process.env.GMAIL_ADDRESS?.trim();
  const password = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, '');
  const recipient = process.env.OWNER_EMAIL?.trim() || sender;
  const orderRecipient = process.env.ORDER_EMAIL?.trim() || recipient;
  let sendCode = null;
  let sendOrder = null;
  if (sender || password) {
    if (!isEmail(sender) || !isEmail(recipient) || !isEmail(orderRecipient) || !password) throw Error('Complète les paramètres Gmail et les adresses de réception.');
    const { default: nodemailer } = await import('nodemailer');
    const smtp = nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user: sender, pass: password }, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000 });
    sendCode = (code, name) => smtp.sendMail({
      from: { name, address: sender }, to: recipient,
      subject: `Ton code vendeur — ${name}`,
      text: `Ton code de vérification est ${code}. Il expire dans 8 minutes et ne fonctionne qu’une fois. Si tu n’as pas demandé ce code, ignore ce message.`,
    });
    sendOrder = async (order, catalogue) => {
      const info = await smtp.sendMail(orderEmail(order, catalogue, sender, orderRecipient));
      if (!info.accepted?.some(address => String(address).toLowerCase() === orderRecipient.toLowerCase())) throw Error('Le message n’a pas été accepté.');
    };
  }
  const server = await createShop({ origin, dataDir: resolve(process.env.ORDER_DATA_DIR || 'data'), sendCode, sendOrder, ordersEnabled: process.env.ENABLE_ORDERS === 'true' });
  server.listen(port, host, () => console.log(`Boutique disponible sur ${origin}`));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch(error => { console.error(error.message); process.exitCode = 1; });
}
