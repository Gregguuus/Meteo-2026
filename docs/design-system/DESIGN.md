# Design system « Azur »

Extrait de deux sources et fusionné :

| Source | Ce qui est repris |
|---|---|
| Application Golf (iOS) | grands titres, listes groupées en cartes arrondies, barre d'onglets, feuilles modales (bottom sheets), carte « hero » en dégradé, contrôles segmentés, pastilles de filtre, clair/sombre automatique |
| Météo-France | bleu institutionnel, vigilance à 4 niveaux (vert/jaune/orange/rouge), rampe de couleurs des températures |

## Jetons (`tokens.css`, `tokens.js`)
- Bleus `--az-blue-950…100`, vigilance `--vig-1…4`, conditions `--c-*`, rampe `--t-m10…--t-40`.
- Typographie système (SF/Inter), échelle `--fs-*` ; rayons `--r-*` ; espacements ; mouvement `--dur`, `--ease`.
- Jetons sémantiques `--bg --card --text --accent --hero1..3`, redéfinis en mode sombre.
- `tempColor(t)` / `tempInk(t)` : couleur et encre lisible pour une température.

## Principes
1. La couleur porte le sens : froid = bleu, vigilance = codes officiels, jamais décoratif.
2. Une information principale par carte ; détails dans une feuille.
3. Honnêteté : l'incertitude (proxy, seuil maison, source périmée) est affichée, pas masquée.
4. Cibles ≥ 44 px, contraste AA, `prefers-color-scheme` et `prefers-reduced-motion` respectés.

Composants : voir `components.css` et `index.html` (catalogue).
