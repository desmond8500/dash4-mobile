# dash4-mobile — consignes

- Une seule app Ionic 9 + Vue 3.5 + Capacitor 8 pour les deux types de compte : gestionnaire et technicien. Interface en français, code en anglais.
- Contenu séparé par type de compte : onglets dans `src/tabs.ts`, écrans avec `meta.accountTypes` / `meta.permissions`. Un technicien ne voit jamais de prix (l'API ne les envoie pas).
- Hors ligne obligatoire : lectures depuis le cache local (`kv`), écritures via `useSyncStore().enqueue()` (file d'attente avec `client_uuid`), jamais d'appel direct à l'API pour une création ou une modification. Photos : `useUploadsStore().keep()` puis `attempt()` (jamais `kv.set` d'un fichier à envoyer) ; une photo ou une action n'est effacée qu'une fois reçue par le serveur, ou supprimée par l'utilisateur dans l'écran Synchronisation.
- Brouillons de formulaire (`useFormDraft`, `stores/drafts.ts`) : saisie et photos gardées sur le téléphone avant l'enregistrement, jamais envoyées d'ici ; le brouillon n'est effacé qu'une fois la saisie dans la file d'attente et ses photos dans `uploads`.
- Erreurs d'envoi classées par `offline/retry.ts`. Une erreur du serveur ne déconnecte jamais ; un 401 garde les données (`auth.expire()`).
- `@dash4/shared` est épinglé sur un commit : voir le CLAUDE.md de dash4-shared pour changer de version.
- Seules les données que le compte a le droit de voir sont stockées sur le téléphone ; tout est effacé à la déconnexion, pour un compte désactivé ou au changement de type de compte.
- Appels API via `api` (`src/services/api.ts`, client de `@dash4/shared`).
- Push direct sur `main` ; tests Vitest pour la logique (file d'attente, navigation, onglets).
- Documentation (guide utilisateur, écran /documentation dans « Plus », réservé aux administrateurs, embarqué donc lisible hors ligne) : un fichier Markdown par page dans `src/docs/` (`NN-slug.md`, `# Titre`, sections `## `, ligne `<!-- mots-clés : … -->` pour la recherche ; pas de tableaux). **Toute fonction ajoutée ou modifiée met à jour la page concernée dans le même commit.**
