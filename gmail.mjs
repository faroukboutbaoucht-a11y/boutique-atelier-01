const emailPattern = /^[^\s@,;<>]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

export const isEmail = value => typeof value === 'string' && value.length <= 254 && emailPattern.test(value);

export function readMailConfiguration(env, { required = false } = {}) {
  const sender = env.GMAIL_ADDRESS?.trim();
  const password = env.GMAIL_APP_PASSWORD?.replace(/\s+/g, '');
  if (!sender && !password && !required) return null;
  if (!sender || !password) throw Error('Renseigne GMAIL_ADDRESS et GMAIL_APP_PASSWORD dans la configuration privée.');
  const verificationRecipient = env.OWNER_EMAIL?.trim() || sender;
  const orderRecipient = env.ORDER_EMAIL?.trim() || verificationRecipient;
  if (![sender, verificationRecipient, orderRecipient].every(isEmail)) throw Error('Vérifie le format des adresses dans la configuration privée.');
  return { sender, password, verificationRecipient, orderRecipient };
}

export async function createGmail(env, options) {
  const config = readMailConfiguration(env, options);
  if (!config) return null;
  const { sender, password, verificationRecipient, orderRecipient } = config;
  const { default: nodemailer } = await import('nodemailer');
  const transport = nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 465, secure: true,
    auth: { user: sender, pass: password },
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000,
  });
  return { sender, verificationRecipient, orderRecipient, transport };
}

export async function sendTo(transport, recipient, message) {
  const info = await transport.sendMail({ ...message, to: recipient });
  if (!info.accepted?.some(address => String(address).toLowerCase() === recipient.toLowerCase())) throw Error('La messagerie n’a pas accepté le message.');
}
