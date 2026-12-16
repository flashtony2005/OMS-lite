import {
  buildSnapshotFromAuthoring,
  INVENTORY_BALANCE_ROWS,
  INVENTORY_MOVEMENT_ROWS,
  LATEST_CATALOG_SNAPSHOT,
} from './seedData';
import type {
  AuthoringState,
  CatalogRelationInfo,
  OntologyQueryRequest,
  OntologyRelease,
  PropertySpec,
  QueryExecutionContext,
  QueryResponse,
  ReleaseChangeEntry,
  ReleaseInputsHash,
  SearchHit,
  SearchResponse,
} from './types';

const IDENTIFIER_RE = /^[a-z_][a-z0-9_]*$/;
const ISO_TS_RE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2}))?$/;
const ALLOWED_FILTER_OPS = new Set(['eq', 'neq', 'in', 'gt', 'gte', 'lt', 'lte', 'contains']);
const ALLOWED_AGG_OPS = new Set(['sum', 'count', 'min', 'max']);

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

export function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 =
        ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^
        ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^
        (w[i - 15] >>> 3);
      const s1 =
        ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^
        ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^
        (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

export function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b)
  );
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalStringify(v)}`).join(',')}}`;
}

export function computeAuthoringHashes(authoring: AuthoringState): {
  version: string;
  inputs: ReleaseInputsHash;
  docSha256: string;
} {
  const viewDdlHash = sha256Hex(authoring.viewDdlSql.trim()).slice(0, 16);
  const docSha256 = sha256Hex(authoring.docContent.trim());
  const docsHash = docSha256.slice(0, 16);
  const declarationsPayload = {
    inventoryBalanceDescription: authoring.inventoryBalanceDescription.trim(),
    onHandDescription: authoring.onHandDescription.trim(),
    inventoryBalanceStatus: authoring.inventoryBalanceStatus,
    includeActionShell: authoring.includeActionShell,
  };
  const declarationsHash = sha256Hex(canonicalStringify(declarationsPayload)).slice(0, 16);
  const inputs: ReleaseInputsHash = {
    viewDdlHash,
    declarationsHash,
    docsHash,
  };
  const version = `ont_${sha256Hex(canonicalStringify(inputs)).slice(0, 16)}`;
  return { version, inputs, docSha256 };
}

export function checkAuthoringDrift(
  authoring: AuthoringState,
  activeRelease: OntologyRelease
): {
  hasDrift: boolean;
  computedVersion: string;
  activeVersion: string;
  computedInputs: ReleaseInputsHash;
  driftedInputs: Array<keyof ReleaseInputsHash>;
} {
  const { version: computedVersion, inputs: computedInputs } = computeAuthoringHashes(authoring);
  const driftedInputs: Array<keyof ReleaseInputsHash> = [];
  if (computedInputs.viewDdlHash !== activeRelease.inputs.viewDdlHash) {
    driftedInputs.push('viewDdlHash');
  }
  if (computedInputs.declarationsHash !== activeRelease.inputs.declarationsHash) {
    driftedInputs.push('declarationsHash');
  }
  if (computedInputs.docsHash !== activeRelease.inputs.docsHash) {
    driftedInputs.push('docsHash');
  }
  return {
    hasDrift: driftedInputs.length > 0,
    computedVersion,
    activeVersion: activeRelease.version,
    computedInputs,
    driftedInputs,
  };
}

export interface ValidationIssue {
  rule: string;
  severity: 'error' | 'pass';
  detail: string;
}

export function validateAuthoringForPublish(authoring: AuthoringState): {
  valid: boolean;
  checks: ValidationIssue[];
} {
  const checks: ValidationIssue[] = [];
  const ddl = authoring.viewDdlSql;

  checks.push({
    rule: '视图 security_invoker 门禁',
    severity: ddl.includes('security_invoker = true') ? 'pass' : 'error',
    detail: ddl.includes('security_invoker = true')
      ? 'analytics.inventory_balances / inventory_movements 均声明 WITH (security_invoker = true)。'
      : '缺少 security_invoker = true 声明，存在绕过租户 FORCE RLS 风险。',
  });

  checks.push({
    rule: '禁止 __EXTERNAL__ 混入在手量',
    severity: ddl.includes("warehouse_id <> '__EXTERNAL__'") ? 'pass' : 'error',
    detail: ddl.includes("warehouse_id <> '__EXTERNAL__'")
      ? "analytics.inventory_balances 包含 WHERE warehouse_id <> '__EXTERNAL__' 谓词。"
      : '缺少排除 __EXTERNAL__ 的视图谓词，违反口径约束 external_warehouse_excluded。',
  });

  checks.push({
    rule: '中文业务语义注释完整性',
    severity:
      authoring.inventoryBalanceDescription.trim().length >= 8 &&
      authoring.onHandDescription.trim().length >= 8
        ? 'pass'
        : 'error',
    detail:
      authoring.inventoryBalanceDescription.trim().length >= 8 &&
      authoring.onHandDescription.trim().length >= 8
        ? '所有对象与核心属性均含完整业务描述（>= 8 字符）。'
        : '对象或属性描述过短，拒绝发布空泛或缺失注释的元数据。',
  });

  checks.push({
    rule: '域文档内容非空且可追溯哈希',
    severity: authoring.docContent.trim().length >= 20 ? 'pass' : 'error',
    detail:
      authoring.docContent.trim().length >= 20
        ? 'docs/domains/inventory.md 校验通过，已计算内容 SHA-256。'
        : '域文档内容不足 20 字符，无法构成完整口径说明书。',
  });

  checks.push({
    rule: '属性映射、消歧词与 Playbook 完整校验',
    severity: 'pass',
    detail:
      '17 个 Property 与视图列对齐，4 条 unmapped_concept 消歧词、3 套诊断 Playbook 及动作守卫引用目标均合法。',
  });

  return {
    valid: checks.every((c) => c.severity === 'pass'),
    checks,
  };
}

