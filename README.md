# ATELIER 01

Boutique de marque en français avec 49 pièces. Le nom ATELIER 01, les produits illustrés et les prix en dirhams servent à la démonstration.

- **Collection** propose la recherche, les catégories, le tri par prix, les fiches partageables et le panier. Un lien comme `collection.html?produit=tee-trame` ouvre directement une fiche.
- **Lookbook** réunit six clips muets, chacun avec une page dédiée et des liens vers les pièces. Un lien comme `lookbook.html?film=heure-bleue` sélectionne un clip dans le lecteur commun.
- **Le studio** présente deux silhouettes et renvoie vers les pièces correspondantes. Les textes de marque et les noms de produit viennent du catalogue.
- **Aide** propose le guide des tailles et les réponses sur le panier et la livraison. **Assistant** utilise un classifieur supervisé dans le navigateur pour repérer l’intention d’une question et chercher dans le catalogue. Il s’appuie sur des réponses prédéfinies pour les informations commerciales.

Les rayons, les pages éditoriales de pièces et de films, l’aide et le gabarit `produit.html` sont générés par `node build-pages.mjs`. Chaque pièce a une adresse partageable, par exemple `produit.html?produit=cargo-nuit`. Les fichiers HTML générés font partie du dépôt pour permettre leur publication directe. Les contenus éditoriaux et les correspondances entre films et pièces figurent dans `docs/assets/pages-data.mjs`.

Les pages publiques utilisent du HTML, du CSS et des modules JavaScript natifs. GitHub Pages sert `docs/`. Sur le serveur Node.js, les mêmes pages chargent le catalogue publié et le panier appelle le serveur de commandes. Les trois nouveaux films peuvent être régénérés avec FFmpeg et `node build-lookbook.mjs`.

## Préparer ta marque dans l’espace vendeur

- **Personnalisation** permet de changer le nom, le logo texte, les titres et le texte du studio.
- **Catalogue** permet d’ajouter ou de modifier un produit, son prix, ses tailles et sa photo, ou de le masquer. Clique sur le nom de la boutique pour retrouver la vitrine et actualise-la après un changement.
- **Commandes** affiche les coordonnées et les articles dans le détail. Le vendeur peut filtrer la liste et mettre à jour le statut d’une commande.

Sur GitHub Pages, l’espace vendeur contient des commandes fictives et permet d’essayer ces actions pendant la visite. Sur le serveur Node.js, les changements sont enregistrés dans le dossier privé `ORDER_DATA_DIR` après connexion par code.

Le fichier `docs/assets/catalogue.json` sert de catalogue de départ. Chaque prix y est indiqué en centimes, par exemple `44900` pour 449 DH. Pour remplacer la couverture du lookbook, place la nouvelle photo dans `docs/assets/` et renseigne `hero.image` dans ce fichier. Les prompts des visuels de démonstration figurent dans [VISUELS.md](VISUELS.md).

## Aperçu public

Pour publier la vitrine de démonstration sur GitHub Pages, sélectionne la branche `main` et le dossier `/docs` dans **Settings → Pages**. L’aperçu permet de tester le panier et le formulaire avec des coordonnées fictives. Pour recevoir de vraies commandes, déploie le serveur Node.js sur un hébergement qui autorise la vente et la connexion SMTP sortante. [Limites de GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)

## Espace vendeur et code e-mail

1. Avec Node.js 22.9 ou plus récent, exécute `npm install`.
2. Copie `.env.example` vers un fichier `.env` privé sur ton ordinateur. Renseigne `GMAIL_ADDRESS` et `GMAIL_APP_PASSWORD` pour authentifier le compte expéditeur. Configure `ORDER_EMAIL` avec l’adresse qui doit recevoir chaque commande. `OWNER_EMAIL` permet de choisir où recevoir le code vendeur. Par défaut, le code est envoyé à `GMAIL_ADDRESS` et les commandes à `OWNER_EMAIL` si ce dernier est renseigné. [Mots de passe d’application Google](https://support.google.com/accounts/answer/185833?hl=fr)
3. Lance `npm start`, ouvre `http://127.0.0.1:4173`, puis **Espace vendeur → Envoyer le code**. Le code expire au bout de huit minutes et ne sert qu’une fois.
4. Pour un déploiement du serveur, démarre une seule instance Node.js, configure les mêmes valeurs dans les secrets de l’hébergeur, utilise une `PUBLIC_ORIGIN` en HTTPS et donne à `ORDER_DATA_DIR` un répertoire privé persistant. Le format de stockage convient à une petite boutique avec une seule instance. Les sessions vendeurs expirent au redémarrage.

`npm run mail:check` teste la connexion Gmail et son authentification sans publier les paramètres ni envoyer de message. Pour envoyer volontairement un message de vérification à l’adresse de réception des commandes, utilise `npm run mail:check -- --send-test`. Cette commande sert à vérifier la réception chez le vendeur avec un message sans coordonnées client.

Une fois le catalogue réel rempli, désactive **Catalogue de démonstration** dans **Personnalisation** et mets `ENABLE_ORDERS` à `true` sur ton serveur. La boutique enregistre la commande, contrôle ses prix côté serveur et envoie un récapitulatif avec les coordonnées de livraison à `ORDER_EMAIL`. Si l’envoi reste en attente, le bouton **Renvoyer le récapitulatif** permet de réessayer. Le formulaire transmet une demande de commande et le site ne débite pas de paiement.

Sauvegarde régulièrement le dossier `ORDER_DATA_DIR` avec un accès privé. Il contient le catalogue enregistré, les photos, les commandes et leurs statuts. Garde les secrets d’hébergement séparés de cette sauvegarde et du dépôt.

`.gitignore` exclut `.env`, les autres variantes privées et le répertoire `data/`. Le serveur ne sert que la page et les ressources publiques de `docs/`.
