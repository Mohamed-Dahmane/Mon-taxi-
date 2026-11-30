# Mon Taxi Pro — Intégration progressive (30/11/2026)

Branche isolée issue de la version 2205. Ne pas modifier l'APK stable.

## Règle d'exécution validée
- Intégrer toutes les améliorations réalisables et vérifier chacune.
- En cas de blocage, consigner le fichier, l'étape, l'erreur, la cause présumée et la reprise nécessaire ; passer au chantier indépendant suivant.
- Ne pas contourner une erreur qui menace les données, la signature, les encaissements ou la sécurité.
- Compiler et vérifier une APK de test signée après intégration des changements compatibles.
- Traiter les blocages restants individuellement après les intégrations non bloquées.

## Fonctions approuvées — à vérifier et intégrer
- [ ] Historique : effectuées, fausses courses, annulées ; compteurs, mois, chauffeur.
- [ ] Waze vers origine séparé de Charger ; icône voiture verte et lieu.
- [ ] Sons discrets : un seul pour Charger/début, fin, cash, SumUp, reçu, erreur ; mode silencieux.
- [ ] Charges mensuelles : conserver les 17 catégories et permettre personnalisation sans doublon.
- [ ] Caisse : calcul automatique et ajustements individuels tracés, sans double comptage.
- [ ] Reçus : cible WhatsApp = numéro saisi, repli PDF/lien/PNG/lien PNG selon faisabilité.

## Problèmes mis de côté
Aucun problème nouveau confirmé à ce stade ; renseigner les erreurs réelles pendant l'intégration.

## Critères de sortie
- Compilation Android réussie et signature release compatible avec la version installée.
- Installation sans perte de données.
- Tests fonctionnels et non-régression sur Fold fermé/déplié, clavier et retour Android.
- Fournir l'APK directe seulement après validation réelle.