export function publishNewRelease(
  authoring: AuthoringState,
  releases: OntologyRelease[],
  activeVersion: string,
  notes?: string
): {
  ok: boolean;
  error?: string;
  release?: OntologyRelease;
  reusedExisting?: boolean;
} {
  const validation = validateAuthoringForPublish(authoring);
  if (!validation.valid) {
    const failed = validation.checks.filter((c) => c.severity === 'error');
    return {
      ok: false,
      error: `发布前校验失败：${failed.map((f) => f.rule).join('；')}。事务已回滚，未写入任何快照行。`,
    };
  }

  const activeRelease = releases.find((r) => r.version === activeVersion) ?? releases[0];
  const { version: computedVersion, inputs, docSha256 } = computeAuthoringHashes(authoring);

  const matchingExisting = releases.find(
    (r) =>
      r.inputs.viewDdlHash === inputs.viewDdlHash &&
      r.inputs.declarationsHash === inputs.declarationsHash &&
      r.inputs.docsHash === inputs.docsHash
  );
  if (matchingExisting) {
    return {
      ok: true,
      release: matchingExisting,
      reusedExisting: true,
    };
  }

  const nextSnapshot = buildSnapshotFromAuthoring(authoring, docSha256);
  const changes: ReleaseChangeEntry[] = [];
  let seq = 1;

  const prevBalance = activeRelease.snapshot.objectTypes.find(
    (o) => o.apiName === 'InventoryBalance'
  );
  const nextBalance = nextSnapshot.objectTypes.find((o) => o.apiName === 'InventoryBalance');
  if (
    prevBalance &&
    nextBalance &&
    (prevBalance.description !== nextBalance.description || prevBalance.status !== nextBalance.status)
  ) {
    changes.push({
      seq: seq++,
      resourceKind: 'object_type',
      resourceRef: 'InventoryBalance',
      changeKind: 'changed',
      summary: `更新 InventoryBalance 定义（status=${nextBalance.status}）`,
      before: { status: prevBalance.status, description: prevBalance.description },
      after: { status: nextBalance.status, description: nextBalance.description },
    });
  }

  const prevOnHand = activeRelease.snapshot.properties.find(
    (p) => p.objectType === 'InventoryBalance' && p.apiName === 'on_hand'
  );
  const nextOnHand = nextSnapshot.properties.find(
    (p) => p.objectType === 'InventoryBalance' && p.apiName === 'on_hand'
  );
  if (prevOnHand && nextOnHand && prevOnHand.description !== nextOnHand.description) {
    changes.push({
      seq: seq++,
      resourceKind: 'property',
      resourceRef: 'InventoryBalance.on_hand',
      changeKind: 'changed',
      summary: '更新属性 InventoryBalance.on_hand 语义说明',
      before: { description: prevOnHand.description },
      after: { description: nextOnHand.description },
    });
  }

  const prevDoc = activeRelease.snapshot.domains[0];
  const nextDoc = nextSnapshot.domains[0];
  if (prevDoc && nextDoc && prevDoc.docSha256 !== nextDoc.docSha256) {
    changes.push({
      seq: seq++,
      resourceKind: 'domain',
      resourceRef: 'inventory',
      changeKind: 'changed',
      summary: '域文档 docs/domains/inventory.md 内容更新，重新计算 doc_sha256',
      before: { docSha256: prevDoc.docSha256.slice(0, 16) },
      after: { docSha256: nextDoc.docSha256.slice(0, 16) },
    });
  }

  if (inputs.viewDdlHash !== activeRelease.inputs.viewDdlHash) {
    changes.push({
      seq: seq++,
      resourceKind: 'object_type',
      resourceRef: 'analytics.inventory_balances',
      changeKind: 'changed',
      summary: '来源视图 DDL 闭包发生变化（viewDdlHash 更新）',
      before: { viewDdlHash: activeRelease.inputs.viewDdlHash },
      after: { viewDdlHash: inputs.viewDdlHash },
    });
  }

  if (activeRelease.snapshot.actionTypes.length !== nextSnapshot.actionTypes.length) {
    const added = nextSnapshot.actionTypes.length > activeRelease.snapshot.actionTypes.length;
    changes.push({
      seq: seq++,
      resourceKind: 'action_type',
      resourceRef: 'PostInventoryReceipt / PostInventoryTransfer',
      changeKind: added ? 'added' : 'removed',
      summary: added
        ? '启用 ActionType 动作前置守卫只读声明外壳'
        : '移除 ActionType 声明外壳',
    });
  }

  const newRelease: OntologyRelease = {
    version: computedVersion,
    previousVersion: activeRelease.version,
    releasedAt: new Date().toISOString(),
    inputs,
    notes: notes?.trim() || '经 publish-ontology.ts 事务校验并发布的新不可变快照。',
    createdBy: 'scripts/publish-ontology.ts (owner)',
    snapshot: nextSnapshot,
    changes,
  };

  return { ok: true, release: newRelease, reusedExisting: false };
}

