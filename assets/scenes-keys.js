/* Scenes 1–2: partition key and sort key — how they organise data, and how to choose them. */
(function (global) {
  'use strict';

  const { tr, esc, md, num, compact, usd, dur, size, pct } = global.H;
  const { DDB, VIZ } = global;
  const SCENES = global.SCENES = global.SCENES || [];

  // --- Scene 1: the audit log, eighteen events ------------------------------------------------

  const EVENTS = [
    ['e-7f3a', 'alice', 'invoice-1042', '2026-11-03T08:14:02', 'LOGIN'],
    ['e-1c09', 'bob', 'report-q3', '2026-11-03T08:20:45', 'READ'],
    ['e-9b21', 'alice', 'invoice-1042', '2026-11-03T08:31:10', 'UPDATE'],
    ['e-44d0', 'chen', 'user-17', '2026-11-03T09:02:33', 'LOGIN_FAILED'],
    ['e-0e6c', 'dana', 'bucket-logs', '2026-11-03T09:15:07', 'EXPORT'],
    ['e-b7e2', 'bob', 'invoice-1042', '2026-11-03T10:41:19', 'READ'],
    ['e-5a13', 'emre', 'report-q3', '2026-11-03T11:05:58', 'UPDATE'],
    ['e-c3f8', 'alice', 'report-q3', '2026-11-03T16:22:40', 'READ'],
    ['e-2d77', 'chen', 'user-17', '2026-11-03T17:48:12', 'LOGIN'],
    ['e-8e4b', 'alice', 'user-17', '2026-11-04T08:05:51', 'LOGIN'],
    ['e-f190', 'dana', 'invoice-1042', '2026-11-04T08:47:03', 'DELETE'],
    ['e-6b5d', 'alice', 'invoice-1042', '2026-11-04T09:12:26', 'UPDATE'],
    ['e-3a82', 'bob', 'bucket-logs', '2026-11-04T09:20:14', 'EXPORT'],
    ['e-d4c6', 'alice', 'report-q3', '2026-11-04T09:28:37', 'EXPORT'],
    ['e-71ef', 'emre', 'user-17', '2026-11-04T10:02:09', 'LOGIN_FAILED'],
    ['e-a95c', 'chen', 'report-q3', '2026-11-04T10:33:45', 'READ'],
    ['e-1f2b', 'alice', 'bucket-logs', '2026-11-04T11:46:20', 'DELETE'],
    ['e-e830', 'dana', 'user-17', '2026-11-04T12:10:55', 'UPDATE'],
  ].map(([eventId, userId, resourceId, ts, action]) => ({ eventId, userId, resourceId, ts, action, date: ts.slice(0, 10) }));

  const ITEM_KB = 0.5;
  const PARTS = 4;
  const PK_ATTR = { userId: 'userId', resourceId: 'resourceId', date: 'date', eventId: 'eventId' };
  const TARGET = { userId: 'alice', resourceId: 'invoice-1042', date: '2026-11-04', eventId: 'e-6b5d' };

  function skValue(e, sk) {
    if (sk === 'ts') return e.ts;
    if (sk === 'actionTs') return `${e.action}#${e.ts}`;
    return null;
  }

  // Write the events in order; same primary key = the later PutItem replaces the earlier item.
  function writeAll(pk, sk) {
    const table = new Map();
    const log = [];
    EVENTS.forEach((e, i) => {
      const key = e[PK_ATTR[pk]] + (sk === 'none' || pk === 'eventId' && sk === 'none' ? '' : '|' + skValue(e, sk));
      const replaced = table.has(key) ? table.get(key).i : null;
      table.set(key, { e, i, pkv: e[PK_ATTR[pk]], skv: sk === 'none' ? null : skValue(e, sk) });
      log.push({ i, replaced });
    });
    const items = Array.from(table.values());
    const parts = Array.from({ length: PARTS }, () => []);
    items.forEach(it => parts[DDB.partitionOf(it.pkv, PARTS)].push(it));
    parts.forEach(p => p.sort((a, b) => (a.pkv < b.pkv ? -1 : a.pkv > b.pkv ? 1 : (a.skv || '') < (b.skv || '') ? -1 : 1)));
    return { items, parts, log, overwritten: log.filter(x => x.replaced !== null).length };
  }

  const QUERIES = {
    get: { en: 'GetItem — one item, full primary key', fr: 'GetItem — un item, clé primaire complète' },
    pk: { en: 'Query — every item of the partition key', fr: 'Query — tous les items de la clé de partition' },
    begins: { en: 'Query — PK + sort key `begins_with`', fr: 'Query — PK + clé de tri `begins_with`' },
    between: { en: 'Query — PK + sort key `BETWEEN`', fr: 'Query — PK + clé de tri `BETWEEN`' },
    newest: { en: 'Query — newest 3 (`ScanIndexForward=false`)', fr: 'Query — les 3 plus récents (`ScanIndexForward=false`)' },
    nonkey: { en: 'Query — by a non-key attribute (`action`)', fr: 'Query — par un attribut hors clé (`action`)' },
  };

  function compute1(s) {
    const pk = s.pk;
    const sk = pk === 'eventId' ? 'none' : s.sk;
    const w = writeAll(pk, sk);
    const target = TARGET[pk];
    const q = s.query;
    const r = { pk, sk, w, target, q, matched: [], read: [], error: null, op: q === 'get' ? 'GetItem' : 'Query' };
    const coll = w.items.filter(it => it.pkv === target);

    if (q === 'nonkey') { r.error = 'nonkey'; return r; }
    if (q === 'get') {
      // GetItem needs the whole primary key: PK, plus SK if the table has one.
      const want = EVENTS.find(e => e.eventId === 'e-6b5d');
      const hit = w.items.find(it => it.pkv === want[PK_ATTR[pk]] && (sk === 'none' || it.skv === skValue(want, sk)));
      r.read = hit ? [hit] : [];
      r.matched = hit ? [hit] : [];
      r.getKey = sk === 'none' ? `${pk}=${want[PK_ATTR[pk]]}` : `${pk}=${want[PK_ATTR[pk]]}, ${sk === 'ts' ? 'ts' : 'action#ts'}=${skValue(want, sk)}`;
      r.lost = hit && hit.e.eventId !== 'e-6b5d' ? hit : null;
      r.units = DDB.readUnits(ITEM_KB, 'eventual');
      return r;
    }
    if ((q === 'begins' || q === 'between') && sk === 'none') { r.error = 'noSk'; return r; }

    let match = coll;
    if (q === 'begins') {
      const prefix = sk === 'ts' ? (pk === 'date' ? '2026-11-04T09' : '2026-11-04') : 'UPDATE#';
      r.prefix = prefix;
      match = coll.filter(it => it.skv.startsWith(prefix));
    } else if (q === 'between') {
      const lo = pk === 'date' ? '2026-11-04T09:00' : '2026-11-03T08:00';
      const hi = pk === 'date' ? '2026-11-04T10:00' : '2026-11-03T12:00';
      r.range = [lo, hi];
      match = coll.filter(it => it.skv >= lo && it.skv <= hi + '~');
    } else if (q === 'newest') {
      match = coll.slice().sort((a, b) => ((a.skv || '') < (b.skv || '') ? 1 : -1)).slice(0, 3);
    }
    r.matched = match;
    r.read = match; // key conditions narrow the read itself: no wasted items
    r.units = DDB.readUnits(match.length * ITEM_KB, 'eventual');
    return r;
  }

  const ATTR_LABEL = { userId: 'userId', resourceId: 'resourceId', date: 'date', eventId: 'eventId' };
  const SK_LABEL = { none: { en: '(none)', fr: '(aucune)' }, ts: 'ts', actionTs: 'action#ts' };

  function stage1(s, r, f) {
    const shownUpTo = Math.floor(VIZ.ease(Math.min(1, f / 0.7)) * EVENTS.length); // writes land first
    const done = f >= 1;
    const queryOn = f > 0.75;
    const visible = new Set(r.w.log.filter(x => x.i < shownUpTo || done).map(x => x.i));
    const alive = new Set(r.w.items.map(it => it.i));
    const matched = new Set(r.matched.map(it => it.i));
    const ofPart = p => (r.w.parts[p] || []);

    const cols = Array.from({ length: PARTS }, (_, p) => {
      const items = done || f > 0 ? ofPart(p).filter(it => visible.has(it.i)) : [];
      let prev = null;
      const rows = items.map(it => {
        const head = it.pkv !== prev ? `<div class="coll-head"><span class="pk">${esc(it.pkv)}</span></div>` : '';
        prev = it.pkv;
        const hit = queryOn && matched.has(it.i) && !r.error;
        return `${head}<div class="item${hit ? ' hit' : ''}">
          <span class="sk">${it.skv ? esc(it.skv.replace('2026-', '').replace('T', ' ')) : '—'}</span>
          <span class="attrs">${esc(it.e.userId)} · ${esc(it.e.action)} · ${esc(it.e.resourceId)}</span></div>`;
      }).join('');
      const touched = queryOn && !r.error && r.matched.some(it => DDB.partitionOf(it.pkv, PARTS) === p);
      return `<div class="part${touched ? ' touched' : ''}"><div class="part-head">${tr({ en: 'Partition', fr: 'Partition' })} ${p + 1}
        <small>${items.length} ${tr({ en: 'items', fr: 'items' })}</small></div>${rows || `<div class="empty">${tr({ en: 'empty', fr: 'vide' })}</div>`}</div>`;
    }).join('');

    const replacedNow = r.w.log.filter(x => x.replaced !== null && (x.i < shownUpTo || done)).length;
    const writes = Math.min(EVENTS.length, done ? EVENTS.length : shownUpTo);
    const tiles = VIZ.tiles([
      { label: tr({ en: 'PutItem calls', fr: 'Appels PutItem' }), value: num(writes) },
      { label: tr({ en: 'Items in the table', fr: 'Items dans la table' }), value: num(r.w.items.filter(it => visible.has(it.i)).length) },
      { label: tr({ en: 'Silently replaced', fr: 'Remplacés sans erreur' }), value: num(replacedNow), cls: replacedNow ? 'bad' : writes ? 'good' : '', icon: replacedNow ? '⚠️' : '' },
      queryOn && !r.error ? { label: tr({ en: `${r.op}: items read`, fr: `${r.op} : items lus` }), value: num(r.read.length), sub: `${num(r.units, 1)} RCU ${tr({ en: '(eventual)', fr: '(éventuelle)' })}` } : null,
    ]);

    const keyLine = `<div class="keyline">
      <span class="tag pkt">PK = <code>${esc(ATTR_LABEL[r.pk])}</code></span>
      <span class="tag skt">SK = <code>${esc(tr(SK_LABEL[r.sk]))}</code></span>
      <span class="muted">→ hash(PK) ${tr({ en: 'picks the partition; the sort key orders items inside it', fr: 'choisit la partition ; la clé de tri ordonne les items à l’intérieur' })}</span></div>`;

    return `<div class="card">${keyLine}<div class="parts">${cols}</div></div>${tiles}`;
  }

  function code1(s, r) {
    const pk = r.pk;
    const skName = r.sk === 'ts' ? 'ts' : 'action#ts';
    const skAttr = r.sk === 'ts' ? 'ts' : 'actionTs';
    if (r.q === 'get') {
      const key = r.sk === 'none' ? `{"${pk}": "${EVENTS[11][PK_ATTR[pk]]}"}` : `{"${pk}": "${EVENTS[11][PK_ATTR[pk]]}", "${skAttr}": "${skValue(EVENTS[11], r.sk)}"}`;
      return `table.get_item(Key=${key})`;
    }
    if (r.q === 'nonkey') return `table.query(KeyConditionExpression=Key("action").eq("DELETE"))   # action is not a key`;
    let cond = `Key("${pk}").eq("${r.target}")`;
    if (r.q === 'begins') cond += r.sk === 'none' ? ` & Key("sk").begins_with("2026-11-04")` : ` & Key("${skAttr}").begins_with("${r.prefix}")`;
    if (r.q === 'between') cond += r.sk === 'none' ? ` & Key("sk").between(...)` : ` & Key("${skAttr}").between("${r.range ? r.range[0] : ''}", "${r.range ? r.range[1] : ''}")`;
    const extra = r.q === 'newest' ? ',\n            ScanIndexForward=False, Limit=3' : '';
    return `table.query(KeyConditionExpression=${cond}${extra})${r.sk !== 'none' ? `   # SK = ${skName}` : ''}`;
  }

  SCENES.push({
    id: 'keys',
    minutes: 3,
    duration: 2600,
    short: { en: 'Keys', fr: 'Clés' },
    title: { en: 'Partition key and sort key', fr: 'Clé de partition et clé de tri' },
    story: {
      en: 'The audit log of your SaaS app: *who did what, to which resource, when*. Eighteen events are written with `PutItem`. Choose the keys, press Run, and watch where each item lands — and which ones survive.',
      fr: "Le journal d'audit de votre appli SaaS : *qui a fait quoi, sur quelle ressource, quand*. Dix-huit événements sont écrits avec `PutItem`. Choisissez les clés, lancez, et regardez où chaque item atterrit — et lesquels survivent.",
    },
    point: {
      en: 'The partition key decides **where** an item lives, the sort key **in what order**. A Query can only ask `=` of the first and a range of the second — so your keys *are* your queries.',
      fr: "La clé de partition décide **où** vit un item, la clé de tri **dans quel ordre**. Une Query ne peut demander que `=` sur la première et une plage sur la seconde — vos clés *sont* vos requêtes.",
    },
    controls: [
      {
        id: 'pk', type: 'select', default: 'userId', label: { en: 'Partition key', fr: 'Clé de partition' },
        options: [
          { value: 'userId', label: 'userId' },
          { value: 'resourceId', label: 'resourceId' },
          { value: 'date', label: { en: 'date (day of the event)', fr: "date (jour de l'événement)" } },
          { value: 'eventId', label: { en: 'eventId (unique per event)', fr: 'eventId (unique par événement)' } },
        ],
      },
      {
        id: 'sk', type: 'select', default: 'ts', label: { en: 'Sort key', fr: 'Clé de tri' },
        visible: s => s.pk !== 'eventId',
        options: [
          { value: 'ts', label: { en: 'ts (timestamp)', fr: 'ts (horodatage)' } },
          { value: 'actionTs', label: 'action#ts' },
          { value: 'none', label: { en: '(none — partition key only)', fr: '(aucune — clé de partition seule)' } },
        ],
      },
      {
        id: 'query', type: 'select', default: 'between', label: { en: 'Then read', fr: 'Puis lire' },
        options: s => Object.keys(QUERIES).filter(k => s.pk !== 'eventId' || k === 'get' || k === 'pk' || k === 'nonkey').map(k => ({ value: k, label: QUERIES[k] })),
      },
    ],
    compute: compute1,
    stage: stage1,
    code: code1,
    error(s, r) {
      if (r.error === 'nonkey') return { title: 'ValidationException', message: 'Query condition missed key schema element: ' + r.pk, explain: { en: 'A Query **must** name the partition key with `=`. Any other attribute needs a filter on a Scan (scene 9) or a secondary index (scenes 7–8).', fr: 'Une Query **doit** nommer la clé de partition avec `=`. Tout autre attribut demande un filtre sur un Scan (scène 9) ou un index secondaire (scènes 7–8).' } };
      if (r.error === 'noSk') return { title: 'ValidationException', message: 'Query key condition not supported', explain: { en: 'No sort key, no range condition: `begins_with` and `BETWEEN` only work on a sort key.', fr: 'Pas de clé de tri, pas de condition de plage : `begins_with` et `BETWEEN` ne marchent que sur une clé de tri.' } };
      return null;
    },
    banner(s, r) {
      if (r.error) return null;
      if (r.q === 'between' && r.sk === 'actionTs') return { kind: 'warn', text: { en: '**0 items.** With `action#ts`, every sort key starts with the action: a time range only works *within one action* (`UPDATE#2026-11-03…`). The order of the parts of a composite sort key **is** the order of your filters.', fr: '**0 item.** Avec `action#ts`, chaque clé de tri commence par l’action : une plage de temps ne marche *qu’à l’intérieur d’une action* (`UPDATE#2026-11-03…`). L’ordre des morceaux d’une clé de tri composite **est** l’ordre de vos filtres.' } };
      if (r.w.overwritten) {
        return { kind: 'warn', text: { en: '**{n} of 18 events are gone.** Same primary key → `PutItem` replaced the earlier item, no error raised. Without a sort key, a partition key value can hold exactly one item.', fr: '**{n} des 18 événements ont disparu.** Même clé primaire → `PutItem` a remplacé l’item précédent, sans erreur. Sans clé de tri, une valeur de clé de partition ne contient qu’un seul item.' }, params: { n: r.w.overwritten } };
      }
      if (r.pk === 'date') return { kind: 'warn', text: { en: 'Two days, two partition key values: **every write of the day lands on the same partition.** Fine for eighteen events, a hot partition at 2,000 per second — scene 2.', fr: 'Deux jours, deux valeurs de clé : **toutes les écritures du jour tombent sur la même partition.** Sans problème pour dix-huit événements, une partition chaude à 2 000 par seconde — scène 2.' } };
      if (r.pk === 'eventId') return { kind: 'info', text: { en: 'Perfect spread, unique keys — and the only question this table can answer is “give me event `e-6b5d`”. Everything else is a Scan.', fr: 'Répartition parfaite, clés uniques — et la seule question à laquelle cette table sait répondre, c’est « donne-moi l’événement `e-6b5d` ». Tout le reste est un Scan.' } };
      return { kind: 'ok', text: { en: '**{n} item(s) read, {n} returned.** The key condition narrowed the read itself: one partition, one contiguous, sorted range.', fr: '**{n} item(s) lu(s), {n} renvoyé(s).** La condition de clé a réduit la lecture elle-même : une partition, une plage contiguë et triée.' }, params: { n: r.read.length } };
    },
    facts: [
      { en: '**Partition key** — hashed to pick the physical partition. In a Query: equality (`=`) only.', fr: '**Clé de partition** — hachée pour choisir la partition physique. Dans une Query : égalité (`=`) uniquement.' },
      { en: '**Sort key** — items with the same partition key (an *item collection*) are stored sorted by it: `=`, `<`, `<=`, `>`, `>=`, `BETWEEN`, `begins_with`.', fr: '**Clé de tri** — les items de même clé de partition (une *item collection*) sont stockés triés par elle : `=`, `<`, `<=`, `>`, `>=`, `BETWEEN`, `begins_with`.' },
      { en: '**Primary key** = partition key alone, or partition key + sort key. It must be unique: a `PutItem` on an existing key **replaces** the item (add `attribute_not_exists` to refuse).', fr: '**Clé primaire** = clé de partition seule, ou clé de partition + clé de tri. Elle est unique : un `PutItem` sur une clé existante **remplace** l’item (ajoutez `attribute_not_exists` pour refuser).' },
      { en: 'Key attributes: String, Number or Binary. Partition key up to 2,048 bytes, sort key up to 1,024 bytes. You declare **only** the key attributes at creation.', fr: 'Attributs de clé : String, Number ou Binary. Clé de partition jusqu’à 2 048 octets, clé de tri jusqu’à 1 024 octets. On ne déclare **que** les attributs de clé à la création.' },
      { en: 'One physical partition: about **10 GB**, **3,000 RCU** and **1,000 WCU** per second. DynamoDB adds partitions as you grow; a single key value can’t use more than one.', fr: 'Une partition physique : environ **10 Go**, **3 000 RCU** et **1 000 WCU** par seconde. DynamoDB ajoute des partitions quand vous grandissez ; une même valeur de clé ne peut en utiliser qu’une.' },
    ],
  });

  // --- Scene 2: key design against access patterns, at scale -------------------------------

  const TABLE_ITEMS = 50e6;
  const EVENT_KB = 0.8;
  const TABLE_KB = TABLE_ITEMS * EVENT_KB;
  const NPART = 8;

  const DESIGNS = {
    user: { label: 'PK = userId · SK = ts', short: 'userId / ts' },
    date: { label: 'PK = date · SK = ts', short: 'date / ts' },
    shard: { label: 'PK = date#shard(0–9) · SK = ts', short: 'date#0..9 / ts' },
    event: { label: 'PK = eventId', short: 'eventId' },
  };

  const PATTERNS = {
    a1: { en: 'Everything user X did, newest first (last 50)', fr: 'Tout ce qu’a fait l’utilisateur X, du plus récent (50 derniers)' },
    a3: { en: 'Everything in the last minute, all users', fr: 'Tout ce qui s’est passé dans la dernière minute' },
    a2: { en: 'Everything that happened to resource Y', fr: 'Tout ce qui est arrivé à la ressource Y' },
    a4: { en: 'All failed logins this week', fr: 'Toutes les connexions échouées de la semaine' },
  };

  // Write load per physical partition, for a given design and rate.
  function writeLoad(design, wps) {
    const load = new Array(NPART).fill(0);
    if (design === 'date') load[DDB.partitionOf('2026-11-04', NPART)] = wps;
    else if (design === 'shard') {
      for (let k = 0; k < 10; k++) load[DDB.partitionOf(`2026-11-04#${k}`, NPART)] += wps / 10;
    } else {
      // Thousands of keys hash evenly; userId has a little skew (the CI bot is busy).
      const r = DDB.rng(design === 'user' ? 7 : 11);
      const w = Array.from({ length: NPART }, () => (design === 'user' ? 0.85 + 0.3 * r() : 0.97 + 0.06 * r()));
      const t = w.reduce((a, b) => a + b, 0);
      w.forEach((x, i) => { load[i] = wps * x / t; });
    }
    return load;
  }

  const scanUnits = () => DDB.readUnits(TABLE_KB, 'eventual');

  // How each design answers each access pattern.
  function plan(design, pattern, wps) {
    const scan = { op: 'Scan', ok: false, units: scanUnits(), calls: Math.ceil(TABLE_KB / 1024), time: Math.ceil(TABLE_KB / 1024) * 0.05, items: TABLE_ITEMS };
    if (pattern === 'a1' && design === 'user') return { op: 'Query', ok: true, units: DDB.readUnits(50 * EVENT_KB, 'eventual'), calls: 1, time: 0.008, items: 50 };
    if (pattern === 'a3' && (design === 'date' || design === 'shard')) {
      const kb = wps * 60 * EVENT_KB;
      const pages = Math.ceil(kb / 1024);
      const calls = design === 'shard' ? Math.max(10, pages) : pages;
      const time = design === 'shard' ? Math.ceil(pages / 10) * 0.05 + 0.01 : pages * 0.05;
      return { op: design === 'shard' ? 'Query ×10' : 'Query', ok: true, units: DDB.readUnits(kb, 'eventual'), calls, time, items: wps * 60 };
    }
    return Object.assign(scan, { future: pattern === 'a2' || pattern === 'a4' ? 'gsi' : null });
  }

  function compute2(s) {
    const wps = Number(s.wps);
    const load = writeLoad(s.design, wps);
    const hot = Math.max.apply(null, load);
    const accepted = load.reduce((a, x) => a + Math.min(x, DDB.LIMITS.partitionWCU), 0);
    const matrix = {};
    Object.keys(DESIGNS).forEach(d => { matrix[d] = {}; Object.keys(PATTERNS).forEach(p => { matrix[d][p] = plan(d, p, wps); }); });
    const sel = matrix[s.design][s.pattern];
    return { wps, load, hot, accepted, throttled: wps - accepted, matrix, sel };
  }

  function stage2(s, r, f) {
    const e = VIZ.ease(f);
    const cap = DDB.LIMITS.partitionWCU;
    const max = Math.max(cap * 1.25, r.hot * 1.05);
    const bars = r.load.map((x, i) => {
      const over = x > cap;
      const h = (x * e) / max * 100;
      const okH = Math.min(x, cap) * e / max * 100;
      return `<div class="pbar${over && f >= 1 ? ' over' : ''}" title="${num(Math.round(x))} WCU">
        <div class="pbar-col">
          <span class="pbar-fill" style="height:${okH.toFixed(1)}%"></span>
          ${over ? `<span class="pbar-over" style="bottom:${okH.toFixed(1)}%;height:${Math.max(0, h - okH).toFixed(1)}%"></span>` : ''}
          <span class="pbar-limit" style="bottom:${(cap / max * 100).toFixed(1)}%"></span>
        </div>
        <div class="pbar-val">${f > 0 ? num(Math.round(x * e)) : '·'}</div>
        <div class="pbar-name">P${i + 1}</div></div>`;
    }).join('');

    const head = Object.keys(PATTERNS).map(p => `<th class="${p === s.pattern ? 'sel' : ''}">${md(tr(PATTERNS[p]))}</th>`).join('');
    const rows = Object.keys(DESIGNS).map(d => {
      const cells = Object.keys(PATTERNS).map(p => {
        const c = r.matrix[d][p];
        const sel = d === s.design && p === s.pattern;
        const show = f > 0.35;
        return `<td class="${c.ok ? 'q-ok' : 'q-scan'}${sel ? ' sel' : ''}">${show ? `<strong>${c.ok ? '✔' : '✖'} ${esc(c.op)}</strong><br>
          <small>${compact(c.units)} RCU · ${esc(dur(c.time))}</small>` : '…'}</td>`;
      }).join('');
      return `<tr class="${d === s.design ? 'sel' : ''}"><th><code>${esc(DESIGNS[d].label)}</code></th>${cells}</tr>`;
    }).join('');

    const c = r.sel;
    const perDay = c.units * 1440 * DDB.PRICES.odRead;
    const tiles = f > 0.6 ? VIZ.tiles([
      { label: tr({ en: 'Writes accepted / s', fr: 'Écritures acceptées / s' }), value: num(Math.round(r.accepted)), sub: tr({ en: 'of {n} sent', fr: 'sur {n} envoyées' }, { n: num(r.wps) }) },
      { label: tr({ en: 'Throttled / s', fr: 'Rejetées / s' }), value: num(Math.round(r.throttled)), cls: r.throttled > 0 ? 'bad' : 'good', icon: r.throttled > 0 ? '⛔' : '', sub: r.throttled > 0 ? tr({ en: 'refused by the partition', fr: 'refusées par la partition' }) : '' },
      { label: tr({ en: 'Selected read', fr: 'Lecture choisie' }), value: `${compact(c.units)} RCU`, sub: `${esc(c.op)} · ${dur(c.time)}`, cls: c.ok ? 'good' : 'bad' },
      { label: tr({ en: 'If a dashboard runs it every minute', fr: 'Si un tableau de bord la lance chaque minute' }), value: `${usd(perDay)} / ${tr({ en: 'day', fr: 'jour' })}`, sub: tr({ en: 'on-demand, eventual reads', fr: 'à la demande, lectures éventuelles' }), cls: perDay > 10 ? 'bad' : '' },
    ]) : '';

    return `<div class="cols2 wide-left">
      <div class="card"><div class="card-title">${tr({ en: 'Writes per partition (WCU/s) at', fr: 'Écritures par partition (WCU/s) à' })} ${num(r.wps)}/s
        <small class="muted">— ${tr({ en: 'line = 1,000 WCU, the partition ceiling', fr: 'ligne = 1 000 WCU, le plafond d’une partition' })}</small></div>
        <div class="pbars">${bars}</div></div>
      <div class="card"><div class="card-title">${tr({ en: 'The table', fr: 'La table' })}</div>
        <dl class="kv"><dt>${tr({ en: 'Items', fr: 'Items' })}</dt><dd>${compact(TABLE_ITEMS)} × ${size(EVENT_KB)}</dd>
        <dt>${tr({ en: 'Size', fr: 'Taille' })}</dt><dd>${size(TABLE_KB)}</dd>
        <dt>${tr({ en: 'Partitions', fr: 'Partitions' })}</dt><dd>${NPART}</dd>
        <dt>${tr({ en: 'Full Scan', fr: 'Scan complet' })}</dt><dd>${compact(scanUnits())} RCU</dd></dl></div>
    </div>
    <div class="card"><div class="card-title">${tr({ en: 'Key design × access pattern', fr: 'Choix de clés × motif d’accès' })}</div>
      <div class="table-wrap"><table class="matrix"><thead><tr><th></th>${head}</tr></thead><tbody>${rows}</tbody></table></div></div>
    ${tiles}`;
  }

  SCENES.push({
    id: 'design',
    minutes: 4,
    duration: 2400,
    short: { en: 'Key design', fr: 'Choix des clés' },
    title: { en: 'Choosing keys for your access patterns', fr: 'Choisir ses clés selon ses motifs d’accès' },
    story: {
      en: 'Same audit log, in production: 50 million events, thousands of writes per second, and four questions the business asks of it. Pick a key design and a write rate. A cell is green when the design answers the question with a **Query**.',
      fr: 'Même journal d’audit, en production : 50 millions d’événements, des milliers d’écritures par seconde, et quatre questions que le métier lui pose. Choisissez des clés et un débit. Une case est verte quand le choix répond par une **Query**.',
    },
    point: {
      en: 'List the access patterns **first**, then design the keys. No design answers everything: key the most frequent pattern, index the others (scenes 7–8), and never put every write behind one key value.',
      fr: 'Listez les motifs d’accès **d’abord**, puis choisissez les clés. Aucun choix ne répond à tout : la clé pour le motif le plus fréquent, des index pour les autres (scènes 7–8), et jamais toutes les écritures derrière une seule valeur de clé.',
    },
    controls: [
      { id: 'design', type: 'select', default: 'date', label: { en: 'Key design', fr: 'Choix des clés' }, options: Object.keys(DESIGNS).map(k => ({ value: k, label: DESIGNS[k].label })) },
      { id: 'wps', type: 'select', default: '2000', label: { en: 'Writes per second', fr: 'Écritures par seconde' }, options: ['500', '2000', '5000'].map(v => ({ value: v, label: v === '500' ? { en: '500 — a quiet Friday', fr: '500 — un vendredi calme' } : v === '2000' ? { en: '2,000 — Monday 9 am', fr: '2 000 — lundi 9 h' } : { en: '5,000 — quarter close', fr: '5 000 — clôture trimestrielle' } })) },
      { id: 'pattern', type: 'select', default: 'a1', label: { en: 'Question to detail', fr: 'Question à détailler' }, options: Object.keys(PATTERNS).map(k => ({ value: k, label: PATTERNS[k] })) },
    ],
    compute: compute2,
    stage: stage2,
    code(s, r) {
      const c = r.sel;
      if (!c.ok) return `table.scan(FilterExpression=Attr("...").eq("..."))   # reads all ${compact(TABLE_ITEMS)} items, ${compact(c.calls)} pages`;
      if (s.design === 'user') return 'table.query(KeyConditionExpression=Key("userId").eq("alice"),\n            ScanIndexForward=False, Limit=50)';
      if (s.design === 'shard') return 'for shard in range(10):   # fan out, then merge by ts\n    table.query(KeyConditionExpression=Key("pk").eq(f"2026-11-04#{shard}") & Key("ts").gte(one_minute_ago))';
      return 'table.query(KeyConditionExpression=Key("date").eq("2026-11-04") & Key("ts").gte(one_minute_ago))';
    },
    banner(s, r) {
      if (r.throttled > 0) return { kind: 'warn', text: { en: '**One partition key value takes every write: {t} writes/s rejected** with `ProvisionedThroughputExceededException`. The table could do far more — one partition can’t. SDK retries add latency, not capacity: what is throttled stays throttled.', fr: '**Une seule valeur de clé prend toutes les écritures : {t} écritures/s rejetées** avec `ProvisionedThroughputExceededException`. La table pourrait bien plus — une partition, non. Les retries du SDK ajoutent de la latence, pas de la capacité : ce qui est rejeté le reste.' }, params: { t: num(Math.round(r.throttled)) } };
      if (s.design === 'date') return { kind: 'info', text: { en: 'At 500 writes/s, `PK = date` works. **This is the design that was fine on Friday.** Push the rate to 2,000.', fr: 'À 500 écritures/s, `PK = date` fonctionne. **C’est le choix qui marchait vendredi.** Montez à 2 000.' } };
      if (!r.sel.ok) return { kind: 'warn', text: { en: 'This design can’t answer that question with a Query: **{u} RCU and {t} per answer.** {gsi}', fr: 'Ce choix ne sait pas répondre par une Query : **{u} RCU et {t} par réponse.** {gsi}' }, params: { u: compact(r.sel.units), t: dur(r.sel.time), gsi: r.sel.future ? tr({ en: 'That’s what a secondary index is for — scene 8.', fr: 'C’est le rôle d’un index secondaire — scène 8.' }) : '' } };
      if (s.design === 'shard') return { kind: 'ok', text: { en: 'Write sharding spreads the day over ten key values. The price: “last minute” is now **ten Queries and a merge**. Read complexity bought write throughput.', fr: 'Le write sharding étale la journée sur dix valeurs de clé. Le prix : « la dernière minute » devient **dix Queries et une fusion**. On a payé le débit d’écriture en complexité de lecture.' } };
      return { kind: 'ok', text: { en: 'Writes spread, and the question is a single Query: **{u} RCU instead of {s}.**', fr: 'Écritures réparties, et la question tient en une Query : **{u} RCU au lieu de {s}.**' }, params: { u: num(r.sel.units, 1), s: compact(scanUnits()) } };
    },
    facts: [
      { en: '**Cost of a bad key** — the questions it can’t answer become Scans (paid per item read, scene 9), and the write load it concentrates gets throttled.', fr: '**Coût d’une mauvaise clé** — les questions auxquelles elle ne répond pas deviennent des Scans (payés à l’item lu, scène 9), et la charge d’écriture qu’elle concentre est rejetée.' },
      { en: '**Latency of a bad key** — a single request stays in single-digit milliseconds; what grows is *your* latency: throttling plus retries with backoff, and Scans that page through gigabytes.', fr: '**Latence d’une mauvaise clé** — une requête seule reste à quelques millisecondes ; ce qui grimpe, c’est *votre* latence : rejets plus retries avec backoff, et des Scans qui parcourent des gigaoctets.' },
      { en: 'Good partition keys: **high cardinality**, requests spread evenly over the values, known at read time (`userId`, `tenantId`, `orderId`).', fr: 'Bonnes clés de partition : **forte cardinalité**, requêtes réparties uniformément sur les valeurs, connues au moment de lire (`userId`, `tenantId`, `orderId`).' },
      { en: 'Write sharding: append a suffix (`#0`…`#9`, random or hashed) to a key that must stay hot. Reads fan out and merge.', fr: 'Write sharding : ajouter un suffixe (`#0`…`#9`, aléatoire ou haché) à une clé qui doit rester chaude. Les lectures se répartissent puis fusionnent.' },
      { en: 'A question with no good DynamoDB answer — “find the entry where someone typed *delete* in the comment” — is a search engine’s job (OpenSearch). Say so.', fr: 'Une question sans bonne réponse DynamoDB — « trouver l’entrée où quelqu’un a tapé *delete* dans le commentaire » — relève d’un moteur de recherche (OpenSearch). Dites-le.' },
    ],
  });
})(window);
