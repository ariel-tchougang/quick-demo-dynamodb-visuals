/* Scenes 3–6: consistency, capacity units, capacity modes, burst and adaptive capacity. */
(function (global) {
  'use strict';

  const { tr, esc, md, num, compact, usd, dur, size, pct } = global.H;
  const { DDB, VIZ } = global;
  const SCENES = global.SCENES = global.SCENES || [];

  // --- Scene 3: eventual vs strong consistency -----------------------------------------------

  const REPLICA = { a: { en: 'Leader · AZ a', fr: 'Leader · AZ a' }, b: { en: 'Replica · AZ b', fr: 'Réplica · AZ b' }, c: { en: 'Replica · AZ c', fr: 'Réplica · AZ c' } };

  function stage3(s, r, f) {
    if (r.error) {
      return `<div class="card"><div class="card-title">${tr({ en: 'Reading the key through a GSI', fr: 'Lecture de la clé via un GSI' })}</div>
        <p class="muted">${md(tr({ en: 'A GSI is an asynchronously updated copy: there is no leader to read from.', fr: 'Un GSI est une copie mise à jour de façon asynchrone : pas de leader à interroger.' }))}</p></div>`;
    }
    const last = r.reads[r.reads.length - 1].t;
    const T = Math.max(last + 40, r.lag.c + 30, r.gsiLag + 80);
    const W = 760;
    const L = 130;
    const R = 20;
    const x = t => L + (t / T) * (W - L - R);
    const lanes = ['a', 'b', 'c'];
    const y = k => 30 + lanes.indexOf(k) * 46;
    const now = f * T * 1.05;

    const laneSvg = lanes.map(k => {
      const at = (s.gsi ? r.gsiLag : 0) + r.lag[k];
      const written = now >= at;
      return `<line class="lane" x1="${L}" x2="${W - R}" y1="${y(k)}" y2="${y(k)}"/>
        <text class="lane-label" x="8" y="${y(k) + 4}">${esc(tr(REPLICA[k]))}${s.gsi ? ' (GSI)' : ''}</text>
        <rect class="lane-old" x="${L}" y="${y(k) - 7}" width="${Math.max(0, x(Math.min(at, T)) - L)}" height="14" rx="3"/>
        ${written ? `<rect class="lane-new" x="${x(at)}" y="${y(k) - 7}" width="${Math.max(0, x(Math.min(now, T)) - x(at))}" height="14" rx="3"/>` : ''}
        <line class="tick-w" x1="${x(at)}" x2="${x(at)}" y1="${y(k) - 11}" y2="${y(k) + 11}"/>`;
    }).join('');

    const reads = r.reads.filter(q => q.t <= now).map(q => {
      const cls = q.error ? 'r-err' : q.fresh ? 'r-fresh' : 'r-stale';
      const label = q.error ? '500' : q.fresh ? '✓' : '✗';
      return `<g class="rd ${cls}"><circle cx="${x(q.t)}" cy="${y(q.replica)}" r="8"/><text x="${x(q.t)}" y="${y(q.replica) + 4}" text-anchor="middle">${label}</text></g>`;
    }).join('');

    const ackX = x(r.ack + (s.gsi ? 0 : 0));
    const axis = [0, Math.round(T / 2), Math.round(T)].map(t => `<text class="ax" x="${x(t)}" y="${y('c') + 34}" text-anchor="middle">${num(t)} ms</text>`).join('');
    const svg = `<svg class="timeline" viewBox="0 0 ${W} ${y('c') + 44}" role="img" aria-label="replicas timeline">
      ${laneSvg}
      <line class="ack" x1="${ackX}" x2="${ackX}" y1="14" y2="${y('c') + 16}"/>
      <text class="ack-label" x="${ackX + 4}" y="12">${tr({ en: 'write acknowledged (2 of 3)', fr: 'écriture acquittée (2 sur 3)' })}</text>
      ${s.leaderDown ? `<rect class="outage" x="${x(s.delay)}" y="${y('a') - 14}" width="${x(s.delay + 150) - x(s.delay)}" height="28" rx="4"/>` : ''}
      ${reads}${axis}</svg>`;

    const done = r.reads.filter(q => q.t <= now);
    const stale = done.filter(q => !q.error && !q.fresh).length;
    const errs = done.filter(q => q.error).length;
    const tiles = VIZ.tiles([
      { label: tr({ en: 'Auth checks after the revoke', fr: 'Contrôles après la révocation' }), value: `${done.length} / ${r.n}` },
      { label: tr({ en: 'Revoked key accepted (stale read)', fr: 'Clé révoquée acceptée (lecture périmée)' }), value: num(stale), cls: stale ? 'bad' : 'good', icon: stale ? '⚠️' : '' },
      { label: tr({ en: 'Server errors (HTTP 500)', fr: 'Erreurs serveur (HTTP 500)' }), value: num(errs), cls: errs ? 'bad' : '' },
      { label: tr({ en: 'Read capacity used', fr: 'Capacité de lecture consommée' }), value: `${num(done.filter(q => !q.error).length * DDB.readUnits(1, s.mode))} RCU`, sub: s.mode === 'strong' ? tr({ en: '1 RCU per read ≤ 4 KB', fr: '1 RCU par lecture ≤ 4 Ko' }) : tr({ en: '0.5 RCU per read ≤ 4 KB', fr: '0,5 RCU par lecture ≤ 4 Ko' }) },
    ]);

    const legend = `<div class="viz-legend"><span class="lg"><span class="lg-sw sw-old"></span>${tr({ en: 'old item (key active)', fr: 'ancien item (clé active)' })}</span>
      <span class="lg"><span class="lg-sw sw-new"></span>${tr({ en: 'new item (key revoked)', fr: 'nouvel item (clé révoquée)' })}</span>
      <span class="lg">✓ ${tr({ en: 'fresh read', fr: 'lecture à jour' })}</span><span class="lg">✗ ${tr({ en: 'stale read', fr: 'lecture périmée' })}</span></div>`;
    return `<div class="card"><div class="card-title">${tr({ en: 'One UpdateItem, three copies, twelve reads', fr: 'Un UpdateItem, trois copies, douze lectures' })}</div>${legend}${svg}</div>${tiles}`;
  }

  SCENES.push({
    id: 'consistency',
    minutes: 3,
    duration: 3000,
    short: { en: 'Consistency', fr: 'Cohérence' },
    title: { en: 'Eventual vs strong consistency', fr: 'Cohérence éventuelle ou forte' },
    story: {
      en: 'A customer’s API key leaked. Support revokes it (`UpdateItem status = REVOKED`) and, milliseconds later, the attacker’s requests keep arriving. Each one makes the auth service read the key. DynamoDB keeps **three copies** of the item, in three Availability Zones.',
      fr: "La clé d’API d’un client a fuité. Le support la révoque (`UpdateItem status = REVOKED`) et, quelques millisecondes plus tard, les requêtes de l’attaquant continuent d’arriver. Chacune fait lire la clé par le service d’authentification. DynamoDB garde **trois copies** de l’item, dans trois zones de disponibilité.",
    },
    point: {
      en: 'An eventually consistent read may hit a copy that hasn’t caught up — usually for well under a second — and costs **half**. Ask for strong consistency only where a stale answer is a bug: here, a security bug.',
      fr: 'Une lecture à cohérence éventuelle peut tomber sur une copie pas encore à jour — en général bien moins d’une seconde — et coûte **moitié moins**. Ne demandez la cohérence forte que là où une réponse périmée est un bug : ici, une faille.',
    },
    controls: [
      { id: 'mode', type: 'select', default: 'eventual', label: { en: 'Read consistency', fr: 'Cohérence de lecture' }, options: [
        { value: 'eventual', label: { en: 'Eventual (default) — ConsistentRead=False', fr: 'Éventuelle (défaut) — ConsistentRead=False' } },
        { value: 'strong', label: { en: 'Strong — ConsistentRead=True', fr: 'Forte — ConsistentRead=True' } },
      ] },
      { id: 'delay', type: 'select', default: '5', label: { en: 'First check after the revoke', fr: 'Premier contrôle après la révocation' }, options: [
        { value: '5', label: '5 ms' }, { value: '20', label: '20 ms' }, { value: '100', label: '100 ms' }, { value: '1000', label: '1 s' },
      ] },
      { id: 'lagging', type: 'toggle', default: false, label: { en: 'Replica c is behind (network blip)', fr: 'Le réplica c est en retard (incident réseau)' } },
      { id: 'leaderDown', type: 'toggle', default: false, label: { en: 'The leader is briefly unreachable', fr: 'Le leader est brièvement injoignable' } },
      { id: 'gsi', type: 'toggle', default: false, label: { en: 'Read through a GSI (by `keyHash`)', fr: 'Lire via un GSI (par `keyHash`)' } },
    ],
    compute: s => DDB.consistencyRun({ mode: s.mode, delay: Number(s.delay), lagging: s.lagging, leaderDown: s.leaderDown, gsi: s.gsi }),
    stage: stage3,
    code: s => s.gsi
      ? `table.query(IndexName="keyHash-index",\n            KeyConditionExpression=Key("keyHash").eq(h),\n            ConsistentRead=${s.mode === 'strong' ? 'True' : 'False'})`
      : `table.get_item(Key={"apiKeyId": key_id}, ConsistentRead=${s.mode === 'strong' ? 'True' : 'False'})`,
    error: () => ({ title: 'ValidationException', message: 'Consistent reads are not supported on global secondary indexes', explain: { en: 'A GSI only offers eventual consistency. If this lookup must be strongly consistent, it has to hit the **table** (or an LSI) by its key.', fr: 'Un GSI n’offre que la cohérence éventuelle. Si cette lecture doit être fortement cohérente, elle doit viser la **table** (ou un LSI) par sa clé.' } }),
    banner(s, r) {
      if (r.error) return null;
      if (r.errors) return { kind: 'warn', text: { en: '**{e} strong reads failed with HTTP 500** while the leader was unreachable; eventual reads would have been served by the other copies. Strong consistency trades availability for freshness — retry them.', fr: '**{e} lectures fortes ont échoué en HTTP 500** pendant que le leader était injoignable ; des lectures éventuelles auraient été servies par les autres copies. La cohérence forte échange de la disponibilité contre de la fraîcheur — prévoyez les retries.' }, params: { e: r.errors } };
      if (r.stale) return { kind: 'warn', text: { en: '**The revoked key was accepted {n} time(s).** Each stale read hit a copy that hadn’t received the update yet. Cheap, fast — and wrong for this one read.', fr: '**La clé révoquée a été acceptée {n} fois.** Chaque lecture périmée est tombée sur une copie qui n’avait pas encore reçu la mise à jour. Bon marché, rapide — et faux pour cette lecture-là.' }, params: { n: r.stale } };
      if (s.mode === 'strong') return { kind: 'ok', text: { en: 'Every read went to the leader: always the latest write, **twice the RCU** ({u} instead of {h}).', fr: 'Chaque lecture est allée au leader : toujours la dernière écriture, **deux fois plus de RCU** ({u} au lieu de {h}).' }, params: { u: num(r.units, 1), h: num(r.units / 2, 1) } };
      return { kind: 'ok', text: { en: 'No stale read this time: every copy had caught up. That is the normal case — and why eventual consistency is the default for everything that isn’t security- or money-critical.', fr: 'Aucune lecture périmée cette fois : toutes les copies étaient à jour. C’est le cas normal — et la raison pour laquelle la cohérence éventuelle est le bon défaut, hors sécurité ou argent.' } };
    },
    facts: [
      { en: 'Every item is stored **three times**, in three AZs. A write is acknowledged once it is durable on two copies; the third catches up shortly after.', fr: 'Chaque item est stocké **trois fois**, dans trois AZ. Une écriture est acquittée dès qu’elle est durable sur deux copies ; la troisième suit peu après.' },
      { en: '**Eventual** (default): any copy answers; may miss a very recent write. **0.5 RCU** per 4 KB.', fr: '**Éventuelle** (défaut) : n’importe quelle copie répond ; peut manquer une écriture très récente. **0,5 RCU** par tranche de 4 Ko.' },
      { en: '**Strong** (`ConsistentRead=True`): returns every write acknowledged before the read. **1 RCU** per 4 KB, possibly higher latency, can return HTTP 500 during a network issue.', fr: '**Forte** (`ConsistentRead=True`) : renvoie toutes les écritures acquittées avant la lecture. **1 RCU** par 4 Ko, latence parfois plus élevée, peut renvoyer HTTP 500 pendant un incident réseau.' },
      { en: 'Strong reads: on the table and **LSIs** only — never on a **GSI**, never on DynamoDB Streams. Available on `GetItem`, `Query`, `Scan`, `BatchGetItem`.', fr: 'Lectures fortes : sur la table et les **LSI** seulement — jamais sur un **GSI**, ni sur DynamoDB Streams. Disponibles sur `GetItem`, `Query`, `Scan`, `BatchGetItem`.' },
      { en: 'Lags on screen are illustrative; AWS says copies are usually consistent **within a second**.', fr: 'Les retards affichés sont indicatifs ; AWS indique que les copies sont en général cohérentes **en moins d’une seconde**.' },
    ],
  });

  // --- Scene 4: capacity units ---------------------------------------------------------------

  const OPS = {
    get: { en: 'GetItem — 1 item', fr: 'GetItem — 1 item' },
    batchget: { en: 'BatchGetItem — N items', fr: 'BatchGetItem — N items' },
    query: { en: 'Query — N items returned', fr: 'Query — N items renvoyés' },
    scan: { en: 'Scan + filter — N items read, 2 % kept', fr: 'Scan + filtre — N items lus, 2 % gardés' },
    txget: { en: 'TransactGetItems — N items', fr: 'TransactGetItems — N items' },
    put: { en: 'PutItem — 1 item', fr: 'PutItem — 1 item' },
    update: { en: 'UpdateItem — 1 item', fr: 'UpdateItem — 1 item' },
    batchwrite: { en: 'BatchWriteItem — N items', fr: 'BatchWriteItem — N items' },
    txwrite: { en: 'TransactWriteItems — N items', fr: 'TransactWriteItems — N items' },
  };
  const SIZES = ['0.2', '1', '1.5', '3.9', '4.1', '7', '100', '400'];
  const MULTI = ['batchget', 'query', 'scan', 'txget', 'batchwrite', 'txwrite'];
  const isRead = op => ['get', 'batchget', 'query', 'scan', 'txget'].indexOf(op) !== -1;

  function compute4(s) {
    const kb = Number(s.kb);
    const n = Number(s.n);
    const gsis = Number(s.gsis);
    const modes = isRead(s.op) && s.op !== 'txget' ? ['eventual', 'strong'] : [null];
    const variants = modes.map(m => ({ mode: m, c: DDB.opCost({ op: s.op, kb, n, mode: m, gsis }) }));
    const main = variants.find(v => v.mode === (isRead(s.op) ? s.mode : null)) || variants[0];
    return { kb, n, gsis, variants, main, read: isRead(s.op), rate: Number(s.rate), error: main.c.error };
  }

  // One item drawn as its blocks: 4 KB for reads, 1 KB for writes; the last one is paid in full.
  function blocks(kb, unitKB, max) {
    const full = Math.max(1, Math.ceil(kb / unitKB - 1e-9));
    const shown = Math.min(full, max);
    const lastFill = (kb - (full - 1) * unitKB) / unitKB;
    return `<span class="blocks">${Array.from({ length: shown }, (_, i) => {
      const fill = i === full - 1 ? lastFill : 1;
      return `<span class="blk${fill < 0.999 ? ' partial' : ''}"><span style="width:${(fill * 100).toFixed(0)}%"></span></span>`;
    }).join('')}${full > shown ? `<span class="blk-more">+${num(full - shown)}</span>` : ''}</span>`;
  }

  function stage4(s, r, f) {
    const unitName = s.billing === 'ondemand' ? (r.read ? 'RRU' : 'WRU') : (r.read ? 'RCU' : 'WCU');
    if (r.error) {
      return `<div class="card"><div class="card-title">${esc(tr(OPS[s.op]))} · ${num(r.n)} × ${size(r.kb)}</div>
        <p class="muted">${tr({ en: 'This call is refused before any capacity is consumed.', fr: 'Cet appel est refusé avant toute consommation de capacité.' })}</p></div>`;
    }
    const unitKB = r.read ? 4 : 1;
    const c = r.main.c;
    const e = VIZ.ease(f);
    const summed = s.op === 'query' || s.op === 'scan';
    const shownItems = Math.min(c.count, 6);
    let drawing;
    if (summed) {
      drawing = `<div class="blk-row"><span class="blk-label">${tr({ en: 'All items, summed', fr: 'Tous les items, additionnés' })} — ${size(r.kb * c.count)}</span>${blocks(r.kb * c.count, unitKB, 60)}</div>`;
    } else {
      drawing = Array.from({ length: shownItems }, (_, i) => `<div class="blk-row"><span class="blk-label">${tr({ en: 'Item', fr: 'Item' })} ${i + 1} — ${size(r.kb)}</span>${blocks(r.kb, unitKB, 40)}</div>`).join('')
        + (c.count > shownItems ? `<div class="blk-row muted">… ${tr({ en: '{n} more, each rounded on its own', fr: '{n} de plus, chacun arrondi séparément' }, { n: num(c.count - shownItems) })}</div>` : '');
    }

    const cols = r.variants.map(v => {
      const sel = v.mode === (r.read ? s.mode : null) || r.variants.length === 1;
      const label = v.mode === 'eventual' ? tr({ en: 'Eventually consistent', fr: 'Cohérence éventuelle' }) : v.mode === 'strong' ? tr({ en: 'Strongly consistent', fr: 'Cohérence forte' }) : s.op.startsWith('tx') ? tr({ en: 'Transactional (×2)', fr: 'Transactionnel (×2)' }) : tr({ en: 'Standard write', fr: 'Écriture standard' });
      return `<div class="unit-col${sel ? ' sel' : ''}"><div class="unit-title">${label}</div>
        <div class="unit-big">${f > 0 ? num(v.c.total * e, v.c.total % 1 ? 1 : 0) : '·'}</div><div class="muted">${unitName} ${tr({ en: 'per call', fr: 'par appel' })}</div>
        ${v.c.gsi ? `<div class="unit-split">${tr({ en: 'table', fr: 'table' })} ${num(v.c.table)} + GSI ${num(v.c.gsi)}</div>` : ''}</div>`;
    }).join('');

    const perSec = c.total * r.rate;
    const month = 730;
    const odMonth = perSec * 3600 * month * (r.read ? DDB.PRICES.odRead : DDB.PRICES.odWrite);
    const provMonth = Math.ceil(perSec) * month * (r.read ? DDB.PRICES.rcuHour : DDB.PRICES.wcuHour);
    const tiles = f >= 1 ? VIZ.tiles([
      { label: tr({ en: 'At {n} calls per second', fr: 'À {n} appels par seconde' }, { n: num(r.rate) }), value: `${num(perSec, perSec % 1 ? 1 : 0)} ${unitName}/s` },
      { label: tr({ en: 'Provisioned, 100 % busy', fr: 'Provisionné, occupé à 100 %' }), value: `${usd(provMonth)} / ${tr({ en: 'month', fr: 'mois' })}`, sub: `${num(Math.ceil(perSec))} ${r.read ? 'RCU' : 'WCU'}`, cls: s.billing === 'provisioned' ? 'sel' : '' },
      { label: tr({ en: 'On-demand', fr: 'À la demande' }), value: `${usd(odMonth)} / ${tr({ en: 'month', fr: 'mois' })}`, sub: `${compact(perSec * 3600 * month)} ${r.read ? 'RRU' : 'WRU'}`, cls: s.billing === 'ondemand' ? 'sel' : '' },
      c.pages > 1 ? { label: tr({ en: 'Pages (1 MB each)', fr: 'Pages (1 Mo chacune)' }), value: num(c.pages), sub: tr({ en: 'same total units, more round trips', fr: 'même total, plus d’allers-retours' }) } : null,
    ]) : '';

    return `<div class="card"><div class="card-title">${esc(tr(OPS[s.op]))} · ${c.count > 1 ? `${num(c.count)} × ` : ''}${size(r.kb)}
      <small class="muted">— ${tr(r.read ? { en: 'reads are counted in 4 KB blocks', fr: 'les lectures se comptent par blocs de 4 Ko' } : { en: 'writes are counted in 1 KB blocks', fr: 'les écritures se comptent par blocs de 1 Ko' })}</small></div>
      ${drawing}
      <div class="viz-legend"><span class="lg"><span class="blk"><span style="width:100%"></span></span>${tr({ en: 'block used', fr: 'bloc utilisé' })}</span><span class="lg"><span class="blk partial"><span style="width:40%"></span></span>${tr({ en: 'partial block — paid in full', fr: 'bloc partiel — payé entier' })}</span></div>
    </div>
    <div class="unit-cols">${cols}</div>${tiles}`;
  }

  SCENES.push({
    id: 'units',
    minutes: 3,
    duration: 1600,
    short: { en: 'RCU / WCU', fr: 'RCU / WCU' },
    title: { en: 'Read and write units: what one call costs', fr: 'Unités de lecture et d’écriture : le coût d’un appel' },
    story: {
      en: 'Every call consumes capacity units, whether you **reserve** them per second (provisioned: RCU/WCU) or **pay per request** (on-demand: RRU/WRU). Same unit of work, two contracts. Pick an operation and an item size.',
      fr: 'Chaque appel consomme des unités de capacité, qu’on les **réserve** à la seconde (provisionné : RCU/WCU) ou qu’on **paie à la requête** (à la demande : RRU/WRU). Même unité de travail, deux contrats. Choisissez une opération et une taille d’item.',
    },
    point: {
      en: 'Reads round up to **4 KB**, writes to **1 KB**, always up. Eventual reads cost half, transactions double. A `Query` rounds **once** for the whole result; `GetItem` and `BatchGetItem` round **per item**.',
      fr: 'Les lectures s’arrondissent à **4 Ko**, les écritures à **1 Ko**, toujours au-dessus. Lecture éventuelle : moitié prix ; transaction : double. Une `Query` arrondit **une fois** sur tout le résultat ; `GetItem` et `BatchGetItem` arrondissent **par item**.',
    },
    controls: [
      { id: 'op', type: 'select', default: 'get', label: { en: 'Operation', fr: 'Opération' }, options: Object.keys(OPS).map(k => ({ value: k, label: OPS[k] })) },
      { id: 'kb', type: 'select', default: '4.1', label: { en: 'Item size', fr: 'Taille d’un item' }, options: () => SIZES.map(v => ({ value: v, label: size(Number(v)) })) },
      { id: 'n', type: 'select', default: '100', label: { en: 'N (items in the call)', fr: 'N (items dans l’appel)' }, visible: s => MULTI.indexOf(s.op) !== -1, options: [{ value: '10', label: '10' }, { value: '25', label: '25' }, { value: '100', label: '100' }] },
      { id: 'mode', type: 'select', default: 'eventual', label: { en: 'Read consistency', fr: 'Cohérence de lecture' }, visible: s => isRead(s.op) && s.op !== 'txget', options: [{ value: 'eventual', label: { en: 'Eventual', fr: 'Éventuelle' } }, { value: 'strong', label: { en: 'Strong', fr: 'Forte' } }] },
      { id: 'gsis', type: 'select', default: '0', label: { en: 'GSIs projecting the item', fr: 'GSI qui projettent l’item' }, visible: s => ['put', 'update', 'batchwrite'].indexOf(s.op) !== -1, options: [{ value: '0', label: '0' }, { value: '1', label: '1' }, { value: '2', label: '2' }] },
      { id: 'billing', type: 'select', default: 'provisioned', label: { en: 'Capacity mode', fr: 'Mode de capacité' }, options: [{ value: 'provisioned', label: { en: 'Provisioned (RCU / WCU)', fr: 'Provisionné (RCU / WCU)' } }, { value: 'ondemand', label: { en: 'On-demand (RRU / WRU)', fr: 'À la demande (RRU / WRU)' } }] },
      { id: 'rate', type: 'select', default: '100', label: { en: 'Calls per second', fr: 'Appels par seconde' }, options: [{ value: '10', label: '10' }, { value: '100', label: '100' }, { value: '1000', label: '1 000' }] },
    ],
    compute: compute4,
    stage: stage4,
    code(s, r) {
      const rc = 'ReturnConsumedCapacity="TOTAL"';
      const resp = r.error ? '' : `\n# → "ConsumedCapacity": {"CapacityUnits": ${r.main.c.total}}`;
      const cr = isRead(s.op) && s.op !== 'txget' ? `, ConsistentRead=${s.mode === 'strong' ? 'True' : 'False'}` : '';
      const calls = { get: 'get_item(Key=k', batchget: 'batch_get_item(RequestItems={...}', query: 'query(KeyConditionExpression=...', scan: 'scan(FilterExpression=...', txget: 'transact_get_items(TransactItems=[...]', put: 'put_item(Item=item', update: 'update_item(Key=k, UpdateExpression=...', batchwrite: 'batch_write_item(RequestItems={...}', txwrite: 'transact_write_items(TransactItems=[...]' };
      return `client.${calls[s.op]}${s.op === 'batchget' ? '' : cr}, ${rc})${resp}`;
    },
    error(s, r) {
      const E = {
        batchGetCount: ['ValidationException', 'Too many items requested for the BatchGetItem call', { en: '`BatchGetItem` takes at most **100 keys** per call.', fr: '`BatchGetItem` accepte au plus **100 clés** par appel.' }],
        batchWriteCount: ['ValidationException', 'Too many items requested for the BatchWriteItem call', { en: '`BatchWriteItem` takes at most **25 items** per call — split the batch, and handle `UnprocessedItems`.', fr: '`BatchWriteItem` accepte au plus **25 items** par appel — découpez le lot, et traitez `UnprocessedItems`.' }],
        batchWriteSize: ['ValidationException', 'Item collection too large for one BatchWriteItem', { en: 'A `BatchWriteItem` request can’t exceed **16 MB**.', fr: 'Une requête `BatchWriteItem` ne peut pas dépasser **16 Mo**.' }],
        txCount: ['ValidationException', 'Member must have length less than or equal to 100', { en: 'A transaction holds at most **100 items**.', fr: 'Une transaction contient au plus **100 items**.' }],
        txSize: ['ValidationException', 'Transaction request cannot be larger than 4 MB', { en: 'A transaction can’t exceed **4 MB** in total. Large items and transactions don’t mix.', fr: 'Une transaction ne peut pas dépasser **4 Mo** au total. Gros items et transactions ne font pas bon ménage.' }],
      };
      const x = E[r.error];
      return { title: x[0], message: x[1], explain: x[2] };
    },
    banner(s, r) {
      if (r.error) return null;
      const c = r.main.c;
      if (c.note === 'unprocessed') return { kind: 'warn', text: { en: '`BatchGetItem` returns **at most 16 MB**: here {n} items of {k} won’t fit, the rest come back in `UnprocessedKeys`. Your code must loop.', fr: '`BatchGetItem` renvoie **au plus 16 Mo** : ici {n} items de {k} ne tiennent pas, le reste revient dans `UnprocessedKeys`. Votre code doit boucler.' }, params: { n: num(r.n), k: size(r.kb) } };
      if (s.op === 'query' || s.op === 'batchget') {
        const other = DDB.opCost({ op: s.op === 'query' ? 'batchget' : 'query', kb: r.kb, n: r.n, mode: s.mode, gsis: 0 }).total;
        if (other !== c.total) return { kind: s.op === 'query' ? 'ok' : 'warn', text: { en: 'Same {n} items: **Query {q}** vs **BatchGetItem {b}** units. The Query rounds the total once; the batch rounds every item.', fr: 'Mêmes {n} items : **Query {q}** contre **BatchGetItem {b}** unités. La Query arrondit le total une fois ; le batch arrondit chaque item.' }, params: { n: num(r.n), q: num(s.op === 'query' ? c.total : other, 1), b: num(s.op === 'query' ? other : c.total, 1) } };
      }
      if (s.op === 'scan') return { kind: 'warn', text: { en: '**{n} items read, {k} returned — and you pay for {n}.** The filter runs after the read. Scene 9.', fr: '**{n} items lus, {k} renvoyés — et vous payez les {n}.** Le filtre s’applique après la lecture. Scène 9.' }, params: { n: num(r.n), k: num(c.returned) } };
      if (r.kb === 4.1 && r.read) return { kind: 'warn', text: { en: '**4.1 KB costs twice 3.9 KB.** 100 bytes over the block boundary and every read of this item doubles. Measure your real item sizes.', fr: '**4,1 Ko coûte deux fois 3,9 Ko.** 100 octets au-delà de la frontière de bloc, et chaque lecture de cet item double. Mesurez vos vraies tailles d’items.' } };
      if (c.gsi) return { kind: 'info', text: { en: 'Each GSI that projects the item is written too: **{g} extra units** per write, charged to the index.', fr: 'Chaque GSI qui projette l’item est écrit lui aussi : **{g} unités de plus** par écriture, facturées à l’index.' }, params: { g: num(c.gsi) } };
      if (r.read && r.variants.length === 2) return { kind: 'info', text: { en: 'Eventual **{e}**, strong **{s}**: the consistency flag doubles the bill. Most reads never needed it.', fr: 'Éventuelle **{e}**, forte **{s}** : le drapeau de cohérence double la facture. La plupart des lectures n’en ont jamais eu besoin.' }, params: { e: num(r.variants[0].c.total, 1), s: num(r.variants[1].c.total, 1) } };
      return null;
    },
    facts: [
      { en: '**1 RCU = 1 RRU** = one strongly consistent read of up to 4 KB, or two eventually consistent ones. A transactional read costs 2.', fr: '**1 RCU = 1 RRU** = une lecture fortement cohérente jusqu’à 4 Ko, ou deux éventuelles. Une lecture transactionnelle en coûte 2.' },
      { en: '**1 WCU = 1 WRU** = one write of up to 1 KB. A transactional write costs 2. `UpdateItem` is charged on the larger of the item before and after.', fr: '**1 WCU = 1 WRU** = une écriture jusqu’à 1 Ko. Une écriture transactionnelle en coûte 2. `UpdateItem` est facturé sur le plus gros de l’item avant et après.' },
      { en: '**RCU/WCU** is a per-second rate you reserve and pay hourly, used or not. **RRU/WRU** is what you are billed per request. Switching mode never changes how much work a call is.', fr: '**RCU/WCU** : un débit par seconde réservé, payé à l’heure, utilisé ou non. **RRU/WRU** : ce qu’on facture par requête. Changer de mode ne change jamais la quantité de travail d’un appel.' },
      { en: 'Item size limit **400 KB**. Store large blobs in S3 and keep a pointer.', fr: 'Taille maximale d’un item : **400 Ko**. Les gros objets vont dans S3, l’item garde un pointeur.' },
      { en: 'Turn on `ReturnConsumedCapacity="TOTAL"` in development and read the number. The cheapest habit in this module.', fr: 'Activez `ReturnConsumedCapacity="TOTAL"` en développement et lisez le chiffre. L’habitude la moins chère du module.' },
    ],
  });

  // --- Scene 5: on-demand vs provisioned -------------------------------------------------------

  const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const PROFILE_LABEL = {
    wave: { en: 'Business hours — a smooth daily wave', fr: 'Heures de bureau — une vague quotidienne' },
    flash: { en: 'Flash sale — 6× for 20 minutes at 14:00', fr: 'Vente flash — ×6 pendant 20 minutes à 14 h' },
    idle: { en: 'Dev table — idle, a few test runs', fr: 'Table de dev — au repos, quelques tests' },
    launch: { en: 'Launch day — brand-new table, 15,000 writes/s at 09:00', fr: 'Jour de lancement — table neuve, 15 000 écritures/s à 9 h' },
  };
  const MODE_LABEL = {
    fixed: { en: 'Provisioned, fixed', fr: 'Provisionné, fixe' },
    auto: { en: 'Provisioned + auto scaling (70 %)', fr: 'Provisionné + auto scaling (70 %)' },
    ondemand: { en: 'On-demand', fr: 'À la demande' },
  };

  function compute5(s) {
    const fixed = Number(s.fixed);
    const run = m => DDB.capacityDay({ profile: s.profile, mode: m, fixed, prewarm: m === 'ondemand' && s.prewarm });
    const all = { fixed: run('fixed'), auto: run('auto'), ondemand: run('ondemand') };
    return { all, sel: all[s.mode], fixed };
  }

  function stage5(s, r, f) {
    const d = r.sel;
    const yMax = VIZ.niceMax(Math.max(d.peak, Math.max.apply(null, d.cap)));
    const chart = VIZ.chart({
      n: 1440, yMax, progress: f, h: 240,
      yTicks: VIZ.ticks(yMax, 4),
      xTicks: [0, 360, 720, 1080, 1439], xFmt: i => hhmm(Math.min(1439, i)),
      yFmt: v => compact(Math.round(v)),
      aria: 'writes per second over 24 hours',
      series: [
        { kind: 'area', data: d.served, cls: 's-served', label: tr({ en: 'served', fr: 'servi' }) },
        { kind: 'gap', data: d.demand, base: d.served, cls: 's-throttled', label: tr({ en: 'throttled', fr: 'rejeté' }), tip: i => d.throttled[i] },
        { kind: 'line', data: d.demand, cls: 's-demand', label: tr({ en: 'requested', fr: 'demandé' }) },
        { kind: 'step', data: d.cap, cls: 's-cap', label: s.mode === 'ondemand' ? tr({ en: 'instant ceiling (2× previous peak)', fr: 'plafond instantané (2× le pic précédent)' }) : tr({ en: 'provisioned WCU', fr: 'WCU provisionnées' }) },
      ],
    });

    // The event lasts minutes in a 1,440-minute day: show it up close.
    const Z = { flash: [810, 930], launch: [510, 690], idle: [550, 700] }[s.profile];
    let zoom = '';
    if (Z) {
      const sl = a => a.slice(Z[0], Z[1]);
      const zf = Math.max(0, Math.min(1, (f * 1439 - Z[0]) / (Z[1] - Z[0])));
      const zMax = VIZ.niceMax(Math.max(Math.max.apply(null, sl(d.demand)), Math.max.apply(null, sl(d.cap))));
      zoom = VIZ.chart({
        n: Z[1] - Z[0], yMax: zMax, progress: f >= 1 ? 1 : zf, h: 170,
        title: tr({ en: 'Zoom: {a} – {b}', fr: 'Zoom : {a} – {b}' }, { a: hhmm(Z[0]), b: hhmm(Z[1]) }),
        yTicks: VIZ.ticks(zMax, 3), yFmt: v => compact(Math.round(v)),
        xTicks: [0, Math.round((Z[1] - Z[0]) / 2), Z[1] - Z[0] - 1], xFmt: i => hhmm(Z[0] + i),
        series: [
          { kind: 'area', data: sl(d.served), cls: 's-served' },
          { kind: 'gap', data: sl(d.demand), base: sl(d.served), cls: 's-throttled' },
          { kind: 'line', data: sl(d.demand), cls: 's-demand' },
          { kind: 'step', data: sl(d.cap), cls: 's-cap' },
        ],
      });
    }

    const rows = ['fixed', 'auto', 'ondemand'].map(m => {
      const x = r.all[m];
      const sel = m === s.mode;
      return `<tr class="${sel ? 'sel' : ''}"><th>${esc(tr(MODE_LABEL[m]))}${m === 'fixed' ? ` <small class="muted">${num(r.fixed)} WCU</small>` : ''}${m === 'ondemand' && s.prewarm ? ` <small class="muted">${tr({ en: '+ warm throughput', fr: '+ warm throughput' })}</small>` : ''}</th>
        <td>${f >= 1 || sel ? usd(x.cost) : '…'}</td>
        <td class="${x.throttledUnits > 0 ? 'bad' : 'good'}">${f >= 1 || sel ? (x.throttledUnits > 0 ? `⛔ ${compact(x.throttledUnits)}` : '✔ 0') : '…'}</td>
        <td>${x.utilization === null ? '—' : pct(x.utilization)}</td></tr>`;
    }).join('');

    return `<div class="card">${chart}${zoom ? `<div class="zoom">${zoom}</div>` : ''}</div>
      <div class="card"><div class="card-title">${tr({ en: 'The same day, three ways to pay', fr: 'La même journée, trois façons de payer' })}</div>
        <div class="table-wrap"><table class="cmp"><thead><tr><th></th><th>${tr({ en: 'Cost of the day', fr: 'Coût de la journée' })}</th><th>${tr({ en: 'Writes throttled', fr: 'Écritures rejetées' })}</th><th>${tr({ en: 'Avg. utilisation', fr: 'Utilisation moyenne' })}</th></tr></thead>
        <tbody>${rows}</tbody></table></div>
        <p class="note">${md(tr({ en: 'Break-even: on-demand is cheaper whenever provisioned capacity would sit below **{b}** utilisation on average.', fr: 'Point mort : la demande est moins chère dès que la capacité provisionnée serait utilisée à moins de **{b}** en moyenne.' }, { b: pct(DDB.breakEven.write) }))}</p></div>`;
  }

  SCENES.push({
    id: 'modes',
    minutes: 4,
    duration: 3600,
    short: { en: 'On-demand vs provisioned', fr: 'Demande vs provisionné' },
    title: { en: 'On-demand vs provisioned capacity', fr: 'Capacité à la demande ou provisionnée' },
    story: {
      en: 'Twenty-four hours of writes to one table, minute by minute. Choose the traffic shape and how you pay for capacity; the simulation plays the day and prices it. Burst capacity, auto scaling delays and on-demand’s “twice the previous peak” rule are modelled.',
      fr: 'Vingt-quatre heures d’écritures sur une table, minute par minute. Choisissez la forme du trafic et le mode de capacité ; la simulation joue la journée et la chiffre. La capacité de burst, les délais de l’auto scaling et la règle « deux fois le pic précédent » de la demande sont modélisés.',
    },
    point: {
      en: '**Provisioned** is a reservation: cheapest when traffic is steady and well used, throttles when you guessed low, and auto scaling reacts in minutes. **On-demand** is a receipt: zero when idle, follows growth — but only instantly up to twice your previous peak.',
      fr: '**Provisionné**, c’est une réservation : le moins cher quand le trafic est régulier et bien utilisé, des rejets si on a vu trop petit, et un auto scaling qui réagit en minutes. **À la demande**, c’est un ticket de caisse : zéro au repos, suit la croissance — mais instantanément seulement jusqu’à deux fois le pic précédent.',
    },
    controls: [
      { id: 'profile', type: 'select', default: 'flash', label: { en: 'Traffic', fr: 'Trafic' }, options: Object.keys(PROFILE_LABEL).map(k => ({ value: k, label: PROFILE_LABEL[k] })) },
      { id: 'mode', type: 'select', default: 'auto', label: { en: 'Capacity mode', fr: 'Mode de capacité' }, options: Object.keys(MODE_LABEL).map(k => ({ value: k, label: MODE_LABEL[k] })) },
      { id: 'fixed', type: 'select', default: '1500', label: { en: 'Fixed provisioned capacity', fr: 'Capacité provisionnée fixe' }, options: () => ['100', '1500', '7000'].map(v => ({ value: v, label: `${num(Number(v))} WCU` })) },
      { id: 'prewarm', type: 'toggle', default: false, label: { en: 'Pre-warm the on-demand table (warm throughput 20,000)', fr: 'Pré-chauffer la table à la demande (warm throughput 20 000)' } },
    ],
    compute: compute5,
    stage: stage5,
    code(s) {
      if (s.mode === 'ondemand') return `client.update_table(TableName="AuditLog", BillingMode="PAY_PER_REQUEST"${s.prewarm ? ',\n    WarmThroughput={"WriteUnitsPerSecond": 20000}   # one-off charge' : ''})`;
      if (s.mode === 'fixed') return `client.update_table(TableName="AuditLog", BillingMode="PROVISIONED",\n    ProvisionedThroughput={"ReadCapacityUnits": 500, "WriteCapacityUnits": ${s.fixed}})`;
      return '# Application Auto Scaling: target tracking on ConsumedWriteCapacityUnits\nautoscaling.put_scaling_policy(PolicyType="TargetTrackingScaling",\n    TargetTrackingScalingPolicyConfiguration={"TargetValue": 70.0,\n        "PredefinedMetricSpecification": {"PredefinedMetricType": "DynamoDBWriteCapacityUtilization"}})';
    },
    banner(s, r) {
      const d = r.sel;
      const cheapest = ['fixed', 'auto', 'ondemand'].reduce((a, m) => (r.all[m].cost < r.all[a].cost ? m : a), 'fixed');
      if (s.mode === 'ondemand' && d.throttledUnits > 0) return { kind: 'warn', text: { en: '**On-demand throttled {t} writes.** It instantly absorbs up to twice the previous peak; beyond that it needs ~30 minutes per doubling. For a known event, pre-warm the table.', fr: '**La demande a rejeté {t} écritures.** Elle absorbe instantanément jusqu’à deux fois le pic précédent ; au-delà, il faut ~30 minutes par doublement. Pour un événement connu, pré-chauffez la table.' }, params: { t: compact(d.throttledUnits) } };
      if (s.mode === 'auto' && d.throttledUnits > 0) return { kind: 'warn', text: { en: '**Auto scaling throttled {t} writes over {m} minutes.** It watches consumed capacity, waits for two minutes above target, then updates the table: minutes, not seconds.', fr: '**L’auto scaling a rejeté {t} écritures sur {m} minutes.** Il observe la capacité consommée, attend deux minutes au-dessus de la cible, puis modifie la table : des minutes, pas des secondes.' }, params: { t: compact(d.throttledUnits), m: d.throttledMinutes } };
      if (s.mode === 'fixed' && d.throttledUnits > 0) return { kind: 'warn', text: { en: '**{t} writes throttled.** Burst capacity covered the first minutes of overload, then `ProvisionedThroughputExceededException`.', fr: '**{t} écritures rejetées.** La capacité de burst a couvert les premières minutes de surcharge, puis `ProvisionedThroughputExceededException`.' }, params: { t: compact(d.throttledUnits) } };
      if (s.mode === 'fixed' && d.utilization < DDB.breakEven.write) return { kind: 'info', text: { en: 'No throttling — and **{u}** utilisation: you paid for capacity that sat idle. Below {b}, on-demand would be cheaper.', fr: 'Aucun rejet — et **{u}** d’utilisation : vous avez payé une capacité restée inutilisée. Sous {b}, la demande serait moins chère.' }, params: { u: pct(d.utilization), b: pct(DDB.breakEven.write) } };
      return { kind: cheapest === s.mode ? 'ok' : 'info', text: { en: 'No throttling. Cheapest for this day: **{m}** ({c}).', fr: 'Aucun rejet. Le moins cher pour cette journée : **{m}** ({c}).' }, params: { m: tr(MODE_LABEL[cheapest]), c: usd(r.all[cheapest].cost) } };
    },
    facts: [
      { en: '**On-demand** is the default and AWS’s recommendation for most workloads. A new table instantly handles 4,000 writes/s and 12,000 reads/s; afterwards, up to **2× the previous peak**.', fr: '**À la demande** est le mode par défaut et la recommandation AWS pour la plupart des charges. Une table neuve encaisse d’emblée 4 000 écritures/s et 12 000 lectures/s ; ensuite, jusqu’à **2× le pic précédent**.' },
      { en: 'Exceed 2× the previous peak within 30 minutes and on-demand may throttle. Known launch? **Warm throughput** pre-warms the table (one-off charge).', fr: 'Dépasser 2× le pic précédent en moins de 30 minutes peut provoquer des rejets. Lancement prévu ? Le **warm throughput** pré-chauffe la table (frais ponctuels).' },
      { en: '**Auto scaling** (provisioned) tracks a target utilisation via CloudWatch: it reacts in minutes, and scale-downs are rationed through the day.', fr: 'L’**auto scaling** (provisionné) suit une utilisation cible via CloudWatch : il réagit en minutes, et les réductions sont rationnées dans la journée.' },
      { en: 'Switching: provisioned → on-demand up to 4 times per 24 h; on-demand → provisioned any time. Reserved capacity discounts apply to provisioned only.', fr: 'Bascule : provisionné → demande jusqu’à 4 fois par 24 h ; demande → provisionné à tout moment. La capacité réservée (remise) ne s’applique qu’au provisionné.' },
      { en: 'Prices on screen: us-east-1 list prices — **{w} per million WRU**, **{h} per WCU-hour**. Check the pricing page before quoting.', fr: 'Prix affichés : prix publics us-east-1 — **{w} par million de WRU**, **{h} par WCU-heure**. À vérifier avant de les citer.' },
    ].map(x => ({ en: x.en.replace('{w}', '$0.625').replace('{h}', '$0.00065'), fr: x.fr.replace('{w}', '0,625 $').replace('{h}', '0,00065 $') })),
  });

  // --- Scene 6: burst and adaptive capacity --------------------------------------------------

  const PART_LABEL = {
    spike: { en: 'A 60-second spike, evenly spread (table 1,000 WCU)', fr: 'Un pic de 60 secondes, bien réparti (table 1 000 WCU)' },
    skew: { en: 'One big tenant on one partition (table 1,000 WCU)', fr: 'Un gros client sur une partition (table 1 000 WCU)' },
    hotkey: { en: 'One key at 1,500 writes/s (table 4,000 WCU)', fr: 'Une clé à 1 500 écritures/s (table 4 000 WCU)' },
  };

  function stage6(s, r, f) {
    const yMax = VIZ.niceMax(Math.max.apply(null, r.parts.map(p => Math.max.apply(null, p.demand))) * 1.05, 3);
    const charts = r.parts.map((p, i) => {
      const thr = p.throttled > 0.5;
      return `<div class="mini card${thr && f >= 1 ? ' warn-edge' : ''}">
        <div class="card-title">P${i + 1} <small class="muted">${tr({ en: 'share', fr: 'part' })} ${num(r.share)} · ${tr({ en: 'ceiling', fr: 'plafond' })} ${num(r.hard)}</small></div>
        ${VIZ.chart({
          n: r.seconds, yMax, progress: f, h: 150, w: 360,
          yTicks: VIZ.ticks(yMax, 2), yFmt: v => compact(Math.round(v)),
          xTicks: [0, 300, 599], xFmt: (t, tip) => (tip ? `t = ${t} s` : `${t}s`),
          series: [
            { kind: 'area', data: p.served, cls: 's-served', label: i === 0 ? tr({ en: 'served', fr: 'servi' }) : '' },
            { kind: 'gap', data: p.demand, base: p.served, cls: 's-throttled', label: i === 0 ? tr({ en: 'throttled', fr: 'rejeté' }) : '' },
            { kind: 'line', data: p.demand, cls: 's-demand', label: i === 0 ? tr({ en: 'requested', fr: 'demandé' }) : '' },
            { kind: 'step', data: p.allowed, cls: 's-cap', label: i === 0 ? tr({ en: 'allowed rate', fr: 'débit autorisé' }) : '' },
          ],
          refs: [{ v: r.hard, label: `${num(r.hard)} WCU`, cls: 'ref hard' }],
        })}
        <div class="bucket">${tr({ en: 'Burst bucket', fr: 'Réserve de burst' })} ${VIZ.meter(p.bucket[Math.min(r.seconds - 1, Math.round(f * (r.seconds - 1)))], r.bucketMax)}</div>
      </div>`;
    }).join('');

    const tiles = f >= 1 ? VIZ.tiles([
      { label: tr({ en: 'Writes throttled (10 min)', fr: 'Écritures rejetées (10 min)' }), value: compact(r.throttled), cls: r.throttled > 0.5 ? 'bad' : 'good', icon: r.throttled > 0.5 ? '⛔' : '✔' },
      { label: tr({ en: 'First throttle', fr: 'Premier rejet' }), value: r.firstThrottle === -1 ? '—' : `t = ${r.firstThrottle} s` },
      { label: tr({ en: 'Absorbed by burst capacity', fr: 'Absorbé par le burst' }), value: compact(r.burstUsed) },
      { label: tr({ en: 'Table capacity', fr: 'Capacité de la table' }), value: `${num(r.tableCap)} WCU`, sub: tr({ en: '4 partitions', fr: '4 partitions' }) },
    ]) : '';
    return `<div class="minis">${charts}</div>${tiles}`;
  }

  SCENES.push({
    id: 'burst',
    minutes: 3,
    duration: 3200,
    short: { en: 'Burst & adaptive', fr: 'Burst & adaptive' },
    title: { en: 'Burst capacity and adaptive capacity', fr: 'Capacité de burst et capacité adaptative' },
    story: {
      en: 'A provisioned table is spread over four partitions; each gets a share of the table’s capacity. Ten minutes, second by second. Both features are **always on** — the toggles exist to show what they save you from, and what they can’t.',
      fr: 'Une table provisionnée est répartie sur quatre partitions ; chacune reçoit une part de la capacité. Dix minutes, seconde par seconde. Les deux mécanismes sont **toujours actifs** — les interrupteurs servent à montrer ce qu’ils vous évitent, et ce qu’ils ne peuvent pas faire.',
    },
    point: {
      en: '**Burst** spends up to 5 minutes of unused capacity on a short spike. **Adaptive** lends a hot partition the table’s unused capacity. Neither lifts a partition above **1,000 WCU / 3,000 RCU** — a hot key is a design problem, fixed by sharding.',
      fr: 'Le **burst** dépense jusqu’à 5 minutes de capacité inutilisée sur un pic court. L’**adaptive** prête à une partition chaude la capacité libre de la table. Aucun des deux ne dépasse **1 000 WCU / 3 000 RCU** par partition — une clé chaude est un problème de conception, réglé par le sharding.',
    },
    controls: [
      { id: 'scenario', type: 'select', default: 'skew', label: { en: 'Situation', fr: 'Situation' }, options: Object.keys(PART_LABEL).map(k => ({ value: k, label: PART_LABEL[k] })) },
      { id: 'burst', type: 'toggle', default: true, label: { en: 'Burst capacity', fr: 'Capacité de burst' } },
      { id: 'adaptive', type: 'toggle', default: false, label: { en: 'Adaptive capacity', fr: 'Capacité adaptative' } },
      { id: 'shard', type: 'toggle', default: false, label: { en: 'Shard the hot key (`key#0`…`key#3`)', fr: 'Sharder la clé chaude (`key#0`…`key#3`)' }, visible: s => s.scenario === 'hotkey' },
    ],
    compute: s => DDB.partitionsRun({ scenario: s.scenario, burst: s.burst, adaptive: s.adaptive, shard: s.scenario === 'hotkey' && s.shard }),
    stage: stage6,
    banner(s, r) {
      const thr = r.throttled > 0.5;
      if (s.scenario === 'spike') return thr
        ? { kind: 'warn', text: { en: '**{t} writes throttled in 60 seconds.** Adaptive capacity can’t help: the whole table is over its total. Burst capacity is what absorbs this one.', fr: '**{t} écritures rejetées en 60 secondes.** L’adaptive ne peut rien : toute la table dépasse son total. C’est le burst qui absorbe ce cas.' }, params: { t: compact(r.throttled) } }
        : { kind: 'ok', text: { en: 'The spike was paid with capacity saved during the quiet minutes: **{b} writes absorbed by burst**. Best effort — don’t size a table on it.', fr: 'Le pic a été payé avec la capacité économisée pendant les minutes calmes : **{b} écritures absorbées par le burst**. Au mieux — ne dimensionnez pas une table là-dessus.' }, params: { b: compact(r.burstUsed) } };
      if (s.scenario === 'skew') return thr
        ? { kind: 'warn', text: { en: '**P1 throttles while the table uses {u} of its capacity.** {b}Turn on adaptive capacity.', fr: '**P1 rejette alors que la table n’utilise que {u} de sa capacité.** {b}Activez la capacité adaptative.' }, params: { u: '80 %', b: s.burst ? tr({ en: 'Burst hid it for {n} seconds, then ran dry. ', fr: 'Le burst l’a masqué pendant {n} secondes, puis s’est vidé. ' }, { n: r.firstThrottle - 120 }) : '' } }
        : { kind: 'ok', text: { en: 'Adaptive capacity lent P1 the capacity the other partitions weren’t using. **No throttling** — that’s what it’s for: uneven, not excessive, traffic.', fr: 'La capacité adaptative a prêté à P1 la capacité inutilisée des autres partitions. **Aucun rejet** — c’est son rôle : un trafic inégal, pas excessif.' } };
      return thr
        ? { kind: 'warn', text: { en: '**{t} writes throttled, with the table at 68 % of its capacity.** One key value lives on one partition, and a partition stops at 1,000 WCU — burst and adaptive included. Shard the key.', fr: '**{t} écritures rejetées, la table à 68 % de sa capacité.** Une valeur de clé vit sur une partition, et une partition s’arrête à 1 000 WCU — burst et adaptive compris. Shardez la clé.' }, params: { t: compact(r.throttled) } }
        : { kind: 'ok', text: { en: 'Four key values, four partitions: **every write accepted.** The cost moves to the reads, which now query four keys and merge.', fr: 'Quatre valeurs de clé, quatre partitions : **toutes les écritures acceptées.** Le coût passe aux lectures, qui interrogent quatre clés puis fusionnent.' } };
    },
    facts: [
      { en: '**Burst capacity**: DynamoDB keeps up to **300 seconds** of unused read and write capacity and spends it on short spikes. Best effort; it may also be used for background maintenance.', fr: '**Capacité de burst** : DynamoDB garde jusqu’à **300 secondes** de capacité inutilisée et la dépense sur les pics courts. Au mieux ; elle peut aussi servir à la maintenance interne.' },
      { en: '**Adaptive capacity**: enabled automatically, for every table and GSI, at no cost. Lets a hot partition use more than its share, as long as the **table** stays within its capacity.', fr: '**Capacité adaptative** : activée automatiquement, pour toutes les tables et GSI, sans coût. Permet à une partition chaude de dépasser sa part, tant que la **table** reste dans sa capacité.' },
      { en: 'It can also isolate frequently accessed items on their own partitions (*split for heat*) — but not one key value whose sort key grows with time, like an audit log’s `ts`.', fr: 'Elle peut aussi isoler les items très sollicités sur leur propre partition (*split for heat*) — mais pas une valeur de clé dont la clé de tri croît avec le temps, comme le `ts` d’un journal d’audit.' },
      { en: 'Hard ceiling per partition: **3,000 RCU and 1,000 WCU** — on-demand tables included.', fr: 'Plafond dur par partition : **3 000 RCU et 1 000 WCU** — tables à la demande comprises.' },
      { en: 'You never “use” either feature: you design so you don’t depend on them, and you watch `ThrottledRequests` in CloudWatch.', fr: 'On n’« utilise » jamais ces mécanismes : on conçoit pour ne pas en dépendre, et on surveille `ThrottledRequests` dans CloudWatch.' },
    ],
  });
})(window);
