import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const stockKeys = new Set(['tl', 'tr', 'bl', 'br']);
const productId = /^[a-z0-9][a-z0-9-]{0,59}$/;
const localImage = /^\.\/assets\/[a-zA-Z0-9_-]+\.(?:jpe?g|png|webp)$/i;
export const mediaPath = /^\/media\/[a-f0-9]{32}\.(jpg|png|webp)$/;
export const orderStatuses = new Set(['new', 'preparing', 'shipped', 'cancelled']);

function invalid(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

function cleanText(value, max, label, required = true) {
  const result = typeof value === 'string' ? value.trim() : '';
  if (result.length > max || (!result && required) || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(result)) invalid(`Vérifie le champ « ${label} ».`);
  return result;
}

export function validateCatalogue(value, current, revision) {
  if (!value || !Array.isArray(value.products) || value.products.length > 100) invalid('Le catalogue peut contenir jusqu’à 100 produits.');
  const name = cleanText(value.name, 70, 'nom de la boutique');
  const wordmark = cleanText(value.wordmark?.[0] || name, 32, 'logo texte');
  const accent = cleanText(value.wordmark?.[1], 12, 'accent du logo', false);
  const names = new Set();
  const products = value.products.map(product => {
    if (!product || typeof product.id !== 'string' || !productId.test(product.id) || names.has(product.id)) invalid('Les identifiants des produits doivent être valides et uniques.');
    names.add(product.id);
    if (!Number.isSafeInteger(product.price) || product.price <= 0 || product.price > 50_000_000) invalid('Indique un prix positif valide pour chaque produit.');
    if (!Array.isArray(product.sizes) || !product.sizes.length || product.sizes.length > 15) invalid('Indique entre une et quinze tailles par produit.');
    const sizes = [...new Set(product.sizes.map(size => cleanText(size, 24, 'taille')))];
    const image = cleanText(product.image, 160, 'photo', false);
    if (image && !localImage.test(image) && !mediaPath.test(image)) invalid('Ajoute une photo via l’espace vendeur ou depuis les fichiers du site.');
    if (!image && !stockKeys.has(product.quadrant)) invalid('Ajoute une photo à chaque nouveau produit.');
    return {
      id: product.id, name: cleanText(product.name, 90, 'nom du produit'), category: cleanText(product.category, 45, 'catégorie'),
      colour: cleanText(product.colour, 50, 'couleur', false), price: product.price, sizes,
      description: cleanText(product.description, 650, 'description'), active: product.active !== false,
      imageAlt: cleanText(product.imageAlt || product.name, 140, 'description de la photo'),
      ...(image ? { image } : { quadrant: product.quadrant }),
    };
  });
  return {
    ...current, name, wordmark: [wordmark, accent], revision, example: value.example !== false,
    hero: {
      ...current.hero, title: [cleanText(value.hero?.title?.[0], 75, 'titre'), cleanText(value.hero?.title?.[1], 75, 'deuxième ligne du titre', false)],
      summary: cleanText(value.hero?.summary, 220, 'texte d’accueil'), credit: name,
    },
    studio: { title: cleanText(value.studio?.title, 90, 'titre du studio'), text: cleanText(value.studio?.text, 600, 'texte du studio') },
    products,
  };
}

export async function loadCatalogue(initial, dataDir) {
  if (!dataDir) return { revision: 0, ...initial };
  try {
    const saved = JSON.parse(await readFile(join(dataDir, 'catalogue.json'), 'utf8'));
    if (!Number.isSafeInteger(saved.revision) || saved.revision < 1) invalid('Révision du catalogue invalide.');
    return validateCatalogue(saved, initial, saved.revision);
  } catch (error) {
    if (error.code === 'ENOENT') return { revision: 0, ...initial };
    throw error;
  }
}

export async function persistCatalogue(dataDir, next) {
  if (!dataDir) invalid('Configure le dossier de données du serveur.', 503);
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  const temporary = join(dataDir, `catalogue-${randomBytes(10).toString('hex')}.tmp`);
  try {
    await writeFile(temporary, `${JSON.stringify(next, null, 2)}\n`, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    await rename(temporary, join(dataDir, 'catalogue.json'));
  } finally {
    await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error; });
  }
}

export async function savePhoto(dataDir, { encoded }) {
  if (!dataDir) invalid('Configure le dossier de données du serveur.', 503);
  if (typeof encoded !== 'string' || encoded.length > 819_200 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) invalid('Choisis une photo JPEG, PNG ou WebP de 600 Ko maximum.');
  const photo = Buffer.from(encoded, 'base64');
  let extension;
  if (photo.length >= 20 && photo[0] === 255 && photo[1] === 216 && photo[2] === 255 && photo.at(-2) === 255 && photo.at(-1) === 217) extension = 'jpg';
  else if (photo.length >= 45 && photo.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) && photo.toString('ascii', 12, 16) === 'IHDR') extension = 'png';
  else if (photo.length >= 20 && photo.toString('ascii', 0, 4) === 'RIFF' && photo.toString('ascii', 8, 12) === 'WEBP') extension = 'webp';
  if (!extension) invalid('Ce fichier ne ressemble pas à une photo JPEG, PNG ou WebP.');
  const directory = join(dataDir, 'media');
  const filename = `${randomBytes(16).toString('hex')}.${extension}`;
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(join(directory, filename), photo, { flag: 'wx', mode: 0o600 });
  return { path: `/media/${filename}` };
}
