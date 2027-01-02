// Collection de 16 illustrations vectorielles « architecture d'intérieur ».
// Chaque scène est dessinée dans un repère 96 × 72, sans texte ni personnage.
// Le cadrage s'adapte à chaque taille par preserveAspectRatio="slice" et les
// angles arrondis sont proportionnels via les classes .proj-art-* (style.css).
//
// L'illustration d'un projet dérive de son identifiant permanent (stable dans
// toutes les vues et après actualisation) ; un choix manuel est mémorisé dans
// le navigateur (localStorage), le backend et SQLite restant inchangés.

const P = {
  terracotta: "#C4704F",
  terracottaFonce: "#A85A3E",
  sauge: "#9CAF88",
  saugeFonce: "#7D9270",
  ocre: "#D9A441",
  ocreFonce: "#B9852F",
  bois: "#B98A5E",
  boisFonce: "#96693F",
  bleu: "#33506B",
  bleuFonce: "#263D52",
  rose: "#DFB0A6",
  roseFonce: "#C9968C",
  ecru: "#F6F0E4",
  encre: "#4A3B2F",
  blanc: "#FBF7EE",
} as const;

const rect = (x: number, y: number, w: number, h: number, fill: string, rx = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}"${rx ? ` rx="${rx}"` : ""} fill="${fill}"/>`;
const circle = (cx: number, cy: number, r: number, fill: string, extra = "") =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"${extra}/>`;
const ellipse = (cx: number, cy: number, rx: number, ry: number, fill: string) =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}"/>`;
const cord = (x: number, y2: number, color: string = P.encre) => rect(x, 0, 1.4, y2, color);
const dome = (cx: number, cy: number, r: number, fill: string) =>
  `<path d="M${cx - r} ${cy} A${r} ${r} 0 0 1 ${cx + r} ${cy} Z" fill="${fill}"/>`;
const arch = (x: number, y: number, w: number, h: number, fill: string) =>
  `<path d="M${x} ${y + h} L${x} ${y + w / 2} A${w / 2} ${w / 2} 0 0 1 ${x + w} ${y + w / 2} L${x + w} ${y + h} Z" fill="${fill}"/>`;
const glow = (cx: number, cy: number, r: number, fill: string) =>
  circle(cx, cy, r, fill, ' opacity=".16"');
const plant = (x: number, y: number, pot: string, leaf: string) =>
  rect(x - 4, y - 6, 8, 6, pot, 1) +
  ellipse(x - 3.5, y - 10, 3, 5, leaf) +
  ellipse(x + 3.5, y - 10, 3, 5, leaf) +
  ellipse(x, y - 13.5, 3, 5.5, leaf);
const fauteuil = (x: number, y: number, fill: string, dark: string) =>
  rect(x, y, 16, 14, dark, 5) +
  rect(x - 2, y + 12, 20, 6, fill, 3) +
  rect(x + 1, y + 18, 3, 6, P.boisFonce) +
  rect(x + 12, y + 18, 3, 6, P.boisFonce);
const chaise = (x: number, y: number, fill: string) =>
  rect(x, y, 5, 4, fill, 1.5) + rect(x, y + 4, 5, 6, fill, 2);
const bouteille = (x: number, y: number, h: number, fill: string) =>
  rect(x, y, 3, h, fill, 1) + rect(x + 1, y - 2, 1, 2, fill);
const lunette = (cx: number, cy: number, fill: string) =>
  circle(cx - 3, cy, 2.6, P.blanc) +
  circle(cx + 3, cy, 2.6, P.blanc) +
  rect(cx - 1, cy - 0.7, 2, 1.4, fill);

