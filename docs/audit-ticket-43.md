# Ticket 43 — Mes lieux (2265)

- Base 2264 : commit 341e6f8 ; compilation de référence réussie (Actions 48210768898).
- Le stockage de la refonte est local. Le seul chemin de réintroduction constaté pour
  les anciens noms est la reprise du miroir local et l'import d'une sauvegarde.
  Le format d'origine ne distinguait pas prise en charge / dépose. La migration
  copie d'abord la sauvegarde, enlève seulement les alias dont les références
  sont exclusivement de destination/arrêt, préserve les cas ambigus ou mixtes
  et conserve les GPS `driver-gps` historiques, créés par la prise en charge.
  Les anciennes courses, références d'adresses, archives et écritures restent
  intactes. Les imports de format antérieur ne peuvent pas ramener cet ancien
  catalogue après migration. Pas de modification de données distantes.
- Les nouveaux lieux conservent le nom, l’adresse saisie et les points dans
  des champs distincts. La course réutilise un instantané du point choisi à
  7 décimales ; modifier/supprimer un lieu ne redirige pas une ancienne course.
  La sélection par défaut est le point commun, avec surcharges indépendantes.
  Les identifiants Google restent opaques ; le cadrage temporaire issu d'un
  résultat Google n'est pas enregistré.
- Plan : © contributeurs OpenStreetMap ; imagerie aérienne belge : IGN / NGI.
  Carte en ligne, avec saisie de coordonnées de secours. Les requêtes d'images
  sont bornées et les tuiles mises en cache par le composant Android dédié.
- Waze reçoit le même couple que le service GPS. Sur arrivée le service tente
  un retour à Mon Taxi Pro et laisse une notification de retour si Android
  le bloque (si notifications autorisées). Sans notification, retour via le
  sélecteur d'applications ou l'action manuelle. L'arrivée ne termine ni ne
  facture la course. Les traces GPS et d'ouverture de l'écran sont distinctes.
- L'API Waze Deep Links n'offre pas d'ordre de fin de navigation. Android
  peut limiter l'affichage en premier plan depuis un service, notamment sans
  autorisation de superposition. Vérifier sur le Fold, fermé en portrait :
  zoom/appui long/glissement, accès pickup/dépose, arrivée avec et sans bulle,
  secours par notification, maintien de la course non encaissée.

## 2266 : choisir dans Waze, visualiser dans Mes lieux

Le choix d’un point ouvre l’application Waze en recherche ou en affichage de
point, sans démarrer de guidage ni interrompre la surveillance d’une course.
De retour dans Mes lieux, le lien partagé est collé sur action explicite :
seuls les liens de lieu Waze avec coordonnées ou géohash suffisamment précis
sont acceptés. Les liens de trajet ou sans point ne remplacent pas un lieu.
La carte de Mon Taxi Pro permet seulement un aperçu avec zoom ; ni le geste
sur l’aperçu ni la position du téléphone ne changent le point enregistré.
Le point est confirmé avant enregistrement du lieu. Les rôles existants,
anciennes courses, GPS d’arrivée et navigation restent inchangés.
