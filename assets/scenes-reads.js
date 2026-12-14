/* Scenes 9–11: Query vs Scan, parallel Scan, DAX. */
(function (global) {
  'use strict';

  const { tr, esc, md, num, compact, usd, dur, size, pct } = global.H;
  const { DDB, VIZ } = global;
  const SCENES = global.SCENES = global.SCENES || [];

  // --- Scene 9: Query vs Scan ------------------------------------------------------------------

  const CELLS = 200;
  const MATCHES = 400;

  function compute9(s) {
    const items = Number(s.items);
    const p = DDB.readPlan({ op: s.op, tableItems: items, kb: 1, matches: MATCHES, mode: s.mode, limit: 100 });
    p.items = items;
    p.aliceCell = DDB.hash('alice') % CELLS;
    return p;
  }

  function stage9(s, r, f) {
    const e = f; // linear: a Scan reads at a steady pace
    const query = s.op === 'query';
    const litUpTo = query ? -1 : Math.floor(e * CELLS);
    const cells = Array.from({ length: CELLS }, (_, i) => {
      const alice = i === r.aliceCell;
      const read = query ? (alice && f > 0.2) : i < litUpTo || f >= 1;
      return `<span class="cell${read ? ' read' : ''}${alice ? ' alice' : ''}"></span>`;
    }).join('');
    const k = query ? (f > 0.2 ? 1 : 0) : Math.min(1, e);
    const scanned = Math.round(r.scanned * k);
    const returned = query ? (f > 0.2 ? r.returned : 0) : (litUpTo > r.aliceCell || f >= 1 ? r.returned : 0);
    const tiles = VIZ.tiles([
      { label: '`ScannedCount`', value: compact(scanned), sub: tr({ en: 'items read', fr: 'items lus' }) },
      { label: '`Count`', value: num(returned), sub: tr({ en: 'items returned', fr: 'items renvoyés' }) },
      { label: '`ConsumedCapacity`', value: `${compact(r.units * k)} RCU`, cls: f >= 1 ? (query ? 'good' : 'bad') : '' },
      { label: tr({ en: 'Calls', fr: 'Appels' }), value: compact(Math.ceil(r.calls * k)), sub: s.op === 'scanlimit' ? tr({ en: 'first page: {n} item(s)', fr: 'première page : {n} item(s)' }, { n: num(r.firstPage) }) : '' },
      { label: tr({ en: 'Time (one client)', fr: 'Durée (un client)' }), value: dur(r.time * k) },
    ]);
    return `<div class="card"><div class="card-title">${tr({ en: 'The table', fr: 'La table' })} — ${compact(r.items)} × 1 KB <small class="muted">${tr({ en: '(one square = 1/200 of the table; outlined = alice’s 400 events)', fr: '(un carré = 1/200 de la table ; encadré = les 400 événements d’alice)' })}</small></div>
      <div class="cells">${cells}</div></div>${tiles}`;
  }

  SCENES.push({
    id: 'scan',
    minutes: 3,
    duration: 3000,
    short: { en: 'Query vs Scan', fr: 'Query vs Scan' },
    title: { en: 'Query vs Scan', fr: 'Query ou Scan' },
    story: {
      en: 'Same question — *alice’s 400 events* — asked two ways. `Query` goes straight to alice’s partition key. `Scan` reads the whole table, page by page (1 MB each), and a `FilterExpression` throws away what isn’t alice. Before you press Run: **how much more does the Scan cost? 2×? 10×? 100×?**',
      fr: 'Même question — *les 400 événements d’alice* — posée de deux façons. `Query` va droit à la clé de partition d’alice. `Scan` lit toute la table, page par page (1 Mo chacune), et une `FilterExpression` jette ce qui n’est pas alice. Avant de lancer : **combien coûte le Scan en plus ? 2× ? 10× ? 100× ?**',
    },
    point: {
      en: 'A Query costs what it **returns**; a Scan costs what the table **holds**. Filters and projections run after the read — they save bandwidth, never capacity. Scan is for exports and batch jobs, not for a request path.',
      fr: 'Une Query coûte ce qu’elle **renvoie** ; un Scan coûte ce que la table **contient**. Filtres et projections s’appliquent après la lecture — ils économisent de la bande passante, jamais de la capacité. Le Scan sert aux exports et aux traitements par lots, pas à un chemin de requête.',
    },
    controls: [
      { id: 'op', type: 'select', default: 'scan', label: { en: 'Operation', fr: 'Opération' }, options: [
        { value: 'query', label: { en: 'Query — userId = alice', fr: 'Query — userId = alice' } },
        { value: 'scan', label: { en: 'Scan + FilterExpression userId = alice', fr: 'Scan + FilterExpression userId = alice' } },
        { value: 'scanlimit', label: { en: 'Scan + filter + Limit=100', fr: 'Scan + filtre + Limit=100' } },
      ] },
      { id: 'items', type: 'select', default: '200000', label: { en: 'Table size', fr: 'Taille de la table' }, options: () => ['20000', '200000', '2000000'].map(v => ({ value: v, label: `${compact(Number(v))} ${tr({ en: 'items', fr: 'items' })}` })) },
      { id: 'mode', type: 'select', default: 'eventual', label: { en: 'Read consistency', fr: 'Cohérence de lecture' }, options: [{ value: 'eventual', label: { en: 'Eventual', fr: 'Éventuelle' } }, { value: 'strong', label: { en: 'Strong', fr: 'Forte' } }] },
      { id: 'proj', type: 'toggle', default: false, label: { en: 'Add `ProjectionExpression="ts, action"`', fr: 'Ajouter `ProjectionExpression="ts, action"`' } },
    ],
    compute: compute9,
    stage: stage9,
    code(s, r) {
      const cr = s.mode === 'strong' ? ', ConsistentRead=True' : '';
      const pe = s.proj ? ',\n    ProjectionExpression="ts, #a", ExpressionAttributeNames={"#a": "action"}' : '';
      const call = s.op === 'query'
        ? `table.query(KeyConditionExpression=Key("userId").eq("alice")${cr}${pe},\n    ReturnConsumedCapacity="TOTAL")`
        : `table.scan(FilterExpression=Attr("userId").eq("alice")${s.op === 'scanlimit' ? ', Limit=100' : ''}${cr}${pe},\n    ReturnConsumedCapacity="TOTAL")`;
      const first = s.op === 'query' ? { c: r.returned, sc: r.scanned, u: r.units } : s.op === 'scanlimit' ? { c: r.firstPage, sc: 100, u: DDB.readUnits(100, s.mode) } : { c: r.firstPage, sc: 1024, u: DDB.readUnits(1024, s.mode) };
      return `${call}\n# → page 1: {"Count": ${first.c}, "ScannedCount": ${first.sc}, "ConsumedCapacity": {"CapacityUnits": ${first.u}}${s.op !== 'query' ? ', "LastEvaluatedKey": {...}' : ''}}`;
    },
    banner(s, r) {
      if (s.op === 'query') return { kind: 'ok', text: { en: '**{u} RCU, one call.** The cost depends on alice’s items, not on the table: try 2M items, it doesn’t move.', fr: '**{u} RCU, un appel.** Le coût dépend des items d’alice, pas de la table : essayez 2 M d’items, il ne bouge pas.' }, params: { u: num(r.units) } };
      const q = DDB.readPlan({ op: 'query', tableItems: r.items, kb: 1, matches: MATCHES, mode: s.mode });
      if (s.op === 'scanlimit') return { kind: 'warn', text: { en: '**Page 1 came back with {c} items — and a `LastEvaluatedKey`.** `Limit` caps the items *evaluated*, before the filter. Code that stops on an empty page misses everything; code that loops makes {n} calls.', fr: '**La page 1 revient avec {c} item — et un `LastEvaluatedKey`.** `Limit` plafonne les items *évalués*, avant le filtre. Un code qui s’arrête sur une page vide rate tout ; un code qui boucle fait {n} appels.' }, params: { c: num(r.firstPage), n: compact(r.calls) } };
      return { kind: 'warn', text: { en: '**{x}× the capacity of the Query** for the same 400 items: {u} RCU against {q}. {p}', fr: '**{x}× la capacité de la Query** pour les mêmes 400 items : {u} RCU contre {q}. {p}' }, params: { x: num(Math.round(r.units / q.units)), u: compact(r.units), q: num(q.units), p: s.proj ? tr({ en: 'And the `ProjectionExpression` changed nothing: it trims the response, not the read.', fr: 'Et la `ProjectionExpression` n’a rien changé : elle allège la réponse, pas la lecture.' }) : tr({ en: 'The filter ran after the read.', fr: 'Le filtre s’est appliqué après la lecture.' }) } };
    },
    facts: [
      { en: '`Query`: partition key `=` (+ optional sort key condition). Reads one item collection, in sort order, up to 1 MB per call.', fr: '`Query` : clé de partition `=` (+ condition de clé de tri facultative). Lit une item collection, dans l’ordre de tri, jusqu’à 1 Mo par appel.' },
      { en: '`Scan`: every item, 1 MB per call, `LastEvaluatedKey` to continue. Cost ≈ table size ÷ 4 KB (× 0.5 if eventual).', fr: '`Scan` : tous les items, 1 Mo par appel, `LastEvaluatedKey` pour continuer. Coût ≈ taille de la table ÷ 4 Ko (× 0,5 en éventuel).' },
      { en: '`FilterExpression` and `ProjectionExpression` are applied **after** the read: you pay for what was read, not what was returned.', fr: '`FilterExpression` et `ProjectionExpression` s’appliquent **après** la lecture : on paie ce qui a été lu, pas ce qui est renvoyé.' },
      { en: '`Limit` limits items **evaluated** per call, not items returned. An empty page with a `LastEvaluatedKey` is normal.', fr: '`Limit` limite les items **évalués** par appel, pas les items renvoyés. Une page vide avec un `LastEvaluatedKey` est normale.' },
      { en: 'When a Scan is right: small tables, one-off jobs, full exports — ideally off-peak, rate-limited, or replaced by an export to S3.', fr: 'Quand le Scan est le bon choix : petites tables, traitements ponctuels, exports complets — de préférence hors pointe, à débit limité, ou remplacé par un export vers S3.' },
    ],
  });

  // --- Scene 10: parallel Scan -----------------------------------------------------------------

  function compute10(s) {
    return DDB.parallelScan({ method: s.method, segments: Number(s.segments), capacity: s.capacity, rateLimit: s.rateLimit });
  }

  function stage10(s, r, f) {
    if (r.method === 'export') {
      return `<div class="card"><div class="card-title">${tr({ en: 'Export to S3 (point-in-time recovery)', fr: 'Export vers S3 (point-in-time recovery)' })}</div>
        <div class="flow"><span class="node">🗄️ AuditLog</span><span class="flow-line${f > 0 ? ' moving' : ''}">${tr({ en: 'from the backups, not the table', fr: 'depuis les sauvegardes, pas la table' })}</span><span class="node">🗃️ S3 · DynamoDB JSON / Ion</span><span class="flow-line">Athena</span><span class="node">📊</span></div></div>
        ${VIZ.tiles([
          { label: tr({ en: 'Table capacity used', fr: 'Capacité de la table consommée' }), value: '0 RCU', cls: 'good', icon: '✔' },
          { label: tr({ en: 'Production impact', fr: 'Impact sur la production' }), value: tr({ en: 'none', fr: 'aucun' }), cls: 'good' },
          { label: tr({ en: 'Cost', fr: 'Coût' }), value: usd(r.cost), sub: tr({ en: '{g} × export price per GB', fr: '{g} × prix de l’export au Go' }, { g: size(r.tableGB * 1024 * 1024) }) },
        ])}`;
    }
    const n = r.series.length;
    const idx = Math.min(n - 1, Math.round(f * (n - 1)));
    const progress = r.series.slice(0, idx + 1).reduce((a, x) => a + x.scan * 10, 0) / r.totalUnits;
    const lanes = Array.from({ length: r.segments }, (_, i) => `<div class="lane-bar"><span style="width:${(Math.min(1, progress) * 100).toFixed(1)}%"></span></div>`).join('');
    const scanS = r.series.map(x => x.scan);
    const prodS = r.series.map(x => x.prod);
    const totS = r.series.map(x => x.scan + x.prod);
    const capS = r.series.map(x => x.cap);
    const wantS = r.series.map(x => x.want + r.prod);
    const yMax = VIZ.niceMax(Math.max(Math.max.apply(null, capS), Math.max.apply(null, wantS)), 4);
    const chart = VIZ.chart({
      n, yMax, progress: f, h: 200,
      yTicks: VIZ.ticks(yMax, 4), yFmt: v => compact(Math.round(v)),
      xTicks: [0, Math.round((n - 1) / 2), n - 1], xFmt: i => (i ? dur(i * 10) : '0'),
      series: [
        { kind: 'area', data: totS, cls: 's-scan', label: tr({ en: 'scan', fr: 'scan' }), tip: i => scanS[i] },
        { kind: 'area', data: prodS, cls: 's-prod', label: tr({ en: 'production (served)', fr: 'production (servie)' }) },
        { kind: 'line', data: wantS, cls: 's-demand', label: tr({ en: 'requested', fr: 'demandé' }) },
        { kind: 'step', data: capS, cls: 's-cap', label: s.capacity === 'ondemand' ? tr({ en: 'on-demand instant ceiling', fr: 'plafond instantané (à la demande)' }) : tr({ en: 'provisioned RCU', fr: 'RCU provisionnées' }) },
      ],
    });
    const tiles = VIZ.tiles([
      { label: tr({ en: 'Duration', fr: 'Durée' }), value: f >= 1 ? dur(r.duration) : `${pct(Math.min(1, progress))}` },
      { label: tr({ en: 'Total read', fr: 'Total lu' }), value: `${compact(r.totalUnits)} RCU`, sub: tr({ en: 'the same whatever the segments', fr: 'le même quel que soit le nombre de segments' }) },
      { label: tr({ en: 'Production reads throttled', fr: 'Lectures de production rejetées' }), value: pct(r.prodThrottle), cls: r.prodThrottle > 0.001 ? 'bad' : 'good', icon: r.prodThrottle > 0.001 ? '⛔' : '✔' },
      { label: tr({ en: 'Cost of the run', fr: 'Coût de l’exécution' }), value: s.capacity === 'ondemand' ? usd(r.cost) : tr({ en: 'already paid', fr: 'déjà payée' }), sub: s.capacity === 'ondemand' ? '' : tr({ en: 'provisioned capacity, used or not', fr: 'capacité provisionnée, utilisée ou non' }) },
    ]);
    return `<div class="card"><div class="card-title">${r.segments} ${tr({ en: 'segment(s)', fr: 'segment(s)' })} · ${size(r.tableGB * 1024 * 1024)}</div>
      <div class="lanes cols-${Math.min(4, r.segments)}">${lanes}</div>
      <div class="chart-gap">${chart}</div></div>${tiles}`;
  }

  SCENES.push({
    id: 'parallel',
    minutes: 3,
    duration: 3200,
    short: { en: 'Parallel scan', fr: 'Scan parallèle' },
    title: { en: 'Parallel Scan', fr: 'Scan parallèle' },
    story: {
      en: 'Every night, compliance wants the full audit log: **50 GB**. One `Scan` takes over an hour. `Segment` / `TotalSegments` split the table so several workers scan at once. Meanwhile the production API keeps reading 2,000 RCU/s from the same table.',
      fr: 'Chaque nuit, la conformité veut tout le journal d’audit : **50 Go**. Un seul `Scan` prend plus d’une heure. `Segment` / `TotalSegments` découpent la table pour que plusieurs workers scannent en même temps. Pendant ce temps, l’API de production continue de lire 2 000 RCU/s sur la même table.',
    },
    point: {
      en: 'A parallel scan doesn’t do less work — it does the same work **faster, by spending capacity faster**. Rate-limit it, run it off-peak, or don’t scan production at all: export to S3.',
      fr: 'Un scan parallèle ne fait pas moins de travail — il fait le même travail **plus vite, en dépensant la capacité plus vite**. Limitez son débit, lancez-le hors pointe, ou ne scannez pas la production du tout : exportez vers S3.',
    },
    controls: [
      { id: 'method', type: 'select', default: 'parallel', label: { en: 'Method', fr: 'Méthode' }, options: [
        { value: 'scan', label: { en: 'Scan — one worker', fr: 'Scan — un seul worker' } },
        { value: 'parallel', label: { en: 'Parallel Scan', fr: 'Scan parallèle' } },
        { value: 'export', label: { en: 'Export to S3 (no Scan)', fr: 'Export vers S3 (sans Scan)' } },
      ] },
      { id: 'segments', type: 'select', default: '16', label: { en: 'TotalSegments', fr: 'TotalSegments' }, visible: s => s.method === 'parallel', options: ['4', '8', '16', '32'].map(v => ({ value: v, label: v })) },
      { id: 'capacity', type: 'select', default: 'provisioned', label: { en: 'Table capacity', fr: 'Capacité de la table' }, visible: s => s.method !== 'export', options: [
        { value: 'provisioned', label: { en: 'Provisioned — 10,000 RCU', fr: 'Provisionnée — 10 000 RCU' } },
        { value: 'ondemand', label: { en: 'On-demand (previous peak 8,000)', fr: 'À la demande (pic précédent 8 000)' } },
      ] },
      { id: 'rateLimit', type: 'toggle', default: false, label: { en: 'Rate-limit the scan to the spare capacity', fr: 'Limiter le scan à la capacité libre' }, visible: s => s.method !== 'export' },
    ],
    compute: compute10,
    stage: stage10,
    code(s) {
      if (s.method === 'export') return 'client.export_table_to_point_in_time(\n    TableArn=table_arn, S3Bucket="compliance-exports", ExportFormat="DYNAMODB_JSON")';
      if (s.method === 'scan') return 'paginator = client.get_paginator("scan")\nfor page in paginator.paginate(TableName="AuditLog"):   # one worker, ~1 h\n    write(page["Items"])';
      return `def worker(segment):\n    for page in paginator.paginate(TableName="AuditLog",\n                                   Segment=segment, TotalSegments=${s.segments}):\n        write(page["Items"])${s.rateLimit ? '\n        limiter.consume(page["ConsumedCapacity"]["CapacityUnits"])   # token bucket' : ''}\n\nwith ThreadPoolExecutor(${s.segments}) as pool:\n    pool.map(worker, range(${s.segments}))`;
    },
    banner(s, r) {
      if (r.method === 'export') return { kind: 'ok', text: { en: 'The export reads from continuous backups, **not from the table’s capacity**: zero RCU, zero production impact, data ready for Athena. Requires point-in-time recovery.', fr: 'L’export lit les sauvegardes continues, **pas la capacité de la table** : zéro RCU, zéro impact en production, données prêtes pour Athena. Nécessite le point-in-time recovery.' } };
      if (r.prodThrottle > 0.001) return { kind: 'warn', text: { en: '**{d} instead of {o} — and {p} of production reads throttled.** The workers took capacity the API needed. Same {u} RCU in total, spent all at once.', fr: '**{d} au lieu de {o} — et {p} des lectures de production rejetées.** Les workers ont pris la capacité dont l’API avait besoin. Toujours {u} RCU au total, dépensées d’un coup.' }, params: { d: dur(r.duration), o: dur(DDB.parallelScan({ method: 'scan', segments: 1, capacity: s.capacity }).duration), p: pct(r.prodThrottle), u: compact(r.totalUnits) } };
      if (r.segments === 1) return { kind: 'info', text: { en: 'One worker reads about {w} RCU/s: **{d}** for 50 GB. Throughput is limited by the client, not by the table.', fr: 'Un worker lit environ {w} RCU/s : **{d}** pour 50 Go. Le débit est limité par le client, pas par la table.' }, params: { w: num(DDB.WORKER_RCU), d: dur(r.duration) } };
      return { kind: 'ok', text: { en: '**{d}, production untouched.** {n} workers within the capacity the API leaves free.', fr: '**{d}, production intacte.** {n} workers dans la capacité laissée libre par l’API.' }, params: { d: dur(r.duration), n: r.segments } };
    },
    facts: [
      { en: '`TotalSegments` = number of workers; each calls `Scan` with its own `Segment` (0 … N−1) and pages independently.', fr: '`TotalSegments` = nombre de workers ; chacun appelle `Scan` avec son `Segment` (0 … N−1) et pagine indépendamment.' },
      { en: 'Total capacity consumed is the same as a sequential Scan; only the **rate** changes. A segment can still hit a single partition’s 3,000 RCU ceiling.', fr: 'La capacité totale consommée est la même qu’un Scan séquentiel ; seul le **débit** change. Un segment peut toujours buter sur le plafond de 3 000 RCU d’une partition.' },
      { en: 'Use it for large tables (tens of GB+) when a single worker is too slow **and** the table has spare capacity. Rate-limit with `ReturnConsumedCapacity` and a token bucket.', fr: 'À utiliser sur de grosses tables (des dizaines de Go et plus) quand un worker est trop lent **et** que la table a de la capacité libre. Limitez le débit avec `ReturnConsumedCapacity` et un token bucket.' },
      { en: 'For analytics or full copies: **export to S3** (no RCU consumed), then Athena. Throughput on screen: one worker ≈ 12 MB/s, illustrative.', fr: 'Pour l’analytique ou les copies complètes : **export vers S3** (aucune RCU consommée), puis Athena. Débit affiché : un worker ≈ 12 Mo/s, indicatif.' },
    ],
  });

  // --- Scene 11: DAX ---------------------------------------------------------------------------

  // Dots travelling along a flow; hits turn back at DAX, misses continue to DynamoDB.
  function flowSvg(withDax, hit, f, animate) {
    const Wd = 380;
    const y = 44;
    const xs = withDax ? { app: 40, dax: 190, ddb: 340 } : { app: 40, ddb: 340 };
    const dots = [];
    const N = 14;
    for (let i = 0; i < N; i++) {
      const isHit = withDax && (i * 0.6180339 % 1) < hit;
      const phase = ((animate ? f * 3 : 0.37) + i / N) % 1;
      const end = isHit ? xs.dax : xs.ddb;
      const x = xs.app + (end - xs.app) * (phase < 0.5 ? phase * 2 : (1 - phase) * 2);
      dots.push(`<circle class="${isHit ? 'd-hit' : 'd-miss'}" cx="${x.toFixed(1)}" cy="${y + (phase < 0.5 ? -6 : 6)}" r="5"/>`);
    }
    const node = (x, label, icon) => `<g class="fnode"><rect x="${x - 34}" y="${y - 24}" width="68" height="48" rx="10"/><text x="${x}" y="${y - 2}" text-anchor="middle" class="ficon">${icon}</text><text x="${x}" y="${y + 16}" text-anchor="middle">${esc(label)}</text></g>`;
    return `<svg class="flow-svg" viewBox="0 0 ${Wd} 90" role="img" aria-label="request flow">
      <line class="fline" x1="${xs.app}" x2="${xs.ddb}" y1="${y}" y2="${y}"/>
      ${dots.join('')}
      ${node(xs.app, 'App', '💻')}${withDax ? node(xs.dax, 'DAX', '⚡') : ''}${node(xs.ddb, 'DynamoDB', '🗄️')}</svg>`;
  }

  function stage11(s, r, f) {
    const animate = f > 0 && f < 1;
    const hit = r.hit;
    const col = (withDax) => {
      const lat = withDax ? r.latDax : r.latNoDax;
      const tableRps = withDax ? r.tableRpsDax : r.tableRpsNoDax;
      const cost = withDax ? r.totalDax : r.totalNoDax;
      const better = withDax ? r.totalDax < r.totalNoDax : r.totalNoDax <= r.totalDax;
      return `<div class="card flow-card">
        <div class="card-title">${withDax ? tr({ en: 'App → DAX → DynamoDB', fr: 'App → DAX → DynamoDB' }) : tr({ en: 'App → DynamoDB', fr: 'App → DynamoDB' })}</div>
        ${flowSvg(withDax, hit, f, animate)}
        ${f >= 1 ? VIZ.tiles([
          { label: tr({ en: 'Average read latency', fr: 'Latence moyenne de lecture' }), value: `${num(lat, lat < 1 ? 2 : 1)} ms`, cls: withDax && lat < r.latNoDax ? 'good' : '' },
          withDax ? { label: tr({ en: 'Cache hit rate', fr: 'Taux de succès du cache' }), value: pct(hit, 1), cls: hit > 0.9 ? 'good' : hit < 0.5 ? 'bad' : '' } : null,
          { label: tr({ en: 'Reads reaching the table', fr: 'Lectures qui atteignent la table' }), value: `${compact(Math.round(tableRps))} / s` },
          { label: tr({ en: 'Cost per day', fr: 'Coût par jour' }), value: usd(cost), sub: withDax ? tr({ en: 'table {t} + 3 DAX nodes {d}', fr: 'table {t} + 3 nœuds DAX {d}' }, { t: usd(r.tableCostDax), d: usd(r.daxCost) }) : tr({ en: 'on-demand reads', fr: 'lectures à la demande' }), cls: better ? 'good' : 'bad' },
        ]) : ''}</div>`;
    };
    const legend = `<div class="viz-legend"><span class="lg"><span class="lg-sw s-hit"></span>${tr({ en: 'served by the cache', fr: 'servie par le cache' })}</span><span class="lg"><span class="lg-sw s-miss"></span>${tr({ en: 'goes to DynamoDB', fr: 'va jusqu’à DynamoDB' })}</span></div>`;
    return `${legend}<div class="cols2">${col(false)}${col(true)}</div>`;
  }

  SCENES.push({
    id: 'dax',
    minutes: 4,
    duration: 3000,
    short: { en: 'DAX', fr: 'DAX' },
    title: { en: 'DAX — DynamoDB Accelerator', fr: 'DAX — DynamoDB Accelerator' },
    story: {
      en: 'Every API request reads the caller’s API key: 50,000 keys, a few hundred of them doing most of the traffic. DAX is a write-through, in-memory cache **that speaks the DynamoDB API**: swap the client, keep the code. Compare both paths side by side.',
      fr: 'Chaque requête d’API lit la clé de l’appelant : 50 000 clés, dont quelques centaines font l’essentiel du trafic. DAX est un cache en mémoire, write-through, **qui parle l’API DynamoDB** : on change de client, on garde le code. Comparez les deux chemins côte à côte.',
    },
    point: {
      en: 'DAX buys **microsecond reads** and takes repeated eventually consistent reads off the table. It costs nodes by the hour, does nothing for strong reads or writes, and serves what it cached until the TTL — so it pays off on hot, read-heavy, staleness-tolerant traffic.',
      fr: 'DAX offre des **lectures en microsecondes** et retire de la table les lectures éventuelles répétées. Il coûte des nœuds à l’heure, ne fait rien pour les lectures fortes ni les écritures, et sert ce qu’il a en cache jusqu’au TTL — il est rentable sur un trafic chaud, majoritairement en lecture, tolérant à la péremption.',
    },
    controls: [
      { id: 'rps', type: 'select', default: '20000', label: { en: 'Key lookups per second', fr: 'Lectures de clé par seconde' }, options: () => ['200', '2000', '20000'].map(v => ({ value: v, label: num(Number(v)) })) },
      { id: 'mode', type: 'select', default: 'eventual', label: { en: 'Read consistency', fr: 'Cohérence de lecture' }, options: [{ value: 'eventual', label: { en: 'Eventual', fr: 'Éventuelle' } }, { value: 'strong', label: { en: 'Strong', fr: 'Forte' } }] },
      { id: 'ttl', type: 'select', default: '300', label: { en: 'Item cache TTL', fr: 'TTL du cache d’items' }, options: [{ value: '60', label: '1 min' }, { value: '300', label: { en: '5 min (default)', fr: '5 min (défaut)' } }, { value: '1800', label: '30 min' }] },
      { id: 'revoke', type: 'select', default: 'dax', label: { en: 'A key is revoked by…', fr: 'Une clé est révoquée par…' }, options: [
        { value: 'dax', label: { en: 'the API, through DAX (write-through)', fr: 'l’API, via DAX (write-through)' } },
        { value: 'direct', label: { en: 'an admin tool writing to DynamoDB directly', fr: 'un outil d’admin qui écrit directement dans DynamoDB' } },
      ] },
    ],
    compute: s => DDB.daxRun({ rps: Number(s.rps), ttl: Number(s.ttl), mode: s.mode }),
    stage: stage11,
    code: s => `# before\ntable = boto3.resource("dynamodb").Table("ApiKeys")\n# after: same calls, another client\ndax = AmazonDaxClient.resource(endpoint_url="dax://api-keys.abc123.dax-clusters.eu-west-3.amazonaws.com")\ntable = dax.Table("ApiKeys")\ntable.get_item(Key={"apiKeyId": key_id}${s.mode === 'strong' ? ', ConsistentRead=True)   # passes through DAX, never cached' : ')'}`,
    banner(s, r) {
      if (s.mode === 'strong') return { kind: 'warn', text: { en: '**Strongly consistent reads bypass DAX**: every one goes to DynamoDB, and the cluster adds a hop and {d}/day. If your reads must be strong, DAX does nothing for them.', fr: '**Les lectures fortement cohérentes contournent DAX** : chacune va jusqu’à DynamoDB, et le cluster ajoute un saut et {d}/jour. Si vos lectures doivent être fortes, DAX ne fait rien pour elles.' }, params: { d: usd(r.daxCost) } };
      if (s.revoke === 'direct') return { kind: 'warn', text: { en: '**A revoked key keeps working for up to {t}.** The admin tool wrote to DynamoDB directly; DAX still serves the cached item until its TTL expires — about **{n} requests** accepted on average for a busy key. Route writes through DAX, or shorten the TTL.', fr: '**Une clé révoquée continue de fonctionner jusqu’à {t}.** L’outil d’admin a écrit directement dans DynamoDB ; DAX sert l’item en cache jusqu’à l’expiration du TTL — environ **{n} requêtes** acceptées en moyenne pour une clé active. Faites passer les écritures par DAX, ou réduisez le TTL.' }, params: { t: dur(Number(s.ttl)), n: compact(Math.round(r.staleAvg)) } };
      if (r.totalDax > r.totalNoDax) return { kind: 'warn', text: { en: '**DAX costs {x}× the reads it saves.** At {rps} lookups/s the table bill is {t}/day; three nodes are {d}/day, running or idle.', fr: '**DAX coûte {x}× les lectures qu’il économise.** À {rps} lectures/s, la table coûte {t}/jour ; trois nœuds coûtent {d}/jour, actifs ou non.' }, params: { x: num(r.daxCost / Math.max(0.01, r.tableCostNoDax - r.tableCostDax), 0), rps: num(r.rps), t: usd(r.tableCostNoDax), d: usd(r.daxCost) } };
      return { kind: 'ok', text: { en: '**{h} of reads answered from memory**: average latency {a} → {b} ms, and the table sees {t}/s instead of {n}/s. Cheaper too: {c} vs {o} per day.', fr: '**{h} des lectures servies depuis la mémoire** : latence moyenne {a} → {b} ms, et la table voit {t}/s au lieu de {n}/s. Moins cher aussi : {c} contre {o} par jour.' }, params: { h: pct(r.hit, 1), a: num(r.latNoDax, 1), b: num(r.latDax, 2), t: compact(Math.round(r.tableRpsDax)), n: compact(r.rps), c: usd(r.totalDax), o: usd(r.totalNoDax) } };
    },
    facts: [
      { en: '**Benefits**: microsecond reads on cache hits; repeated eventually consistent reads (and hot keys) taken off the table; DynamoDB API — no cache code, write-through built in.', fr: '**Avantages** : lectures en microsecondes sur les succès de cache ; lectures éventuelles répétées (et clés chaudes) retirées de la table ; API DynamoDB — pas de code de cache, write-through intégré.' },
      { en: 'Two caches: an **item cache** (`GetItem`, `BatchGetItem`) and a **query cache** (`Query`, `Scan` results). Writes through DAX update the item cache, **not** the query cache.', fr: 'Deux caches : un **cache d’items** (`GetItem`, `BatchGetItem`) et un **cache de requêtes** (résultats de `Query`, `Scan`). Les écritures via DAX mettent à jour le cache d’items, **pas** celui des requêtes.' },
      { en: '**Drawbacks**: cost — nodes billed per hour, 3 nodes recommended in production; strong reads and writes gain nothing; runs in your **VPC** (Lambda included); DynamoDB only.', fr: '**Inconvénients** : coût — nœuds facturés à l’heure, 3 nœuds recommandés en production ; lectures fortes et écritures n’y gagnent rien ; tourne dans votre **VPC** (Lambda compris) ; DynamoDB uniquement.' },
      { en: 'On screen: 3 × dax.r5.large at ~$0.269/h, DynamoDB ≈ 4 ms, DAX hit ≈ 0.4 ms, Zipf popularity over 50,000 keys — illustrative, to check before quoting.', fr: 'À l’écran : 3 × dax.r5.large à ~0,269 $/h, DynamoDB ≈ 4 ms, succès DAX ≈ 0,4 ms, popularité de Zipf sur 50 000 clés — indicatif, à vérifier avant de citer.' },
    ],
  });
})(window);