// 1. Salon : canapé, suspension et tableau abstrait.
const salon =
  rect(0, 0, 96, 72, "#E7D9C0") +
  rect(0, 58, 96, 14, "#D8C6A4") +
  rect(12, 10, 18, 22, P.blanc, 2) +
  `<path d="M15 28 Q21 13 27 28" stroke="${P.terracotta}" stroke-width="2.5" fill="none"/>` +
  circle(25, 16, 2.5, P.bleu) +
  cord(66, 13) +
  dome(66, 16, 6, P.ocre) +
  circle(66, 18.5, 2, P.blanc) +
  glow(66, 20, 7, P.ocre) +
  rect(28, 34, 44, 12, P.saugeFonce, 4) +
  rect(28, 44, 44, 14, P.sauge, 4) +
  rect(32, 36, 12, 8, P.ecru, 3) +
  rect(47, 36, 12, 8, P.ecru, 3) +
  rect(61, 36, 8, 8, P.rose, 3) +
  rect(32, 58, 3, 3, P.boisFonce) +
  rect(65, 58, 3, 3, P.boisFonce) +
  ellipse(48, 63, 10, 3, P.bois) +
  rect(47, 63, 2, 5, P.boisFonce) +
  plant(84, 58, P.terracotta, P.saugeFonce);

// 2. Cuisine : îlot central et façades en bois.
const cuisine =
  rect(0, 0, 96, 72, P.ecru) +
  rect(0, 58, 96, 14, "#E3D9C4") +
  rect(6, 8, 84, 24, P.boisFonce, 2) +
  [8, 18, 28, 38, 48, 58, 68, 78].map((x) => rect(x, 10, 9, 20, P.bois, 1)).join("") +
  rect(4, 32, 88, 4, P.blanc, 1) +
  ellipse(20, 30, 5, 2, P.terracotta) +
  rect(60, 28, 8, 4, P.sauge, 1) +
  cord(40, 20) +
  dome(40, 24, 5.5, P.terracotta) +
  circle(40, 26.5, 1.8, P.blanc) +
  glow(40, 28, 7, P.terracotta) +
  cord(56, 20) +
  dome(56, 24, 5.5, P.terracotta) +
  circle(56, 26.5, 1.8, P.blanc) +
  glow(56, 28, 7, P.terracotta) +
  rect(30, 46, 36, 12, P.boisFonce, 2) +
  [38, 46, 54, 62].map((x) => rect(x, 48, 1.5, 8, "#7E5836")).join("") +
  rect(27, 41, 42, 5, P.blanc, 2) +
  ellipse(44, 39.5, 6, 2, P.sauge) +
  rect(58, 37, 7, 3, P.bois, 1) +
  circle(74, 50, 4, P.terracotta) +
  rect(73, 54, 2, 3, P.encre) +
  ellipse(74, 58, 4, 1.5, P.encre);

// 3. Chambre : tête de lit et luminaires.
const chambre =
  rect(0, 0, 96, 72, "#F0DCD5") +
  rect(0, 58, 96, 14, "#E0C4BA") +
  rect(23, 19, 2, 7, P.encre) +
  circle(24, 17, 3, P.ocre) +
  glow(24, 17, 5, P.ocre) +
  rect(71, 19, 2, 7, P.encre) +
  circle(72, 17, 3, P.ocre) +
  glow(72, 17, 5, P.ocre) +
  rect(30, 26, 36, 22, P.bois, 6) +
  rect(26, 48, 44, 10, P.ecru, 3) +
  rect(30, 40, 15, 8, P.blanc, 3) +
  rect(47, 40, 15, 8, P.blanc, 3) +
  rect(26, 52, 44, 6, P.sauge, 2) +
  rect(14, 48, 10, 10, P.boisFonce, 2) +
  rect(17, 40, 2, 8, P.encre) +
  dome(18, 40, 4, P.ocre);

// 4. Salle de bains : miroir arrondi et meuble vasque.
const salleDeBains =
  rect(0, 0, 96, 72, "#DCE5D3") +
  rect(0, 58, 96, 14, "#C6D3BA") +
  circle(46, 20, 11, P.blanc) +
  circle(46, 20, 8.5, "#C9D8E0") +
  arch(74, 24, 14, 34, P.blanc) +
  rect(78, 33, 6, 15, P.terracotta, 2) +
  rect(30, 38, 36, 4, P.blanc, 2) +
  rect(32, 42, 32, 16, P.bois, 3) +
  rect(35, 45, 26, 1.5, P.boisFonce) +
  ellipse(46, 36, 7, 3, P.blanc) +
  rect(45, 29, 2.5, 6, P.encre, 1) +
  ellipse(46, 63, 14, 3, P.ecru);

