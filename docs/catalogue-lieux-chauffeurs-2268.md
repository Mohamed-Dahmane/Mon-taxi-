# Mes lieux et chauffeurs — 2268

Base : 2267 finale (`9c15102`). Aucune migration destructive ni modification du stockage des courses, des commissions ou du suivi GPS natif.

- L’écran commun sépare les lieux du répertoire et les points Waze déjà enregistrés. Les lignes ont deux commandes de 48 px, à côté du nom. L’onglet Chauffeurs utilise les mêmes fiches locales et réemploie le formulaire existant.
- L’identité d’un établissement est son identifiant, pas son nom. Les deux fiches The Standard sont sélectionnables séparément dans les suggestions. Le choix d’une fiche transporte cet identifiant, sans fusion avec l’autre fiche ni remplacement par Google. Une adresse libre reste saisissable. Les identifiants de catalogue et codes renseignés restent uniques.
- Un point Waze peut référencer explicitement un établissement, sans altérer ses coordonnées ni être obligatoire pour un lieu simple. Plusieurs points associés ne sont pas départagés arbitrairement pour la suggestion de l’établissement.
- Les chauffeurs rattachés sont des contacts de l’établissement et non les chauffeurs attribués à la course. Le contact par défaut n’est pas écrasé par l’ajout. Les règles existantes de contact/pot ne changent pas. Retirer un chauffeur du répertoire n’efface ni ses anciennes courses ni le contact hôtel associé.
- Le test `tests/refonte-catalogue-browser.cjs` couvre les actions côte à côte, le changement d’onglet, le lien Waze, deux fiches homonymes, le contact par défaut, l’ajout de deux apporteurs et une vraie sauvegarde de réservation. Il simule la réponse Google. Les tests à 360 et 412 px ne remplacent pas un essai du Fold physique.
