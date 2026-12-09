# Mon Taxi Pro 2271 — hôtels, pseudos et contacts

## Parcours
Dans « Hôtel associé », un seul champ affiche des suggestions dès la première lettre. Le champ accepte une partie du nom ou du pseudo, ainsi que l’adresse, sans distinction d’accents ou de casse. Les fiches du répertoire passent avant le catalogue. Chaque résultat précise son adresse lorsque connue ; les homonymes gardent leur identité et leurs contacts distincts.

Un résultat du catalogue ouvre une fiche préremplie avec le nom et l’adresse du recensement. Le pseudo est indépendant, et l’enregistrement est explicite. Une recherche sans résultat ne fabrique pas d’hôtel. Les fiches locales déjà enregistrées sans adresse restent consultables et modifiables.

Le catalogue embarqué fonctionne sans réseau. Il combine [Ville de Bruxelles / Visit.Brussels](https://opendata.brussels.be/explore/assets/lieux_culturels_touristiques_evenementiels_visitbrussels_vbx/) et [OpenStreetMap](https://www.openstreetmap.org/copyright). L’adresse qui manquait pour le [Hilton Garden Inn Brussels City Centre](https://www.hilton.com/fr/hotels/brugigi-hilton-garden-inn-brussels-city-centre/hotel-location/) a été complétée depuis sa fiche officielle. Le catalogue n’est pas un annuaire exhaustif en temps réel.

## Associations
Un hôtel peut avoir un ou plusieurs contacts, dont un chauffeur. La fiche d’un contact permet de l’associer à d’autres hôtels enregistrés. Chaque hôtel garde son pseudo et son contact par défaut. Les contacts d’hôtel gardent des identifiants distincts pour ne pas déplacer les courses ni les commissions ; la liaison à un chauffeur garde son identité de chauffeur. Aucune attribution de course ni communication n’est déclenchée par le rattachement.

## Vérification
Scénarios navigateur à 360 et 412 px avec contacts fictifs : sélection d’un hôtel homonyme, recherche sans résultat, choix d’un hôtel du catalogue et saisie du pseudo, réutilisation d’un chauffeur, rattachements depuis un contact. Essai physique du Fold non réalisé.