// 5. Cabinet médical : bureau et fauteuils.
const cabinet =
  rect(0, 0, 96, 72, "#DCE4EA") +
  rect(0, 58, 96, 14, "#C9D4DE") +
  rect(56, 12, 30, 3, P.bois, 1) +
  circle(63, 8.5, 3, P.terracotta) +
  rect(70, 5, 5, 7, P.sauge, 1) +
  circle(79, 8.5, 3, P.ocre) +
  fauteuil(16, 34, P.terracotta, P.terracottaFonce) +
  fauteuil(64, 34, P.sauge, P.saugeFonce) +
  ellipse(48, 62, 15, 4, "#E7D9C0") +
  rect(43, 30, 11, 12, P.bleu, 3) +
  rect(32, 42, 33, 4, P.blanc, 1) +
  rect(34, 46, 29, 12, P.bois, 1) +
  rect(37, 49, 23, 1.5, P.boisFonce) +
  rect(48, 42, 2, 4, P.encre) +
  rect(38, 38, 7, 4, P.ecru, 1);

// 6. Salle d'attente : banquette et végétation.
const attente =
  rect(0, 0, 96, 72, "#EFDDB8") +
  rect(0, 58, 96, 14, "#E0C893") +
  circle(30, 14, 5, P.terracotta) +
  circle(48, 12, 6, P.ocre) +
  circle(66, 14, 5, P.sauge) +
  rect(14, 30, 68, 10, P.bleuFonce, 4) +
  rect(18, 32, 14, 7, P.ecru, 3) +
  rect(36, 32, 14, 7, P.rose, 3) +
  rect(54, 32, 14, 7, P.blanc, 3) +
  rect(14, 40, 68, 10, P.bleu, 4) +
  rect(14, 50, 68, 8, P.bleuFonce, 2) +
  ellipse(48, 62, 11, 3, P.bois) +
  rect(46, 62, 4, 6, P.boisFonce) +
  ellipse(48, 68, 6, 1.5, P.boisFonce) +
  plant(14, 70, P.terracotta, P.saugeFonce) +
  plant(82, 70, P.ocreFonce, P.saugeFonce);

// 7. Accueil médical : banque d'accueil arrondie.
const accueil =
  rect(0, 0, 96, 72, "#DCE4EA") +
  rect(0, 58, 96, 14, "#C9D4DE") +
  arch(20, 14, 14, 20, P.blanc) +
  arch(41, 14, 14, 20, P.blanc) +
  arch(62, 14, 14, 20, P.blanc) +
  circle(27, 27, 3, P.terracotta) +
  rect(45, 23, 5, 5, P.sauge, 1) +
  circle(69, 27, 3, P.ocre) +
  rect(40, 0, 1.2, 8, P.encre) +
  rect(56, 0, 1.2, 8, P.encre) +
  rect(34, 8, 28, 3, P.encre, 1.5) +
  `<path d="M22 58 L22 44 Q22 36 30 36 L66 36 Q74 36 74 44 L74 58 Z" fill="${P.bois}"/>` +
  [30, 38, 46, 54, 62].map((x) => rect(x, 42, 1.5, 16, P.boisFonce)).join("") +
  rect(18, 32, 60, 5, P.blanc, 2.5) +
  rect(24, 28, 8, 4, P.ecru, 1) +
  circle(80, 50, 4, P.terracotta) +
  rect(79, 54, 2, 3, P.encre) +
  ellipse(80, 58, 4, 1.5, P.encre);

// 8. Boutique de vêtements : portants.
const boutique =
  rect(0, 0, 96, 72, "#DFB0A6") +
  rect(0, 58, 96, 14, "#CB978C") +
  rect(42, 10, 12, 20, P.ecru, 6) +
  rect(44, 12, 8, 16, "#D8E0E4", 5) +
  rect(16, 20, 1.6, 38, P.encre) +
  rect(34, 20, 1.6, 38, P.encre) +
  rect(14, 22, 24, 1.6, P.encre) +
  rect(17, 24, 5, 16, P.terracotta, 2) +
  rect(23, 24, 5, 14, P.sauge, 2) +
  rect(29, 24, 5, 17, P.bleu, 2) +
  rect(62, 20, 1.6, 38, P.encre) +
  rect(80, 20, 1.6, 38, P.encre) +
  rect(60, 22, 24, 1.6, P.encre) +
  rect(63, 24, 5, 15, P.ocre, 2) +
  rect(69, 24, 5, 17, P.rose, 2) +
  rect(75, 24, 5, 13, P.ecru, 2) +
  rect(40, 44, 16, 3, P.bois, 1) +
  rect(42, 38, 12, 3, P.ecru, 1) +
  rect(43, 33, 10, 3, P.blanc, 1) +
  rect(41, 47, 2, 11, P.boisFonce) +
  rect(53, 47, 2, 11, P.boisFonce);

