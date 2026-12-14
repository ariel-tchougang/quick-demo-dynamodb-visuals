# Démo — DynamoDB, en visuel (M07 + M08)

> 🇬🇧 Version de référence en anglais : [README.md](./README.md)

**En ligne :** <https://ariel-tchougang.github.io/quick-demo-dynamodb-visuals/?lang=fr> (GitHub Pages, la même page ; une copie locale marche aussi hors ligne).

**Budget : jusqu'à 10 minutes par créneau**, en scènes de 3 à 4 minutes choisies le jour même
dans un menu de douze, plus une page d'accueil. Conçue pour les modules 7 et 8 (Amazon DynamoDB)
de **Developing on AWS**, à côté des démos en direct : cette page est ce qu'on montre quand le
message a besoin d'une image — ou quand la démo en direct ne peut pas tourner.

**À retenir :** *dans DynamoDB, les clés que vous choisissez décident du coût de chaque requête —
en capacité, en latence, en rejets. Tout le reste de cette page en découle.*

**Pas de compte AWS, pas de réseau, rien à installer.** Une page statique : double-cliquez sur
`index.html`. Chaque chiffre vient d'un petit moteur dans la page (`assets/engine.js`) qui
applique les règles de DynamoDB — arrondis à 4 Ko / 1 Ko, pages de 1 Mo, plafonds de partition,
burst, capacité adaptative, règle des 2× de la demande — donc quand la salle demande « et avec
2 millions d'items ? », la réponse est calculée, pas écrite d'avance.

---

## Pourquoi celle-ci

Le deck énonce les règles — 4 Ko, 1 Mo, 10 Go, 1 000 WCU — une diapo à la fois. Ce qu'il ne peut
pas montrer, c'est leur **collision avec un motif d'accès** : le journal d'audit à clé `date` qui
marchait vendredi, le GSI qui fait rejeter les écritures de la table, le filtre qui n'a rien
économisé, la clé d'API révoquée que DAX continue de servir pendant cinq minutes, l'enregistrement de stream qui bloque son shard pendant une journée.

Chaque scène montre les trois mêmes choses : les données (partitions, réplicas, une journée de
trafic), la facture (RCU/WCU, dollars, requêtes rejetées) et l'appel (`boto3`, avec le paramètre
qui compte).

---

## Préparation (la veille)

1. Ouvrez `index.html` **dans le navigateur et sur la machine qui projettera**. La police emoji
   de Windows 10 n'a pas certains glyphes récents ; la page les évite, mais vérifiez une fois.
2. Choisissez le thème selon la salle : **mode jour** pour les salles claires et les projecteurs
   faibles, mode nuit sinon (🌙/☀️ en haut à droite). Langue : EN/FR en haut à droite. Les deux
   choix sont mémorisés.
3. Zoomez à 110–125 % (`Ctrl +`) si la salle est profonde. La mise en page tient jusqu'à 1280 px.
4. Choisissez votre parcours (ci-dessous) et appuyez sur **R** dans chaque scène utilisée pour
   repartir des réglages par défaut.
5. **Vérifiez les prix** de `assets/engine.js` (`PRICES`, prix publics us-east-1, vérifiés pour
   la dernière fois en 2026-09) sur les pages de tarifs DynamoDB et DAX si vous comptez citer
   des montants.
6. Copiez le dossier sur une clé USB : c'est la démo *et* son plan B.

Clavier : `←` `→` pages · `1`…`9`, `0` scènes 1 à 10 (scènes 11–12 : `→` depuis la 10) ·
`Origine` accueil · `Entrée` lancer · `R` réinitialiser. Sur AZERTY, les chiffres marchent avec
ou sans Maj. Liens directs : `index.html#gsi`. Mode capture :
`index.html?run=1&lang=fr&theme=dark#modes`.

---

## La page d'accueil

Ouvrez dessus à **M07/07-08**, quand le deck compare relationnel et non relationnel. Elle porte
le passage « laissez-moi faire gagner trois jours à certains d'entre vous » du runbook du module
— **quand DynamoDB est le mauvais choix** —, puis le menu des scènes et les chiffres à retenir
(4 Ko, 1 Ko, 400 Ko, 1 Mo, 3 000/1 000, 10 Go, 5/20, 300 s, 2×). Lisez les quatre cas à voix
haute ; ne les paraphrasez pas.

---

## Le menu

Chaque scène démarre sur un réglage qui est **déjà le cas intéressant** : appuyez d'abord sur
Entrée, puis suivez le parcours.

