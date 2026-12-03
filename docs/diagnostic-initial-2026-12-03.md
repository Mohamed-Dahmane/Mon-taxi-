# Diagnostic initial — 03/12/2026

Branche isolée : preparation/maj-pro-20261203, issue de validation/mon-taxi-pro-2215.
Inspection réelle : index.html existe (environ 499 ko), ainsi que pickup-reservation.html. Le plan de mise à jour est dans docs/plan-maj-pro-2026-12-03.md.

## Constats confirmés
- index.html charge hotel-sync.js, hold-reorder.js, directory-editor.js, driver-directory.js, fixed-navigation.js et taxi-gmail-test.js.
- index.html contient une section #fixedPage / #fixed, un bouton #addFixed, une liste #fixedRows et un total #fixedSum : préserver et réutiliser cette implémentation.
- index.html contient une interface d'historique et du planning (ne pas déduire qu'il s'agit de la seule interface active).
- Les expressions exactes « Position actuelle », « Google Places », « Overpass », « Vider les champs », « Historique des revenus » n'ont pas été trouvées dans index.html : cela NE prouve PAS l'absence de ces fonctionnalités dans d'autres fichiers / modules Android.
- Les chemins package.json, README.md, .github/workflows/android-release.yml et .github/workflows/build-apk.yml ne sont pas présents aux emplacements testés. Ne pas déduire que le dépôt est non compilable ; rechercher les vrais chemins.

## Prochaines inspections requises avant tout patch
1. Localiser la source Android/WebView réellement utilisée par le build signé et le workflow de release.
2. Identifier le fichier/écran exact montré par les captures de Mon Taxi Pro (et vérifier correspondance version 2215 vs version installée).
3. Relever les sources de suggestions GPS (Google Places, Android Geocoder, OSM/Overpass, caches) avant de supprimer quoi que ce soit.
4. Cartographier les écritures de recettes, courses clôturées, archivage, pourboires et charges pour éviter les doubles comptes.
5. Implémenter et tester par petits lots ; ne pas déclarer de nouvelle APK sans preuve de signature et artefact direct .apk.

## Blocage actuel
Le workflow et le chemin de l'application Android réellement packagée restent non identifiés. Il s'agit d'une incertitude de localisation, PAS d'un échec de compilation.
