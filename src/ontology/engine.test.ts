import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkAuthoringDrift,
  computeAuthoringHashes,
  publishNewRelease,
  runCatalogTool,
  runDescribeTool,
  runQueryTool,
  runSearchTool,
  sha256Hex,
} from './engine';
import {
  createSeedReleases,
  INITIAL_AUTHORING_STATE,
  ONTOLOGY_SCHEMA_OBJECTS,
} from './seedData';

const { releases, activeVersion } = createSeedReleases(computeAuthoringHashes);
const activeRelease = releases.find((r) => r.version === activeVersion)!;

test('Schema inventory contains 17 tables and 3 views including diagnostic_playbooks', () => {
  const tables = ONTOLOGY_SCHEMA_OBJECTS.filter((o) => o.kind === 'table');
  const views = ONTOLOGY_SCHEMA_OBJECTS.filter((o) => o.kind === 'view');
  assert.equal(tables.length, 17);
  assert.equal(views.length, 3);
  assert.ok(tables.some((t) => t.name === 'ontology.diagnostic_playbooks'));
});

test('Active enhanced release matches spec counts and chains from M2 baseline ont_07a3cb56bd37beec', () => {
  assert.match(activeRelease.version, /^ont_[0-9a-f]{16}$/);
  assert.equal(activeRelease.previousVersion, 'ont_07a3cb56bd37beec');
  assert.equal(activeRelease.snapshot.objectTypes.length, 2);
  assert.equal(activeRelease.snapshot.properties.length, 17);
  assert.equal(activeRelease.snapshot.linkTypes.length, 5);

  const mappedTerms = activeRelease.snapshot.terms.filter((t) => t.bindingStatus === 'mapped');
  const unmappedTerms = activeRelease.snapshot.terms.filter(
    (t) => t.bindingStatus === 'unmapped_concept'
  );
  assert.equal(mappedTerms.length, 9);
  assert.equal(unmappedTerms.length, 4);
  assert.equal(activeRelease.snapshot.terms.length, 13);

  assert.equal(activeRelease.snapshot.measures.length, 5);
  assert.equal(activeRelease.snapshot.constraints.length, 7);
  assert.equal(activeRelease.snapshot.playbooks.length, 3);
  assert.equal(activeRelease.snapshot.actionTypes.length, 2);
  assert.equal(activeRelease.snapshot.questionExamples.length, 11);
});

