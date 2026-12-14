/* Scene 12: DynamoDB Streams feeding a Lambda function. */
(function (global) {
  'use strict';

  const { tr, esc, md, num, compact, usd, dur, size, pct } = global.H;
  const { DDB, VIZ } = global;
  const SCENES = global.SCENES = global.SCENES || [];

  const VIEWS = {
    KEYS_ONLY: { en: 'KEYS_ONLY — the key, nothing else', fr: 'KEYS_ONLY — la clé, rien d’autre' },
    NEW_IMAGE: { en: 'NEW_IMAGE — the item after the change', fr: 'NEW_IMAGE — l’item après la modification' },
    OLD_IMAGE: { en: 'OLD_IMAGE — the item before the change', fr: 'OLD_IMAGE — l’item avant la modification' },
    NEW_AND_OLD_IMAGES: { en: 'NEW_AND_OLD_IMAGES — before and after', fr: 'NEW_AND_OLD_IMAGES — avant et après' },
  };

  const HANDLING = {
    none: { en: 'Defaults — retry until the record expires', fr: 'Par défaut — réessayer jusqu’à expiration' },
    retry: { en: 'MaximumRetryAttempts=2 + on-failure SQS', fr: 'MaximumRetryAttempts=2 + destination SQS' },
    bisect: { en: '… + ReportBatchItemFailures + bisect', fr: '… + ReportBatchItemFailures + bisect' },
  };

  // What the audit entry can say, depending on what the record carries.
  const AUDIT = {
    KEYS_ONLY: { en: '“key `k-17` changed” — what changed needs a `GetItem`, which returns *today’s* item, not the change', fr: '« la clé `k-17` a changé » — savoir quoi demande un `GetItem`, qui renvoie l’item *actuel*, pas la modification' },
    NEW_IMAGE: { en: '“`k-17` is now `REVOKED`” — but not what it was before', fr: '« `k-17` est maintenant `REVOKED` » — sans savoir ce qu’elle était avant' },
    OLD_IMAGE: { en: '“`k-17` was `ACTIVE`” — but not what it became', fr: '« `k-17` était `ACTIVE` » — sans savoir ce qu’elle est devenue' },
    NEW_AND_OLD_IMAGES: { en: '“`k-17`: `ACTIVE` → `REVOKED`, by `support-anna`” — the full diff', fr: '« `k-17` : `ACTIVE` → `REVOKED`, par `support-anna` » — le diff complet' },
  };

  const STATE_LABEL = {
    processed: { en: 'processed', fr: 'traité' },
    filtered: { en: 'filtered out (no invocation)', fr: 'filtré (pas d’invocation)' },
    retrying: { en: 'failing, retried', fr: 'en échec, réessayé' },
    blocked: { en: 'stuck behind it', fr: 'bloqué derrière' },
    skipped: { en: 'skipped with the failed batch', fr: 'sauté avec le lot en échec' },
    dlq: { en: 'sent to the on-failure destination', fr: 'envoyé à la destination d’échec' },
  };

  function stateAt(rec, now) {
    if (rec.state === 'filtered') return now > 0 ? 'filtered' : 'pending';
    if (rec.state === 'blocked') return now >= 1e9 ? 'blocked' : 'pending';
    if (rec.state === 'retrying') return now > rec.at ? 'retrying' : 'pending';
    return now > rec.at ? rec.state : 'pending';
  }

  function stage12(s, r, f) {
    const now = f >= 1 ? 1e9 : f * DDB.STREAM.slots;
    const lanes = r.shards.map((sh, k) => {
      const cells = sh.recs.map(rec => {
        const st = stateAt(rec, now);
        const mark = rec.poison ? '☠' : rec.kind === 'revoke' ? 'R' : rec.kind === 'insert' ? '+' : '';
        return `<span class="rec st-${st}${rec.kind === 'revoke' ? ' revoke' : ''}" title="${esc(tr(STATE_LABEL[st] || { en: 'waiting', fr: 'en attente' }))}">${mark}</span>`;
      }).join('');
      const atts = sh.attempts.filter(a => f >= 1 || a.slot < now).map(a => `<span class="att ${a.ok ? 'ok' : 'ko'}">${a.ok ? '✔' : '✖'}</span>`).join('');
      return `<div class="shard">
        <div class="shard-head"><strong>${tr({ en: 'Shard', fr: 'Shard' })} ${k + 1}</strong>
          ${sh.stuck && f >= 1 ? `<span class="tag bad">${tr({ en: 'iterator age climbing', fr: 'iterator age en hausse' })}</span>` : ''}</div>
        <div class="recs">${cells}</div>
        <div class="atts"><span class="muted">λ</span>${atts || '<span class="muted">—</span>'}${sh.stuck && f >= 1 ? '<span class="muted"> … 24 h</span>' : ''}</div></div>`;
    }).join('');

    const legend = ['processed', 'filtered', 'retrying', 'blocked', 'skipped', 'dlq'].map(k =>
      `<span class="lg"><span class="rec st-${k} sw"></span>${tr(STATE_LABEL[k])}</span>`).join('')
      + `<span class="lg"><b>R</b> ${tr({ en: 'revocation', fr: 'révocation' })}</span><span class="lg">☠ ${tr({ en: 'the record that crashes the function', fr: 'l’enregistrement qui fait planter la fonction' })}</span>`;

    const flow = `<div class="flow">
      <span class="node">🗄️ ApiKeys</span><span class="flow-line">${tr({ en: 'every change, in order, 24 h', fr: 'chaque modification, dans l’ordre, 24 h' })}</span>
      <span class="node">〰️ Stream <small class="muted">${esc(s.view)}</small></span><span class="flow-line">${tr({ en: 'event source mapping', fr: 'event source mapping' })}${s.filter ? ' + filter' : ''}</span>
      <span class="node">λ audit-writer</span><span class="flow-line">→</span><span class="node">📜 AuditLog · 🔔 ${tr({ en: 'revocation push', fr: 'push de révocation' })}</span></div>`;

    const tiles = f >= 1 ? VIZ.tiles([
      { label: tr({ en: 'Revocations propagated', fr: 'Révocations propagées' }), value: `${r.revokesDone} / ${r.revokes}`, cls: r.revokesDone < r.revokes ? 'bad' : 'good', icon: r.revokesDone < r.revokes ? '⚠️' : '✔' },
      { label: tr({ en: 'Lambda invocations', fr: 'Invocations Lambda' }), value: num(r.invocations), sub: r.failures ? tr({ en: '{n} failed', fr: '{n} en échec' }, { n: num(r.failures) }) : '' },
      { label: tr({ en: 'Records not processed', fr: 'Enregistrements non traités' }), value: num(r.blocked + r.skipped), cls: r.blocked + r.skipped ? 'bad' : 'good', sub: r.blocked ? tr({ en: 'stuck in the shard', fr: 'bloqués dans le shard' }) : r.skipped ? tr({ en: 'skipped with the failed batch', fr: 'sautés avec le lot en échec' }) : '' },
      { label: tr({ en: 'Each record carries', fr: 'Chaque enregistrement contient' }), value: size(r.recordKB), sub: r.readBackUnits ? tr({ en: '+ {u} RCU to read items back', fr: '+ {u} RCU pour relire les items' }, { u: num(r.readBackUnits) }) : '' },
    ]) : '';

    return `<div class="card">${flow}</div>
      <div class="card"><div class="viz-legend">${legend}</div>${lanes}</div>
      ${tiles}
      <div class="card audit"><span class="muted">${tr({ en: 'The audit entry can say:', fr: 'L’entrée d’audit peut dire :' })}</span> ${md(tr(AUDIT[s.view]))}</div>`;
  }

  SCENES.push({
    id: 'streams',
    minutes: 4,
    duration: 3200,
    short: { en: 'Streams', fr: 'Streams' },
    title: { en: 'DynamoDB Streams → Lambda', fr: 'DynamoDB Streams → Lambda' },
    story: {
      en: 'The `ApiKeys` table from scenes 3 and 11 has a stream. Every change — a new key, a `lastUsedAt` update, a revocation — becomes a record, in order. A Lambda function reads it to write the audit log and push revocations to the edge. Today one legacy key has no `ownerEmail`, and the function crashes on it.',
      fr: 'La table `ApiKeys` des scènes 3 et 11 a un stream. Chaque modification — une nouvelle clé, une mise à jour de `lastUsedAt`, une révocation — devient un enregistrement, dans l’ordre. Une fonction Lambda le lit pour écrire le journal d’audit et pousser les révocations vers l’edge. Aujourd’hui, une vieille clé n’a pas d’`ownerEmail`, et la fonction plante dessus.',
    },
    point: {
      en: 'A stream is the table’s change log: ordered per item, kept 24 hours, free of table capacity. Choose the **view type** for what the consumer must know, and decide **up front** what a failing record does — by default it blocks its shard until it expires.',
      fr: 'Un stream est le journal des modifications de la table : ordonné par item, conservé 24 heures, sans consommer la capacité de la table. Choisissez le **type de vue** selon ce que le consommateur doit savoir, et décidez **à l’avance** ce que fait un enregistrement en échec — par défaut, il bloque son shard jusqu’à expiration.',
    },
    controls: [
      { id: 'view', type: 'select', default: 'NEW_AND_OLD_IMAGES', label: { en: 'StreamViewType', fr: 'StreamViewType' }, options: Object.keys(VIEWS).map(k => ({ value: k, label: VIEWS[k] })) },
      { id: 'poison', type: 'toggle', default: true, label: { en: 'One record crashes the function (`KeyError: ownerEmail`)', fr: 'Un enregistrement fait planter la fonction (`KeyError: ownerEmail`)' } },
      { id: 'handling', type: 'select', default: 'none', label: { en: 'On error', fr: 'En cas d’erreur' }, options: Object.keys(HANDLING).map(k => ({ value: k, label: HANDLING[k] })) },
      { id: 'batch', type: 'select', default: '10', label: { en: 'BatchSize', fr: 'BatchSize' }, options: ['4', '10', '100'].map(v => ({ value: v, label: v })) },
      { id: 'filter', type: 'toggle', default: false, label: { en: 'Filter: only `NewImage.status = REVOKED`', fr: 'Filtre : seulement `NewImage.status = REVOKED`' } },
    ],
    compute: s => DDB.streamsRun({ view: s.view, poison: s.poison, handling: s.handling, batch: s.batch, filter: s.filter }),
    stage: stage12,
    code(s) {
      const lines = [
        'lambda_.create_event_source_mapping(',
        '    EventSourceArn=stream_arn, FunctionName="audit-writer",',
        `    StartingPosition="LATEST", BatchSize=${s.batch},`,
      ];
      if (s.handling === 'none') lines.push('    # MaximumRetryAttempts=-1, MaximumRecordAgeInSeconds=-1: the defaults: retry until the record expires');
      else {
        lines.push('    MaximumRetryAttempts=2,');
        if (s.handling === 'bisect') lines.push('    BisectBatchOnFunctionError=True, FunctionResponseTypes=["ReportBatchItemFailures"],');
        lines.push('    DestinationConfig={"OnFailure": {"Destination": dlq_arn}},   # batch metadata, not the records');
      }
      if (s.filter) lines.push(`    FilterCriteria={"Filters": [{"Pattern": '{"dynamodb": {"NewImage": {"status": {"S": ["REVOKED"]}}}}'}]},`);
      lines.push(')');
      const rec = {
        KEYS_ONLY: '"Keys": {"apiKeyId": {"S": "k-17"}}',
        NEW_IMAGE: '"Keys": {...}, "NewImage": {"status": {"S": "REVOKED"}, ...}',
        OLD_IMAGE: '"Keys": {...}, "OldImage": {"status": {"S": "ACTIVE"}, ...}',
        NEW_AND_OLD_IMAGES: '"Keys": {...}, "OldImage": {"status": {"S": "ACTIVE"}}, "NewImage": {"status": {"S": "REVOKED"}}',
      }[s.view];
      lines.push(`# record: {"eventName": "MODIFY", "dynamodb": {${rec}, "StreamViewType": "${s.view}"}}`);
      return lines.join('\n');
    },
    banner(s, r) {
      if (s.filter && (s.view === 'KEYS_ONLY' || s.view === 'OLD_IMAGE')) return { kind: 'warn', text: { en: '**Zero invocations, zero revocations propagated — and no error anywhere.** The filter matches on `NewImage`, which a `{v}` stream doesn’t carry. Every record was silently filtered out.', fr: '**Zéro invocation, zéro révocation propagée — et aucune erreur nulle part.** Le filtre porte sur `NewImage`, qu’un stream `{v}` ne contient pas. Tous les enregistrements ont été filtrés sans bruit.' }, params: { v: s.view } };
      if (r.stuck) return { kind: 'warn', text: { en: '**Shard 1 is stuck on one record: {b} changes, including {m} revocation(s), are waiting behind it.** With the defaults, Lambda retries the same batch until the record is 24 hours old — then it expires, and everything behind it is processed a day late. Shard 2 is unaffected: order is per shard.', fr: '**Le shard 1 est bloqué sur un enregistrement : {b} modifications, dont {m} révocation(s), attendent derrière.** Par défaut, Lambda réessaie le même lot jusqu’à ce que l’enregistrement ait 24 heures — il expire alors, et tout ce qui suit est traité avec un jour de retard. Le shard 2 n’est pas touché : l’ordre est par shard.' }, params: { b: r.blocked, m: r.revokes - r.revokesDone } };
      if (r.skipped) return { kind: 'warn', text: { en: 'The shard moves again — but **{k} good records were skipped with the failed batch**, and the on-failure destination only gets the batch’s metadata (shard, sequence numbers). Replay them within 24 h, or let the function report the one bad item.', fr: 'Le shard repart — mais **{k} bons enregistrements ont été sautés avec le lot en échec**, et la destination d’échec ne reçoit que les métadonnées du lot (shard, numéros de séquence). Rejouez-les sous 24 h, ou laissez la fonction signaler le seul item fautif.' }, params: { k: r.skipped } };
      if (r.dlq) return { kind: 'ok', text: { en: '**Only the bad record left the stream**, to the on-failure destination; the other {p} were processed, in order. `ReportBatchItemFailures` checkpoints everything before it.', fr: '**Seul l’enregistrement fautif a quitté le flux**, vers la destination d’échec ; les {p} autres ont été traités, dans l’ordre. `ReportBatchItemFailures` valide tout ce qui le précède.' }, params: { p: r.processed } };
      if (s.filter) return { kind: 'ok', text: { en: '**{i} invocations instead of one per batch of every change.** The {f} other records were dropped by the filter before Lambda — no invocation, no cost.', fr: '**{i} invocations au lieu d’un lot pour chaque modification.** Les {f} autres enregistrements ont été écartés par le filtre avant Lambda — pas d’invocation, pas de coût.' }, params: { i: r.invocations, f: r.filtered } };
      if (s.view === 'KEYS_ONLY') return { kind: 'info', text: { en: 'Smallest records — but to know what changed, the function reads each item back: **{u} RCU**, and it sees the item as it is *now*, not as the change left it.', fr: 'Les plus petits enregistrements — mais pour savoir ce qui a changé, la fonction relit chaque item : **{u} RCU**, et elle voit l’item tel qu’il est *maintenant*, pas tel que la modification l’a laissé.' }, params: { u: num(r.readBackUnits) } };
      return { kind: 'ok', text: { en: 'Every change processed, in order, without touching the table’s capacity: **{p} records, {i} invocations.**', fr: 'Chaque modification traitée, dans l’ordre, sans toucher à la capacité de la table : **{p} enregistrements, {i} invocations.**' }, params: { p: r.processed, i: r.invocations } };
    },
    facts: [
      { en: 'A stream record per item-level change (`INSERT`, `MODIFY`, `REMOVE`), each **exactly once**, **in order for a given item**, kept **24 hours**. Enable it per table; reading it doesn’t consume table RCU.', fr: 'Un enregistrement par modification d’item (`INSERT`, `MODIFY`, `REMOVE`), chacun **exactement une fois**, **dans l’ordre pour un même item**, conservé **24 heures**. S’active par table ; le lire ne consomme pas de RCU de la table.' },
      { en: '**View type** — `KEYS_ONLY`, `NEW_IMAGE`, `OLD_IMAGE`, `NEW_AND_OLD_IMAGES` — decides what the consumer can know without reading the table again.', fr: 'Le **type de vue** — `KEYS_ONLY`, `NEW_IMAGE`, `OLD_IMAGE`, `NEW_AND_OLD_IMAGES` — décide de ce que le consommateur sait sans relire la table.' },
      { en: '**Lambda** polls the shards for you (those reads are free). A failing batch **blocks its shard** by default; bound it with `MaximumRetryAttempts`, `MaximumRecordAgeInSeconds`, `BisectBatchOnFunctionError`, `ReportBatchItemFailures` and an on-failure destination (metadata only).', fr: '**Lambda** interroge les shards pour vous (ces lectures sont gratuites). Un lot en échec **bloque son shard** par défaut ; bornez-le avec `MaximumRetryAttempts`, `MaximumRecordAgeInSeconds`, `BisectBatchOnFunctionError`, `ReportBatchItemFailures` et une destination d’échec (métadonnées seulement).' },
      { en: 'Delivery to Lambda is **at least once**: make the function idempotent. `ParallelizationFactor` (up to 10) processes a shard faster while keeping order per partition key. Watch `IteratorAge`.', fr: 'La livraison à Lambda est **au moins une fois** : rendez la fonction idempotente. `ParallelizationFactor` (jusqu’à 10) accélère un shard en gardant l’ordre par clé de partition. Surveillez `IteratorAge`.' },
      { en: 'Uses: audit trails, cache or search-index sync, notifications, aggregates. TTL deletions show up as `REMOVE` by `dynamodb.amazonaws.com`. Need more than 24 h or many consumers? **Kinesis Data Streams for DynamoDB**.', fr: 'Usages : pistes d’audit, synchronisation d’un cache ou d’un index de recherche, notifications, agrégats. Les suppressions TTL apparaissent en `REMOVE` par `dynamodb.amazonaws.com`. Besoin de plus de 24 h ou de nombreux consommateurs ? **Kinesis Data Streams for DynamoDB**.' },
    ],
  });
})(window);