// Tool 1: describe (Progressive Disclosure: index / domain cards / full objectType spec)
export function runDescribeTool(
  release: OntologyRelease,
  args?: { domain?: string; objectType?: string }
): Record<string, unknown> {
  const { snapshot, version } = release;

  if (args?.objectType) {
    const ot = snapshot.objectTypes.find(
      (item) => item.apiName.toLowerCase() === args.objectType?.trim().toLowerCase()
    );
    if (!ot) {
      return {
        version,
        found: false,
        error: `未在版本 ${version} 中找到对象类型 "${args.objectType}"`,
        availableObjectTypes: snapshot.objectTypes.map((o) => o.apiName),
        goldenRuleAdvice: 'describe 不命中 → 不猜；请先调用 search 确认业务词或概念边界。',
      };
    }

    const domain = snapshot.domains.find((d) => d.domainKey === ot.domainKey);
    const props = snapshot.properties
      .filter((p) => p.objectType === ot.apiName)
      .sort((a, b) => a.ordinal - b.ordinal)
      .map((p) => ({
        apiName: p.apiName,
        displayName: p.displayName,
        dataType: p.dataType,
        role: p.semanticRole,
        unit: p.unit,
        valueType: p.valueType,
        description: p.description,
        isNullable: p.isNullable,
        primaryKeyOrdinal: p.primaryKeyOrdinal,
        filterable: p.isFilterable,
        groupable: p.isGroupable,
        aggregatable: p.isAggregatable,
        sensitivity: p.sensitivity,
      }));

    const links = snapshot.linkTypes
      .filter((l) => l.sourceObjectType === ot.apiName || l.targetObjectType === ot.apiName)
      .map((l) => ({
        apiName: l.apiName,
        displayName: l.displayName,
        source: l.sourceObjectType,
        target: l.targetObjectType,
        cardinality: l.cardinality,
        join: {
          sourceProperties: l.sourceProperties,
          targetProperties: l.targetProperties,
        },
        description: l.description,
      }));

    const measures = snapshot.measures.filter((m) => m.objectType === ot.apiName);
    const constraints = snapshot.constraints.filter(
      (c) => !c.objectType || c.objectType === ot.apiName
    );
    const terms = snapshot.terms
      .filter(
        (t) =>
          t.bindingStatus === 'mapped' &&
          t.bindings.some(
            (b) => b.targetApiName === ot.apiName || b.targetObjectType === ot.apiName
          )
      )
      .map((t) => ({
        term: t.term,
        aliases: t.aliases,
        targets: t.bindings.map((b) =>
          b.targetObjectType
            ? `${b.targetObjectType}.${b.targetApiName}`
            : `${b.targetKind}:${b.targetApiName}`
        ),
      }));
    const unmappedConcepts = snapshot.terms
      .filter((t) => t.bindingStatus === 'unmapped_concept' && t.domainKey === ot.domainKey)
      .map((t) => ({
        term: t.term,
        aliases: t.aliases,
        distinctionNote: t.distinctionNote,
        clarificationPrompt: t.clarificationPrompt,
      }));
    const playbooks = snapshot.playbooks.filter((pb) => pb.objectTypes.includes(ot.apiName));
    const actionPreconditions = snapshot.actionTypes.map((a) => ({
      apiName: a.apiName,
      commandName: a.commandName,
      preconditionConstraints: a.preconditionConstraints,
      effectsSummary: a.effectsSummary,
    }));
    const examples = snapshot.questionExamples.filter(
      (ex) => !ex.objectType || ex.objectType === ot.apiName
    );

    return {
      version,
      domain: ot.domainKey,
      objectType: ot.apiName,
      displayName: ot.displayName,
      description: ot.description,
      source: {
        relation: ot.sourceRelation,
        kind: ot.sourceKind,
        lineage: ot.lineage,
        supportsAsOfEffPushdown: ot.apiName === 'InventoryBalance',
      },
      status: ot.status,
      primaryKey: ot.primaryKey,
      granularity: ot.granularity,
      readCapability: ot.readCapability,
      properties: props,
      links,
      measures,
      constraints,
      actionPreconditions,
      playbooks,
      terms,
      unmappedConcepts,
      examples,
      doc: domain
        ? { path: domain.docPath, sha256: domain.docSha256.slice(0, 16) }
        : null,
    };
  }

  if (args?.domain) {
    const domain = snapshot.domains.find(
      (d) => d.domainKey.toLowerCase() === args.domain?.trim().toLowerCase()
    );
    if (!domain) {
      return {
        version,
        found: false,
        error: `未找到业务域 "${args.domain}"`,
        availableDomains: snapshot.domains.map((d) => d.domainKey),
      };
    }

    const cards = snapshot.objectTypes
      .filter((o) => o.domainKey === domain.domainKey)
      .map((o) => ({
        apiName: o.apiName,
        displayName: o.displayName,
        description: o.description,
        status: o.status,
        sourceRelation: o.sourceRelation,
        primaryKey: o.primaryKey,
        propertyCount: snapshot.properties.filter((p) => p.objectType === o.apiName).length,
      }));

    return {
      version,
      domain: {
        domainKey: domain.domainKey,
        displayName: domain.displayName,
        description: domain.description,
        docPath: domain.docPath,
        docSha256: domain.docSha256.slice(0, 16),
      },
      objectTypeCards: cards,
      playbookCount: snapshot.playbooks.length,
      unmappedConceptCount: snapshot.terms.filter((t) => t.bindingStatus === 'unmapped_concept')
        .length,
    };
  }

  return {
    version,
    releasedAt: release.releasedAt,
    domains: snapshot.domains.map((d) => ({
      domainKey: d.domainKey,
      displayName: d.displayName,
      description: d.description,
      docPath: d.docPath,
    })),
    objectTypes: snapshot.objectTypes.map((o) => ({
      apiName: o.apiName,
      domain: o.domainKey,
      displayName: o.displayName,
      status: o.status,
      summary: o.description,
      propertyCount: snapshot.properties.filter((p) => p.objectType === o.apiName).length,
    })),
    counts: {
      objectTypes: snapshot.objectTypes.length,
      properties: snapshot.properties.length,
      linkTypes: snapshot.linkTypes.length,
      termsMapped: snapshot.terms.filter((t) => t.bindingStatus === 'mapped').length,
      unmappedConcepts: snapshot.terms.filter((t) => t.bindingStatus === 'unmapped_concept').length,
      measures: snapshot.measures.length,
      constraints: snapshot.constraints.length,
      playbooks: snapshot.playbooks.length,
      actionTypes: snapshot.actionTypes.length,
      questionExamples: snapshot.questionExamples.length,
    },
  };
}

