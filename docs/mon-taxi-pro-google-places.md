# Mon Taxi Pro — bascule Google Places (New)

La branche de préparation utilise le SDK Android Google Places (New) 6.0.2 lorsque la clé Android est configurée. Sans clé, le fournisseur historique reste disponible uniquement pour permettre le retour arrière avant validation. Après activation, les appels de saisie et de position passent à Google; une panne Google n'entraîne pas d'appel à l'ancienne base. En absence d'établissement, le géocodeur Android fournit une rue, un numéro si disponible, et une commune. Si aucun résultat n'est exploitable, saisie manuelle sans coordonnées brutes.

## Recherche unifiée départ, destination et arrêts

Les champs de réservation, direct, course libre, modification de course/destination et arrêts intermédiaires utilisent la même recherche. Les hôtels du répertoire correspondant à la saisie sont proposés d'abord; les résultats Google (hôtels, institutions, enseignes, établissements et adresses) sont ensuite affichés dans l'ordre fourni par Google avec leur type et attribution, avant les lieux déjà utilisés. Le nombre de suggestions locales est limité pour ne pas masquer les cinq propositions Google. L'adresse complète reste modifiable, la recherche de rue et numéro est conservée et les coordonnées seules ne sont pas proposées.

## Configuration en vue du prochain APK (pas de compilation automatique de production)

- Projet Google Cloud / Maps Platform: API Places (New) activée, facturation et quotas maîtrisés.
- Clé limitée aux applications Android, package `be.montaxi.pro`, empreinte **SHA-1** du certificat de signature stable réellement installé. Ne pas utiliser une clé serveur ou sans restriction.
- Placer la clé uniquement dans le secret GitHub Actions `TAXI_GOOGLE_PLACES_ANDROID_KEY`; ne pas la publier dans les fichiers, le chat, ni les logs.
- Avant activation en production, vérifier la compatibilité contractuelle du flux complet avec les [conditions EEE de Google Maps Platform](https://cloud.google.com/terms/maps-platform/eea/maps-service-terms) (article 15), les [usages permis de Places API](https://cloud.google.com/terms/maps-platform/eea-places-api-permitted-uses) et les [règles de conservation et attribution](https://developers.google.com/maps/documentation/places/android-sdk/policies). La dérogation pour une adresse de rue sélectionnée par l'utilisateur ne couvre pas les POI issus de Nearby Search. Le stockage des noms Google dans l'historique et l'envoi d'une destination nommée à Waze ne doivent donc pas être présumés permis : ces points nécessitent une validation explicite ou une adaptation technique avant mise en service. Ne conserver ni exporter de catalogue de résultats Google.
- Le job de contrôle `places-configuration` indique uniquement si le secret est absent, présent au format attendu ou invalide. Il ne fait aucune requête Google et ne révèle jamais la clé. Une présence confirmée ne prouve ni l'activation de l'API, ni la restriction Android, ni la facturation.
- Vérifier sur téléphone les suggestions, les résultats belges et transfrontaliers, la recherche proche, la perte de connexion, les coûts et les quotas. Ne pas retirer définitivement les ressources historiques avant ces contrôles et autorisation de la nouvelle version.
- Waze reste le navigateur; la saisie d'adresse et le répertoire restent séparés des règles de commissions et d'encaissement.

Le contrôle GitHub de cette branche n'assemble aucune APK; il exécute les tests JavaScript et la compilation des sources Java Android uniquement, sans signature ni publication. Le test avec un vrai compte Google et une clé valide est toujours nécessaire.

## Préparation de Mon Taxi Pro 2209

La version 2209 conserve le package `be.montaxi.pro` et exige la signature de la version installée. La compilation de publication est manuelle, uniquement sur `release/mon-taxi-pro-2209`, et ne démarre pas tant que la configuration Places et la validation du flux de navigation ne sont pas confirmées. Elle vérifie également le code version, le nom de package et le certificat de l’APK avant de publier. La branche 2208 installée n’est pas modifiée.