| # | Scène | Diapos | Min | Parcours depuis les réglages par défaut | Ce qu'on dit |
| --- | --- | --- | --- | --- | --- |
| 1 | **Clés** | M07/14 | 3 | Lancer → les items se rangent par `hash(userId)`, triés par `ts` ; le `BETWEEN` lit 2 items. Clé de tri → *aucune* → **13 des 18 événements remplacés sans erreur**. PK `date` → 16 perdus. Puis lire → *par un attribut hors clé* → `ValidationException`. | « Où vit un item, dans quel ordre. Une Query ne demande que `=` à l'une et une plage à l'autre. » |
| 2 | **Choix des clés** ⭐ | M08/08 | 4 | Lancer → `PK = date` à 2 000 écritures/s : **1 000 écritures/s rejetées**, une barre rouge. Débit → 500 : ça marche (« ça marchait vendredi »). Retour à 2 000, clés → `date#shard` → vert, « la dernière minute » devient dix Queries. Clés → `userId` → la question 1 coûte 5 RCU au lieu de 5 M. | « Aucun choix ne répond à tout. La clé pour la question fréquente, des index pour le reste, et jamais toutes les écritures derrière une seule clé. » |
| 3 | **Cohérence** | M07/15, M08/10 | 3 | Lancer → **la clé révoquée est acceptée une fois** (lecture périmée sur le réplica b). Forte → 0 périmée, RCU 6 → 12. Cocher « leader injoignable » → **des HTTP 500**. Retour en éventuelle, cocher « via un GSI », forte → `ValidationException`. | « L'éventuelle est presque toujours le bon choix, et moitié prix. La forte là où une réponse périmée est un bug — et elle n'existe pas sur un GSI. » |
| 4 | **RCU / WCU** | M07/15-16 | 3 | Lancer → GetItem 4,1 Ko : **2 blocs, 1 RCU en éventuelle / 2 en forte**. Taille → 3,9 : moitié. Opération → Query, N 100, taille 0,2 Ko → **2,5 contre 50** pour BatchGetItem. BatchWriteItem, N 100 → `ValidationException` (25 max). | « Toujours arrondi au-dessus. Une Query arrondit une fois ; un batch arrondit chaque item. RCU, c'est une réservation ; RRU, un ticket de caisse — même unité. » |
| 5 | **Demande vs provisionné** ⭐ | M07/16, M08/10 | 4 | Lancer → vente flash, auto scaling : le zoom montre l'escalier, **1,2 M d'écritures rejetées**. Mode → à la demande : **2,8 M rejetées** (2× le pic précédent). Cocher le pré-chauffage → 0. Trafic → table de dev : 0,16 $/jour à la demande contre 23,40 $ en fixe. | « Provisionné, c'est une réservation ; à la demande, un ticket de caisse. Aucun des deux n'absorbe gratuitement un pic ×10 à froid. » |
| 6 | **Burst & adaptive** | M08/10 | 3 | Lancer → un gros client : le burst le masque 87 s, puis **P1 rejette avec la table à 80 %**. Cocher adaptive → vert. Situation → clé chaude : toujours rouge, tout activé. Cocher le sharding → vert. | « On ne les active pas — ils sont là. Ils pardonnent les pics et le déséquilibre, pas une mauvaise clé. » |
| 7 | **LSI** | M07/17-18 | 3 | Lancer → filtre : **2 000 items lus pour 12**, 200 RCU. Index → LSI (KEYS_ONLY) : 6,5 RCU, **dont 6 de relectures**. Projection → INCLUDE : 0,5. Utilisateur → `ci-bot` → `ItemCollectionSizeLimitExceededException`. Cocher « l'ajouter maintenant » → `ValidationException`. | « Un second ordre de tri dans la clé. Décidé à la création, payé par la table, plafonné à 10 Go par valeur de clé. » |
| 8 | **GSI** ⭐ | M07/19, M08/09 | 4 | Lancer → `PK = result` : **la table rejette 999 écritures/s à cause de l'index**. Index → GSI creux : vert, 1 écriture d'index/s. Question → historique d'une ressource, bon GSI, capacité 500 → contre-pression à nouveau. Forte → `ValidationException`. | « Un index est une copie, et la copie se paie. Forte cardinalité ou index creux, assez de capacité, cohérence éventuelle seulement. » |
| 9 | **Query vs Scan** ⭐ | M08/30-33 | 3 | Faites parier d'abord (2× ? 10× ? 100× ?). Lancer → **500× la capacité** pour les mêmes 400 items. Cocher `ProjectionExpression` → rien ne change. Opération → Limit=100 → **page 1 vide, 2 000 appels**. Table → 2 M d'items, Query → ne bouge pas. | « Le filtre s'applique après la lecture. Vous avez payé chaque item qu'il a jeté. » |
| 10 | **Scan parallèle** | M08/33 | 3 | Lancer → 16 segments : 12 min au lieu de 68 — **64 % des lectures de production rejetées**. Cocher la limite de débit → 14 min, 0 %. Méthode → export vers S3 : 0 RCU. | « Plus vite, en dépensant la capacité plus vite. Même total. Ou ne scannez pas la production du tout. » |
| 11 | **DAX** | M08/46-48 | 4 | Lancer → 20 000 lectures/s : **99 % de succès, 4 ms → 0,43 ms, 108 $ → 20 $/jour**. Lectures → 200/s : DAX coûte ~23× ce qu'il économise. Forte → tout le contourne. Révoquée par un outil d'admin → **la clé marche jusqu'à 5 min**. | « Des microsecondes et moins de lectures sur la table — contre des nœuds à l'heure, des lectures éventuelles seulement, et un TTL à choisir. » |
| 12 | **Streams** | *à fixer* | 4 | Lancer → un enregistrement fait planter la fonction : **shard 1 bloqué, 4 révocations sur 8 propagées**, iterator age qui grimpe jusqu'à ce que l'enregistrement ait 24 h. En cas d'erreur → 2 retries + SQS : le shard repart, mais **9 bons enregistrements sautés**. → `ReportBatchItemFailures` + bisect : seul l'enregistrement fautif part vers la destination. Vue → `KEYS_ONLY`, cocher le filtre → **zéro invocation, aucune erreur**. | « Le journal des modifications de la table, dans l'ordre, pendant 24 heures. Décidez ce que fait un enregistrement en échec *avant* qu'il bloque le shard. » |

