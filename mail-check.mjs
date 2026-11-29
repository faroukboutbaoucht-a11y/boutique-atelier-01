import { createGmail, sendTo } from './gmail.mjs';

let mail;
try {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== '--send-test')) throw Error('Utilise npm run mail:check ou npm run mail:check -- --send-test.');
  mail = await createGmail(process.env, { required: true });
  await mail.transport.verify();
  console.log('Connexion Gmail et authentification vérifiées.');
  if (args[0] === '--send-test') {
    await sendTo(mail.transport, mail.orderRecipient, {
      from: mail.sender,
      subject: 'ATELIER 01 — Test de messagerie',
      text: 'La boutique a envoyé ce message de test. Aucune commande ni donnée client n’est incluse.',
    });
    console.log('Message de test accepté par Gmail. Vérifie la boîte de réception configurée.');
  }
} catch (error) {
  const messages = {
    EAUTH: 'Gmail a refusé l’authentification. Vérifie le compte expéditeur et le mot de passe d’application.',
    ETIMEDOUT: 'Connexion à Gmail expirée. Vérifie que le serveur peut joindre le port SMTP 465.',
    ESOCKET: 'Impossible de joindre Gmail. Vérifie la connexion SMTP sortante du serveur.',
    EENVELOPE: 'Gmail a refusé le destinataire configuré.',
  };
  console.error(mail ? messages[error.code] ?? 'Le test Gmail a échoué. Vérifie la configuration privée et la connexion du serveur.' : error.message);
  process.exitCode = 1;
} finally { mail?.transport.close(); }
