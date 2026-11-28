# ATELIER 01

Exemple de boutique de marque en français avec recherche, catégories, fiches produits, choix de taille, panier et formulaire de livraison. Le nom ATELIER 01, les pièces et les prix en dirhams servent à la démonstration. La section **Films** présente trois clips muets au format MP4 réalisés à partir des visuels du lookbook.

## Préparer ta collection

Dans `docs/assets/catalogue.json`, remplace le nom, les textes, la devise et les pièces. Chaque prix est indiqué en centimes, par exemple `44900` pour 449 DH. Pour tes propres photos, place les fichiers dans `docs/assets/` et indique un chemin comme `./assets/mon-produit.jpg` dans `image` pour chaque article. Pour la couverture, renseigne `hero.image`. Les prompts des visuels de démonstration figurent dans [VISUELS.md](VISUELS.md).

## Aperçu public

Pour publier la vitrine de démonstration sur GitHub Pages, sélectionne la branche `main` et le dossier `/docs` dans **Settings → Pages**. L’aperçu permet de tester le panier et le formulaire avec des coordonnées fictives. Pour recevoir de vraies commandes, déploie le serveur Node.js sur un hébergement qui autorise la vente et la connexion SMTP sortante. [Limites de GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)

## Espace vendeur et code e-mail

1. Avec Node.js 22.9 ou plus récent, exécute `npm install`.
2. Copie `.env.example` vers un fichier `.env` privé sur ton ordinateur. Renseigne `GMAIL_ADDRESS` et `GMAIL_APP_PASSWORD` pour authentifier le compte expéditeur. Configure `ORDER_EMAIL` avec l’adresse qui doit recevoir chaque commande. `OWNER_EMAIL` permet de choisir où recevoir le code vendeur. Par défaut, le code est envoyé à `GMAIL_ADDRESS` et les commandes à `OWNER_EMAIL` si ce dernier est renseigné. [Mots de passe d’application Google](https://support.google.com/accounts/answer/185833?hl=fr)
3. Lance `npm start`, ouvre `http://127.0.0.1:4173`, puis **Espace vendeur → Envoyer le code**. Le code expire au bout de huit minutes et ne sert qu’une fois.
4. Pour un déploiement du serveur, démarre une seule instance Node.js, configure les mêmes valeurs dans les secrets de l’hébergeur, utilise une `PUBLIC_ORIGIN` en HTTPS et donne à `ORDER_DATA_DIR` un répertoire privé persistant. Le format de stockage convient à une petite boutique avec une seule instance. Les sessions vendeurs expirent au redémarrage.

Une fois le catalogue réel rempli, mets `example` à `false` et `ENABLE_ORDERS` à `true`. La boutique enregistre la commande, recalcule ses prix côté serveur et envoie un récapitulatif avec les coordonnées de livraison à `ORDER_EMAIL`. Si la messagerie ne confirme pas l’envoi, la commande reste disponible dans l’espace vendeur et le bouton **Renvoyer l’e-mail** permet de réessayer. Le formulaire sert à transmettre une demande de commande.

`.gitignore` exclut `.env`, les autres variantes privées et le répertoire `data/`. Le serveur ne sert que la page et les ressources publiques de `docs/`.