test('RFC 6234 SHA-256 implementation matches standard test vector', () => {
  assert.equal(
    sha256Hex('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  );
});

test('describe exposes progressive disclosure, playbooks, unmappedConcepts, actionPreconditions, and asOfEff pushdown', () => {
  const index = runDescribeTool(activeRelease) as {
    version: string;
    counts: {
      properties: number;
      termsMapped: number;
      unmappedConcepts: number;
      playbooks: number;
      actionTypes: number;
    };
  };
  assert.equal(index.version, activeRelease.version);
  assert.equal(index.counts.properties, 17);
  assert.equal(index.counts.termsMapped, 9);
  assert.equal(index.counts.unmappedConcepts, 4);
  assert.equal(index.counts.playbooks, 3);
  assert.equal(index.counts.actionTypes, 2);

  const domain = runDescribeTool(activeRelease, { domain: 'inventory' }) as {
    objectTypeCards: Array<{ apiName: string }>;
    playbookCount: number;
    unmappedConceptCount: number;
  };
  assert.equal(domain.objectTypeCards.length, 2);
  assert.equal(domain.playbookCount, 3);
  assert.equal(domain.unmappedConceptCount, 4);

  const spec = runDescribeTool(activeRelease, { objectType: 'InventoryBalance' }) as {
    objectType: string;
    source: { supportsAsOfEffPushdown: boolean };
    properties: Array<{ apiName: string }>;
    links: Array<{ apiName: string }>;
    playbooks: Array<{ apiName: string }>;
    unmappedConcepts: Array<{ term: string; distinctionNote?: string }>;
    actionPreconditions: Array<{ apiName: string; preconditionConstraints: string[] }>;
  };
  assert.equal(spec.objectType, 'InventoryBalance');
  assert.equal(spec.source.supportsAsOfEffPushdown, true);
  assert.equal(spec.properties.length, 4);
  assert.ok(spec.links.some((l) => l.apiName === 'movements_of_balance'));
  assert.equal(spec.playbooks.length, 3);
  assert.equal(spec.unmappedConcepts.length, 4);
  assert.ok(spec.unmappedConcepts.some((u) => u.term === '可售库存' && Boolean(u.distinctionNote)));
  assert.equal(spec.actionPreconditions.length, 2);
  assert.ok(
    spec.actionPreconditions.some(
      (a) =>
        a.apiName === 'PostInventoryTransfer' &&
        a.preconditionConstraints.includes('negative_stock_rejected')
    )
  );

  const missing = runDescribeTool(activeRelease, { objectType: 'Customer' }) as {
    found: boolean;
  };
  assert.equal(missing.found, false);
});

test('query enforces Golden Question #1 single balance + parameterized SQL + tenant isolation', () => {
  const acmeRes = runQueryTool(
    activeRelease,
    {
      objectType: 'InventoryBalance',
      filter: {
        stock_key: { eq: 'SKU-001' },
        warehouse_id: { eq: 'A' },
        unit: { eq: 'pcs' },
      },
      limit: 20,
    },
    { tenantId: 'tenant_acme', allowRestricted: false }
  );
  assert.equal(acmeRes.ok, true);
  if (acmeRes.ok) {
    assert.equal(acmeRes.objectCount, 1);
    assert.equal(acmeRes.objects[0].on_hand, 42);
    assert.equal(acmeRes.truncated, false);
    assert.equal(acmeRes.asOfEffApplied, null);
    assert.equal(acmeRes.version, activeRelease.version);
    assert.ok(acmeRes.sql.includes('FROM "analytics"."inventory_balances"'));
    assert.deepEqual(acmeRes.params, ['SKU-001', 'A', 'pcs']);
  }

  // Tenant isolation check: tenant_globex sees its own 999 row, never tenant_acme's 42
  const globexRes = runQueryTool(
    activeRelease,
    {
      objectType: 'InventoryBalance',
      filter: {
        stock_key: { eq: 'SKU-001' },
        warehouse_id: { eq: 'A' },
        unit: { eq: 'pcs' },
      },
    },
    { tenantId: 'tenant_globex', allowRestricted: false }
  );
  assert.equal(globexRes.ok, true);
  if (globexRes.ok) {
    assert.equal(globexRes.objects[0].on_hand, 999);
  }
});

test('query supports bi-temporal asOfEff pushdown on InventoryBalance and rejects malformed timestamps', () => {
  const histRes = runQueryTool(
    activeRelease,
    {
      objectType: 'InventoryBalance',
      asOfEff: '2026-11-15T23:59:59.000Z',
      filter: {
        stock_key: { eq: 'SKU-001' },
        warehouse_id: { eq: 'A' },
        unit: { eq: 'pcs' },
      },
      limit: 20,
    },
    { tenantId: 'tenant_acme', allowRestricted: false }
  );
  assert.equal(histRes.ok, true);
  if (histRes.ok) {
    assert.equal(histRes.objectCount, 1);
    assert.equal(histRes.objects[0].on_hand, 60);
    assert.equal(histRes.asOfEffApplied, '2026-11-15T23:59:59.000Z');
    assert.ok(histRes.sql.includes('WITH historical_balances AS'));
    assert.ok(histRes.sql.includes('"as_of_eff" <= $1'));
    assert.deepEqual(histRes.params, [
      '2026-11-15T23:59:59.000Z',
      'SKU-001',
      'A',
      'pcs',
    ]);
  }

  const badTs = runQueryTool(
    activeRelease,
    {
      objectType: 'InventoryBalance',
      asOfEff: 'last-friday; DROP TABLE erp.inventory_postings;--',
    },
    { tenantId: 'tenant_acme', allowRestricted: false }
  );
  assert.equal(badTs.ok, false);
  if (!badTs.ok) {
    assert.equal(badTs.code, 'INVALID_AS_OF_EFF');
  }
});

test('query whitelist rejects undeclared property, unknown object, limit > 200, and restricted field', () => {
  const undeclared = runQueryTool(
    activeRelease,
    { objectType: 'InventoryBalance', select: ['stock_key', 'unit_cost'] },
    { tenantId: 'tenant_acme', allowRestricted: false }
  );
  assert.equal(undeclared.ok, false);
  if (!undeclared.ok) assert.equal(undeclared.code, 'UNDECLARED_PROPERTY');

  const unknownObj = runQueryTool(
    activeRelease,
    { objectType: 'Customer' },
    { tenantId: 'tenant_acme', allowRestricted: false }
  );
  assert.equal(unknownObj.ok, false);
  if (!unknownObj.ok) assert.equal(unknownObj.code, 'UNKNOWN_OBJECT_TYPE');

  const tooLarge = runQueryTool(
    activeRelease,
    { objectType: 'InventoryBalance', limit: 201 },
    { tenantId: 'tenant_acme', allowRestricted: false }
  );
  assert.equal(tooLarge.ok, false);
  if (!tooLarge.ok) assert.equal(tooLarge.code, 'LIMIT_OUT_OF_RANGE');

  const restrictedDenied = runQueryTool(
    activeRelease,
    { objectType: 'InventoryMovement', select: ['posting_id', 'operator_id'] },
    { tenantId: 'tenant_acme', allowRestricted: false }
  );
  assert.equal(restrictedDenied.ok, false);
  if (!restrictedDenied.ok) assert.equal(restrictedDenied.code, 'RESTRICTED_PROPERTY_DENIED');

  const restrictedAllowed = runQueryTool(
    activeRelease,
    { objectType: 'InventoryMovement', select: ['posting_id', 'operator_id'], limit: 2 },
    { tenantId: 'tenant_acme', allowRestricted: true }
  );
  assert.equal(restrictedAllowed.ok, true);
  if (restrictedAllowed.ok) {
    assert.ok(typeof restrictedAllowed.objects[0].operator_id === 'string');
  }
});

test('query supports groupBy sum aggregation and limit+1 cursor pagination', () => {
  const aggRes = runQueryTool(
    activeRelease,
    {
      objectType: 'InventoryBalance',
      filter: { unit: { eq: 'pcs' } },
      groupBy: ['warehouse_id', 'unit'],
      aggregate: [{ op: 'sum', property: 'on_hand', as: 'total_on_hand' }],
      orderBy: [{ property: 'warehouse_id', direction: 'asc' }],
    },
    { tenantId: 'tenant_acme', allowRestricted: false }
  );
  assert.equal(aggRes.ok, true);
  if (aggRes.ok) {
    assert.equal(aggRes.objectCount, 3);
    assert.equal(aggRes.objects[0].warehouse_id, 'A');
    assert.equal(aggRes.objects[0].total_on_hand, 302); // 42 + 260
  }

  const page1 = runQueryTool(
    activeRelease,
    {
      objectType: 'InventoryBalance',
      orderBy: [{ property: 'stock_key', direction: 'asc' }],
      limit: 3,
    },
    { tenantId: 'tenant_acme', allowRestricted: false }
  );
  assert.equal(page1.ok, true);
  if (page1.ok) {
    assert.equal(page1.truncated, true);
    assert.ok(page1.nextCursor !== null);
    const page2 = runQueryTool(
      activeRelease,
      {
        objectType: 'InventoryBalance',
        orderBy: [{ property: 'stock_key', direction: 'asc' }],
        limit: 3,
        cursor: page1.nextCursor!,
      },
      { tenantId: 'tenant_acme', allowRestricted: false }
    );
    assert.equal(page2.ok, true);
    if (page2.ok) {
      assert.equal(page2.objectCount, 3);
    }
  }
});

test('search handles mapped aliases, unmapped concept disambiguation, playbooks, and truly out-of-domain terms', () => {
  const hitRes = runSearchTool(activeRelease, '结存');
  assert.ok(hitRes.totalHits > 0);
  assert.equal(hitRes.hits[0].title, '在手量');

  const unmappedRes = runSearchTool(activeRelease, '可售库存');
  assert.equal(unmappedRes.hasUnmappedConceptHit, true);
  assert.equal(unmappedRes.hits[0].kind, 'unmapped_concept');
  assert.equal(unmappedRes.hits[0].title, '可售库存');
  assert.ok(Boolean(unmappedRes.hits[0].distinctionNote));
  assert.ok(Boolean(unmappedRes.hits[0].clarificationPrompt));
  assert.ok(unmappedRes.goldenRuleAdvice.includes('unmapped_concept'));

  const playbookRes = runSearchTool(activeRelease, '突然少了', ['playbook']);
  assert.ok(playbookRes.totalHits >= 1);
  assert.equal(playbookRes.hits[0].kind, 'playbook');

  const missRes = runSearchTool(activeRelease, '客户表');
  assert.equal(missRes.totalHits, 0);
  assert.equal(missRes.hasUnmappedConceptHit, false);
  assert.ok(missRes.goldenRuleAdvice.includes('黄金规则'));
});

test('catalog reads latest snapshot and filters by relation', () => {
  const all = runCatalogTool(activeRelease);
  assert.equal(all.relations.length, 4);
  const filtered = runCatalogTool(activeRelease, 'inventory_balances');
  assert.equal(filtered.relations.length, 1);
  assert.equal(filtered.relations[0].securityInvoker, true);
});

test('drift gate detects doc edits and publish produces a new immutable release with diff', () => {
  const clean = checkAuthoringDrift(INITIAL_AUTHORING_STATE, activeRelease);
  assert.equal(clean.hasDrift, false);

  const edited = {
    ...INITIAL_AUTHORING_STATE,
    docContent: `${INITIAL_AUTHORING_STATE.docContent}\n7. 新增盘点调整口径说明。`,
  };
  const drifted = checkAuthoringDrift(edited, activeRelease);
  assert.equal(drifted.hasDrift, true);
  assert.deepEqual(drifted.driftedInputs, ['docsHash']);

  const pub = publishNewRelease(edited, releases, activeVersion, '更新库存域文档口径');
  assert.equal(pub.ok, true);
  assert.equal(pub.reusedExisting, false);
  assert.ok(pub.release && /^ont_[0-9a-f]{16}$/.test(pub.release.version));
  assert.notEqual(pub.release?.version, activeRelease.version);
  assert.ok(pub.release!.changes.some((c) => c.resourceKind === 'domain'));

  // Validation rejects missing security_invoker
  const broken = {
    ...INITIAL_AUTHORING_STATE,
    viewDdlSql: 'CREATE VIEW analytics.inventory_balances AS SELECT 1;',
  };
  const rejected = publishNewRelease(broken, releases, activeVersion);
  assert.equal(rejected.ok, false);
});
