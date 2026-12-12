# Carnet HSK — Apprendre le chinois (HSK 3.0 Niveaux 1 à 3)

![App Logo](./docs/logo.png)

Churn-Aware Matchmaking Optimization & Source 2 Telemetry

> Predicting 14-day player abandonment and acute tilt across 8,625 rolling windows (1,094 players) using leak-free Source 2 telemetry, regularized Gradient Boosting, and ethical 50/50 matchmaking policy design.

## Fonctionnalités

1. **Dashboard** : suivi détaillé de ta progression globale et par niveau HSK 1, 2 et 3, statistiques par catégorie thématique, filtres sur les mots connus / en cours / découverts, et accès direct aux erreurs passées.
2. **Parcours & Fiches** : paliers thématiques progressifs (Salutations, Famille, Manger, Voyager, Temps & Nombres, Maison, Études & Travail, Shopping, Santé, Actions, Descriptions, Grammaire) avec fiches complètes (Hanzi, Pinyin, Français, Audio MP3, Illustration SVG, Décomposition par caractère, Phrase d'exemple HSK 1–3 avec audio MP3).
3. **Exercices** : quiz par thème, global par niveau HSK, révision ciblée ou focus sur les **erreurs passées** (images, écoute MP3, vocabulaire/pinyin, phrases à trous et remise en ordre des mots).
4. **Map Interactive** : vue complète des **1 000 mots HSK** ou des **caractères uniques** avec code couleur (**Blanc** Non appris, **Rouge** Découvert, **Orange** En cours, **Vert** Connu 100 %) et mode **Marquage rapide** pour cocher tes acquis en un clic.
5. **Espaces Matthieu & Agathe + Cloud Supabase** : sauvegarde locale hors-ligne automatique + synchronisation multi-appareils protégée par un mot de passe commun (voir [SUPABASE_SETUP.md](./SUPABASE_SETUP.md)).

## Mise en ligne sur GitHub Pages

1. Ouvre ton dépôt GitHub `ofggout880/Learn-Chinese-duh`.
2. Va dans **Actions > New workflow > set up a workflow yourself** et colle le contenu de [docs/github-pages-deploy.yml](./docs/github-pages-deploy.yml) dans `.github/workflows/deploy.yml` (ce fichier n'a pas été poussé directement car ton token Git local n'avait pas la permission `workflow`).
3. Va ensuite dans **Settings > Pages** et sélectionne **Source : GitHub Actions**. Le site sera compilé et mis en ligne automatiquement.

## Démarrage en local

```bash
npm install
npm run dev
```

Pour lancer les tests et le build :

```bash
npm test
npm run build
```

---

🔗 [Voir le projet sur GitHub](https://github.com/ofggout880/Learn-Chinese-duh)