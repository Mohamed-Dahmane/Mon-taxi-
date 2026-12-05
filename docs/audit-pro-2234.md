# Mon Taxi Pro 2234

Périmètre du [ticket GitHub nº 37](https://github.com/Mohamed-Dahmane/Mon-taxi-/issues/37), comparé à la branche de préparation au commit `11593ee95a5aa60317779d553959814c4320defa`.

| Sujet | État au départ et décision |
| --- | --- |
| Assainissement, performances et Fold | Les commits `2afb1e8` et `1eafdc8` couvrent le nettoyage Android, l’indexation des bilans et l’ergonomie. Les menus et parcours existants sont couverts par les tests de géométrie. Aucun résidu supplémentaire démontré. |
| Adresses | Les trois formulaires partagent déjà le sélecteur. L’adresse Google exacte passe devant les rues génériques. La liste propose quatre autres choix au plus et apprend des références de lieux déjà utilisées dans les courses. Le géocodeur n’ajoute un numéro que si le fournisseur l’a retourné. |
| BRU | Le nouveau lien redirige vers `50.897276,4.479053`. Waze et la détection utilisent le même point. Les accès GPS précis sélectionnés dans la course gardent la priorité. Les tests simulent l’arrivée sans encaissement. |
| Attribution et montants | Recherche et options véhicule préexistantes, filtre de disponibilité jour/nuit ajouté dans l’attribution. Les commissions sont entre parenthèses dans l’action interne de modification. Le SMS d’attribution omet la commission et inclut le prix fixe uniquement s’il est renseigné. Les anciennes notifications de commission par SMS et leurs rectificatifs restent consultables en interne. Le parcours WhatsApp dédié du Standard reste disponible. Les champs de prix fixe partagent le clavier monétaire. |
| Frais | Ajout, révision datée, arrêt et suppression existaient déjà. Ajout des périodicités trimestrielle, semestrielle et annuelle, avec imputation au mois d’échéance et maintien du calendrier pour un changement de montant. La saisie manuelle des charges récurrentes peut accueillir un montant de 200 €. L’absence de double comptage avec les charges existantes reste à établir avant toute saisie. |
| Accueil | Modification reportée par le ticket. |

## Préparation de la bascule au 1er janvier 2027

L’échéance est le **1er janvier 2027 à 00 h 00, heure de Bruxelles**. Préparer et répéter la procédure exclusivement sur des fixtures ou une copie isolée. L’installation de la 2234 n’effectue aucune remise à zéro.

1. Avant l’échéance, inventorier séparément l’historique des courses, le journal des encaissements, les reçus, les totaux de décembre, les paiements ou remboursements en attente et les réservations à venir. Exporter une sauvegarde JSON complète depuis l’application et vérifier sa restauration sur une installation isolée.
2. Préparer un nouveau périmètre de consultation à partir du 1er janvier. Conserver l’historique antérieur consultable et les relations entre courses, écritures, reçus et remboursements. Conserver au planning les courses ouvertes ainsi que les réservations futures, même saisies en décembre. Les frais fixes, leurs versions datées et les dépenses restent accessibles.
3. Vérifier sur la copie les cas frontière à 23 h 59 et 00 h 00, un paiement de décembre rapproché en janvier, un remboursement intermois, une réservation future, une charge fixe qui traverse la date et une restauration. Comparer les totaux et vérifier l’absence de doublon après relance. La date comptable locale de la course reste la référence pour la recette initiale et le remboursement garde sa propre date.
4. Après l’échéance, faire confirmer par le propriétaire le périmètre opérationnel et le traitement des opérations en cours avant toute bascule sur l’installation réelle. Conserver l’export avant intervention et le chemin de retour vérifié.

## APK signée de validation

La compilation des sources du commit `3baefab` a réussi dans [GitHub Actions](https://github.com/Mohamed-Dahmane/Mon-taxi-/actions/runs/47504151232). Le flux 2234 relance les tests de migration, de comptabilité et d’ergonomie avant signature. Il vérifie le package `be.montaxi.pro`, le code version 2234, le certificat de l’installation existante et le contenu embarqué. Il dépose l’APK directe dans un brouillon GitHub réservé à la validation.

Sur le Fold cible, installer par-dessus la version existante et vérifier les parcours avec des données fictives, notamment Google Places avec sa configuration autorisée et l’ouverture de l’écran de paiement à l’arrivée. L’APK de validation précède la validation sur appareil et toute décision de déploiement.
