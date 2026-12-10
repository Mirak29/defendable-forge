# Les questions de Defendable

Le problème : une équipe perd peu à peu la compréhension de son propre code. On l'appelle la dette de compréhension (*comprehension debt*). Le code généré par l'IA l'accélère : on produit plus vite qu'on ne comprend. Defendable sert à repérer ce que l'auteur d'une PR n'a pas compris, avant le merge, et à l'aider à aller plus loin. Ce n'est pas un examen.

## Ce qu'en disent les managers et les tech leads (recherche du 10 décembre 2026)

- **Le symptôme est dans la PR.** Les relecteurs approuvent parce que les tests passent, sans pouvoir décrire comment le code échoue. Les descriptions disent *ce qui* change, pas *pourquoi* le design tient ([dev.to, comprehension debt](https://dev.to/tamizuddin/ai-comprehension-debt-the-hidden-maintenance-crisis-of-ai-generated-code-and-how-to-pay-it-down-2nhk), [Faros AI](https://www.faros.ai/blog/comprehension-debt-in-software-engineering)).
- **Ce que les tech leads demandent à l'auteur.** Expliquer le changement simplement, expliquer les contrats et les chemins d'échec ; la règle « explain-any-hunk » : si on pointe un morceau et que l'auteur ne sait pas l'expliquer, la PR n'est pas prête ([dev.to, comprehension debt](https://dev.to/tamizuddin/ai-comprehension-debt-the-hidden-maintenance-crisis-of-ai-generated-code-and-how-to-pay-it-down-2nhk), [thoughtbot](https://thoughtbot.com/blog/how-to-review-ai-generated-prs)).
- **Défendre ses choix.** Les guides de revue demandent de discuter les compromis et l'alternative écartée ; une bonne question : « que faudrait-il croire pour choisir cette approche ? » ([thoughtbot, guide de revue](https://raw.githubusercontent.com/thoughtbot/guides/master/code-review/README.md), [MIT handbook](https://engineering.ol.mit.edu/handbook/delivering/code-review/), [freeCodeCamp](https://www.freecodecamp.org/news/how-to-make-effective-decisions-by-comparing-alternatives-99ab7d4388bb/)).
- **L'impact sur le reste du code.** Les checklists demandent si le changement touche d'autres équipes ou d'autres parties du système ([code review checklist](https://www.Github.com/mgreiler/code-review-checklist)).
- **La carte mentale s'efface.** Quand l'IA écrit la fonctionnalité, l'équipe saute le travail lent qui construit sa compréhension du code ; relire n'apprend pas autant qu'écrire ([Addy Osmani](https://addyosmani.com/blog/comprehension-debt/), [Hacker News](https://news.ycombinator.com/item?id=44743115), [Sean Goedecke](https://www.seangoedecke.com/programming-with-ai-agents-as-theory-building), [Product Hunt](https://www.producthunt.com/p/general/ai-writes-fast-but-do-you-know-what-it-s-breaking)).

Les chiffres cités par ces sources viennent souvent d'éditeurs d'outils : ils indiquent une tendance, pas une mesure.

## Ce qu'on en tire

1. **Le code autour du changement.** Le modèle lit, en plus du diff, le code existant lié à la PR (`app/src/related-code.ts`) : les modules locaux qu'importent les fichiers changés (ce dont la PR dépend) et les fichiers voisins qui importent un fichier changé (ce que la PR touche). Au moins deux questions portent dessus quand il y en a.
2. **Les choix.** Pourquoi comme ça et pas autrement, ce que ça coûte, quand ça cesserait d'être le bon choix. Au moins deux questions.
3. **Ce qui se passe quand** : échec, lenteur, relance, doublon, deux choses en même temps, entrée limite, ou promesse de la description que le code ne tient pas.

Et pour que ça reste une conversation, pas un interrogatoire :

- de 5 à 10 questions selon la taille du changement (5, plus une par tranche de 40 lignes ajoutées) ;
- une seule idée par question, 20 mots au plus, jamais deux questions reliées par « et » ;
- une relance au plus par question, sur le ton d'un collègue curieux ;
- on commence par une question facile sur le but du changement ;
- le résumé dit quoi relire, nomme le fichier existant concerné et propose une prochaine étape concrète.

Ces règles ne restent pas dans le prompt : au premier essai dans Bitbucket, le modèle a posé une question double et aucune question de choix. Le format de réponse demande donc une question d'ouverture puis une liste par famille (au moins 2 « choix », 1 « autour », 1 « et si »), que le serveur pose à tour de rôle (`app/src/llm-output.ts`). Une question double (deux points d'interrogation, ou « et que… », « and what… ») est retirée tant qu'il en reste au moins 3. On ne redemande pas au modèle : le resolver a environ 25 secondes et un plan en prend déjà une quinzaine.

Limite connue : seuls les imports relatifs JavaScript et TypeScript sont suivis.