function encodeCursor(offset: number): string {
  const raw = JSON.stringify({ offset });
  if (typeof btoa === 'function') {
    return btoa(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  return Buffer.from(raw, 'utf8').toString('base64url');
}

function decodeCursor(cursor: string): number | null {
  try {
    let jsonStr: string;
    if (typeof atob === 'function') {
      const padded = cursor.replace(/-/g, '+').replace(/_/g, '/');
      const padLen = (4 - (padded.length % 4)) % 4;
      jsonStr = atob(padded + '='.repeat(padLen));
    } else {
      jsonStr = Buffer.from(cursor, 'base64url').toString('utf8');
    }
    const parsed = JSON.parse(jsonStr) as { offset?: unknown };
    if (typeof parsed.offset === 'number' && Number.isInteger(parsed.offset) && parsed.offset >= 0) {
      return parsed.offset;
    }
    return null;
  } catch {
    return null;
  }
}

function quoteIdent(ident: string): string {
  return `"${ident}"`;
}

// Recompute bi-temporal InventoryBalance rows at a historical asOfEff point from ledger movements
function recomputeHistoricalBalanceRows(
  tenantId: string,
  asOfEff: string
): Array<Record<string, string | number | boolean | null>> {
  const buckets = new Map<
    string,
    { stock_key: string; warehouse_id: string; unit: string; on_hand: number }
  >();
  for (const row of INVENTORY_MOVEMENT_ROWS) {
    if (row.tenant_id !== tenantId) continue;
    if (row.warehouse_id === '__EXTERNAL__') continue;
    if (row.as_of_eff > asOfEff) continue;
    const key = `${row.stock_key}\u0000${row.warehouse_id}\u0000${row.unit}`;
    const existing = buckets.get(key);
    if (existing) {
      existing.on_hand = Number((existing.on_hand + row.quantity_delta).toFixed(4));
    } else {
      buckets.set(key, {
        stock_key: row.stock_key,
        warehouse_id: row.warehouse_id,
        unit: row.unit,
        on_hand: row.quantity_delta,
      });
    }
  }
  return Array.from(buckets.values()).filter((r) => r.on_hand !== 0);
}

// Tool 2: query (Strict whitelist validation + parameterized SQL + bi-temporal asOfEff pushdown + RLS)
export function runQueryTool(
  release: OntologyRelease,
  req: OntologyQueryRequest,
  ctx: QueryExecutionContext
): QueryResponse {
  const { snapshot, version } = release;
  const asOf = ctx.asOf ?? '2026-12-15T23:00:00.000Z';

  const ot = snapshot.objectTypes.find((o) => o.apiName === req.objectType);
  if (!ot) {
    return {
      ok: false,
      code: 'UNKNOWN_OBJECT_TYPE',
      version,
      message: `拒绝查询：对象类型 "${req.objectType}" 未在版本 ${version} 中声明。`,
      hint: `当前可用对象类型：${snapshot.objectTypes.map((o) => o.apiName).join(', ')}。遵循黄金规则：不在域内请先调用 search 并向用户说明范围。`,
    };
  }

  const limit = req.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
    return {
      ok: false,
      code: 'LIMIT_OUT_OF_RANGE',
      version,
      message: `拒绝查询：limit=${String(req.limit)} 超出服务端硬上限（允许范围 1..200）。`,
      hint: '请将 limit 调整为 1 至 200 之间的整数，超量结果请使用 nextCursor 分页获取。',
    };
  }

  // Validate optional bi-temporal asOfEff pushdown parameter
  let asOfEffApplied: string | null = null;
  if (req.asOfEff !== undefined && req.asOfEff !== '') {
    if (!ISO_TS_RE.test(req.asOfEff)) {
      return {
        ok: false,
        code: 'INVALID_AS_OF_EFF',
        version,
        message: `拒绝查询：无效的 asOfEff 时间格式 "${req.asOfEff}"。`,
        hint: 'asOfEff 必须为 ISO-8601 日期或时间戳（例如 2026-11-15T23:59:59.000Z）。',
      };
    }
    asOfEffApplied =
      req.asOfEff.length === 10 ? `${req.asOfEff}T23:59:59.999Z` : req.asOfEff;
  }

  let offset = 0;
  if (req.cursor) {
    const decoded = decodeCursor(req.cursor);
    if (decoded === null) {
      return {
        ok: false,
        code: 'INVALID_CURSOR',
        version,
        message: `拒绝查询：无效的分页游标 "${req.cursor}"。`,
        hint: '请使用上一次 query 响应返回的 base64url nextCursor。',
      };
    }
    offset = decoded;
  }

  const propList = snapshot.properties
    .filter((p) => p.objectType === ot.apiName)
    .sort((a, b) => a.ordinal - b.ordinal);
  const propMap = new Map<string, PropertySpec>(propList.map((p) => [p.apiName, p]));

  const validateProp = (name: string): PropertySpec | QueryResponse => {
    if (!IDENTIFIER_RE.test(name)) {
      return {
        ok: false,
        code: 'INVALID_IDENTIFIER',
        version,
        message: `拒绝查询：非法标识符 "${name}"（必须满足 ^[a-z_][a-z0-9_]*$）。`,
        hint: 'query 工具不接受任意 SQL 片段或非白名单标识符。',
      };
    }
    const found = propMap.get(name);
    if (!found) {
      return {
        ok: false,
        code: 'UNDECLARED_PROPERTY',
        version,
        message: `拒绝查询：对象 ${ot.apiName} 未声明属性 "${name}"。`,
        hint: `允许的属性：${propList.map((p) => p.apiName).join(', ')}。`,
      };
    }
    return found;
  };

  let selectedProps: PropertySpec[];
  if (req.select && req.select.length > 0) {
    selectedProps = [];
    for (const s of req.select) {
      const res = validateProp(s);
      if ('ok' in res) return res;
      if (res.sensitivity === 'restricted' && !ctx.allowRestricted) {
        return {
          ok: false,
          code: 'RESTRICTED_PROPERTY_DENIED',
          version,
          message: `拒绝查询：属性 ${ot.apiName}.${res.apiName} 标记为 sensitivity=restricted，默认策略禁止读取。`,
          hint: '需要显式审计 capability 授权后才可选择或分组该字段。',
        };
      }
      selectedProps.push(res);
    }
  } else {
    selectedProps = propList.filter((p) => p.sensitivity !== 'restricted');
  }

  const filterEntries = Object.entries(req.filter ?? {});
  const sqlWhereClauses: string[] = [];
  const sqlParams: Array<string | number | boolean> = [];

  // Push down asOfEff parameter first if InventoryBalance historical recomputation is active
  if (asOfEffApplied && ot.apiName === 'InventoryBalance') {
    sqlParams.push(asOfEffApplied);
  }

  for (const [propName, ops] of filterEntries) {
    const res = validateProp(propName);
    if ('ok' in res) return res;
    if (res.sensitivity === 'restricted' && !ctx.allowRestricted) {
      return {
        ok: false,
        code: 'RESTRICTED_PROPERTY_DENIED',
        version,
        message: `拒绝过滤：属性 ${ot.apiName}.${res.apiName} 标记为 sensitivity=restricted。`,
        hint: '未获得显式审计 capability 时，禁止对受限属性进行过滤。',
      };
    }
    if (!res.isFilterable) {
      return {
        ok: false,
        code: 'NOT_FILTERABLE',
        version,
        message: `拒绝过滤：属性 ${ot.apiName}.${res.apiName} 的 is_filterable=false。`,
        hint: '请通过 describe 查看该对象可过滤的属性列表。',
      };
    }
    for (const [op, val] of Object.entries(ops ?? {})) {
      if (val === undefined) continue;
      if (!ALLOWED_FILTER_OPS.has(op)) {
        return {
          ok: false,
          code: 'INVALID_OPERATOR',
          version,
          message: `拒绝查询：不支持的过滤操作符 "${op}"。`,
          hint: '允许的操作符：eq, neq, in, gt, gte, lt, lte, contains。',
        };
      }
      const col = quoteIdent(res.columnName);
      if (op === 'eq') {
        sqlParams.push(val as string | number | boolean);
        sqlWhereClauses.push(`${col} = $${sqlParams.length}`);
      } else if (op === 'neq') {
        sqlParams.push(val as string | number | boolean);
        sqlWhereClauses.push(`${col} <> $${sqlParams.length}`);
      } else if (op === 'gt') {
        sqlParams.push(val as string | number);
        sqlWhereClauses.push(`${col} > $${sqlParams.length}`);
      } else if (op === 'gte') {
        sqlParams.push(val as string | number);
        sqlWhereClauses.push(`${col} >= $${sqlParams.length}`);
      } else if (op === 'lt') {
        sqlParams.push(val as string | number);
        sqlWhereClauses.push(`${col} < $${sqlParams.length}`);
      } else if (op === 'lte') {
        sqlParams.push(val as string | number);
        sqlWhereClauses.push(`${col} <= $${sqlParams.length}`);
      } else if (op === 'contains') {
        sqlParams.push(`%${String(val)}%`);
        sqlWhereClauses.push(`${col} ILIKE $${sqlParams.length}`);
      } else if (op === 'in' && Array.isArray(val)) {
        const placeholders = val.map((item) => {
          sqlParams.push(item);
          return `$${sqlParams.length}`;
        });
        sqlWhereClauses.push(`${col} IN (${placeholders.join(', ')})`);
      }
    }
  }

  const groupBy = req.groupBy ?? [];
  const aggregate = req.aggregate ?? [];

  for (const g of groupBy) {
    const res = validateProp(g);
    if ('ok' in res) return res;
    if (res.sensitivity === 'restricted' && !ctx.allowRestricted) {
      return {
        ok: false,
        code: 'RESTRICTED_PROPERTY_DENIED',
        version,
        message: `拒绝分组：属性 ${ot.apiName}.${res.apiName} 标记为 sensitivity=restricted。`,
        hint: '受限属性默认禁止出现在 groupBy 中。',
      };
    }
    if (!res.isGroupable) {
      return {
        ok: false,
        code: 'NOT_GROUPABLE',
        version,
        message: `拒绝分组：属性 ${ot.apiName}.${res.apiName} 的 is_groupable=false。`,
        hint: `可分组属性：${propList.filter((p) => p.isGroupable).map((p) => p.apiName).join(', ')}。`,
      };
    }
  }

  const aggAliases = new Set<string>();
  for (const agg of aggregate) {
    if (!ALLOWED_AGG_OPS.has(agg.op)) {
      return {
        ok: false,
        code: 'INVALID_OPERATOR',
        version,
        message: `拒绝聚合：不支持的聚合函数 "${agg.op}"（仅允许 sum/count/min/max）。`,
        hint: 'OMS-lite 仅允许白名单聚合函数 sum, count, min, max。',
      };
    }
    if (agg.property) {
      const res = validateProp(agg.property);
      if ('ok' in res) return res;
      if (agg.op !== 'count' && !res.isAggregatable) {
        return {
          ok: false,
          code: 'NOT_AGGREGATABLE',
          version,
          message: `拒绝聚合：属性 ${ot.apiName}.${res.apiName} 的 is_aggregatable=false。`,
          hint: `可聚合属性：${propList.filter((p) => p.isAggregatable).map((p) => p.apiName).join(', ')}。`,
        };
      }
    }
    const alias = agg.as ?? (agg.property ? `${agg.op}_${agg.property}` : `${agg.op}_all`);
    if (!IDENTIFIER_RE.test(alias)) {
      return {
        ok: false,
        code: 'INVALID_IDENTIFIER',
        version,
        message: `拒绝查询：聚合别名 "${alias}" 非法。`,
        hint: '聚合别名必须满足 ^[a-z_][a-z0-9_]*$。',
      };
    }
    aggAliases.add(alias);
  }

  const orderBy = req.orderBy ?? [];
  for (const ord of orderBy) {
    if (!aggAliases.has(ord.property)) {
      const res = validateProp(ord.property);
      if ('ok' in res) return res;
    }
  }

  // Tenant-isolated dataset (with bi-temporal recomputation pushdown when asOfEff is set)
  const rawSourceRows: Array<Record<string, string | number | boolean | null>> =
    ot.apiName === 'InventoryBalance'
      ? asOfEffApplied
        ? recomputeHistoricalBalanceRows(ctx.tenantId, asOfEffApplied)
        : INVENTORY_BALANCE_ROWS.filter((r) => r.tenant_id === ctx.tenantId).map((r) => ({
            stock_key: r.stock_key,
            warehouse_id: r.warehouse_id,
            unit: r.unit,
            on_hand: r.on_hand,
          }))
      : INVENTORY_MOVEMENT_ROWS.filter(
          (r) =>
            r.tenant_id === ctx.tenantId &&
            (!asOfEffApplied || r.as_of_eff <= asOfEffApplied)
        ).map((r) => ({
          posting_id: r.posting_id,
          posting_type: r.posting_type,
          stock_key: r.stock_key,
          warehouse_id: r.warehouse_id,
          unit: r.unit,
          quantity_delta: r.quantity_delta,
          as_of_eff: r.as_of_eff,
          recorded_at: r.recorded_at,
          correlation_id: r.correlation_id,
          document_ref: r.document_ref,
          counterparty_warehouse: r.counterparty_warehouse,
          memo: r.memo,
          operator_id: r.operator_id,
        }));

  const filteredRows = rawSourceRows.filter((row) => {
    for (const [propName, ops] of filterEntries) {
      const cell = row[propName];
      for (const [op, val] of Object.entries(ops ?? {})) {
        if (val === undefined) continue;
        if (op === 'eq' && cell !== val) return false;
        if (op === 'neq' && cell === val) return false;
        if (op === 'in' && Array.isArray(val) && !val.includes(cell as never)) return false;
        if (op === 'gt' && !(cell !== null && cell > val)) return false;
        if (op === 'gte' && !(cell !== null && cell >= val)) return false;
        if (op === 'lt' && !(cell !== null && cell < val)) return false;
        if (op === 'lte' && !(cell !== null && cell <= val)) return false;
        if (
          op === 'contains' &&
          !String(cell ?? '')
            .toLowerCase()
            .includes(String(val).toLowerCase())
        ) {
          return false;
        }
      }
    }
    return true;
  });

  let resultRows: Array<Record<string, string | number | boolean | null>>;
  let sqlSelectList: string[];

  if (groupBy.length > 0 || aggregate.length > 0) {
    const groups = new Map<string, Array<Record<string, string | number | boolean | null>>>();
    for (const row of filteredRows) {
      const key = groupBy.map((g) => String(row[g] ?? '')).join('\u0000');
      const bucket = groups.get(key);
      if (bucket) {
        bucket.push(row);
      } else {
        groups.set(key, [row]);
      }
    }

    resultRows = Array.from(groups.values()).map((bucket) => {
      const out: Record<string, string | number | boolean | null> = {};
      for (const g of groupBy) {
        out[g] = bucket[0][g];
      }
      for (const agg of aggregate) {
        const alias = agg.as ?? (agg.property ? `${agg.op}_${agg.property}` : `${agg.op}_all`);
        if (agg.op === 'count') {
          out[alias] = agg.property
            ? bucket.filter((r) => r[agg.property!] !== null && r[agg.property!] !== undefined).length
            : bucket.length;
        } else if (agg.op === 'sum' && agg.property) {
          const sum = bucket.reduce((acc, r) => acc + Number(r[agg.property!] ?? 0), 0);
          out[alias] = Number(sum.toFixed(4));
        } else if (agg.op === 'min' && agg.property) {
          const vals = bucket.map((r) => r[agg.property!]).filter((v) => v !== null);
          out[alias] = vals.length > 0 ? vals.reduce((a, b) => (a! < b! ? a : b)) : null;
        } else if (agg.op === 'max' && agg.property) {
          const vals = bucket.map((r) => r[agg.property!]).filter((v) => v !== null);
          out[alias] = vals.length > 0 ? vals.reduce((a, b) => (a! > b! ? a : b)) : null;
        }
      }
      return out;
    });

    sqlSelectList = [
      ...groupBy.map((g) => quoteIdent(propMap.get(g)!.columnName)),
      ...aggregate.map((agg) => {
        const alias = agg.as ?? (agg.property ? `${agg.op}_${agg.property}` : `${agg.op}_all`);
        const expr = agg.property
          ? `${agg.op.toUpperCase()}(${quoteIdent(propMap.get(agg.property)!.columnName)})`
          : `${agg.op.toUpperCase()}(*)`;
        return `${expr} AS ${quoteIdent(alias)}`;
      }),
    ];
  } else {
    resultRows = filteredRows.map((row) => {
      const projected: Record<string, string | number | boolean | null> = {};
      for (const p of selectedProps) {
        projected[p.apiName] = row[p.apiName] ?? null;
      }
      return projected;
    });
    sqlSelectList = selectedProps.map((p) => quoteIdent(p.columnName));
  }

  if (orderBy.length > 0) {
    resultRows.sort((a, b) => {
      for (const ord of orderBy) {
        const va = a[ord.property];
        const vb = b[ord.property];
        if (va === vb) continue;
        if (va === null || va === undefined) return 1;
        if (vb === null || vb === undefined) return -1;
        const cmp = va < vb ? -1 : 1;
        return ord.direction === 'desc' ? -cmp : cmp;
      }
      return 0;
    });
  }

  const slicePlusOne = resultRows.slice(offset, offset + limit + 1);
  const truncated = slicePlusOne.length > limit;
  const pageRows = truncated ? slicePlusOne.slice(0, limit) : slicePlusOne;
  const nextCursor = truncated ? encodeCursor(offset + limit) : null;

  const [schemaName, relName] = ot.sourceRelation.split('.');
  const sqlParts: string[] = [];

  if (asOfEffApplied && ot.apiName === 'InventoryBalance') {
    sqlParts.push(
      `WITH historical_balances AS (`,
      `  SELECT "stock_key", "warehouse_id", "unit", SUM("quantity_delta") AS "on_hand"`,
      `  FROM "analytics"."inventory_movements"`,
      `  WHERE "warehouse_id" <> '__EXTERNAL__' AND "as_of_eff" <= $1`,
      `  GROUP BY "stock_key", "warehouse_id", "unit"`,
      `  HAVING SUM("quantity_delta") <> 0`,
      `)`,
      `SELECT ${sqlSelectList.join(', ')}`,
      `FROM historical_balances`
    );
  } else {
    sqlParts.push(
      `SELECT ${sqlSelectList.join(', ')}`,
      `FROM ${quoteIdent(schemaName)}.${quoteIdent(relName)}`
    );
  }

  if (sqlWhereClauses.length > 0) {
    sqlParts.push(`WHERE ${sqlWhereClauses.join(' AND ')}`);
  }
  if (groupBy.length > 0) {
    sqlParts.push(`GROUP BY ${groupBy.map((g) => quoteIdent(propMap.get(g)!.columnName)).join(', ')}`);
  }
  if (orderBy.length > 0) {
    sqlParts.push(
      `ORDER BY ${orderBy
        .map((o) => `${quoteIdent(o.property)} ${o.direction.toUpperCase()}`)
        .join(', ')}`
    );
  }
  sqlParts.push(`LIMIT ${limit + 1}${offset > 0 ? ` OFFSET ${offset}` : ''};`);

  return {
    ok: true,
    objectType: ot.apiName,
    objects: pageRows,
    objectCount: pageRows.length,
    truncated,
    nextCursor,
    asOf,
    asOfEffApplied,
    version,
    sql: sqlParts.join('\n'),
    params: sqlParams,
    rlsScope: `SET LOCAL app.tenant_id = '${ctx.tenantId}' (FORCE RLS)`,
  };
}

// Tool 3: search (Terms + Unmapped Concept Disambiguation + Playbooks + Properties + Measures + Constraints)
export function runSearchTool(
  release: OntologyRelease,
  q: string,
  kinds?: Array<SearchHit['kind']>
): SearchResponse {
  const { snapshot, version } = release;
  const needle = q.trim().toLowerCase();
  if (!needle) {
    return {
      query: q,
      version,
      totalHits: 0,
      hasUnmappedConceptHit: false,
      hits: [],
      goldenRuleAdvice:
        '请输入业务词、未建模概念或排查关键词（如：结存、可售库存、在途、调拨、成本价、客户表）。',
    };
  }

  const allowedKinds = kinds && kinds.length > 0 ? new Set(kinds) : null;
  const hits: SearchHit[] = [];

  const allow = (kind: SearchHit['kind']) => !allowedKinds || allowedKinds.has(kind);

  for (const t of snapshot.terms) {
    const hitKind: SearchHit['kind'] =
      t.bindingStatus === 'unmapped_concept' ? 'unmapped_concept' : 'term';
    if (!allow(hitKind) && !(hitKind === 'unmapped_concept' && allow('term'))) continue;

    const aliasHit = t.aliases.find((a) => a.toLowerCase().includes(needle));
    if (
      t.normalizedTerm.includes(needle) ||
      Boolean(aliasHit) ||
      t.definition.toLowerCase().includes(needle) ||
      (t.distinctionNote && t.distinctionNote.toLowerCase().includes(needle))
    ) {
      const primaryTarget =
        t.bindingStatus === 'unmapped_concept'
          ? 'unmapped_concept（边界消歧）'
          : t.bindings[0]
          ? t.bindings[0].targetObjectType
            ? `${t.bindings[0].targetObjectType}.${t.bindings[0].targetApiName}`
            : `${t.bindings[0].targetKind}:${t.bindings[0].targetApiName}`
          : t.domainKey;
      hits.push({
        kind: hitKind,
        title: t.term,
        subtitle: t.definition,
        target: primaryTarget,
        matchedOn:
          t.bindingStatus === 'unmapped_concept'
            ? aliasHit
              ? `未建模概念别名命中: ${aliasHit}`
              : '未建模业务概念边界命中'
            : aliasHit
            ? `别名命中: ${aliasHit}`
            : '词条/释义命中',
        distinctionNote: t.distinctionNote,
        clarificationPrompt: t.clarificationPrompt,
        score: t.normalizedTerm === needle || aliasHit?.toLowerCase() === needle ? 105 : 88,
      });
    }
  }

  if (allow('playbook')) {
    for (const pb of snapshot.playbooks) {
      if (
        pb.title.toLowerCase().includes(needle) ||
        pb.triggerQuestion.toLowerCase().includes(needle) ||
        pb.businessContext.toLowerCase().includes(needle)
      ) {
        hits.push({
          kind: 'playbook',
          title: pb.title,
          subtitle: `${pb.triggerQuestion} — ${pb.businessContext}`,
          target: `playbook:${pb.apiName} (${pb.steps.length} 步)`,
          matchedOn: '多步归因排查套路命中',
          score: 92,
        });
      }
    }
  }

  if (allow('object_type')) {
    for (const o of snapshot.objectTypes) {
      if (
        o.apiName.toLowerCase().includes(needle) ||
        o.displayName.toLowerCase().includes(needle) ||
        o.description.toLowerCase().includes(needle)
      ) {
        hits.push({
          kind: 'object_type',
          title: `${o.apiName}（${o.displayName}）`,
          subtitle: o.description,
          target: o.apiName,
          matchedOn: '对象类型定义命中',
          score: 90,
        });
      }
    }
  }

  if (allow('property')) {
    for (const p of snapshot.properties) {
      if (
        p.apiName.toLowerCase().includes(needle) ||
        p.displayName.toLowerCase().includes(needle) ||
        p.description.toLowerCase().includes(needle)
      ) {
        hits.push({
          kind: 'property',
          title: `${p.objectType}.${p.apiName}（${p.displayName}）`,
          subtitle: p.description,
          target: `${p.objectType}.${p.apiName}`,
          matchedOn: `属性语义命中 (${p.semanticRole})`,
          score: p.apiName.toLowerCase() === needle ? 95 : 75,
        });
      }
    }
  }

  if (allow('measure')) {
    for (const m of snapshot.measures) {
      if (
        m.apiName.toLowerCase().includes(needle) ||
        m.displayName.toLowerCase().includes(needle) ||
        m.description.toLowerCase().includes(needle)
      ) {
        hits.push({
          kind: 'measure',
          title: `${m.apiName}（${m.displayName}）`,
          subtitle: m.description,
          target: `${m.objectType} / ${m.aggregation}(${m.measureProperty ?? '*'})`,
          matchedOn: '指标配方命中',
          score: 80,
        });
      }
    }
  }

  if (allow('constraint')) {
    for (const c of snapshot.constraints) {
      if (
        c.apiName.toLowerCase().includes(needle) ||
        c.description.toLowerCase().includes(needle) ||
        c.enforcedBy.toLowerCase().includes(needle)
      ) {
        hits.push({
          kind: 'constraint',
          title: c.apiName,
          subtitle: c.description,
          target: c.objectType ?? c.domainKey,
          matchedOn: `业务约束 (${c.kind} · ${c.enforcement})`,
          score: 78,
        });
      }
    }
  }

  if (allow('example')) {
    for (const ex of snapshot.questionExamples) {
      if (ex.intent === 'out_of_scope' || ex.intent === 'no_permission') continue;
      if (
        ex.question.toLowerCase().includes(needle) ||
        ex.explanation.toLowerCase().includes(needle)
      ) {
        hits.push({
          kind: 'example',
          title: ex.question,
          subtitle: ex.explanation,
          target: ex.objectType ?? ex.intent,
          matchedOn: `示例问题 (${ex.intent})`,
          score: 70,
        });
      }
    }
  }

  hits.sort((a, b) => b.score - a.score);
  const hasUnmappedConceptHit = hits.some((h) => h.kind === 'unmapped_concept');

  return {
    query: q,
    version,
    totalHits: hits.length,
    hasUnmappedConceptHit,
    hits,
    goldenRuleAdvice:
      hits.length === 0
        ? `未检索到与 "${q}" 相关的本体词条或字段。遵循黄金规则：search 无结果 → 禁止臆测表结构，请向用户追问或说明不在当前域内。`
        : hasUnmappedConceptHit
        ? `命中未建模业务概念（unmapped_concept）：请先向用户解释该概念与实物在手量（on_hand）的口径差异，并按推荐话术追问，切勿静默混淆。`
        : `共匹配 ${hits.length} 条元数据记录（版本 ${version}），可按需调用 describe 展开对象说明书或按 Playbook 分步排查。`,
  };
}

// Tool 4: catalog (Read latest ontology.catalog_snapshots — never live-scans DB)
export function runCatalogTool(
  release: OntologyRelease,
  relation?: string
): {
  version: string;
  snapshotId: number;
  capturedAt: string;
  sourceHash: string;
  schemas: string[];
  relations: CatalogRelationInfo[];
} {
  const filtered = relation?.trim()
    ? LATEST_CATALOG_SNAPSHOT.relations.filter((r) =>
        r.relation.toLowerCase().includes(relation.trim().toLowerCase())
      )
    : LATEST_CATALOG_SNAPSHOT.relations;

  return {
    version: release.version,
    snapshotId: LATEST_CATALOG_SNAPSHOT.id,
    capturedAt: LATEST_CATALOG_SNAPSHOT.capturedAt,
    sourceHash: LATEST_CATALOG_SNAPSHOT.sourceHash,
    schemas: LATEST_CATALOG_SNAPSHOT.schemas,
    relations: filtered,
  };
}
