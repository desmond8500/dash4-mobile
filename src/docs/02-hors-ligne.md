# Travailler sans réseau

L'application fonctionne **hors ligne** : ce que votre compte a le droit de voir est copié sur le téléphone, et vos actions sont envoyées dès que le réseau revient.

<!-- mots-clés : offline, synchronisation, sync, file d'attente, en attente d'envoi, wifi, cache, place, préchargement, réseau, tout télécharger, base de données, commentaires, contacts, fiches techniques -->

## Ce qui est gardé sur le téléphone

Dès que le réseau est là, l'application **précharge** :

1. les listes de tous les modules, et les liens des outils pratiques ;
2. les fiches qui ont changé : devis, factures, véhicules, outils, articles, **tous les achats** (anciens compris), chantiers, plans, conversations, documents des projets, rapports, véhicules et achats, **notes de toutes les tâches** (terminées comprises) ;
3. ce qui n'a pas de date de modification, rechargé au plus **une fois par jour** : **commentaires** des projets, tâches, demandes, rapports et achats ; **contacts liés** aux projets et aux devis ; **documentation des articles** (fiches techniques, liens, notes : tout le stock pour un gestionnaire, les articles posés sur les chantiers pour un technicien) ; **outils pratiques** des articles ; **documents des systèmes** des chantiers ;
4. les fichiers : documents joints (projets, rapports, véhicules, achats, systèmes, fiches techniques des articles), dans la limite de place choisie, et photos.

Les étapes 2 à 4 peuvent attendre le **Wi-Fi** si le réglage le demande. Le préchargement se refait au plus toutes les 30 minutes.

## Tout télécharger

*Profil › Hors ligne › Tout télécharger maintenant* lance le préchargement tout de suite, même hors Wi-Fi, et recharge ce qui n'a pas de date de modification s'il date de plus d'une heure. Le premier téléchargement complet peut prendre un long moment (l'application ralentit ses appels pour ne pas saturer le serveur) : laissez-la ouverte, de préférence en Wi-Fi. La progression s'affiche sous le bouton.

Les PDF générés à la demande (devis, quantitatifs, rapports, synoptiques) ne sont pas gardés : ils demandent le réseau.

## Créer et modifier sans réseau

Créations et modifications (tâches, rapports, demandes, dépenses, notes, équipements…) sont mises dans une **file d'attente**. Elles portent la mention **En attente d'envoi** jusqu'à leur envoi.

L'envoi se fait automatiquement : au retour du réseau, quand l'application revient au premier plan, et toutes les minutes. Une même action n'est jamais enregistrée deux fois.

Un bandeau **Hors ligne** s'affiche tant qu'il n'y a pas de réseau.

## Suivre la synchronisation

*Profil › Synchronisation* : **Actions en attente**, actions **refusées** par le serveur (avec la raison), **Dernier envoi**.

*Profil › Hors ligne* : **Place maximale** des documents gardés, **Vider** le cache des fichiers.

## Sécurité

Seules les données que votre compte peut voir sont stockées. Tout est **effacé à la déconnexion** ou si votre type de compte change.
