# Configuration de la synchronisation Cloud Supabase (Gratuit)

L'application fonctionne immédiatement en mode **local / hors-ligne** sur chaque appareil. Pour synchroniser automatiquement les espaces **Matthieu** et **Agathe** entre ton téléphone et ton ordinateur :

## Étape 1 — Créer le projet Supabase gratuit
1. Crée un compte sur [supabase.com](https://supabase.com) et clique sur **New Project**.
2. Choisis un nom (ex. `carnet-hsk`) et la région la plus proche (ex. `eu-west-3` Paris).

## Étape 2 — Exécuter le script SQL sécurisé
1. Dans Supabase, ouvre **SQL Editor > New query**.
2. Copie le contenu de `supabase/schema.sql` (ou clique sur **Copier le SQL** directement depuis le bouton **Local / Cloud** dans l'application).
3. Clique sur **Run**.

Ce script active le chiffrement `pgcrypto`, active **Row Level Security (RLS)** sur toutes les tables (aucune lecture/écriture directe possible) et expose uniquement deux fonctions RPC sécurisées par votre **mot de passe commun**.

## Étape 3 — Récupérer l'URL et la clé Anon
1. Va dans **Project Settings > API** (ou **Data API**).
2. Copie :
   - **Project URL** (`https://xxxxx.supabase.co`)
   - **anon / public key** (`eyJhbGci...`)

## Étape 4 — Comment connecter l'app (ou mettre en dur dans le code)

### Option A : Via l'interface de l'application (sans toucher au code)
Clique sur le bouton **Local** en haut à droite de l'app, colle ton **Project URL**, ta **clé Anon** et choisis un **mot de passe commun** (au moins 4 caractères). Lors de la toute première synchronisation, ce mot de passe est enregistré (hashé en bcrypt) dans Supabase ; sur tes autres appareils, il suffira de saisir le même mot de passe.

### Option B : Mettre l'URL et la clé Anon en dur dans le code (recommandé une fois ton projet créé)
Ouvre le fichier `src/config/supabaseConfig.ts` et renseigne les deux constantes en haut du fichier :

```ts
export const HARDCODED_SUPABASE_URL = 'https://xxxxx.supabase.co';
export const HARDCODED_SUPABASE_ANON_KEY = 'eyJhbGci...';
```

Puis commit et push sur `main` :
```bash
git add src/config/supabaseConfig.ts
git commit -m "chore: configure supabase endpoint"
git push
```

**Pourquoi est-ce sans danger sur un dépôt GitHub public ?**
- La clé `anon` est prévue pour être publique côté navigateur.
- Les tables `app_sync_secret` et `learner_progress` ont **RLS activé sans aucune policy publique** : personne ne peut lire ou modifier vos données via l'API REST.
- Seules les fonctions `pull_learner_progress` et `push_learner_progress` vérifient votre **mot de passe commun** (qui, lui, n'est **jamais** écrit dans le code et reste saisi une seule fois par appareil).
