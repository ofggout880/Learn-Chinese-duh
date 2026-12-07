# Configuration de la synchronisation Cloud Supabase (Gratuit & Durcie)

L'application fonctionne immédiatement en mode **local / hors-ligne** sur chaque appareil. L'URL et la clé publique (`sb_publishable_...`) de ton projet Supabase `carnet-hsk` sont déjà configurées dans [src/config/supabaseConfig.ts](./src/config/supabaseConfig.ts).

## Étape 1 — Appliquer le schéma SQL durci (V2) et définir votre mot de passe
1. Dans Supabase, ouvre **SQL Editor > New query**.
2. Colle le contenu complet de [supabase/schema.sql](./supabase/schema.sql).
3. Tout en bas du script, décommente la dernière ligne en mettant votre vrai mot de passe (8 caractères minimum) :
   ```sql
   select public.admin_set_sync_secret('VotreMotDePasse8CarMin');
   ```
4. Clique sur **Run**.

### Ce que protège ce schéma V2
* **Aucune lecture/écriture directe sur les tables** : RLS activé sans aucune policy publique (`HTTP 401` sur `/rest/v1/learner_progress`, `/rest/v1/app_sync_secret` et `/rest/v1/sync_rate_limit`).
* **Mot de passe non modifiable depuis l'extérieur** : seule la fonction privée `admin_set_sync_secret` (inaccessible aux clés publiques) peut définir ou changer le mot de passe.
* **Anti-bruteforce** : 5 tentatives erronées en 10 minutes déclenchent un verrouillage automatique de 15 minutes.
* **Pare-feu JSONB** : chaque profil est limité à 512 Ko max avec validation stricte de la structure (vocabulaire + jusqu'à 200 fiches de notes, impossible d'injecter du contenu hors schéma ou de saturer la base).

## Étape 2 — Fermer les inscriptions Supabase Auth (recommandé)
Dans Supabase : **Authentication > Sign In / Providers > User Signups** : passe **Allow new users to sign up** sur **OFF** et sauvegarde.

## Étape 3 — Connecter vos appareils
Sur votre ordinateur et sur le téléphone d'Agathe :
1. Ouvrez le site, cliquez sur **Local** en haut à droite.
2. Saisissez simplement votre **mot de passe commun** (mémorisé localement sur l'appareil).
3. Cliquez sur **Connecter et synchroniser**.
