# Travailler sans réseau

L'application fonctionne **hors ligne** : ce que votre compte a le droit de voir est copié sur le téléphone, et vos actions sont envoyées dès que le réseau revient.

<!-- mots-clés : offline, synchronisation, sync, file d'attente, en attente d'envoi, wifi, cache, place, préchargement, réseau -->

## Ce qui est gardé sur le téléphone

Dès que le réseau est là, l'application **précharge** :

1. les listes de tous les modules ;
2. les fiches qui ont changé (devis, factures, véhicules, outils, articles, chantiers, plans, notes, documents, conversations) ;
3. les fichiers : documents joints (dans la limite de place choisie) et photos.

Les étapes 2 et 3 peuvent attendre le **Wi-Fi** si le réglage le demande. Le préchargement se refait au plus toutes les 30 minutes.

## Créer et modifier sans réseau

Créations et modifications (tâches, rapports, demandes, dépenses, notes, équipements…) sont mises dans une **file d'attente**. Elles portent la mention **En attente d'envoi** jusqu'à leur envoi.

L'envoi se fait automatiquement : au retour du réseau, quand l'application revient au premier plan, et toutes les minutes. Une même action n'est jamais enregistrée deux fois.

Un bandeau **Hors ligne** s'affiche tant qu'il n'y a pas de réseau.

## Suivre la synchronisation

*Profil › Synchronisation* : **Actions en attente**, actions **refusées** par le serveur (avec la raison), **Dernier envoi**.

*Profil › Hors ligne* : **Place maximale** des documents gardés, **Vider** le cache des fichiers.

## Sécurité

Seules les données que votre compte peut voir sont stockées. Tout est **effacé à la déconnexion** ou si votre type de compte change.