// 9. Magasin d'optique : présentoirs muraux.
const optique =
  rect(0, 0, 96, 72, "#E9DFC9") +
  rect(0, 58, 96, 14, "#D8CBAF") +
  circle(24, 4, 2, P.ocre) +
  circle(72, 4, 2, P.ocre) +
  rect(10, 8, 34, 32, "#E7D9C0", 3) +
  rect(52, 8, 34, 32, "#DCC9A8", 3) +
  lunette(18, 16, P.bleu) +
  lunette(32, 16, P.terracotta) +
  lunette(18, 27, P.encre) +
  lunette(32, 27, P.bleu) +
  lunette(18, 37, P.terracotta) +
  lunette(32, 37, P.encre) +
  lunette(60, 16, P.ocreFonce) +
  lunette(74, 16, P.saugeFonce) +
  lunette(60, 27, P.bleu) +
  lunette(74, 27, P.terracotta) +
  lunette(60, 37, P.saugeFonce) +
  lunette(74, 37, P.ocreFonce) +
  rect(28, 42, 40, 4, P.blanc, 2) +
  rect(30, 46, 36, 12, P.bois, 2) +
  rect(38, 37, 2, 5, P.boisFonce) +
  circle(39, 35, 2.5, P.blanc) +
  rect(56, 37, 2, 5, P.boisFonce) +
  circle(57, 35, 2.5, P.blanc);

// 10. Showroom : mobilier sur mesure.
const showroom =
  rect(0, 0, 96, 72, "#E5C98F") +
  rect(0, 58, 96, 14, "#D4B36E") +
  circle(22, 18, 10, P.terracotta) +
  circle(22, 18, 6, "#E5C98F") +
  `<path d="M12 58 Q12 26 32 26" stroke="${P.encre}" stroke-width="1.6" fill="none"/>` +
  dome(32, 29, 6, P.ocre) +
  circle(32, 31.5, 2, P.blanc) +
  glow(32, 33, 8, P.ocre) +
  rect(44, 12, 20, 26, P.bois, 2) +
  rect(46, 19, 16, 1.5, P.boisFonce) +
  rect(46, 27, 16, 1.5, P.boisFonce) +
  circle(50, 16, 2, P.terracotta) +
  rect(56, 13, 3, 5, P.sauge, 1) +
  circle(62, 24, 2, P.ocre) +
  rect(48, 30, 3, 6, P.ecru, 1) +
  rect(54, 31, 3, 5, P.bleu, 1) +
  rect(34, 42, 10, 5, P.rose, 2) +
  rect(64, 42, 8, 5, P.ecru, 2) +
  rect(34, 46, 26, 8, P.bleu, 3) +
  rect(62, 46, 14, 8, P.bleu, 3) +
  rect(34, 54, 42, 4, P.bleuFonce, 1) +
  ellipse(82, 52, 5, 2, P.bois) +
  rect(81, 52, 2, 6, P.boisFonce) +
  circle(82, 47, 2.5, P.terracotta) +
  rect(30, 61, 44, 6, P.ecru, 3);

