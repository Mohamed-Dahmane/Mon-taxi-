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
