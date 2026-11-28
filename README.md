# ATELIER 01

Exemple de boutique de marque en français avec recherche, catégories, fiches produits, choix de taille et panier. Le nom ATELIER 01, les pièces et les prix en dirhams servent à la démonstration. Le panier public simule la commande.

## Préparer ta collection

Dans `docs/assets/catalogue.json`, remplace le nom, les textes, la devise et les pièces. Chaque prix est indiqué en centimes, par exemple `44900` pour 449 DH. Pour tes propres photos, place les fichiers dans `docs/assets/` et indique un chemin comme `./assets/mon-produit.jpg` dans `image` pour chaque article. Pour la couverture, renseigne `hero.image`. Les prompts des visuels de démonstration figurent dans [VISUELS.md](VISUELS.md).

## Aperçu public

Pour publier la vitrine de démonstration sur GitHub Pages, sélectionne la branche `main` et le dossier `/docs` dans **Settings → Pages**. L’aperçu comprend les fiches et la simulation du panier. Le code et la réception de demandes utilisent le serveur Node.js décrit ci-dessous. [Guide officiel GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Espace vendeur et code e-mail

1. Avec Node.js 22.9 ou plus récent, exécute `npm install`.
2. Copie `.env.example` vers un fichier `.env` privé sur ton ordinateur. Renseigne `GMAIL_ADDRESS` et `GMAIL_APP_PASSWORD` avec les paramètres du compte Gmail qui envoie l’e-mail. Tu peux renseigner `OWNER_EMAIL` pour recevoir le code à une autre adresse. Si ce champ est vide, le code est envoyé à `GMAIL_ADDRESS`. [Mots de passe d’application Google](https://support.google.com/accounts/answer/185833?hl=fr)
3. Lance `npm start`, ouvre `http://127.0.0.1:4173`, puis **Espace vendeur → Envoyer le code**. Le code expire au bout de huit minutes et ne sert qu’une fois.
4. Pour un déploiement du serveur, démarre une seule instance Node.js, configure les mêmes valeurs dans les secrets de l’hébergeur, utilise une `PUBLIC_ORIGIN` en HTTPS et donne à `ORDER_DATA_DIR` un répertoire privé persistant. Le format de stockage convient à une petite boutique avec une seule instance. Les sessions vendeurs expirent au redémarrage.

Une fois le catalogue réel rempli, mets `example` à `false` et `ENABLE_ORDERS` à `true`. La boutique enregistre alors les demandes avec le panier et une adresse de réponse. Le vendeur les consulte après vérification. Le site ne débite pas de paiement.

`.gitignore` exclut `.env`, les autres variantes privées et le répertoire `data/`. Le serveur ne sert que la page et les ressources publiques de `docs/`.
