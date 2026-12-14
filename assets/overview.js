/* The overview page: when not to use DynamoDB, the scene menu, the numbers to remember. */
(function (global) {
  'use strict';

  const { tr, esc, md } = global.H;

  const WRONG = {
    intro: {
      en: 'Let me save some of you three days. DynamoDB is the **wrong** choice when:',
      fr: 'Laissez-moi faire gagner trois jours à certains d’entre vous. DynamoDB est le **mauvais** choix quand :',
    },
    items: [
      {
        icon: '🧭',
        en: '**You don’t know your access patterns yet.** A relational schema tolerates a change of mind. A partition key does not. If the product isn’t settled, relational is the cheaper mistake.',
        fr: '**Vous ne connaissez pas encore vos motifs d’accès.** Un schéma relationnel tolère qu’on change d’avis. Une clé de partition, non. Si le produit n’est pas stabilisé, le relationnel est l’erreur la moins chère.',
      },
      {
        icon: '🔗',
        en: '**You need joins across entities, ad hoc.**',
        fr: '**Vous avez besoin de jointures entre entités, à la volée.**',
      },
      {
        icon: '📊',
        en: '**Your questions are analytical** — “revenue by region by quarter.” That’s Athena over an S3 export, or Redshift. Scanning a production table to feed a dashboard is how you take your own site down.',
        fr: '**Vos questions sont analytiques** — « chiffre d’affaires par région et par trimestre ». C’est Athena sur un export S3, ou Redshift. Scanner une table de production pour alimenter un tableau de bord, c’est le meilleur moyen de faire tomber son propre site.',
      },
      {
        icon: '🐢',
        en: '**Your team has no NoSQL experience and the workload is 200 requests a minute.** You’ll spend more on modelling than you’ll ever save.',
        fr: '**Votre équipe n’a aucune expérience NoSQL et la charge est de 200 requêtes par minute.** Vous dépenserez plus en modélisation que vous n’économiserez jamais.',
      },
    ],
    right: {
      en: 'It’s the **right** choice when you *do* know your access patterns, they’re stable, and you need them to still work at 40,000 requests a second.',
      fr: 'C’est le **bon** choix quand vous *connaissez* vos motifs d’accès, qu’ils sont stables, et qu’ils doivent encore fonctionner à 40 000 requêtes par seconde.',
    },
  };

  const TEASER = {
    keys: { en: 'Where items land, and the ones a missing sort key silently overwrites.', fr: 'Où atterrissent les items, et ceux qu’une clé de tri absente écrase sans bruit.' },
    design: { en: 'Four key designs × four questions. The audit log that was fine on Friday.', fr: 'Quatre choix de clés × quatre questions. Le journal d’audit qui marchait vendredi.' },
    consistency: { en: 'A revoked API key, three replicas, and the read that came too early.', fr: 'Une clé d’API révoquée, trois réplicas, et la lecture arrivée trop tôt.' },
    units: { en: 'Rounding is where the money goes: 4 KB, 1 KB, ×0.5, ×2.', fr: 'L’arrondi, c’est là que part l’argent : 4 Ko, 1 Ko, ×0,5, ×2.' },
    modes: { en: 'A day of traffic, priced three ways. The flash sale and the launch day.', fr: 'Une journée de trafic, chiffrée de trois façons. La vente flash et le jour de lancement.' },
    burst: { en: 'What burst and adaptive capacity forgive — and the hot key they can’t.', fr: 'Ce que le burst et l’adaptive pardonnent — et la clé chaude qu’ils ne peuvent pas sauver.' },
    lsi: { en: 'A second sort order inside the key. Projections, fetches, the 10 GB cap.', fr: 'Un second ordre de tri dans la clé. Projections, relectures, le plafond de 10 Go.' },
    gsi: { en: 'Re-keying for a new question. Sparse indexes, and the GSI that throttles the table.', fr: 'Une nouvelle clé pour une nouvelle question. Index creux, et le GSI qui bloque la table.' },
    scan: { en: 'Same 400 items, two calls. The filter that saved nothing.', fr: 'Les mêmes 400 items, deux appels. Le filtre qui n’a rien économisé.' },
    parallel: { en: 'The nightly export: faster by spending capacity faster.', fr: 'L’export de nuit : plus vite, en dépensant la capacité plus vite.' },
    dax: { en: 'App → DynamoDB vs App → DAX → DynamoDB: latency, cost, staleness.', fr: 'App → DynamoDB contre App → DAX → DynamoDB : latence, coût, péremption.' },
    streams: { en: 'Every change to a Lambda — and the one record that blocks the shard.', fr: 'Chaque modification vers une Lambda — et l’enregistrement qui bloque le shard.' },
  };

  const NUMBERS = [
    ['4 KB', { en: 'per read unit (eventual: ×0.5, transactional: ×2)', fr: 'par unité de lecture (éventuelle : ×0,5, transactionnelle : ×2)' }],
    ['1 KB', { en: 'per write unit (transactional: ×2)', fr: 'par unité d’écriture (transactionnelle : ×2)' }],
    ['400 KB', { en: 'maximum item size', fr: 'taille maximale d’un item' }],
    ['1 MB', { en: 'per Query / Scan page', fr: 'par page de Query / Scan' }],
    ['3,000 / 1,000', { en: 'RCU / WCU per partition, per second', fr: 'RCU / WCU par partition et par seconde' }],
    ['10 GB', { en: 'per partition; per key value with an LSI', fr: 'par partition ; par valeur de clé avec un LSI' }],
    ['5 / 20', { en: 'LSIs / GSIs per table (GSI: default quota)', fr: 'LSI / GSI par table (GSI : quota par défaut)' }],
    ['300 s', { en: 'of unused capacity kept as burst', fr: 'de capacité inutilisée gardée en burst' }],
    ['2×', { en: 'previous peak, absorbed instantly by on-demand', fr: 'le pic précédent, absorbé instantanément par la demande' }],
    ['24 h', { en: 'stream record retention', fr: 'de rétention des enregistrements d’un stream' }],
  ];

  function render(scenes) {
    const cards = scenes.map((sc, i) => `<button type="button" class="scene-card" data-page="${i + 1}">
      <span class="sc-num">${i + 1}</span>
      <span class="sc-body"><span class="sc-title">${md(tr(sc.title))}</span>
        <span class="sc-teaser">${md(tr(TEASER[sc.id] || ''))}</span></span>
      <span class="sc-min">${sc.minutes} min</span></button>`).join('');
    const numbers = NUMBERS.map(([n, t]) => `<div class="num-row"><span class="num-big">${esc(global.L.lang === 'fr' ? n.replace(/,/g, ' ').replace('KB', 'Ko').replace('MB', 'Mo').replace('GB', 'Go') : n)}</span><span>${md(tr(t))}</span></div>`).join('');
    return `
      <section class="hero">
        <h1>${tr({ en: 'DynamoDB, visually', fr: 'DynamoDB, en visuel' })}</h1>
        <p class="lede">${md(tr({ en: 'Twelve short simulations of the decisions that matter: keys, consistency, capacity, indexes, reads, caching, change streams. Every number on screen is computed from the DynamoDB rules — change a control, and the answer changes for real.', fr: 'Douze courtes simulations des décisions qui comptent : clés, cohérence, capacité, index, lectures, cache, flux de modifications. Chaque chiffre à l’écran est calculé à partir des règles de DynamoDB — changez un réglage, la réponse change vraiment.' }))}</p>
      </section>
      <section class="card wrong">
        <h2>${tr({ en: 'Before we start: when not to use DynamoDB', fr: 'Avant de commencer : quand ne pas utiliser DynamoDB' })}</h2>
        <p class="wrong-intro">${md(tr(WRONG.intro))}</p>
        <ul class="wrong-list">${WRONG.items.map(x => `<li><span class="w-icon" aria-hidden="true">${x.icon}</span><span>${md(tr(x))}</span></li>`).join('')}</ul>
        <p class="right">✅ ${md(tr(WRONG.right))}</p>
      </section>
      <div class="ov-grid">
        <section><h2 class="ov-h">${tr({ en: 'The scenes', fr: 'Les scènes' })}</h2><div class="scene-cards">${cards}</div></section>
        <section class="card numbers"><h2>${tr({ en: 'Numbers to remember', fr: 'Les chiffres à retenir' })}</h2>${numbers}</section>
      </div>`;
  }

  global.OVERVIEW = { render };
})(window);