// 11. Restaurant : banquette et tables.
const restaurant =
  rect(0, 0, 96, 72, "#C9A87C") +
  rect(0, 58, 96, 14, "#B08F63") +
  cord(58, 11) +
  dome(58, 14, 4, P.encre) +
  circle(58, 16, 1.5, P.ocre) +
  cord(70, 9) +
  dome(70, 12, 4, P.encre) +
  circle(70, 14, 1.5, P.ocre) +
  cord(80, 11) +
  dome(80, 14, 4, P.encre) +
  circle(80, 16, 1.5, P.ocre) +
  rect(12, 28, 34, 9, P.bleuFonce, 4) +
  rect(15, 30, 9, 6, P.rose, 2) +
  rect(26, 30, 9, 6, P.ecru, 2) +
  rect(37, 30, 7, 6, P.blanc, 2) +
  rect(12, 37, 34, 9, P.bleu, 4) +
  rect(12, 46, 34, 12, P.bleuFonce, 2) +
  ellipse(62, 44, 8, 3, P.blanc) +
  ellipse(62, 43, 2.5, 1, P.terracotta) +
  rect(61, 44, 2.5, 11, P.boisFonce) +
  ellipse(62, 56, 5, 1.5, P.boisFonce) +
  chaise(50, 38, P.terracotta) +
  ellipse(80, 52, 7, 2.5, P.blanc) +
  ellipse(80, 51, 2, 0.9, P.sauge) +
  rect(79, 52, 2.5, 6, P.boisFonce) +
  chaise(70, 44, P.sauge);

// 12. Café : comptoir et suspensions.
const cafe =
  rect(0, 0, 96, 72, "#D3BE9C") +
  rect(0, 58, 96, 14, "#BFA87F") +
  cord(20, 13) +
  dome(20, 16, 4.5, P.terracotta) +
  cord(34, 11) +
  dome(34, 14, 4.5, P.terracotta) +
  cord(48, 13) +
  dome(48, 16, 4.5, P.terracotta) +
  rect(66, 20, 22, 3, P.bois, 1) +
  circle(71, 17, 2.5, P.blanc) +
  circle(78, 17, 2.5, P.blanc) +
  circle(85, 17, 2.5, P.blanc) +
  `<path d="M18 22 Q20 19 18 16 M24 22 Q26 19 24 16" stroke="${P.ecru}" stroke-width="1.2" fill="none" opacity=".8"/>` +
  rect(14, 26, 14, 9, P.encre, 2) +
  rect(16, 29, 4, 3, P.ocre, 1) +
  rect(22, 29, 4, 3, P.blanc, 1) +
  rect(8, 35, 56, 5, P.blanc, 2) +
  rect(10, 40, 52, 18, P.boisFonce, 2) +
  [18, 26, 34, 42, 50].map((x) => rect(x, 42, 1.5, 14, "#7E5836")).join("") +
  circle(30, 60, 4.5, P.sauge) +
  rect(29, 64, 2, 5, P.encre) +
  ellipse(30, 70, 5, 1.5, P.encre) +
  circle(46, 62, 4.5, P.rose) +
  rect(45, 66, 2, 4, P.encre) +
  ellipse(46, 71, 5, 1.5, P.encre);

// 13. Bar : étagères et tabourets hauts.
const bar =
  rect(0, 0, 96, 72, P.bleuFonce) +
  rect(0, 58, 96, 14, "#1E3040") +
  cord(30, 9, "#8A6A4F") +
  circle(30, 12, 3.5, P.ocre) +
  glow(30, 12, 7, P.ocre) +
  cord(66, 7, "#8A6A4F") +
  circle(66, 10, 3.5, P.ocre) +
  glow(66, 10, 7, P.ocre) +
  rect(12, 12, 72, 3, "#3A5670", 1) +
  bouteille(16, 5, 7, P.ocre) +
  bouteille(24, 6, 6, P.terracotta) +
  bouteille(32, 4, 8, P.rose) +
  bouteille(40, 6, 6, P.sauge) +
  bouteille(48, 5, 7, P.ecru) +
  bouteille(56, 6, 6, P.ocre) +
  bouteille(64, 4, 8, P.terracotta) +
  bouteille(72, 6, 6, P.rose) +
  rect(12, 24, 72, 3, "#3A5670", 1) +
  bouteille(20, 18, 6, P.sauge) +
  bouteille(28, 17, 7, P.ecru) +
  bouteille(36, 19, 5, P.ocre) +
  bouteille(44, 17, 7, P.terracotta) +
  bouteille(52, 18, 6, P.rose) +
  bouteille(60, 17, 7, P.sauge) +
  bouteille(68, 19, 5, P.ecru) +
  rect(8, 44, 80, 5, P.bois, 1) +
  rect(8, 49, 80, 9, P.bleu, 1) +
  ellipse(24, 60, 5, 2, P.terracotta) +
  rect(23, 62, 2, 7, "#8A6A4F") +
  ellipse(24, 70, 4, 1.5, "#8A6A4F") +
  ellipse(48, 61, 5, 2, P.ocre) +
  rect(47, 63, 2, 6, "#8A6A4F") +
  ellipse(48, 70, 4, 1.5, "#8A6A4F") +
  ellipse(72, 60, 5, 2, P.rose) +
  rect(71, 62, 2, 7, "#8A6A4F") +
  ellipse(72, 70, 4, 1.5, "#8A6A4F");

