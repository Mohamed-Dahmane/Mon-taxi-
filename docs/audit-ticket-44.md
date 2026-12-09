# Ticket 44 — Waze et adresses, version 2267

Base 2266 vérifiée. Le pont Waze vérifiait le focus une seule fois après une
recherche asynchrone et invalidait toutes les demandes à chaque sauvegarde,
même si le trajet était inchangé. Désormais une attente de focus bornée
distingue ouverture, attente, échec visible et demande devenue obsolète.
Un changement de trajet réel, un changement d’écran ou la suppression
de la course annule toujours les demandes en attente. L’adresse libre peut
être résolue directement par Waze si le géocodeur Android tarde. Sur erreur
un bouton permet de rechercher l’adresse dans Waze sans sélectionner une
destination automatiquement. La course n’est ni clôturée ni encaissée.

« Charger · Waze » va vers la prise en charge ; « Charger » reste la
confirmation manuelle que le client est à bord. « Démarrer » ouvre la
destination ou le prochain arrêt. Les points personnalisés priment sur les
points génériques. À BRU la prise en charge existante est conservée ;
la dépose et la détection GPS utilisent le point communiqué (hu151tct9s).

La saisie dans Départ et Destination est libre. L’adresse de rue proposée
peut être confirmée pour la course sans ajout dans Mes lieux. Les autres
suggestions Google gardent un identifiant opaque et le libellé saisi.
Mes lieux reste facultatif et indépendant. Dans Direct ou Immédiate le
GPS propose un départ uniquement si le chauffeur n’en a pas saisi.

Validation : parcours navigateur en portrait, test Java de la décision
de lancement, tests de régression et d’intégrité d’APK signée. À vérifier
sur le Fold réel : Waze s’ouvre depuis le Planning et Démarrer, puis retour
à Mon Taxi Pro à l’arrivée avec ou sans bouton flottant.

## Révision finale 2267 (consignes actualisées)

| Scénario | Attendu | Preuve |
|---|---|---|
| Charger / Chargé / Démarrer | Waze pickup puis confirmation manuelle ; Waze destination après Démarrer | Parcours Chrome ticket 44 |
| Adresse libre | Waze reçoit le point unique résolu ; le service reçoit les mêmes coordonnées, relues du lien Waze | Pont Android et parcours navigateur ; confirmation réelle sur téléphone à faire |
| Adresse non résolue | Waze cherche l’adresse, sans inventer des coordonnées ni armer le retour | Pont Android ; avertissement visible |
| Étoiles et suggestions | Deux champs, deux étoiles ; favoris séparés, adresse libre et établissements du répertoire uniquement | Chrome portrait |
| Départ GPS | Utilise directement les coordonnées, sans confirmer ni choisir une suggestion | Chrome Direct/Immédiate |
| Standard, DoubleTree, Cardo | Contact habituel et choix manuel préservé | Chrome portrait |
| Rayon de 30 m | Une seule mesure fraîche et fiable suffit ; pas de retour à 30,01 m | Service Java exécuté dans le banc de tests |
| Franchissement et changement de destination | Passage rapide détecté ; ancienne session ignorée ; nouvelle course indépendante | Service Java dans Docker |
| Restrictions Android | Le retour est tenté ; si bloqué, notification actionnable quand autorisée ; bouton manuel en secours | Service réel exécuté avec doubles Android, pas un test sur téléphone |

Permissions vérifiées dans la configuration : localisation précise et
service de premier plan de type location, autorisation notifications Android
13+, bulle optionnelle. Le verrouillage et les restrictions Samsung peuvent
empêcher l’affichage automatique ; ne pas contourner le verrouillage.
La navigation avec adresse non résolue ne fournit pas de coordonnées à
Mon Taxi Pro : elle reste possible dans Waze, mais sans retour GPS exact.
Une mesure sur Samsung Fold fermé, avec Waze réel, n’est pas effectuée par
ce pipeline et reste indispensable. Aucun encaissement automatique.
