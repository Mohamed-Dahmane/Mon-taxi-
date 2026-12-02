# Mon Taxi Pro — bascule Google Places (New)

La branche de préparation utilise le SDK Android Google Places (New) 6.0.2 lorsque la clé Android est configurée. Sans clé, le fournisseur historique reste disponible uniquement pour permettre le retour arrière avant validation. Après activation, les appels de saisie et de position passent à Google; une panne Google n'entraîne pas d'appel à l'ancienne base. En absence d'établissement, le géocodeur Android fournit une rue, un numéro si disponible, et une commune. Si aucun résultat n'est exploitable, saisie manuelle sans coordonnées brutes.

## Configuration en vue du prochain APK (pas de compilation automatique de production)

- Projet Google Cloud / Maps Platform: API Places (New) activée, facturation et quotas maîtrisés.
- Clé limitée aux applications Android, package `be.montaxi.pro`, empreinte **SHA-1** du certificat de signature stable réellement installé. Ne pas utiliser une clé serveur ou sans restriction.
- Placer la clé uniquement dans le secret GitHub Actions `TAXI_GOOGLE_PLACES_ANDROID_KEY`; ne pas la publier dans les fichiers, le chat, ni les logs.
- Vérifier les conditions Google Maps Platform applicables en Belgique/EEE, les attributions, les limites de stockage et la conservation des adresses de course saisies/confirmées par l'utilisateur.
- Vérifier sur téléphone les suggestions, les résultats belges et transfrontaliers, la recherche proche, la perte de connexion, les coûts et les quotas. Ne pas retirer définitivement les ressources historiques avant ces contrôles et autorisation de la nouvelle version.
- Waze reste le navigateur; la saisie d'adresse et le répertoire restent séparés des règles de commissions et d'encaissement.

Le contrôle GitHub de cette branche n'assemble aucune APK; il exécute les tests JavaScript et la compilation des sources Java Android uniquement, sans signature ni publication. Le test avec un vrai compte Google et une clé valide est toujours nécessaire.
