# Référentiel fonctionnel Mon Taxi Pro

Inventaire des exigences connues, à compléter avec les décisions historiques manquantes. Une exigence documentée ne signifie pas qu'elle est déjà implémentée ou validée.

## Interface
- Téléphone plié vertical de référence; déplié, même interface centrée. Pas de chevauchement ni de défilement inutile. Retour Android vers écran précédent.
- Thème ardoise/clair, jour/nuit, date/heure et logo. Avertissements triangle orange. Boutons espacés de 14 px lorsqu'empilés; menus secondaires textuels de 48 dp minimum.
- Clavier numérique pour montants, téléphone avec +, e-mail QWERTY. Préserver la visibilité des champs. Montants en euros avec décimales; vérifier les conventions de saisie par écran.

## Courses
- Réservation, Direct, Immédiate visibles dans Planning. Bouton Vider les champs sans quitter le formulaire.
- Réservation: départ, destination, chambre et nom, date et heure, dépose/pickup, véhicule voiture/van, prix fixe.
- Direct et Immédiate: départ position actuelle par défaut; Direct permet plusieurs arrêts. Réservation sans position actuelle par défaut.
- Planning: heure lisible, origine/chambre, destination, nom, téléphone, prix fixe; compteurs Aujourd'hui et Total. Toucher la ligne ouvre la course. Actions charger, démarrer, terminer/encaisser, modifier, annuler, supprimer, attribuer chauffeur.
- Rappels 1 h et 30 min ouvrant la course; activation/désactivation sur accueil.

## Adresses et navigation
- Google Places: adresse géographique en premier si disponible, suivie de quatre suggestions pertinentes au maximum. Favoriser établissements importants et pertinents, proximité pour position actuelle, fréquence des choix pertinents pour recherche manuelle. Pas de remplissage artificiel. Favoris avec nom libre et coordonnées; coordonnées techniques non affichées sur reçus.
- Waze prioritaire; bulle persistante jusqu'à clôture. Point BRU de référence https://waze.com/ul/hu151tctd1 ; Place du Luxembourg https://waze.com/ul/hu1515wbn1.
- Détection intelligente sur coordonnées transmises à Waze, environ 10 m ajustés à la précision, deux lectures cohérentes espacées, vitesse inférieure à environ 5 km/h. Retour vers Chargé au départ, validation manuelle puis Démarrer et relance navigation; retour vers écran de paiement à destination avec montant connu. Déclenchement unique par étape, secours manuel, aucun encaissement automatique.
- Modifier destination en cours, ajouter destination à l'arrivée.

## Chauffeurs et hôtels
- Import contacts Samsung avec Ajouter, Confirmer, Annuler; gestion manuelle sans écrasement silencieux. Tri A-Z/Z-A/priorité/personnalisé; filtres jour/nuit, voiture/van.
- Priorités: chauffeur de confiance vert, hôtel bleu, standard gris, avec libellés lisibles.
- Attribution ouvre SMS du chauffeur avec course préremplie, option Payer directement décochée, envoi manuel.
- Chauffeur tiers: validation Chargé clôture la course et applique commission; utilisateur lui-même: déroulement normal.
- Commission au montant du champ lors de clôture, sans décimales. BRU voiture 10 €, van 15 €; DoubleTree et Marriott Bourse/Grand Place 10 €/10 €. CRL : DoubleTree, Marriott Brussels et Thon Rogier 20 €/20 € ; The Standard 25 €/25 € ; autres hôtels (dont Marriott Bourse hors Marriott Brussels) 30 €/30 €. Barème confirmé le 02/12/2026, chaque montant reste modifiable avant clôture. Commissions libres incluses au total.
- DoubleTree pots Day/Night/Papa selon règle horaire et sélection Papa prioritaire. Standard: WhatsApp par défaut. Répertoire hôtels et contacts modifiable/importable.

## Encaissement, reçus et historique
- Possibilité de changer carte/espèces avant capture, modifier montant et revenir à la course. Secours manuel en cas d'indisponibilité du terminal. Ne pas déclencher de paiement automatique.
- Pourboire total inclus ou pourcentages 10/15/20/25 %, total affiché. Correction espèces après clôture; remboursement enregistré en négatif.
- Reçus espèces PDF signé, carte reçu associé; départ/arrivée lisibles. Partage QR, téléphone, e-mail; WhatsApp ouvre le numéro saisi. Code dédié à publication des reçus, distinct des autres accès. Libellé QR Receipt Taximo.
- Historique courses/revenus, recherche, modification, suppression définitive protégée par empreinte. Corbeille 30 jours demandée.
- Revenus jour/semaine/mois/mois précédent/année et moyennes. Frais fixes modifiables et supprimables, échéances mensuelles, trimestrielles, semestrielles ou annuelles. Les changements de tarif préservent les échéances antérieures. Dépenses carburant/parking imputées aux frais mensuels et non à la caisse du jour.
- Appli: saisie manuelle Uber/Bolt/Heetch, total jour/mois, accès distinct de comptabilité.
- Données officielles depuis le 1 décembre 2026; préserver données de production. Export/import JSON Téléchargements.

## Gouvernance
Appliquer AGENTS.md. En cas de conflit, identifier la décision propriétaire la plus récente; ne pas inventer de règle manquante. Les règles historiques non retrouvées doivent être complétées après vérification. Les contrôles automatisés et la validation sur appareil restent distincts.