// 14. Bureau contemporain : bibliothèque.
const bureau =
  rect(0, 0, 96, 72, "#C9D6BE") +
  rect(0, 58, 96, 14, "#B3C2A6") +
  rect(16, 10, 20, 14, P.ecru, 2) +
  `<path d="M18 22 Q26 12 34 22" stroke="${P.saugeFonce}" stroke-width="2" fill="none"/>` +
  circle(30, 14, 2.5, P.ocre) +
  rect(60, 8, 28, 50, P.bois, 2) +
  rect(62, 18, 24, 2, P.boisFonce) +
  rect(62, 30, 24, 2, P.boisFonce) +
  rect(62, 42, 24, 2, P.boisFonce) +
  rect(64, 12, 3, 6, P.terracotta) +
  rect(68, 13, 3, 5, P.bleu) +
  rect(72, 11, 3, 7, P.ocre) +
  rect(76, 13, 3, 5, P.rose) +
  rect(80, 12, 3, 6, P.ecru) +
  rect(64, 24, 3, 6, P.saugeFonce) +
  rect(69, 25, 3, 5, P.terracotta) +
  rect(74, 23, 3, 7, P.ecru) +
  rect(79, 25, 3, 5, P.bleu) +
  circle(66, 38, 3, P.ocre) +
  rect(74, 36, 3, 6, P.rose) +
  rect(79, 37, 3, 5, P.sauge) +
  rect(24, 40, 14, 3, P.terracotta, 1.5) +
  rect(26, 32, 10, 8, P.terracotta, 3) +
  rect(12, 43, 36, 4, P.blanc, 1) +
  rect(20, 38, 9, 5, P.encre, 1) +
  rect(19, 41, 11, 2, P.blanc, 0.5) +
  rect(16, 47, 28, 7, P.bois, 1) +
  rect(14, 47, 2, 11, P.boisFonce) +
  rect(44, 47, 2, 11, P.boisFonce) +
  rect(30, 43, 2, 4, P.encre) +
  plant(8, 70, P.terracotta, P.saugeFonce);

// 15. Hall d'accueil : arche et fauteuil.
const hall =
  rect(0, 0, 96, 72, "#B9C6D2") +
  rect(0, 58, 96, 14, "#A5B3C0") +
  circle(17, 24, 5.5, P.blanc) +
  circle(17, 24, 4, "#B9C6D2") +
  arch(32, 10, 34, 48, "#DCE4EA") +
  arch(38, 18, 22, 40, P.bleu) +
  rect(42, 44, 14, 3, P.bois, 1) +
  rect(43, 47, 1.5, 11, P.boisFonce) +
  rect(53, 47, 1.5, 11, P.boisFonce) +
  circle(49, 40, 2.5, P.ocre) +
  cord(49, 7) +
  circle(49, 10, 3, P.ocre) +
  glow(49, 10, 5, P.ocre) +
  rect(8, 42, 14, 3, P.bois, 1) +
  rect(9, 45, 1.5, 13, P.boisFonce) +
  rect(20, 45, 1.5, 13, P.boisFonce) +
  circle(15, 38, 2.5, P.terracotta) +
  rect(14, 33, 2, 3, P.terracotta) +
  fauteuil(66, 34, P.rose, P.roseFonce) +
  ellipse(48, 64, 20, 4, "#D9B3A8");

