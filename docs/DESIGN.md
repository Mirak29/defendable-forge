# Intégration visuelle : le panneau Defendable selon l'Atlassian Design System

Étudié puis appliqué le 2026-12-09. Sources : atlassian.design (foundations, content, accessibility), docs Forge (theming, Custom UI), l'API réelle des paquets Atlaskit installés, et des mesures faites sur le panneau dans Bitbucket. Chaque état du panneau se revoit dans la galerie locale (section 6).

## 1. Le choix technique
| Option | Rendu | Voix (micro, reconnaissance) | Verdict |
|---|---|---|---|
| UI Kit (`@forge/react`, rendu natif) | Natif, parfait | ❌ pas d'accès aux API du navigateur | Impossible pour le cœur vocal |
| Custom UI en HTML/CSS maison | Approximatif | ✅ | Abandonné |
| **Custom UI + React + Atlaskit** | **Les vrais composants de Bitbucket** | ✅ | **Retenu** |

- Paquets : `react@18` (les paquets Atlaskit exigent React 18 au plus), `@atlaskit/tokens`, `css-reset`, `primitives`, `button`, `form`, `radio`, `textarea`, `section-message`, `lozenge`, `spinner`, `heading`, `link`, `icon`.
- Atlaskit injecte ses styles à l'exécution : le manifest autorise `permissions.content.styles: ['unsafe-inline']`. Ce n'est pas de l'egress : l'app reste éligible Runs on Atlassian.
- `view.theme.enable()` **avant** le premier rendu : Forge pose `data-color-mode` et les variables `--ds-*` de Bitbucket. Aucune couleur en dur, uniquement des tokens : le mode sombre suit tout seul.
- **Police** : les tokens demandent « Atlassian Sans », que l'iframe ne reçoit pas (elle retombait sur Segoe UI). Atlassian Sans est dérivée d'Inter : le panneau embarque Inter (licence SIL OFL, `static/fonts/`, 133 Ko) sous le nom de famille « Atlassian Sans ». Les tokens la trouvent sans aucun appel externe, donc sans perdre Runs on Atlassian.
  Le premier rendu attend cette police, une seconde au plus (`static/font.ts`). Forge mesure la hauteur du cadre quand le contenu change, pas quand une police arrive en retard. Inter est plus large que Segoe UI : sans cette attente, la dernière ligne du panneau était coupée.

## 2. Fondations à respecter
- **Couleurs** : `color.text` (corps), `color.text.subtle` / `color.text.subtlest` (secondaire), `color.link`, `color.border`, `color.icon.discovery` (marque IA). Choisir un token pour son **sens**, jamais pour sa teinte. Aucune information portée par la couleur seule : chaque statut a un libellé.
- **Espacement** (base 8 px) : `space.050` 4 · `space.100` 8 · `space.150` 12 · `space.200` 16. Rien en px brut.
- **Typographie** : `font.body` 14/20 (défaut), `font.body.small` 12/16 (avec parcimonie), `font.body.large` 16/24 (la question), `font.heading.xsmall` 14/20.
- **Rayons** : `radius.large` 8 pour les cartes du résumé ; les composants gardent les leurs.
- **Alignement** : mesuré dans Bitbucket, le contenu du panneau commence 8 px sous son titre, aligné à gauche sur le texte de la description. Le panneau n'a donc ni marge gauche ni cadre ; seulement 4 px en bas pour ne pas couper l'anneau de focus.
- **Accessibilité** : contraste 4,5:1 ; sémantique HTML (`label`, `ul`, groupe de radios nommé) ; tout au clavier (Ctrl/⌘+Entrée envoie) ; ce qui change est annoncé (`aria-live="polite"`, `role="status"`).

## 3. Règles de rédaction (Atlassian content design)
- Sentence case partout. Pas de point d'exclamation, ni à l'écran ni dans ce que la voix lit. Pas de « please », « sorry », « OK », « Success ».
- Boutons : verbe à l'impératif, 1 à 3 mots, sans article : Explain my changes, Send, Pause, Resume, Repeat, Start over, Try again. Le bouton qui lance la conversation dit ce qu'on va faire, pas seulement « Start ».
- Messages d'erreur : titre de 3 à 4 mots ; corps en 1 à 2 phrases, ce qui s'est passé puis quoi faire.
- Ton pratique : la personne est en pleine revue de code, pas de clin d'œil.
- Chiffres : « Question 2 of 4 », jamais « 2/4 ».
- Tout le panneau parle la langue de la conversation, sinon celle de Bitbucket (`locale`). En français : tutoiement, espace insécable avant `? : ! ;`, guillemets « » autour des mots de la personne.

## 4. Composant par élément
**Emplacement.** Le panneau reste un `bitbucket:repoPullRequestOverviewPanel`, juste sous la description. C'est le seul emplacement Forge visible sans clic qui a la place d'une conversation. Forge ne peut rien poser à côté de Approve et Merge :
- l'action de PR (`repoPullRequestAction`) n'est qu'une ligne du menu ••• et ouvre une modale qui cache le code ;
- la carte de PR devrait tomber en bas de la colonne, avec les builds et les relecteurs, car le nouveau Bitbucket n'a plus de colonne de droite ;
- un merge check est visible de tous, le contraire de « privé ».

