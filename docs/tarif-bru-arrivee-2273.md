# Mon Taxi Pro 2273 — tarif BRU et écran d’arrivée

- Airport BRU en **destination finale** propose **64,80 € en voiture** et **76,40 € en van**. Ni un simple départ ou arrêt intermédiaire à BRU, ni Zaventem-ville, Charleroi, un hôtel ou une rue de l’aéroport ne déclenchent ce tarif. Un libellé précis de l’aéroport, un point Waze de référence ou un favori BRU associé au point de dépose sont reconnus.
- Un montant préparé par le chauffeur passe avant un prix fixe saisi explicitement, qui passe devant la nouvelle suggestion. Le tarif automatique n’est pas écrit comme prix fixe dans le Planning. Sans saisie, changer de destination recalcule ce qui est proposé ; une saisie explicite est conservée. L’utilisateur peut aussi vider le montant BRU sans qu’il reparaisse à chaque ouverture de cette course.
- À l’arrivée, le montant est affiché en grand comme à l’encaissement. Le pavé montre 12 touches directement, puis « Terminer la course ». La préparation reste possible depuis Paiement avant le départ et en cours de route.
- Terminer ouvre seulement le choix du paiement. Les règles de confirmation, l’historique et les commissions ne changent pas.
- Tests Chrome portrait 360/412 et Docker avec Waze/Android simulés. Pas d’essai physique sur le Fold.
