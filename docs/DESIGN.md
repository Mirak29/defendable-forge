# Intégration visuelle : le panneau Defendable selon l'Atlassian Design System

Étudié le 2026-12-09. Sources : atlassian.design (foundations, content, accessibility), docs Forge (theming, Custom UI), et l'API réelle des paquets Atlaskit installés (`@atlaskit/*`, versions de décembre 2026). Les pages composants d'atlassian.design sont rendues en JavaScript : leurs variantes ont été lues dans les types des paquets.

## 1. Le choix technique
| Option | Rendu | Voix (micro, reconnaissance) | Verdict |
|---|---|---|---|
| UI Kit (`@forge/react`, rendu natif) | Natif, parfait | ❌ pas d'accès aux API du navigateur | Impossible pour le cœur vocal |
| Custom UI en HTML/CSS maison (actuel) | Approximatif | ✅ | À remplacer |
| **Custom UI + React + Atlaskit** | **Les vrais composants de Bitbucket** | ✅ | **Retenu** |

- Paquets : `react@19`, `react-dom@19`, `@atlaskit/tokens`, `@atlaskit/css-reset`, `@atlaskit/button`, `@atlaskit/section-message`, `@atlaskit/lozenge`, `@atlaskit/spinner`, `@atlaskit/textarea`, `@atlaskit/heading`, `@atlaskit/primitives`, `@atlaskit/select`, `@atlaskit/code`, `@atlaskit/icon` (tous compatibles React 18/19).
- Atlaskit injecte ses styles à l'exécution (Compiled et Emotion) : le manifest doit autoriser `permissions.content.styles: ['unsafe-inline']`. Ce n'est pas de l'egress : l'éligibilité Runs on Atlassian est conservée (à vérifier avec `forge eligibility`).
- `view.theme.enable()` **avant** le premier rendu : Forge pose `data-color-mode` (light/dark) et les variables `--ds-*` de Bitbucket. Aucune couleur en dur, uniquement des tokens : le mode sombre suit tout seul.
- **Police** : les tokens demandent `"Atlassian Sans", ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", …`. L'iframe ne reçoit pas les polices de Bitbucket : sans fichier de police embarqué, elle retombe sur la police système (Segoe UI sous Windows, San Francisco sur Mac). C'est le seul écart possible avec Bitbucket ; l'embarquer n'est envisageable que si la licence d'Atlassian Sans le permet (à vérifier, non tranché).

## 2. Fondations à respecter
- **Couleurs** : `color.text` (corps), `color.text.subtle` / `color.text.subtlest` (secondaire), `color.link`, `color.border`, `color.background.neutral` (fond discret), `color.background.{success|warning|danger|information|discovery}[.subtler|.bold]`, `elevation.surface` / `.sunken` / `.raised` (+ `elevation.shadow.raised`). Choisir un token pour son **sens**, jamais pour sa teinte. Aucune information portée par la couleur seule.
- **Espacement** (base 8 px) : `space.050` 4 · `space.100` 8 · `space.150` 12 · `space.200` 16 · `space.300` 24. Rien en px brut.
- **Typographie** : `font.body` 14/20 (défaut), `font.body.small` 12/16 (avec parcimonie), `font.body.large` 16/24, `font.heading.xsmall` 14/20 gras, `font.heading.small` 16/20 gras, `font.code` 12/20.
- **Rayons** : `radius.small` 4 (lozenges), `radius.medium` 6 (boutons, champs), `radius.large` 8 (cartes, conteneurs).
- **Mouvement** : interactions 50–150 ms, transitions 150–400 ms, rien sous `prefers-reduced-motion`. Pas d'animation décorative (le point rouge qui pulse disparaît).
- **Accessibilité** : contraste 4,5:1 (texte) ; sémantique HTML ; clavier ; états annoncés (`aria-live="polite"`) ; jamais la couleur seule (chaque statut a un libellé).

