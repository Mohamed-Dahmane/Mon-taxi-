# Recherche de lieux — Google Places / Waze (02-12-2026)

## Décision validée
- Google Places Autocomplete (nouvelle API Places) : suggestions et sélection des rues, adresses, hôtels, commerces, établissements, gares et aéroports.
- Waze : navigation uniquement, depuis une adresse déjà validée.
- Champs concernés : départ, destination et arrêts intermédiaires dans Réservation, Course directe, Course libre et modification depuis Planning.
- Garder le répertoire interne des hôtels et ses règles de contacts/commissions, indépendamment de la recherche Google.
- Préserver l'ancien moteur d'adresses dans GitHub ; le désactiver seulement après test réussi de Google Places et possibilité de retour arrière.
- Ne pas compiler d'APK ni fusionner dans main sans accord explicite.

## Étapes techniques
1. Localiser tous les points d'entrée et fournisseurs actuels de suggestions dans les écrans réels ; ne pas désactiver les listes métiers hôtels/contacts.
2. Vérifier la disponibilité d'une clé Google Maps Platform et de l'API Places (New), restrictions Android/WebView et facturation ; ne jamais placer une clé serveur secrète en clair dans le dépôt. Prévoir une architecture sécurisée adaptée à la WebView et des restrictions de clé.
3. Développer un composant commun de recherche : délai anti-requêtes, session token, résultats accessibles au toucher/clavier, libellé complet et identifiant de lieu, gestion des erreurs et absence de réseau.
4. Brancher aux formulaires et à l'édition Planning sans toucher aux statuts, paiements et commissions.
5. Conserver Waze pour ouvrir l'adresse choisie et la bulle flottante existante.
6. Tests de recherche en Belgique et hors Belgique, noms d'hôtels et commerces, adresses ambiguës, Fold fermé/déplié, non-régression et coûts API.
7. Bascule réversible vers Google Places après validation utilisateur, ancien moteur sauvegardé.

## État
Décision et plan consignés ; connexion réelle Google Places et désactivation de l'ancien système **non encore effectuées**.
