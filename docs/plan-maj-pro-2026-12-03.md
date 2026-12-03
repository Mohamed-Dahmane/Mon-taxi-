# Mon Taxi Pro — préparation mise à jour 03/12/2026
Statut : cahier de modifications validées, NON implémentées. Base de travail : validation/mon-taxi-pro-2215.
Principe : changement strictement ciblé, préserver données de production, fonctionnalités validées, signature APK et règles métier. Ne pas compiler/publier avant tests ciblés.

## Interfaces
- Réservation : ordre Départ, Destination, Chambre + Nom, Date + Heure, Type Dépose/Pickup + Véhicule en bas. Garder les autres champs et options existants, sans les supprimer.
- Planning : espacer « Aujourd'hui » et « Total » sans changer leur sens.
- Répertoire chauffeurs : espacer boutons et restaurer code couleur priorité Hôtel vert, Confiance bleu, Standard gris, nuances exactes à récupérer de Mon Taxi.
- Formulaires Réservation, Direct/libre, Immédiate et Applis : bouton « Vider les champs » avec confirmation, efface uniquement le brouillon en cours, ne touche jamais aux courses et recettes enregistrées ; valeurs par défaut normales restaurées.
- Écran de course : conserver exactement l'interface actuelle ; pictogrammes Planning, Chargement, Démarrage, Paiement changent le contenu dans le même écran sans clôturer ni changer automatiquement le statut ; « Course » ramène à la fiche initiale ; paiement accessible avant clôture.
- Clavier de paiement : saisie cents glissants 6480 => 64,80 €, bouton 00 ; ne pas appliquer à la saisie des commissions en euros entiers ni aux autres champs sans vérification de leur règle.

## Position actuelle — uniquement courses immédiates/libres
- Vérifier le moteur réellement actif ; confirmer Google Places, identifier/désactiver les sources parasites éventuelles sans casser le géocodage/navigation. Ne pas supposer que Google Places est déjà exclusif.
- Proposer d'abord la place publique la plus proche, sinon rue ; éviter sociétés/commerces sans intérêt.
- L'utilisateur peut enregistrer un pseudo permanent associé à l'adresse réelle et aux coordonnées GPS ; édition/suppression depuis historique ou rubrique dédiée, sans modifier la navigation Waze.
- À « Position actuelle », afficher seulement les pseudos personnellement enregistrés dans un rayon de 400 m, maximum cinq, par proximité ; ne jamais compléter avec des lieux sans pseudo. Si aucun pseudo dans ce rayon, fallback place publique/rue. Choix manuel, aucun choix forcé.
- Préserver persistance, exactitude GPS et non-collision des lieux.

## Historique et comptabilité
- Menu vertical : « Historique » > « Historique des courses », « Historique des revenus » ; « Frais » > « Frais fixes », « Dépenses ». Pas de quatre rubriques principales.
- Historique courses : reprendre règles validées de Mon Taxi et Pro après audit (effectuées/fausses/annulées, moi/autres, tri, recherche, édition, suppression/corbeille, commissions, reçus), sans inventer ni remplacer les règles existantes.
- Après clôture : modification du montant réellement encaissé en touchant le montant de la fiche historique ; exemple prix 64,80 €, cash encaissé 70 €, pourboire inclus 5,20 €. Conserver prix initial, traçabilité et absence de doublon ; mettre à jour agrégats, sans créer de reçu non demandé.
- Historique revenus : hier, semaine, mois, mois précédent, année, période libre ; nombre de courses, jours travaillés, recette nette, moyenne par jour travaillé, moyenne par course, total des frais, ventilation paiements. Auditer et reprendre précisément les règles historiques de Mon Taxi, en priorité celles déjà validées.
- Frais fixes : enregistrement, édition, suppression et dates de validité des charges récurrentes.
- Dépenses : charges ponctuelles (carburant, parking, achats...), éditables ; déduites des frais du mois, PAS de la caisse nette du jour.
- Règles existantes à préserver : caisse réelle = espèces - commissions payées ; recette jour = carte nette + caisse réelle + appli ; frais SumUp 1,69 % distincts ; aucune double comptabilisation.

## Critères de livraison
1. Inspecter le code actif et l'ancienne app Mon Taxi pour récupérer les comportements exacts, signaler les contradictions et résoudre sans régression.
2. Implémenter par petits changements isolés ; tests ciblés et non-régression des zones touchées, ne pas refaire les validations inchangées.
3. Priorité Fold fermé portrait, pas de boutons collés/superposés, sauvegarde/persistance, QR et jetons non altérés.
4. Version Android supérieure à l'installée, même application et signature compatible ; APK release signée téléchargeable directement .apk, jamais ZIP, installation par-dessus sans perte de données.
5. Ne jamais annoncer une APK prête sans artefact .apk vérifié, signature et tests confirmés.
