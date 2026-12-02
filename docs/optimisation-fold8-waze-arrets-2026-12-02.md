# Simplification course / Waze — contrat fonctionnel (02/12/2026)

Branche de travail uniquement. Aucune compilation ou déploiement automatique autorisé par ce document.

## Objectif
Réduire au minimum les interactions pendant une course. Préserver toutes les courses, étapes et destinations existantes.

## Navigation
1. « Charger / Démarrer » ouvre Waze vers la destination pertinente et demande l'affichage du bouton flottant taxi automatiquement.
2. Si l'autorisation Android « afficher par-dessus les autres applications » est déjà accordée, ne jamais afficher de nouvelle confirmation ou question de configuration.
3. Si elle manque, demander uniquement l'autorisation système indispensable, une fois selon les règles Android. Ne jamais prétendre qu'un bouton flottant peut être affiché sans autorisation.
4. Après confirmation d'un arrêt intermédiaire, enregistrer l'arrêt, puis ouvrir Waze directement vers cet arrêt et réafficher le bouton flottant automatiquement.
5. Le bouton flottant ramène à la course active dans Mon Taxi Pro ; à la reprise de navigation, Waze revient au premier plan et le bouton réapparaît sans confirmation superflue.
6. Si Waze n'est pas installé ou si l'ouverture échoue, proposer une issue claire sans perdre l'état de la course.

## Arrêts
- Une seule action « Ajouter un arrêt », répétable autant de fois que nécessaire.
- Flux cible : toucher « Ajouter un arrêt » → saisir/sélectionner l'adresse → confirmer. Pas de sous-menu « poursuite », « arrêt supplémentaire » ou confirmation redondante.
- Un arrêt ajouté ne remplace jamais la destination finale.
- Conserver l'ordre des arrêts et l'état de l'étape courante ; après un arrêt, l'étape suivante est l'arrêt suivant ou la destination finale.
- Ne pas clôturer ni encaisser automatiquement lors d'un arrêt intermédiaire.
- Les modifications doivent survivre à la fermeture/reprise de l'application.

## Validation ciblée (sans retester l'acquis)
- Autorisation overlay déjà accordée / absente ; affichage de la bulle au départ et à chaque reprise.
- Course sans arrêt, avec un arrêt, avec plusieurs arrêts ; bon ordre Waze et destination finale conservée.
- Reprise depuis Waze et retour vers Waze ; aucune demande superflue.
- Persistance des arrêts après fermeture ; échec d'ouverture Waze.
- Aucun test global de comptabilité, SumUp ou reçus sauf dépendance réellement modifiée.

## Autres chantiers de la même branche
- Fold 8 fermé, portrait naturel prioritaire (manifest déjà modifié, vérification appareil à faire).
- Rubriques et menu : lignes tactiles verticales et sous-rubriques dépliables, sans cases décoratives.
- Répertoire Samsung : import multiple, classement ancien Mon Taxi, synchronisation bidirectionnelle avec confirmation et exclusion persistante des contacts supprimés volontairement ; réimport manuel explicite autorisé.
- QR code : chantier ultérieur, hors périmètre actuel.

## Clôture sans encaissement — invariant métier validé
- Le champ montant peut être vide, égal à zéro ou contenir un montant saisi : aucune validation de montant ne doit bloquer « Clôturer sans encaissement ».
- La clôture ne déclenche aucun paiement, reçu ni recette comptable, même si un montant indicatif était saisi.
- La course quitte le Planning et rejoint l'Historique.
- Fonction déjà déclarée opérationnelle par l'utilisateur : préserver l'existant et ne tester que si une modification touche directement cette clôture.

## Formulaire unifié Réservation / Course directe — validation du 02/12
- Champ principal unique **Départ** : hôtel reconnu ou adresse libre. Supprimer la double saisie « Hôtel facultatif / Autre / Aucun » puis « Départ ».
- Si le départ est un hôtel reconnu, afficher **Contact de l'hôtel** avec case à cocher facultative, non cochée par défaut. Sans coche, aucun contact requis. Avec coche, proposer le répertoire des contacts de cet hôtel et un ajout manuel.
- Après choix du contact, proposer la commission calculée par les règles métier existantes (hôtel, contact, véhicule, heure de réservation, cas Papa/DoubleTree), modifiable conformément aux règles en vigueur.
- Afficher directement Destination, Date, Heure, Chambre facultative, Nom facultatif, Type de véhicule Voiture/Van.
- Regrouper Bagages et Remarques dans **Informations complémentaires**, replié par défaut. Garder Ajouter un arrêt disponible.
- Ne jamais proposer « Position actuelle » dans Réservation ou Course directe ; réserver cette option à Course libre.
- Adapter ensemble les validations et la persistance : aucune obligation de choisir un hôtel ni un contact, préserver la valeur hôtel structurée lorsqu'elle existe pour les commissions et contacts. Préserver Pickup et Dépose.
- Contrôler particulièrement les validations `required` dans `pickup-reservation.html` avant tout remplacement visuel : ce formulaire impose actuellement hotel/contact.
- Aucun changement des règles de clôture sans encaissement validées.
