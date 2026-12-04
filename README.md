# Météo Veille

Journal météo 2025–2026 (Val-d'Oise / Paris) et veille des signaux de froid pour l'Île-de-France. Application web statique (PWA, sans build) dans `docs/`, design « Azur » (Golf iOS × Météo-France).

## Contenu
- `docs/` — l'application (onglets Aujourd'hui, Veille, Journal, Bilan) ; `docs/design-system/` — jetons, composants, catalogue, `DESIGN.md`.
- `tools/parse_journal.py` — texte brut du journal → `docs/data/journal.json`.
- `tools/veille.py` + `tools/veille_config.json` — moteur de veille (Python, bibliothèque standard) : Open-Meteo (ECMWF IFS, GFS, ensembles, SEAS5), NOAA CPC (NAO, AO, Niño 3.4), NOAA OISST via ERDDAP (SST), Météo-France (vigilance). Écrit `docs/data/veille/*.json`.
- `.github/workflows/veille.yml` — exécution 3 fois par jour ; alerte par issue GitHub (et ntfy en option).
- L'ancienne application React/Flask à la racine est conservée telle quelle.

## Mise en route
1. Fusionner la branche dans `main` (le workflow planifié ne tourne que sur la branche par défaut).
2. Réglages → Pages → source : `main`, dossier `/docs`.
3. Actions → « Veille froid » → Run workflow (première exécution ; renseigne notamment la SST).
4. Option : secret `NTFY_TOPIC` pour une notification push via ntfy.sh.

## Alertes (une seule fois, à l'apparition ou à l'aggravation)
Froid continental · configuration favorable à la neige · NAO/AO fortement négatives · perturbation du vortex polaire · changement majeur SEAS5 · vigilance orange/rouge · possibilité de vague de froid.

## Limites
- Seuils = repères maison (`veille_config.json`), pas des seuils officiels.
- Vortex : proxy à 30 hPa (critère WMO : 10 hPa).
- Les modèles globaux ne résolvent pas l'îlot de chaleur urbain (Paris ≈ 2,5 °C plus doux la nuit).
- Lien El Niño → hiver européen incertain.
- Format CSV des prévisions GEFS NAO/AO non confirmé (lecture tolérante).

## Sources
[ECMWF saisonnier](https://www.ecmwf.int/en/forecasts/documentation-and-support/seasonal) · [Met Office – NAO](https://www.metoffice.gov.uk/services/government/contingency-planners/seasonal-forecasts-and-climate-drivers-resources) · [Compendium SSW](https://essd.copernicus.org/articles/9/63/2017/) · [Baldwin et al. 2021](https://edwinpgerber.github.io/files/baldwin_etal-RG-2021.pdf) · [NOAA CPC](https://ftp.cpc.ncep.noaa.gov/cwlinks/) · [Open-Meteo](https://open-meteo.com/) · [Vigilance (Opendatasoft)](https://public.opendatasoft.com/explore/dataset/weatherref-france-vigilance-meteo-departement/) · [NOAA OISST (ERDDAP)](https://coastwatch.pfeg.noaa.gov/erddap/griddap/ncdcOisst21Agg_LonPM180.html) · [Copernicus](https://climate.copernicus.eu/) · [Météo-France](https://meteofrance.com/)