// 16. Salle à manger : table et luminaire design.
const salleAManger =
  rect(0, 0, 96, 72, "#E3B49E") +
  rect(0, 58, 96, 14, "#D19A80") +
  cord(36, 9) +
  circle(36, 12, 3.5, P.blanc) +
  glow(36, 12, 6, P.blanc) +
  cord(48, 5) +
  circle(48, 8, 4, P.ocre) +
  glow(48, 8, 7, P.ocre) +
  cord(60, 11) +
  circle(60, 14, 3, P.blanc) +
  rect(70, 12, 18, 20, P.ecru, 2) +
  circle(79, 20, 5, P.terracotta) +
  rect(73, 26, 12, 3, P.bleu, 1.5) +
  rect(34, 36, 6, 8, P.sauge, 2) +
  rect(56, 36, 6, 8, P.sauge, 2) +
  rect(26, 44, 44, 4, P.bois, 2) +
  ellipse(38, 43, 3, 1.2, P.blanc) +
  ellipse(58, 43, 3, 1.2, P.blanc) +
  circle(48, 40, 2.5, P.terracotta) +
  circle(48, 35, 2, P.saugeFonce) +
  rect(30, 48, 2.5, 10, P.boisFonce) +
  rect(63, 48, 2.5, 10, P.boisFonce) +
  rect(38, 50, 7, 3, P.saugeFonce, 1.5) +
  rect(38, 53, 7, 9, P.saugeFonce, 2) +
  rect(52, 50, 7, 3, P.saugeFonce, 1.5) +
  rect(52, 53, 7, 9, P.saugeFonce, 2) +
  rect(8, 40, 14, 3, P.bois, 1) +
  rect(8, 43, 14, 15, P.boisFonce, 2) +
  circle(15, 36, 2.5, P.ecru);

export const ART_NAMES = [
  "Salon",
  "Cuisine",
  "Chambre",
  "Salle de bains",
  "Cabinet médical",
  "Salle d'attente",
  "Accueil médical",
  "Boutique de vêtements",
  "Magasin d'optique",
  "Showroom",
  "Restaurant",
  "Café",
  "Bar",
  "Bureau contemporain",
  "Hall d'accueil",
  "Salle à manger",
] as const;

const ART = [
  salon,
  cuisine,
  chambre,
  salleDeBains,
  cabinet,
  attente,
  accueil,
  boutique,
  optique,
  showroom,
  restaurant,
  cafe,
  bar,
  bureau,
  hall,
  salleAManger,
];

export type ArtVariant = "grid" | "row" | "quick" | "head" | "pick";

function svgAt(index: number): string {
  return (
    '<svg viewBox="0 0 96 72" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">' +
    ART[index] +
    "</svg>"
  );
}

export function artAt(index: number, variant: ArtVariant): string {
  return (
    `<span class="proj-art proj-art-${variant}">` +
    svgAt(index) +
    "</span>"
  );
}

// Dérivation stable de l'identifiant permanent du projet.
function hashIndex(id: number): number {
  let h = Math.imul(id, 2654435761) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 2246822519) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) % ART.length;
}

const STORE_KEY = "vali-project-art";

function overrides(): Record<string, number> {
  if (typeof localStorage === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) || "{}");
  } catch {
    return {};
  }
}

export function projectArtIndex(id: number): number {
  const choice = overrides()[String(id)];
  return Number.isInteger(choice) && choice >= 0 && choice < ART.length
    ? choice
    : hashIndex(id);
}

export function setProjectArt(id: number, index: number | null) {
  if (typeof localStorage === "undefined") return;
  const all = overrides();
  if (index === null) delete all[String(id)];
  else all[String(id)] = index;
  localStorage.setItem(STORE_KEY, JSON.stringify(all));
}

export function projectArt(id: number, variant: ArtVariant): string {
  return artAt(projectArtIndex(id), variant);
}

// Sélecteur d'illustration pour les paramètres du projet.
export function artPicker(id: number): string {
  const current = overrides()[String(id)];
  const options = ART_NAMES.map(
    (name, i) =>
      `<label class="art-option" title="${name}">` +
      `<input type="radio" name="art" value="${i}" aria-label="${name}"${current === i ? " checked" : ""}>` +
      artAt(i, "pick") +
      "</label>",
  ).join("");
  return (
    `<fieldset class="art-picker" data-current="${projectArtIndex(id)}">` +
    "<legend>Illustration du projet</legend>" +
    '<label class="art-option art-auto">' +
    `<input type="radio" name="art" value=""${current === undefined ? " checked" : ""}>` +
    "<span>Automatique</span></label>" +
    `<div class="art-options">${options}</div></fieldset>`
  );
}
