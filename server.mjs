import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const mime = { '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const minute = 60_000;
const hour = 60 * minute;
const cookieName = 'atelier_seller';
const emailPattern = /^[^\s@,;<>]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const asset = /^\/assets\/[a-z0-9][a-z0-9_-]*\.(css|mjs|json|jpg|jpeg|png|webp)$/i;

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

async function body(request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] ?? '')) fail(415, 'Envoie des données JSON.');
  if (Number(request.headers['content-length']) > 10_000) fail(413, 'La demande est trop volumineuse.');
  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 10_000) { request.resume(); fail(413, 'La demande est trop volumineuse.'); }
    chunks.push(chunk);
  }
  let data;
  try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { fail(400, 'La demande contient des données invalides.'); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail(400, 'La demande contient des données invalides.');
  return data;
}

function validateItems(items, products) {
  if (!Array.isArray(items) || !items.length || items.length > 25) fail(400, 'Le panier est vide ou invalide.');
  const seen = new Set();
  return items.map(line => {
    const product = products.get(line?.id);
    const key = JSON.stringify([line?.id, line?.size]);
    if (!product?.sizes.includes(line.size) || !Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 10 || seen.has(key)) fail(400, 'Une pièce du panier est invalide.');
    seen.add(key);
    return { id: product.id, name: product.name, size: line.size, quantity: line.quantity, price: product.price };
  });
}

function cookie(request) {
  const pair = request.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(`${cookieName}=`));
  const token = pair?.slice(cookieName.length + 1);
  return /^[a-zA-Z0-9_-]{43}$/.test(token ?? '') ? token : null;
}

export async function createShop({ origin, dataDir, sendCode = null, ordersEnabled = false, clock = Date.now }) {
  const secure = new URL(origin).protocol === 'https:';
  const source = await readFile(new URL('./docs/index.html', import.meta.url), 'utf8');
  const index = source.replace('content="preview"', 'content="server"');
  const catalogue = JSON.parse(await readFile(new URL('./docs/assets/catalogue.json', import.meta.url), 'utf8'));
  const products = new Map(catalogue.products.map(product => [product.id, product]));
  const acceptingOrders = Boolean(ordersEnabled && sendCode && dataDir && !catalogue.example);
  const orderFile = dataDir && join(dataDir, 'orders.jsonl');
  const secret = randomBytes(32);
  const challenges = new Map();
  const sessions = new Map();
  const deliveryTimes = [];
  const orderTimes = [];
  let mailing = false;

  if (acceptingOrders) await mkdir(dataDir, { recursive: true, mode: 0o700 });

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
    if (!key || !sessions.has(key)) fail(401, 'Connecte-toi pour accéder aux demandes.');
    return key;
  }

  async function submitOrder({ items, email }) {
    if (!acceptingOrders) fail(503, 'L’envoi de demandes est désactivé sur cet aperçu.');
    if (!isEmail(email)) fail(400, 'Vérifie ton adresse e-mail.');
    const validated = validateItems(items, products);
    const now = clock();
    pruneTimes(orderTimes, now - minute);
    if (orderTimes.length >= 20) fail(429, 'Réessaie dans une minute.');
    orderTimes.push(now);
    const number = `AT-${randomBytes(5).toString('hex').toUpperCase()}`;
    const total = validated.reduce((sum, line) => sum + line.price * line.quantity, 0);
    const order = { number, createdAt: new Date(now).toISOString(), email, items: validated, total };
    await appendFile(orderFile, `${JSON.stringify(order)}\n`, { encoding: 'utf8', mode: 0o600 });
    return { number };
  }

  async function listOrders() {
    if (!orderFile) return [];
    try {
      return (await readFile(orderFile, 'utf8')).trim().split('\n').filter(Boolean).slice(-80).reverse().map(line => JSON.parse(line));
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
  }

  return createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'same-origin');
    response.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    try {
      const path = new URL(request.url, origin).pathname;
      if (!path.startsWith('/api/')) {
        if (!['GET', 'HEAD'].includes(request.method)) fail(405, 'Méthode non autorisée.');
        if (path === '/' || path === '/index.html') {
          response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          response.end(request.method === 'HEAD' ? undefined : index);
          return;
        }
        if (!asset.test(path)) fail(404, 'Page introuvable.');
        let bytes;
        try { bytes = await readFile(new URL(`./docs${path}`, import.meta.url)); }
        catch (error) { if (error.code === 'ENOENT') fail(404, 'Fichier introuvable.'); throw error; }
        response.writeHead(200, { 'Content-Type': mime[extname(path).toLowerCase()], 'Content-Length': bytes.length });
        response.end(request.method === 'HEAD' ? undefined : bytes);
        return;
      }
      if (request.method === 'GET' && path === '/api/status') return reply(response, 200, { orders: acceptingOrders, mail: Boolean(sendCode) });
      if (request.method === 'GET' && path === '/api/seller/orders') {
        requireSeller(request);
        return reply(response, 200, { orders: await listOrders() });
      }
      if (request.method !== 'POST') fail(405, 'Méthode non autorisée.');
      if (request.headers.origin !== origin) fail(403, 'La demande doit provenir du site de la boutique.');
      const payload = await body(request);
      switch (path) {
        case '/api/seller/code': return reply(response, 200, await requestCode());
        case '/api/seller/verify': verifyCode(request, response, payload); return reply(response, 200, { verified: true });
        case '/api/seller/logout': sessions.delete(requireSeller(request)); setSessionCookie(response, '', 0); return reply(response, 200, { signedOut: true });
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
  let sendCode = null;
  if (sender || password) {
    if (!isEmail(sender) || !isEmail(recipient) || !password) throw Error('Complète les paramètres Gmail et l’adresse du vendeur.');
    const { default: nodemailer } = await import('nodemailer');
    const smtp = nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user: sender, pass: password }, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000 });
    sendCode = (code, name) => smtp.sendMail({
      from: { name, address: sender }, to: recipient,
      subject: `Ton code vendeur — ${name}`,
      text: `Ton code de vérification est ${code}. Il expire dans 8 minutes et ne fonctionne qu’une fois. Si tu n’as pas demandé ce code, ignore ce message.`,
    });
  }
  const server = await createShop({ origin, dataDir: resolve(process.env.ORDER_DATA_DIR || 'data'), sendCode, ordersEnabled: process.env.ENABLE_ORDERS === 'true' });
  server.listen(port, host, () => console.log(`Boutique disponible sur ${origin}`));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch(error => { console.error(error.message); process.exitCode = 1; });
}
