/* Scenes 7–8: local and global secondary indexes. */
(function (global) {
  'use strict';

  const { tr, esc, md, num, compact, usd, dur, size, pct } = global.H;
  const { DDB, VIZ } = global;
  const SCENES = global.SCENES = global.SCENES || [];

  const EVENT_KB = 0.8;
  const TABLE_ITEMS = 50e6;

  // --- Scene 7: LSI ----------------------------------------------------------------------------

  const USERS = {
    alice: { events: 2000, failed: 12 },
    'ci-bot': { events: 14e6, failed: 300 },
  };
  const PROJ = { KEYS_ONLY: 0.1, INCLUDE: 0.25, ALL: EVENT_KB }; // index entry size, KB
  const PROJ_RANK = { KEYS_ONLY: 0, INCLUDE: 1, ALL: 2 };
  const NEED_RANK = { keys: 0, some: 1, all: 2 };

  // Fourteen of alice's events, newest first; three of them failed.
  const SAMPLE = [
    ['11-04 11:46', 'DELETE', 'OK'], ['11-04 11:44', 'DELETE', 'FAILED'], ['11-04 10:02', 'READ', 'OK'],
    ['11-04 09:28', 'EXPORT', 'OK'], ['11-04 09:12', 'UPDATE', 'OK'], ['11-04 08:05', 'LOGIN', 'OK'],
    ['11-04 08:04', 'LOGIN', 'FAILED'], ['11-03 16:22', 'READ', 'OK'], ['11-03 12:40', 'READ', 'OK'],
    ['11-03 08:31', 'UPDATE', 'OK'], ['11-03 08:14', 'LOGIN', 'OK'], ['11-02 19:03', 'EXPORT', 'FAILED'],
    ['11-02 18:55', 'READ', 'OK'], ['11-02 09:10', 'LOGIN', 'OK'],
  ].map(([ts, action, result]) => ({ ts, action, result }));

  function compute7(s) {
    const u = USERS[s.user];
    const r = { u, error: null };
    if (s.index === 'lsi' && s.addLater) { r.error = 'addLater'; return r; }
    const collKB = u.events * EVENT_KB;
    r.collKB = collKB;
    if (s.index === 'lsi' && collKB + u.events * PROJ[s.proj] > DDB.LIMITS.lsiCollectionGB * 1024 * 1024) r.error = 'collection';
    if (s.index === 'none') {
      r.readKB = collKB;
      r.units = DDB.readUnits(collKB, s.mode);
      r.fetch = 0;
      r.scanned = u.events;
      r.pages = Math.ceil(collKB / 1024);
      r.writeUnits = 1;
      r.indexKB = 0;
    } else {
      const entry = PROJ[s.proj];
      r.readKB = u.failed * entry;
      r.indexUnits = DDB.readUnits(r.readKB, s.mode);
      r.needsFetch = NEED_RANK[s.need] > PROJ_RANK[s.proj];
      r.fetch = r.needsFetch ? u.failed * DDB.readUnits(EVENT_KB, s.mode) : 0;
      r.units = r.indexUnits + r.fetch;
      r.scanned = u.failed;
      r.pages = 1;
      r.writeUnits = 1 + DDB.writeUnits(entry);
      r.indexKB = TABLE_ITEMS * entry;
    }
    r.returned = u.failed;
    return r;
  }

  function stage7(s, r, f) {
    const lsi = s.index === 'lsi';
    const lit = Math.floor(VIZ.ease(f) * SAMPLE.length);
    const tableRows = SAMPLE.map((e, i) => {
      const read = !lsi && f > 0 && i < lit;
      const kept = read && e.result === 'FAILED';
      const fetched = lsi && r.needsFetch && f > 0.6 && e.result === 'FAILED';
      return `<div class="item${read ? ' scanned' : ''}${kept ? ' hit' : ''}${fetched ? ' fetched' : ''}">
        <span class="sk">${esc(e.ts)}</span><span class="attrs">${esc(e.action)} · <b class="${e.result === 'FAILED' ? 'bad' : ''}">${esc(e.result)}</b></span>
        ${fetched ? `<span class="fetch-tag">↩ ${tr({ en: 'fetched', fr: 'relu' })}</span>` : ''}</div>`;
    }).join('');
    const lsiSorted = SAMPLE.slice().sort((a, b) => (a.result === b.result ? (a.ts < b.ts ? 1 : -1) : a.result === 'FAILED' ? -1 : 1));
    const lsiRows = lsiSorted.map((e, i) => {
      const hit = lsi && f > 0.3 && e.result === 'FAILED';
      return `<div class="item${hit ? ' hit' : ''}${lsi ? '' : ' ghost'}"><span class="sk">${esc(e.result)}#${esc(e.ts)}</span>
        <span class="attrs">${s.proj === 'KEYS_ONLY' ? '<i class="muted">keys</i>' : s.proj === 'INCLUDE' ? 'ip · resourceId' : `${esc(e.action)} · ip · resourceId · comment`}</span></div>`;
    }).join('');

    const more = num(r.u.events - SAMPLE.length);
    const panel = (title, body, cls) => `<div class="card coll ${cls || ''}"><div class="card-title">${title}</div>
      <div class="coll-head"><span class="pk">userId = ${esc(s.user)}</span></div>${body}<div class="item more">… ${more} ${tr({ en: 'more', fr: 'de plus' })}</div></div>`;

    const tiles = r.error === 'addLater' || f < 1 ? '' : VIZ.tiles([
      { label: tr({ en: 'Items read → returned', fr: 'Items lus → renvoyés' }), value: `${compact(r.scanned)} → ${num(r.returned)}`, cls: r.scanned > r.returned * 2 ? 'bad' : 'good' },
      { label: tr({ en: 'Read cost', fr: 'Coût de lecture' }), value: `${num(r.units, r.units % 1 ? 1 : 0)} RCU`, sub: lsi ? tr({ en: 'index {i} + fetches {f}', fr: 'index {i} + relectures {f}' }, { i: num(r.indexUnits, 1), f: num(r.fetch, 1) }) : tr({ en: '{p} page(s), filter after the read', fr: '{p} page(s), filtre après lecture' }, { p: num(r.pages) }) },
      { label: tr({ en: 'Each new event costs', fr: 'Chaque nouvel événement coûte' }), value: `${num(r.writeUnits)} WCU`, sub: lsi ? tr({ en: 'table + LSI, both from the table’s capacity', fr: 'table + LSI, tous deux sur la capacité de la table' }) : tr({ en: 'table only', fr: 'table seule' }) },
      { label: tr({ en: 'Index storage (50M events)', fr: 'Stockage de l’index (50 M événements)' }), value: lsi ? size(r.indexKB) : '—', sub: lsi ? `${usd(r.indexKB / 1024 / 1024 * DDB.PRICES.storageGBMonth)} / ${tr({ en: 'month', fr: 'mois' })}` : '' },
    ]);

    return `<div class="cols2">
      ${panel(tr({ en: 'Table — sorted by `ts`', fr: 'Table — triée par `ts`' }).replace(/`([^`]+)`/g, '<code>$1</code>'), tableRows, !lsi ? 'active' : '')}
      ${panel(tr({ en: 'LSI — same partition key, sorted by `result#ts`', fr: 'LSI — même clé de partition, triée par `result#ts`' }).replace(/`([^`]+)`/g, '<code>$1</code>') + ` <span class="tag">${esc(s.proj)}</span>`, lsiRows, lsi ? 'active' : 'ghosted')}
    </div>${tiles}`;
  }

  SCENES.push({
    id: 'lsi',
    minutes: 3,
    duration: 2400,
    short: { en: 'LSI', fr: 'LSI' },
    title: { en: 'Local secondary index (LSI)', fr: 'Index secondaire local (LSI)' },
    story: {
      en: 'The audit log is keyed `userId` / `ts`. Security asks: *“show me every failed action of this user”*. Without an index, you read the user’s whole history and filter. An LSI keeps the **same partition key** and re-sorts the user’s items by another attribute: `result#ts`.',
      fr: 'Le journal d’audit a pour clés `userId` / `ts`. La sécurité demande : *« montre-moi toutes les actions échouées de cet utilisateur »*. Sans index, on lit tout l’historique de l’utilisateur et on filtre. Un LSI garde la **même clé de partition** et retrie les items de l’utilisateur selon un autre attribut : `result#ts`.',
    },
    point: {
      en: 'An LSI is a second sort order **inside each partition key**: decided at table creation, strongly consistent if you want, paid from the table’s capacity — and it caps every partition key value at **10 GB**.',
      fr: 'Un LSI est un second ordre de tri **à l’intérieur de chaque clé de partition** : décidé à la création de la table, fortement cohérent si on veut, payé sur la capacité de la table — et il plafonne chaque valeur de clé de partition à **10 Go**.',
    },
    controls: [
      { id: 'index', type: 'select', default: 'none', label: { en: 'How to answer', fr: 'Comment répondre' }, options: [
        { value: 'none', label: { en: 'Query the table + FilterExpression', fr: 'Query sur la table + FilterExpression' } },
        { value: 'lsi', label: { en: 'Query the LSI (userId, result#ts)', fr: 'Query sur le LSI (userId, result#ts)' } },
      ] },
      { id: 'proj', type: 'select', default: 'KEYS_ONLY', label: { en: 'LSI projection', fr: 'Projection du LSI' }, visible: s => s.index === 'lsi', options: [
        { value: 'KEYS_ONLY', label: 'KEYS_ONLY' }, { value: 'INCLUDE', label: 'INCLUDE (ip, resourceId)' }, { value: 'ALL', label: 'ALL' },
      ] },
      { id: 'need', type: 'select', default: 'some', label: { en: 'The screen shows', fr: 'L’écran affiche' }, visible: s => s.index === 'lsi', options: [
        { value: 'keys', label: { en: 'just when (keys)', fr: 'juste quand (clés)' } },
        { value: 'some', label: { en: 'when, from which IP, on what', fr: 'quand, depuis quelle IP, sur quoi' } },
        { value: 'all', label: { en: 'everything, including the comment', fr: 'tout, commentaire compris' } },
      ] },
      { id: 'mode', type: 'select', default: 'eventual', label: { en: 'Read consistency', fr: 'Cohérence de lecture' }, options: [{ value: 'eventual', label: { en: 'Eventual', fr: 'Éventuelle' } }, { value: 'strong', label: { en: 'Strong (allowed on an LSI)', fr: 'Forte (permise sur un LSI)' } }] },
      { id: 'user', type: 'select', default: 'alice', label: { en: 'User', fr: 'Utilisateur' }, options: [
        { value: 'alice', label: { en: 'alice — 2,000 events', fr: 'alice — 2 000 événements' } },
        { value: 'ci-bot', label: { en: 'ci-bot — 14 million events (11 GB)', fr: 'ci-bot — 14 millions d’événements (11 Go)' } },
      ] },
      { id: 'addLater', type: 'toggle', default: false, label: { en: 'The table already exists — add the LSI now', fr: 'La table existe déjà — ajouter le LSI maintenant' }, visible: s => s.index === 'lsi' },
    ],
    compute: compute7,
    stage: stage7,
    code(s) {
      const cr = `ConsistentRead=${s.mode === 'strong' ? 'True' : 'False'}`;
      if (s.index === 'none') return `table.query(KeyConditionExpression=Key("userId").eq("${s.user}"),\n            FilterExpression=Attr("result").eq("FAILED"), ${cr})`;
      if (s.addLater) return 'client.update_table(TableName="AuditLog",\n    LocalSecondaryIndexUpdates=[...])   # no such parameter: LSIs are declared in create_table';
      return `table.query(IndexName="result-ts-index",\n            KeyConditionExpression=Key("userId").eq("${s.user}") & Key("resultTs").begins_with("FAILED#"),\n            ${cr})`;
    },
    error(s, r) {
      if (r.error === 'addLater') return { title: 'ValidationException', message: 'Local secondary indexes can only be created with CreateTable', explain: { en: 'An LSI is part of the table’s physical layout. Forgot one? **Create a new table and migrate** — or use a GSI, which can be added any time.', fr: 'Un LSI fait partie de l’organisation physique de la table. Oublié ? **Créez une nouvelle table et migrez** — ou utilisez un GSI, qui s’ajoute à tout moment.' } };
      return { title: 'ItemCollectionSizeLimitExceededException', message: 'Collection size exceeded.', explain: { en: 'With an LSI, everything stored under one partition key value — table items **plus** index entries — must fit in **10 GB**. `ci-bot`’s writes now fail. Without the LSI, the same collection would simply spread over several partitions.', fr: 'Avec un LSI, tout ce qui est stocké sous une valeur de clé de partition — items de la table **plus** entrées d’index — doit tenir dans **10 Go**. Les écritures de `ci-bot` échouent désormais. Sans LSI, la même collection s’étalerait simplement sur plusieurs partitions.' } };
    },
    banner(s, r) {
      if (r.error) return null;
      if (s.index === 'none') return { kind: 'warn', text: { en: '**Read {n} items to return {k}.** The filter ran after the read: {u} RCU for twelve rows. And this user’s history only grows.', fr: '**{n} items lus pour en renvoyer {k}.** Le filtre a tourné après la lecture : {u} RCU pour douze lignes. Et l’historique de cet utilisateur ne fait que grandir.' }, params: { n: compact(r.scanned), k: num(r.returned), u: compact(r.units) } };
      if (r.needsFetch) return { kind: 'warn', text: { en: 'The query read only the failed entries — but the screen needs attributes the index doesn’t hold, so DynamoDB **fetched each item from the table**: {f} of the {u} RCU. Project what you read.', fr: 'La requête n’a lu que les entrées échouées — mais l’écran veut des attributs absents de l’index : DynamoDB a **relu chaque item dans la table**, {f} des {u} RCU. Projetez ce que vous lisez.' }, params: { f: num(r.fetch, 1), u: num(r.units, 1) } };
      if (s.proj === 'ALL' && s.need !== 'all') return { kind: 'info', text: { en: 'Cheap to read, but `ALL` stores every attribute a second time — **{s}** of index for 50 million events. `INCLUDE` would have been enough.', fr: 'Lecture bon marché, mais `ALL` stocke chaque attribut une seconde fois — **{s}** d’index pour 50 millions d’événements. `INCLUDE` aurait suffi.' }, params: { s: size(r.indexKB) } };
      return { kind: 'ok', text: { en: '**{k} items read, {k} returned, {u} RCU.** The index holds exactly what the screen shows.', fr: '**{k} items lus, {k} renvoyés, {u} RCU.** L’index contient exactement ce que l’écran affiche.' }, params: { k: num(r.returned), u: num(r.units, 1) } };
    },
    facts: [
      { en: '**Created with the table only** — never added or removed later.', fr: '**Créé uniquement avec la table** — jamais ajouté ni supprimé ensuite.' },
      { en: 'Up to **5** LSIs per table. **Same partition key** as the table, a **different sort key**.', fr: 'Jusqu’à **5** LSI par table. **Même clé de partition** que la table, **autre clé de tri**.' },
      { en: 'Reads and writes consume the **table’s** RCU/WCU. Every write to an item that has the LSI’s sort key also writes the index.', fr: 'Lectures et écritures consomment les RCU/WCU **de la table**. Toute écriture d’un item portant la clé de tri du LSI écrit aussi l’index.' },
      { en: '**Strong or eventual** reads. Non-projected attributes are fetched from the table automatically — one extra read per item.', fr: 'Lectures **fortes ou éventuelles**. Les attributs non projetés sont relus automatiquement dans la table — une lecture de plus par item.' },
      { en: '**10 GB** per partition key value (table + all its LSIs). When to use one: you need a second sort order *within* the same key, decided up front — and, above all, if it must be strongly consistent. Otherwise, prefer a GSI.', fr: '**10 Go** par valeur de clé de partition (table + tous ses LSI). Quand l’utiliser : un second ordre de tri *dans* la même clé, connu d’avance — surtout s’il doit être fortement cohérent. Sinon, préférez un GSI.' },
    ],
  });

  // --- Scene 8: GSI ----------------------------------------------------------------------------

  const W = 2000; // table writes per second
  const GSI_PARTS = 4;

  const GSI = {
    resource: {
      q: { en: 'History of resource `invoice-1042`', fr: 'Historique de la ressource `invoice-1042`' },
      good: { label: 'GSI: PK = resourceId · SK = ts', items: TABLE_ITEMS, entry: 0.3, wps: W, keys: null, read: 300 },
      bad: { label: { en: 'GSI: PK = resourceType (5 values) · SK = ts', fr: 'GSI : PK = resourceType (5 valeurs) · SK = ts' }, items: TABLE_ITEMS, entry: 0.3, wps: W, keys: { invoice: 0.45, user: 0.25, report: 0.15, bucket: 0.1, 'api-key': 0.05 }, read: 0.45 * TABLE_ITEMS, returned: 300 },
    },
    review: {
      q: { en: 'Events flagged for review (open)', fr: 'Événements signalés à revoir (ouverts)' },
      good: { label: { en: 'Sparse GSI: PK = reviewQueue (only on flagged items)', fr: 'GSI creux : PK = reviewQueue (seulement sur les items signalés)' }, items: 300, entry: EVENT_KB, wps: 0.2, keys: { OPEN: 1 }, read: 300 },
      bad: { label: { en: 'GSI: PK = reviewStatus (NONE / OPEN / CLOSED on every item)', fr: 'GSI : PK = reviewStatus (NONE / OPEN / CLOSED sur chaque item)' }, items: TABLE_ITEMS, entry: EVENT_KB, wps: W, keys: { NONE: 0.9999, OPEN: 0.00005, CLOSED: 0.00005 }, read: 300 },
    },
    failed: {
      q: { en: 'Failed logins in the last hour', fr: 'Connexions échouées de la dernière heure' },
      good: { label: { en: 'Sparse GSI: PK = failedLoginDay (only on failures) · SK = ts', fr: 'GSI creux : PK = failedLoginDay (seulement sur les échecs) · SK = ts' }, items: 2.4e6, entry: 0.3, wps: 1, keys: { '2026-11-04': 1 }, read: 3600 },
      bad: { label: { en: 'GSI: PK = result (OK / FAILED) · SK = ts', fr: 'GSI : PK = result (OK / FAILED) · SK = ts' }, items: TABLE_ITEMS, entry: 0.3, wps: W, keys: { OK: 0.9995, FAILED: 0.0005 }, read: 3600 },
    },
  };

  function compute8(s) {
    const P = GSI[s.pattern];
    const r = { error: null, pattern: s.pattern, index: s.index };
    if (s.index !== 'none' && s.mode === 'strong') { r.error = 'strong'; }
    if (s.index === 'none') {
      const kb = TABLE_ITEMS * EVENT_KB;
      Object.assign(r, { scanned: TABLE_ITEMS, returned: s.pattern === 'resource' ? 300 : s.pattern === 'review' ? 300 : 3600, units: DDB.readUnits(kb, s.mode), time: Math.ceil(kb / 1024) * 0.05, gsiWps: 0, items: 0, parts: [], throttledBase: 0 });
      return r;
    }
    const g = P[s.index];
    const cap = s.gsiWcu === 'low' ? 500 : W;
    // GSI write load per index partition; a single key value can't exceed one partition.
    const parts = new Array(GSI_PARTS).fill(0);
    let hotKey = 0;
    if (g.keys) {
      Object.keys(g.keys).forEach(k => {
        const v = g.wps * g.keys[k];
        parts[DDB.partitionOf(k, GSI_PARTS)] += v;
        hotKey = Math.max(hotKey, v);
      });
    } else {
      for (let i = 0; i < GSI_PARTS; i++) parts[i] = g.wps / GSI_PARTS;
      hotKey = 1;
    }
    const overHot = Math.max(0, hotKey - DDB.LIMITS.partitionWCU);
    const overCap = Math.max(0, g.wps - cap);
    const gsiThrottled = Math.max(overHot, overCap);
    const kb = g.read * g.entry;
    Object.assign(r, {
      g, cap, parts, hotKey,
      gsiWps: g.wps,
      items: g.items,
      storageKB: g.items * g.entry,
      scanned: g.read, returned: g.returned || g.read,
      units: DDB.readUnits(kb, 'eventual'),
      time: Math.max(0.008, Math.ceil(kb / 1024) * 0.05),
      gsiThrottled,
      throttledBase: Math.min(W, gsiThrottled), // back-pressure: the table refuses writes it can't index
      cause: overHot >= overCap && overHot > 0 ? 'hot' : overCap > 0 ? 'cap' : null,
    });
    return r;
  }

  function stage8(s, r, f) {
    const e = VIZ.ease(f);
    const base = Array.from({ length: 8 }, (_, i) => `<span class="mini-bar" style="height:${(40 * e + 4).toFixed(0)}%" title="P${i + 1}: ${num(W / 8)} WCU"></span>`).join('');
    let gsiPanel;
    if (s.index === 'none') {
      gsiPanel = `<div class="card ghosted"><div class="card-title">${tr({ en: 'No index', fr: 'Pas d’index' })}</div>
        <p class="muted">${md(tr({ en: 'The only way to answer is to `Scan` the table and filter.', fr: 'La seule façon de répondre est de faire un `Scan` de la table et de filtrer.' }))}</p></div>`;
    } else {
      const max = Math.max(1200, Math.max.apply(null, r.parts) * 1.1);
      const bars = r.parts.map((x, i) => {
        const okH = Math.min(x, 1000) * e / max * 100;
        const overH = Math.max(0, x - 1000) * e / max * 100;
        return `<div class="pbar${x > 1000 && f >= 1 ? ' over' : ''}"><div class="pbar-col">
          <span class="pbar-fill alt" style="height:${okH.toFixed(1)}%"></span>
          ${overH ? `<span class="pbar-over" style="bottom:${okH.toFixed(1)}%;height:${overH.toFixed(1)}%"></span>` : ''}
          <span class="pbar-limit" style="bottom:${(1000 / max * 100).toFixed(1)}%"></span></div>
          <div class="pbar-val">${f > 0 ? compact(Math.round(x * e * 10) / 10) : '·'}</div><div class="pbar-name">G${i + 1}</div></div>`;
      }).join('');
      gsiPanel = `<div class="card${r.gsiThrottled > 0 && f >= 1 ? ' warn-edge' : ''}"><div class="card-title">${md(tr(r.g.label))}</div>
        <div class="pbars small">${bars}</div>
        <dl class="kv"><dt>${tr({ en: 'Items in the index', fr: 'Items dans l’index' })}</dt><dd>${compact(r.items)}</dd>
        <dt>${tr({ en: 'Index writes', fr: 'Écritures de l’index' })}</dt><dd>${num(r.gsiWps, r.gsiWps < 10 ? 1 : 0)} WCU/s · ${tr({ en: 'capacity', fr: 'capacité' })} ${num(r.cap)}</dd>
        <dt>${tr({ en: 'Storage', fr: 'Stockage' })}</dt><dd>${size(r.storageKB)}</dd></dl></div>`;
    }

    const tiles = f >= 1 && !r.error ? VIZ.tiles([
      { label: tr({ en: 'Read to answer', fr: 'Lu pour répondre' }), value: `${compact(r.units)} RCU`, sub: `${compact(r.scanned)} → ${compact(r.returned)} items · ${dur(r.time)}`, cls: r.scanned > r.returned * 3 ? 'bad' : 'good' },
      { label: tr({ en: 'Table writes throttled', fr: 'Écritures de la table rejetées' }), value: `${num(Math.round(r.throttledBase))} / s`, cls: r.throttledBase > 0 ? 'bad' : 'good', icon: r.throttledBase > 0 ? '⛔' : '✔', sub: r.throttledBase > 0 ? tr({ en: 'back-pressure from the GSI', fr: 'contre-pression du GSI' }) : '' },
      s.index !== 'none' ? { label: tr({ en: 'Index storage cost', fr: 'Coût de stockage de l’index' }), value: `${usd(r.storageKB / 1024 / 1024 * DDB.PRICES.storageGBMonth)} / ${tr({ en: 'month', fr: 'mois' })}` } : null,
    ]) : '';

    return `<div class="cols2">
      <div class="card"><div class="card-title">${tr({ en: 'Table AuditLog', fr: 'Table AuditLog' })} <small class="muted">PK = userId · SK = ts · ${num(W)} ${tr({ en: 'writes/s', fr: 'écritures/s' })}</small></div>
        <div class="mini-bars">${base}</div>
        <div class="flow-arrow">${s.index === 'none' ? '' : `⟶ ${tr({ en: 'every write is propagated to the index, asynchronously', fr: 'chaque écriture est propagée à l’index, de façon asynchrone' })}`}</div></div>
      ${gsiPanel}</div>${tiles}`;
  }

  SCENES.push({
    id: 'gsi',
    minutes: 4,
    duration: 2400,
    short: { en: 'GSI', fr: 'GSI' },
    title: { en: 'Global secondary index (GSI)', fr: 'Index secondaire global (GSI)' },
    story: {
      en: 'Same audit log (`userId` / `ts`, 50 million events, 2,000 writes/s). Three new questions don’t start from a user. A GSI is a **second table, maintained for you**, with its own keys and its own capacity. Pick a question and an index — a good one and a tempting one.',
      fr: 'Même journal d’audit (`userId` / `ts`, 50 millions d’événements, 2 000 écritures/s). Trois nouvelles questions ne partent pas d’un utilisateur. Un GSI est une **seconde table, maintenue pour vous**, avec ses propres clés et sa propre capacité. Choisissez une question et un index — un bon, et un tentant.',
    },
    point: {
      en: 'A GSI re-keys the table for another access pattern. Give it a **high-cardinality** partition key — or make it **sparse** — give it enough write capacity, and remember it is **eventually consistent only**.',
      fr: 'Un GSI recléfie la table pour un autre motif d’accès. Donnez-lui une clé de partition à **forte cardinalité** — ou rendez-le **creux** —, assez de capacité d’écriture, et souvenez-vous qu’il est **uniquement à cohérence éventuelle**.',
    },
    controls: [
      { id: 'pattern', type: 'select', default: 'failed', label: { en: 'Question', fr: 'Question' }, options: Object.keys(GSI).map(k => ({ value: k, label: GSI[k].q })) },
      { id: 'index', type: 'select', default: 'bad', label: { en: 'Answer it with', fr: 'Y répondre avec' }, options: s => [
        { value: 'none', label: { en: 'No index — Scan + filter', fr: 'Pas d’index — Scan + filtre' } },
        { value: 'good', label: GSI[s.pattern].good.label },
        { value: 'bad', label: GSI[s.pattern].bad.label },
      ] },
      { id: 'gsiWcu', type: 'select', default: 'match', label: { en: 'GSI write capacity (provisioned)', fr: 'Capacité d’écriture du GSI (provisionné)' }, visible: s => s.index !== 'none', options: [
        { value: 'match', label: { en: '2,000 WCU — same as the table', fr: '2 000 WCU — comme la table' } },
        { value: 'low', label: { en: '500 WCU — “it’s just an index”', fr: '500 WCU — « ce n’est qu’un index »' } },
      ] },
      { id: 'mode', type: 'select', default: 'eventual', label: { en: 'Read consistency', fr: 'Cohérence de lecture' }, options: [{ value: 'eventual', label: { en: 'Eventual', fr: 'Éventuelle' } }, { value: 'strong', label: { en: 'Strong', fr: 'Forte' } }] },
      { id: 'fresh', type: 'toggle', default: false, label: { en: 'Query 50 ms after writing a matching event', fr: 'Interroger 50 ms après l’écriture d’un événement concerné' }, visible: s => s.index !== 'none' },
    ],
    compute: compute8,
    stage: stage8,
    code(s) {
      const cr = s.mode === 'strong' ? ', ConsistentRead=True' : '';
      if (s.index === 'none') return `table.scan(FilterExpression=...${cr})   # all 50M items`;
      const name = { resource: s.index === 'good' ? 'resourceId-ts' : 'resourceType-ts', review: s.index === 'good' ? 'reviewQueue' : 'reviewStatus', failed: s.index === 'good' ? 'failedLoginDay-ts' : 'result-ts' }[s.pattern];
      const cond = {
        resource: s.index === 'good' ? 'Key("resourceId").eq("invoice-1042")' : 'Key("resourceType").eq("invoice"),\n            FilterExpression=Attr("resourceId").eq("invoice-1042")',
        review: s.index === 'good' ? 'Key("reviewQueue").eq("OPEN")' : 'Key("reviewStatus").eq("OPEN")',
        failed: s.index === 'good' ? 'Key("failedLoginDay").eq("2026-11-04") & Key("ts").gte(an_hour_ago)' : 'Key("result").eq("FAILED") & Key("ts").gte(an_hour_ago)',
      }[s.pattern];
      return `table.query(IndexName="${name}",\n            KeyConditionExpression=${cond}${cr})`;
    },
    error: () => ({ title: 'ValidationException', message: 'Consistent reads are not supported on global secondary indexes', explain: { en: 'A GSI is updated asynchronously from the table: there is no “latest” copy to read strongly. Need read-after-write? Read the table by its key, or use an LSI.', fr: 'Un GSI est mis à jour de façon asynchrone depuis la table : il n’y a pas de copie « la plus récente » à lire fortement. Besoin de lire ce qu’on vient d’écrire ? Lisez la table par sa clé, ou utilisez un LSI.' } }),
    banner(s, r) {
      if (r.error) return null;
      if (s.index === 'none') return { kind: 'warn', text: { en: '**{u} RCU and {t} to find {k} items.** The question doesn’t start from `userId`, so the table can only be scanned.', fr: '**{u} RCU et {t} pour trouver {k} items.** La question ne part pas de `userId` : la table ne peut qu’être scannée.' }, params: { u: compact(r.units), t: dur(r.time), k: compact(r.returned) } };
      if (r.throttledBase > 0) {
        return r.cause === 'hot'
          ? { kind: 'warn', text: { en: '**The table rejects {t} writes/s — because of the index.** `{k}` takes {p} of the index writes: one key value, one partition, 1,000 WCU. A GSI that can’t keep up throttles the **table**.', fr: '**La table rejette {t} écritures/s — à cause de l’index.** La valeur dominante reçoit {p} des écritures de l’index : une valeur de clé, une partition, 1 000 WCU. Un GSI qui ne suit pas fait rejeter les écritures de la **table**.' }, params: { t: num(Math.round(r.throttledBase)), k: Object.keys(r.g.keys)[0], p: pct(r.g.keys[Object.keys(r.g.keys)[0]]) } }
          : { kind: 'warn', text: { en: '**The table rejects {t} writes/s.** It has capacity to spare; its GSI doesn’t. In provisioned mode, an under-provisioned GSI throttles writes to the base table.', fr: '**La table rejette {t} écritures/s.** Elle a de la capacité à revendre ; son GSI, non. En mode provisionné, un GSI sous-dimensionné fait rejeter les écritures de la table.' }, params: { t: num(Math.round(r.throttledBase)) } };
      }
      if (s.index === 'bad' && s.pattern === 'resource') return { kind: 'warn', text: { en: 'The writes fit, but the read doesn’t: **{n} index entries read** to keep {k}. A low-cardinality key + a filter is a Scan with extra steps.', fr: 'Les écritures passent, pas la lecture : **{n} entrées d’index lues** pour en garder {k}. Une clé à faible cardinalité + un filtre, c’est un Scan déguisé.' }, params: { n: compact(r.scanned), k: num(r.returned) } };
      if (s.fresh) return { kind: 'info', text: { en: 'Fast and cheap — but the event written 50 ms ago **isn’t in the result yet**. Index propagation is asynchronous (usually well under a second).', fr: 'Rapide et bon marché — mais l’événement écrit il y a 50 ms **n’est pas encore dans le résultat**. La propagation vers l’index est asynchrone (en général bien moins d’une seconde).' } };
      if (s.index === 'good' && s.pattern !== 'resource') return { kind: 'ok', text: { en: '**Sparse index: {n} items instead of 50 million.** Items only appear in a GSI if they carry its key attribute — write it when the item matters, remove it when it doesn’t. {w} index write(s)/s.', fr: '**Index creux : {n} items au lieu de 50 millions.** Un item n’apparaît dans un GSI que s’il porte son attribut de clé — écrivez-le quand l’item compte, retirez-le ensuite. {w} écriture(s)/s sur l’index.' }, params: { n: compact(r.items), w: num(r.gsiWps, 1) } };
      return { kind: 'ok', text: { en: '**{u} RCU instead of {s}.** A new access pattern, answered by a Query — at the price of a second copy: {g} of storage and one index write per table write.', fr: '**{u} RCU au lieu de {s}.** Un nouveau motif d’accès, servi par une Query — au prix d’une seconde copie : {g} de stockage et une écriture d’index par écriture de la table.' }, params: { u: num(r.units, 1), s: compact(DDB.readUnits(TABLE_ITEMS * EVENT_KB, 'eventual')), g: size(r.storageKB) } };
    },
    facts: [
      { en: '**Created or deleted any time** — on an existing table, DynamoDB backfills it online.', fr: '**Créé ou supprimé à tout moment** — sur une table existante, DynamoDB le remplit en ligne (backfill).' },
      { en: 'Up to **20** GSIs per table (default quota). **Any** partition key and sort key; key values don’t have to be unique.', fr: 'Jusqu’à **20** GSI par table (quota par défaut). Clé de partition et clé de tri **quelconques** ; les valeurs n’ont pas à être uniques.' },
      { en: '**Its own capacity** (provisioned: its own RCU/WCU; on-demand: billed per request). Each table write that touches it costs index writes too.', fr: '**Sa propre capacité** (provisionné : ses propres RCU/WCU ; à la demande : facturé à la requête). Chaque écriture de la table qui le touche coûte aussi des écritures d’index.' },
      { en: '**Eventually consistent only.** Only projected attributes can be read — no automatic fetch from the table.', fr: '**Cohérence éventuelle uniquement.** Seuls les attributs projetés sont lisibles — pas de relecture automatique dans la table.' },
      { en: 'Design: high-cardinality keys, project only what you read (`KEYS_ONLY` → `INCLUDE` → `ALL`), make it sparse when the interesting items are few, overload generic keys (`GSI1PK`) to serve several patterns.', fr: 'Conception : clés à forte cardinalité, projeter seulement ce qu’on lit (`KEYS_ONLY` → `INCLUDE` → `ALL`), index creux quand les items intéressants sont rares, clés génériques surchargées (`GSI1PK`) pour servir plusieurs motifs.' },
    ],
  });
})(window);