### Parcours suggérés

| Créneau | Parcours | Total |
| --- | --- | --- |
| **M07 concepts clés** (diapos 11–19) | Accueil (mauvais choix) → 1 → 4 → 7/8 (l'une des deux) | 10–12 min, sur la section |
| **M08 conception des tables** (après l'exercice du journal d'audit) | 2 → 8 | 8 min |
| **M08 lectures** (si le duel Query/Scan en direct ne peut pas tourner) | 9 → 10 | 6 min |
| **M08 capacité** (autour de la démo de throttling en direct) | 5 → 6 | 7 min |
| **DAX** (M08/46-48) | 11 | 4 min |
| **Streams** (M08, ou avec les sources d'événements Lambda en M09) | 12 | 4 min |
| Salle qui découvre le NoSQL | Accueil → 1 → 3 → 9 | 10 min |

---

## Minute par minute (M08 conception des tables, après l'exercice)

| Min | Écran | Ce qu'on dit |
| --- | --- | --- |
| 0:00 | Scène 2 (touche `2`), réglages par défaut | « Quelqu'un a proposé `PK = date`. Donnons-lui un lundi matin. » Entrée. |
| 0:30 | Une barre rouge, 1 000 écritures/s rejetées | « La table peut bien plus. Une partition, non. Les retries ajoutent de la latence, pas de la capacité. » |
| 1:30 | Débit → 500, Entrée | « Voilà pourquoi ça marchait vendredi. » |
| 2:00 | Retour à 2 000, clés → `date#shard`, Entrée | Vert. Montrez « Query ×10 » : « on a payé le débit d'écriture en complexité de lecture. » |
| 3:00 | Clés → `userId`, Entrée | La question 1 devient une Query à 5 RCU ; les questions 3 et 4 sont rouges. « Donc on les indexe. » |
| 4:00 | Scène 8 (touche `8`), Entrée | « L'index tentant : `PK = result`. » La table rejette des écritures — *à cause de l'index*. Laissez le silence travailler. |
| 5:30 | Index → GSI creux, Entrée | « Seuls les échecs portent l'attribut : une écriture par seconde, un index minuscule. » |
| 6:30 | Question → historique d'une ressource, bon GSI, capacité → 500, Entrée | « Bonnes clés, capacité radine : contre-pression à nouveau. Surveillez les métriques de vos GSI. » |
| 7:30 | Cohérence → forte, Entrée | `ValidationException`. « Éventuelle seulement. » |
| 8:00 | Retour aux diapos | « Un index est une copie, et la copie se paie. » |

## Ordre de coupe

1. La variante « capacité » de la scène 8 — dites-la au lieu de la montrer.
2. L'étape du sharding de la scène 2 — gardez la barre rouge et le « ça marchait vendredi ».
3. Tout ce qui suit la première bannière du GSI.

## Plan B

- La page n'a aucune dépendance : si la machine du projecteur lâche, ouvrez-la depuis la clé USB
  sur n'importe quel portable.
- Captures pré-générées de l'accueil et de chaque scène, déjà jouées, dans `fallback/en/` et
  `fallback/fr/` (réglages par défaut). Régénérez-les après une modification avec
  `powershell -ExecutionPolicy Bypass -File .\make-fallback.ps1` (ajoutez `-Theme dark` pour le
  mode nuit, `-Only gsi,dax` pour quelques pages), ou, sous Linux, macOS ou Git Bash,
  `./make-fallback.sh` (`--theme dark`, `--only gsi,dax`). Les deux demandent Chrome, Chromium
  ou Edge ; `BROWSER=/chemin/vers/chrome` en impose un.

---

## Questions qu'on vous posera

**« Ces chiffres sont réels ? »** Les règles, oui : arrondis, taille des pages, plafonds de
partition, burst, capacité adaptative, règle des 2× de la demande, limites LSI/GSI, messages
d'erreur. Les latences (4 ms pour DynamoDB, 0,4 ms pour un succès DAX, 60 ms par page de 1 Mo),
les retards des réplicas et le débit d'un worker sont indicatifs. Les prix sont les prix publics
us-east-1 — à vérifier avant de les citer. Pour vos propres chiffres :
`ReturnConsumedCapacity="TOTAL"` et CloudWatch.

**« Une mauvaise clé de partition rend DynamoDB plus lent ? »** Pas une requête seule : elle reste
à quelques millisecondes. Ce qui se dégrade, c'est *votre* latence — des requêtes rejetées puis
rejouées avec backoff, et des questions servies par des Scans qui parcourent des gigaoctets
(scène 2).

**« Je peux activer le burst ou la capacité adaptative ? »** Non — les deux sont toujours actifs,
sans coût, pour toutes les tables et tous les GSI. On ne s'en sert pas : on évite d'en dépendre.
Le burst est « au mieux » ; l'adaptive ne fait pas dépasser 1 000 WCU / 3 000 RCU à une partition.

**« La demande peut-elle rejeter des requêtes ? »** Oui : au-delà de deux fois le pic précédent en
moins de 30 minutes, au-delà d'un maximum configuré, ou au-delà du plafond d'une partition. Pour
un lancement prévu, pré-chauffez la table (warm throughput, frais ponctuels).

**« Pourquoi mon GSI fait-il rejeter les écritures de ma table ? »** En mode provisionné, une
écriture de la table qui doit être propagée vers un index dont la capacité — ou la clé la plus
chaude — ne suit pas est rejetée. Surveillez les `WriteThrottleEvents` du GSI, pas seulement ceux
de la table.

**« Combien de GSI peut-on avoir ? »** 20 par table par défaut (un quota qu'on peut faire
relever) ; 5 LSI, fixe.

**« DAX réduit-il les lectures éventuelles ? »** Il les sert depuis la mémoire, donc elles
n'atteignent plus la table — c'est là qu'est l'économie. Les lectures fortement cohérentes vont
toujours jusqu'à DynamoDB, sans cache. Les écritures via DAX mettent à jour le cache d'items, pas
celui des requêtes.

**« Le stream consomme-t-il de la capacité ? Le traitement est-il exactement une fois ? »** Pas de
capacité : lire le stream ne consomme pas les RCU de la table, et l'interrogation du stream par
Lambda est gratuite. Chaque modification apparaît exactement une fois dans le stream, mais Lambda
livre *au moins* une fois (retries) — rendez la fonction idempotente. Besoin de plus de 24 h de
rétention ou de nombreux consommateurs ? Kinesis Data Streams for DynamoDB.

**« Que reçoit la destination d'échec ? »** Pour une source de type stream, les métadonnées du lot
en échec (shard, premier et dernier numéros de séquence) — pas les enregistrements. On les rejoue
depuis le stream, donc dans les 24 h.

**« La lecture périmée de la scène 3 est-elle réaliste ? »** Le mécanisme, oui : trois copies,
une écriture acquittée sur deux, une lecture éventuelle sur n'importe laquelle. AWS ne s'engage
que sur une cohérence « en général en moins d'une seconde » ; les retards de 8 ms / 45 ms à
l'écran servent à rendre le phénomène visible.

**« Pourquoi ne pas faire un Scan pour le tableau de bord ? »** La tuile de la scène 2 : un Scan
complet chaque minute, c'est ~900 $ par jour à la demande — et ces lectures concurrencent la
production. Exportez vers S3 et utilisez Athena (page d'accueil, « vos questions sont
analytiques »).

---

## Pour aller plus loin

- [aws-dynamodb-features-demo](https://github.com/ariel-tchougang/aws-dynamodb-features-demo) — 14 scénarios sur de vraies tables, dont le duel
  Query/Scan, le backoff et l'auto scaling.
- Documentation AWS : *Read/write capacity mode*, *Best practices for designing partition keys*,
  *Best practices for secondary indexes*, *DAX consistency models*.

---

## Licence

MIT, voir [LICENSE](./LICENSE).
