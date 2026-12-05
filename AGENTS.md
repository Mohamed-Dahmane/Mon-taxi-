# Mon Taxi Pro — règles de développement et de validation

## Méthode obligatoire
1. Auditer le périmètre concerné et identifier toutes les anomalies avant de corriger.
2. Rechercher la cause racine et privilégier une correction commune plutôt que des rustines écran par écran.
3. Harmoniser les composants et règles partagés; préserver les fonctionnalités déjà validées.
4. Corriger, puis lancer les tests ciblés et les contrôles de régression nécessaires selon les dépendances. Ne pas répéter inutilement les tests hors périmètre.
5. Ne jamais forcer une validation, masquer un échec, désactiver un contrôle pertinent ou affaiblir une assertion pour obtenir un résultat positif. Adapter un test uniquement si une exigence explicitement approuvée a changé ou si un défaut du test est démontré; conserver une vérification effective.
6. Ne généraliser un nouveau composant qu'après validation de son premier périmètre.
7. Distinguer modification enregistrée, test réussi, compilation réussie et validation réelle sur appareil. Signaler les limites et blocages. Ne pas déclarer terminé sans preuves.

## Ergonomie
- Le format téléphone plié vertical est la référence. Le format déplié conserve la même largeur logique centrée, sans réorganisation imposée par la largeur physique.
- Harmoniser marges, espacements, zones tactiles et menus. Aucun chevauchement de commandes actives; aucune sélection accidentelle derrière un menu.
- Les menus secondaires privilégient des lignes textuelles tactiles d'au moins 48 dp, sans encadrement individuel, et se ferment après sélection. Conserver les boutons d'action principale.
- Vérifier les interactions, le clavier et la géométrie avant généralisation.

## Évolution des règles
En cas de blocage, examiner d'abord si la règle elle-même est en cause. Si oui, documenter la justification et soumettre toute modification de fond au propriétaire avant application. Sinon, conserver la règle et poursuivre la recherche de solution. Ne pas contourner silencieusement une règle.

## Livraison
Préserver les données de production. Une livraison Android destinée à l'utilisateur doit être une APK signée permettant la mise à jour, directement téléchargeable sans ZIP. Ne pas annoncer une livraison non vérifiée.

Ces instructions s'appliquent au dépôt. Leur présence ne constitue pas à elle seule une garantie d'exécution: les règles vérifiables doivent être couvertes par des tests et, lorsque configuré, des contrôles obligatoires avant intégration.
