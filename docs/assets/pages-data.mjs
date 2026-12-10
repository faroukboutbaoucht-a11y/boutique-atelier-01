export const categories = [
  { id: 'vetements', title: 'Vêtements', photo: 'hero', intro: 'Tee-shirts, sweats, pantalons et shorts. Compare les coupes et compose une silhouette du haut au bas.' },
  { id: 'accessoires', title: 'Accessoires', photo: 'editorial-detail', intro: 'Casquettes, bonnets, sacs et accessoires pour compléter une tenue ou retrouver une pièce du lookbook.' },
];

export const piecePages = {
  'sweat-brut': { category: 'vetements', film: 'heure-bleue', fit: 'Pour comparer le volume, prends la largeur à plat d’un sweat que tu portes déjà.' },
  'tee-trame': { category: 'vetements', film: 'ivoire', fit: 'Compare la largeur sous les bras et la longueur avec un tee-shirt dont tu aimes la coupe.' },
  'casquette-angle': { category: 'accessoires', film: 'accessoires', fit: 'Mesure le tour de tête au-dessus des sourcils avant de vérifier la plage de réglage.' },
  'sac-volume': { category: 'accessoires', film: 'ivoire', fit: 'Mesure les objets que tu souhaites transporter et vérifie la largeur du sac et de son ouverture.' },
};

export const films = [
  { id: 'casablanca', title: 'Casablanca, en mouvement', theme: 'Silhouettes', description: 'Trois plans passent d’une rue ensoleillée à un parking à la tombée du jour. Observe les tons ivoire et noir dans les deux lumières.', pieces: ['tee-trame', 'sweat-brut'] },
  { id: 'heure-bleue', title: 'L’heure bleue', theme: 'Silhouettes', description: 'Un cadrage resserré sur un sweat charbon et un cargo olive dans un parking à la tombée du jour. La lumière ambrée souligne le contour du sweat.', pieces: ['sweat-brut'] },
  { id: 'ivoire', title: 'Le grain de l’ivoire', theme: 'Matières', description: 'Un montage de détails suit les plis du jersey ivoire, les anses du sac et le contraste entre les deux tissus.', pieces: ['tee-trame', 'sac-volume'] },
  { id: 'rue', title: 'En tenue pour la rue', theme: 'Silhouettes', description: 'Un plan s’approche d’une silhouette au sweat noir et au cargo olive. Les lignes du parking guident le regard vers la tenue.', pieces: ['sweat-brut'] },
  { id: 'coupes', title: 'Coupes et matières', theme: 'Matières', description: 'Deux plans rapprochés montrent le sweat à capuche et le tee-shirt ivoire. Compare le volume des manches et la façon dont le tissu retombe.', pieces: ['sweat-brut', 'tee-trame'] },
  { id: 'accessoires', title: 'Les accessoires', theme: 'Accessoires', description: 'Le cadrage montre la visière incurvée de la casquette olive puis les larges anses du sac noir en toile.', pieces: ['casquette-angle', 'sac-volume'] },
];

export const additionalPages = [
  ...categories.map(({ id }) => id),
  ...Object.keys(piecePages).map(id => `piece-${id}`),
  ...films.map(({ id }) => `film-${id}`),
  'aide', 'guide-des-tailles', 'questions-frequentes', 'produit', 'assistant',
];