## 3. Règles de rédaction (Atlassian content design)
- Sentence case partout. Pas de point dans les titres ni les boutons. Pas de point d'exclamation. Pas de « please », « sorry », « OK », « Success ».
- Boutons : verbe à l'impératif, 1 à 2 mots, sans article.
- Titres de message : 3 à 4 mots. Corps : 1 à 2 phrases (cause, prochaine étape).
- Ton pratique : la personne est en pleine revue de code, pas de clin d'œil.
- Chiffres : « Question 2 of 4 », jamais « 2/4 ».

| Actuel | Proposé | Règle |
|---|---|---|
| Start the conversation | **Start** (ou « Explain changes ») | 1–2 mots, pas d'article |
| Send now | **Send** | pas de mot de remplissage |
| Repeat the question | **Repeat** | 1–2 mots |
| Resume listening | **Resume** | 1–2 mots |
| Worth a second look | **Review** | statut court, sans tournure |
| Your private summary | **Your summary** + « Only you can see this summary. » | titre court, la confidentialité va dans le corps |
| Listening — pause for a moment when you are done | Lozenge **Listening** + aide « Pause briefly when you're done » | statut = lozenge, aide = texte discret |
| « Hi! Let's go… » (accueil lu et affiché) | « Hi. Let's go through your pull request together… » | pas d'exclamation |

## 4. Composant par élément
Le panneau n'ajoute **ni titre ni cadre** : Bitbucket affiche déjà « Defendable » en tête du panneau dépliable. Le contenu commence directement, sur la surface courante.

| Élément | Composant Atlaskit | Réglage |
|---|---|---|
| Texte d'accueil | `Text` (primitives) | `font.body`, `color.text` |
| Note de confidentialité | `Text` | `size="small"`, `color.text.subtlest` |
| Langue | `Select` | `spacing="compact"`, libellé visible « Language » |
| Démarrer | `Button` | `appearance="primary"` |
| Progression | `Text` | `size="small"`, `color.text.subtlest`, « Question 2 of 4 » |
| Question de l'IA | `Box` | fond `color.background.neutral`, `radius.large`, padding `space.200`, `font.body.large` ; icône IA discrète |
| État de la voix | `Lozenge` | Speaking `appearance="new"` · Listening `appearance="inprogress"` · Paused `appearance="default"` · Thinking : `Spinner size="small"` + texte |
| Réponse | `TextArea` | `resize="smart"`, `Label` « Your answer », aide « You can edit before sending » |
| Actions | `ButtonGroup` | Send `primary` · Pause/Resume `default` · Repeat `subtle` |
| Historique | `details` stylé ou `Button subtle` « Show conversation » | texte `font.body` |
| Erreur micro | `SectionMessage` | `appearance="warning"`, titre « Microphone unavailable », corps « Type your answer instead, or allow the microphone in your browser settings. » |
| Erreur serveur | `SectionMessage` | `appearance="error"`, titre court, corps : ce qui s'est passé + « Try again » |
| Chargement | `Spinner size="small"` + `Text` subtle | « Reading your pull request… » |
| Titre du résumé | `Heading` | `size="xsmall"` « Your summary » |
| Point du résumé | `Box` | `border color.border`, `radius.large`, padding `space.150` |
| Statut d'un point | `Lozenge` | Clear `appearance="success"` · Review `appearance="moved"` (warning) · Not discussed `appearance="default"` |
| Emplacement | `Code` (inline) | `src/payments/webhook.ts:20` |
| Citation | `Box` en `blockquote` | bordure gauche `color.border`, texte `color.text.subtle` |
| Recommencer | `Button` | `appearance="subtle"` « Start again » |

## 5. Points ouverts
- Police Atlassian Sans dans l'iframe (licence à vérifier) ; sinon police système, comme les autres apps Custom UI.
- Poids du bundle avec React et Atlaskit : à mesurer (objectif < 1 Mo, quota de 75 Mo par semaine largement respecté).
- `content.styles: unsafe-inline` : version majeure (une approbation de plus sur notre workspace ; sans effet pour une première installation chez les juges).