**Titre.** Le panneau n'ajoute **ni titre ni cadre** : Bitbucket affiche le titre du manifest en tête du panneau dépliable. Ce titre dit à quoi sert le panneau, même replié :
- « Defendable: explain before you merge » ;
- « Defendable : explique avant de merger ».

Forge le traduit selon la langue de Bitbucket (`app/locales/`, l'anglais sert de repli). Hors production, Bitbucket ajoute le nom de l'environnement, par exemple « (default) ».

| Élément | Composant Atlaskit | Réglage |
|---|---|---|
| Chargement du panneau | `Spinner` | `size="small"`, libellé accessible « Loading » |
| Texte d'accueil | `Text` | `font.body` : quoi (quelques questions, à voix haute), combien de temps (quelques minutes), ce qu'on obtient (un résumé privé) |
| Démarrer | `Button` | `primary`, « Explain my changes », icône micro si la voix est disponible ; en premier sur la ligne |
| Langue | `Radio` en ligne à côté du bouton | groupe nommé pour les lecteurs d'écran (`Box role="radiogroup"`, « Language »), sans légende visible ; passe sous le bouton si la place manque ; pas de `Select`, dont le menu était coupé par l'iframe |
| Attente longue | `Spinner` + `Text` | « Reading your pull request… » / « Writing your summary… » + « This can take up to 30 seconds. » |
| Confidentialité | `Text` | `small`, `color.text.subtlest` |
| Progression | icône IA + `Text` | `small`, `color.text.subtle`, « Question 2 of 4 » |
| État de la voix | `Lozenge` à droite de la progression | Speaking `new` · Listening `inprogress` · Paused `default` · Thinking : `Spinner xsmall` + texte. Toujours sur la même ligne : rien ne saute |
| Question | `Text` | la réaction ou l'accueil en `color.text.subtle`, puis la question en `large` |
| Réponse | `Label` + `TextArea` + `HelperMessage` | `resize="smart"`, 3 lignes, 240 px au plus ; l'aide dit ce que fait le panneau et ce que la personne peut faire |
| Actions | `ButtonGroup` | Send · Pause ou Resume · Repeat (`subtle`) ; **un seul bouton primaire** : Resume quand rien n'est écrit et que le micro est coupé, Send sinon. Start over (`subtle`) à droite |
| Confirmation | `Text` + `ButtonGroup` en ligne | « Start over? Your answers so far will be deleted. » [Start over `danger`] [Cancel, focus] |
| Problème micro | `SectionMessage` `warning` | un message par cause (bloqué, absent, réseau, langue, autre), chacun dit quoi faire |
| Problème serveur | `SectionMessage` | `error` pour l'imprévu, `warning` sinon ; action Try again, ou Start over si la conversation a expiré |
| Titre du résumé | icône IA + `Heading` | `xsmall` en `h3`, puis « Only you can see this. AI wrote it from your answers, so check it. » |
| Points du résumé | `ul` de cartes | bordure `color.border`, `radius.large` ; triés Revisit, Not discussed, Clear |
| Statut d'un point | `Lozenge` | Revisit `moved` · Not discussed `default` · Clear `success` |
| Emplacement | `Link` | ouvre la ligne exacte du diff (`<pr>/diff#L<fichier>T<ligne>`) via `router.navigate` |
| Citation | `Text` avec bordure gauche | `color.text.subtle`, guillemets de la langue |

## 5. Comportements revus
- Le micro est demandé au clic sur Explain my changes, pas au milieu de la première question.
- Une conversation reprise revient en pause : le navigateur exige un clic avant de parler ou d'écouter.
- Reprendre la voix garde ce qui a déjà été dit ou tapé ; taper coupe la voix, rien ne part sans Send.
- Repeat relit la question seule, sans l'accueil ni la réaction.
- Après 20 s de silence, l'aide rassure et dit comment passer à la suite.
- Le résumé est demandé une seule fois par conversation, puis seulement sur Try again.
- Ces règles vivent dans `static/interview.ts`, testées sans navigateur (`src/interview.test.ts`).

## 6. Revoir le design
`node dev/serve-gallery.mjs` (dans `app/`) puis http://localhost:5199/dev/gallery.html : tous les états du panneau dans une réplique de la section Bitbucket, avec `?theme=dark`, `?lang=fr` et `?state=<n>` pour isoler un état.

## 7. Points ouverts
- Poids du bundle : 770 Ko de JavaScript minifié au chargement (1,1 Mo avant le découpage), 70 Ko de CSS, 133 Ko de police. Les thèmes de couleur (environ 300 Ko) sont découpés en morceaux chargés à la demande : seul le thème affiché est téléchargé. Le reste vient surtout de React (127 Ko) et du client de feature flags d'Atlaskit (environ 190 Ko), qu'on garde.
