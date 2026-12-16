# 本体元数据服务设计（OMS-lite）

> 状态：**设计稿**（2026-12-15）。定位：把 `docs/p0-f-ontology-lite.md` 中的
> Object type / Property / Link type 声明、视图注释与域文档，升格为 **agent 可查询的本体元数据服务**。
> 约束不变：账本 `erp.inventory_postings` 仍是唯一写真相；本体只读；不新增写路径；
> 不引入图库、向量库或任何重型组件（铁律 12）；不建第二份口径。

## 0. 一句话结论

**作者态在 git（迁移 DDL + 域声明 + 域文档），服务态在 `ontology.*` 的不可变发布快照，
运行态只读。** Agent 通过 `describe / query / search / catalog` 四个只读工具，
按需、渐进地拿到业务语义与数据，不再靠 grep 代码或猜表结构。

Palantir 的 OMS（Ontology Metadata Service）给我们的启示不是"抄四张表"，而是三条：
**定义是服务、类型与实例分离、定义必须可版本化**。我们用 PG 关系表 + 追加式发布快照，
做一个单库、零新组件的 OMS-lite。

## 1. 边界：是什么、不是什么

| 是 | 不是 |
| --- | --- |
| 本体定义的**只读服务态**（TBox：Object type / Property / Link type / Action type / Term / Constraint / Measure / 示例问题） | 业务事实表（ABox），不存库存数量、单据、订单 |
| 声明、注释、视图 DDL、域文档的**结构化编译产物** | 手工维护的第二份口径；公式仍只在视图 SQL / 迁移里 |
| 带版本、可 diff、可回滚的**发布快照** | 运行时可变配置；不允许运行时改定义 |
| Agent 的**业务说明书 + 查询入口元数据** | 权限模型（权限仍由 capability + FORCE RLS 执行） |
| 纯 PG 关系表 + 视图 | 图数据库、向量库、独立元数据中间件 |

与现行设计的关系：

- `COMMENT ON` 仍是物理列的第一手语义，Catalog 发现与元数据编译都读它，不丢；
- 视图 SQL 仍是口径唯一位置，`measures` / `properties` 只引用 Object type、Property 名，不抄公式；
- 不建"可编辑的运行时定义表"：表里的内容由发布脚本从 git 产物确定性生成，CI 校验漂移。

## 2. 分层架构

```
Authoring（git，唯一作者态）
  migrations/*.sql（视图 DDL + COMMENT）
  src/ontology/domains/*.ts（Object type / Property / Link type / Term / Constraint / Measure）
  docs/domains/*.md（业务文档）
  reports/ontology/*（discover-catalog 快照与候选提案）
        │  scripts/publish-ontology.ts（校验 → 编译 → 哈希 → 事务发布）
        ▼
Serving（PG schema: ontology，不可变发布快照，只读）
  releases / release_pointers / release_changes / catalog_snapshots
  domains / object_types / properties / value_types / link_types / action_types
  terms / term_bindings / constraints / measures / question_examples / proposals
  v_active_release / v_object_type_cards / v_term_glossary ...
        │  只读（SELECT），按 active version 缓存
        ▼
Runtime（src/ontology，进程内模块）
  metadataRepository → spec 组装 → query builder → HTTP routes / Agent tools
        │
        ▼
Agent / Web / ContextCompiler：describe → query → 回答（带 version / asOf）
```

**为什么定义按 version 存快照而不是原地 upsert**：

1. 发布即不可变：同一 version 下所有表一致，不会出现"object type 更新了、property 没更新"；
2. 回滚 = 切指针（视图兼容前提下），不需要反向迁移；
3. diff / changelog 就是两个快照的差；
4. 元数据量级是几十到几千行，快照冗余成本可忽略。

## 3. 表设计（schema: `ontology`）

约定：

- 所有定义表**第一列 `version`**，复合主键 `(version, ...)`，外键引用同版本行，
  全部 `ON DELETE NO ACTION`；快照表与 `releases` 只追加，禁止 UPDATE / DELETE（触发器）；
- 定义是**平台全局**（所有租户共享同一套 Object type / Property 语义），**不含 `tenant_id`、
  不含业务行与 PII**，因此不做 RLS；读取边界是表级 `GRANT SELECT`，租户隔离仍由 Object 视图的
  FORCE RLS 执行。将来要按租户定制本体时，再加可空 `tenant_id` + 同名 RLS 策略（全局行 `tenant_id IS NULL`）；
- 每张表、每一列都写中文 `COMMENT`（与 0026 约定一致）；
- 只有迁移/发布角色可写；`app_tenant_runtime` / `app_readonly_analytics` 仅 `SELECT`。

### 3.1 表清单

| 表 | 作用 | 关键列 | 写入方 |
| --- | --- | --- | --- |
| `releases` | 一次发布的不可变记录 | `version`(PK, `ont_<16hex>`), `previous_version`, `released_at`, `inputs jsonb`, `notes` | publish |
| `release_pointers` | 当前生效指针（唯一可变行） | `name`(PK，仅 `active`), `version`, `updated_at` | publish |
| `release_changes` | 每个版本的增改删 | `version`, `seq`, `resource_kind`, `resource_ref`, `change_kind`, `summary`, `before`, `after` | publish 自动生成 |
| `catalog_snapshots` | 物理 Catalog 发现快照 | `id`, `captured_at`, `source_hash`, `schemas`, `payload jsonb` | publish / 发现脚本 |
| `domains` | 业务域 | `version`, `domain_key`, `display_name`, `description`, `doc_path`, `doc_sha256` | publish |
| `object_types` | 对象类型 | `version`, `api_name`, `domain_key`, `display_name`, `description`, `status`, `source_relation`, `source_kind`, `primary_key text[]`, `granularity`, `time_property`, `title_property`, `read_capability` | publish |
| `properties` | 属性（列语义） | `version`, `object_type`, `api_name`, `ordinal`, `display_name`, `description`, `column_name`, `data_type`, `semantic_role`, `unit`, `value_type`, `is_nullable`, `primary_key_ordinal`, `is_filterable`, `is_groupable`, `is_aggregatable`, `sensitivity` | publish |
| `value_types` | 值类型（单位/枚举/约束） | `version`, `api_name`, `display_name`, `description`, `base_type`, `unit`, `constraints jsonb` | publish |
| `link_types` | 关系类型（共享属性值） | `version`, `api_name`, `display_name`, `description`, `source_object_type`, `target_object_type`, `cardinality`, `join_mode`, `source_properties text[]`, `target_properties text[]` | publish |
| `action_types` | 动作类型（Phase 2，既有 COMMAND 声明外壳） | `version`, `api_name`, `display_name`, `description`, `target_object_type`, `command_name`, `parameters jsonb`, `idempotency_key`, `status` | publish |
| `terms` | 业务词表（仅检索） | `version`, `term`, `normalized_term`, `definition`, `aliases text[]`, `domain_key` | publish |
| `term_bindings` | 业务词 → 本体元素 | `version`, `term`, `target_kind`, `target_object_type`, `target_api_name`, `note` | publish |
| `constraints` | 业务不变量/规则说明 | `version`, `api_name`, `domain_key`, `object_type`, `description`, `kind`, `enforcement`, `enforced_by`, `status` | publish |
| `measures` | 指标/度量配方（白名单聚合） | `version`, `api_name`, `display_name`, `description`, `object_type`, `aggregation`, `measure_property`, `filter jsonb`, `group_by text[]`, `time_property`, `unit_property` | publish |
| `question_examples` | 可答/须追问/越界示例（兼 golden 基线） | `version`, `id`, `domain_key`, `question`, `intent`, `object_type`, `query jsonb`, `expectation jsonb`, `explanation` | publish |
| `proposals` | 发现候选提案（离线评审，不进运行时） | `id`, `created_at`, `source`, `status`, `payload jsonb`, `evidence jsonb`, `reviewed_by`, `reviewed_at`, `note` | 发现/评审 |

### 3.2 关键 DDL 骨架

```sql
CREATE SCHEMA IF NOT EXISTS ontology;

-- 发布记录：只追加
CREATE TABLE ontology.releases (
  version          text PRIMARY KEY CHECK (version ~ '^ont_[0-9a-f]{16}$'),
  previous_version text REFERENCES ontology.releases(version),
  released_at      timestamptz NOT NULL DEFAULT now(),
  inputs           jsonb NOT NULL,   -- {viewDdlHash, declarationsHash, docsHash}
  notes            text,
  created_by       text NOT NULL
);

-- 当前生效指针：单行、仅指针可变
CREATE TABLE ontology.release_pointers (
  name       text PRIMARY KEY CHECK (name = 'active'),
  version    text NOT NULL REFERENCES ontology.releases(version),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ontology.domains (
  version      text NOT NULL REFERENCES ontology.releases(version),
  domain_key   text NOT NULL CHECK (domain_key ~ '^[a-z][a-z0-9_]*$'),
  display_name text NOT NULL,
  description  text NOT NULL,
  doc_path     text NOT NULL,
  doc_sha256   text NOT NULL,
  owner        text,
  PRIMARY KEY (version, domain_key)
);

CREATE TABLE ontology.object_types (
  version        text NOT NULL REFERENCES ontology.releases(version),
  api_name       text NOT NULL CHECK (api_name ~ '^[A-Z][A-Za-z0-9]*$'),
  domain_key     text NOT NULL,
  display_name   text NOT NULL,
  plural_name    text,
  description    text NOT NULL,
  status         text NOT NULL DEFAULT 'experimental'
                 CHECK (status IN ('experimental','active','deprecated')),
  source_relation text NOT NULL CHECK (source_relation ~ '^analytics\.[a-z][a-z0-9_]*$'),
  source_kind    text NOT NULL DEFAULT 'view' CHECK (source_kind = 'view'),
  primary_key    text[] NOT NULL CHECK (cardinality(primary_key) > 0),
  granularity    text NOT NULL,
  title_property text,
  time_property  text,
  read_capability text,
  PRIMARY KEY (version, api_name),
  FOREIGN KEY (version, domain_key) REFERENCES ontology.domains(version, domain_key)
);

CREATE TABLE ontology.value_types (
  version      text NOT NULL REFERENCES ontology.releases(version),
  api_name     text NOT NULL,
  display_name text NOT NULL,
  description  text NOT NULL,
  base_type    text NOT NULL CHECK (base_type IN ('text','numeric','integer','boolean','timestamptz','date')),
  unit         text,
  constraints  jsonb NOT NULL DEFAULT '{}'::jsonb,  -- {enum, min, max, scale, precision}
  PRIMARY KEY (version, api_name)
);

CREATE TABLE ontology.properties (
  version            text NOT NULL,
  object_type        text NOT NULL,
  api_name           text NOT NULL CHECK (api_name ~ '^[a-z][a-z0-9_]*$'),
  ordinal            smallint NOT NULL,
  display_name       text NOT NULL,
  description        text NOT NULL,
  column_name        text NOT NULL,
  data_type          text NOT NULL
                     CHECK (data_type IN ('text','numeric','integer','boolean','timestamptz','date','jsonb','uuid')),
  semantic_role      text NOT NULL
                     CHECK (semantic_role IN ('identifier','dimension','measure','time','status','evidence','text')),
  unit               text,
  value_type         text,
  is_nullable        boolean NOT NULL DEFAULT false,
  primary_key_ordinal smallint,
  is_filterable      boolean NOT NULL DEFAULT true,
  is_groupable       boolean NOT NULL DEFAULT false,
  is_aggregatable    boolean NOT NULL DEFAULT false,
  sensitivity        text NOT NULL DEFAULT 'internal'
                     CHECK (sensitivity IN ('public','internal','restricted')),
  PRIMARY KEY (version, object_type, api_name),
  UNIQUE (version, object_type, ordinal),
  FOREIGN KEY (version, object_type) REFERENCES ontology.object_types(version, api_name),
  FOREIGN KEY (version, value_type) REFERENCES ontology.value_types(version, api_name)
);

CREATE TABLE ontology.link_types (
  version             text NOT NULL REFERENCES ontology.releases(version),
  api_name            text NOT NULL,
  display_name        text NOT NULL,
  description         text NOT NULL,
  source_object_type  text NOT NULL,
  target_object_type  text NOT NULL,
  cardinality         text NOT NULL
                      CHECK (cardinality IN ('one_to_one','one_to_many','many_to_one','many_to_many')),
  join_mode           text NOT NULL DEFAULT 'shared_property' CHECK (join_mode = 'shared_property'),
  source_properties   text[] NOT NULL,
  target_properties   text[] NOT NULL,
  status              text NOT NULL DEFAULT 'experimental'
                      CHECK (status IN ('experimental','active','deprecated')),
  PRIMARY KEY (version, api_name),
  FOREIGN KEY (version, source_object_type) REFERENCES ontology.object_types(version, api_name),
  FOREIGN KEY (version, target_object_type) REFERENCES ontology.object_types(version, api_name),
  CHECK (cardinality(source_properties) = cardinality(target_properties)
         AND cardinality(source_properties) > 0)
);

CREATE TABLE ontology.terms (
  version         text NOT NULL REFERENCES ontology.releases(version),
  term            text NOT NULL,
  normalized_term text GENERATED ALWAYS AS (lower(btrim(term))) STORED,
  definition      text NOT NULL,
  aliases         text[] NOT NULL DEFAULT '{}',
  domain_key      text NOT NULL,
  PRIMARY KEY (version, term),
  FOREIGN KEY (version, domain_key) REFERENCES ontology.domains(version, domain_key)
);

CREATE TABLE ontology.term_bindings (
  version             text NOT NULL,
  term                text NOT NULL,
  target_kind         text NOT NULL
                      CHECK (target_kind IN ('object_type','property','link_type','value_type','action_type','measure')),
  target_object_type  text,
  target_api_name     text NOT NULL,
  note                text,
  PRIMARY KEY (version, term, target_kind, target_api_name),
  FOREIGN KEY (version, term) REFERENCES ontology.terms(version, term)
);

CREATE TABLE ontology.constraints (
  version      text NOT NULL REFERENCES ontology.releases(version),
  api_name     text NOT NULL,
  domain_key   text NOT NULL,
  object_type  text,
  description  text NOT NULL,
  kind         text NOT NULL CHECK (kind IN ('invariant','guard','rule')),
  enforcement  text NOT NULL
               CHECK (enforcement IN ('write_path','db_constraint','view_predicate','test','doc_only')),
  enforced_by  text NOT NULL,    -- 约束名 / 视图谓词 / 测试文件:行号 / 函数名
  status       text NOT NULL DEFAULT 'active' CHECK (status IN ('active','deprecated')),
  PRIMARY KEY (version, api_name)
);

CREATE TABLE ontology.measures (
  version          text NOT NULL REFERENCES ontology.releases(version),
  api_name         text NOT NULL,
  display_name     text NOT NULL,
  description      text NOT NULL,
  object_type      text NOT NULL,
  aggregation      text NOT NULL CHECK (aggregation IN ('sum','count','min','max')),
  measure_property text,
  filter           jsonb NOT NULL DEFAULT '{}'::jsonb,
  group_by         text[] NOT NULL DEFAULT '{}',
  time_property    text,
  unit_property    text,
  status           text NOT NULL DEFAULT 'experimental',
  PRIMARY KEY (version, api_name),
  FOREIGN KEY (version, object_type) REFERENCES ontology.object_types(version, api_name)
);

CREATE TABLE ontology.question_examples (
  version      text NOT NULL REFERENCES ontology.releases(version),
  id           text NOT NULL,
  domain_key   text NOT NULL,
  question     text NOT NULL,
  intent       text NOT NULL CHECK (intent IN ('answerable','must_clarify','out_of_scope','no_permission')),
  object_type  text,
  query        jsonb,        -- {objectType, filter, groupBy, aggregate, limit}
  expectation  jsonb,        -- {rowCount?, minRows?, answerContains?}
  explanation  text NOT NULL,
  PRIMARY KEY (version, id)
);

CREATE TABLE ontology.release_changes (
  version       text NOT NULL REFERENCES ontology.releases(version),
  seq           integer NOT NULL,
  resource_kind text NOT NULL,
  resource_ref  text NOT NULL,
  change_kind   text NOT NULL CHECK (change_kind IN ('added','changed','removed')),
  summary       text NOT NULL,
  before        jsonb,
  after         jsonb,
  PRIMARY KEY (version, seq)
);

CREATE TABLE ontology.catalog_snapshots (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  captured_at timestamptz NOT NULL DEFAULT now(),
  source_hash text NOT NULL,
  schemas     text[] NOT NULL,
  payload     jsonb NOT NULL
);

CREATE TABLE ontology.proposals (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at  timestamptz NOT NULL DEFAULT now(),
  source      text NOT NULL CHECK (source IN ('discovery','manual')),
  status      text NOT NULL DEFAULT 'candidate'
              CHECK (status IN ('candidate','accepted','rejected','superseded')),
  payload     jsonb NOT NULL,
  evidence    jsonb NOT NULL,
  reviewed_by text,
  reviewed_at timestamptz,
  note        text
);

-- 说明视图：给 agent 的"本体说明表"
CREATE VIEW ontology.v_active_release AS
SELECT p.version, r.released_at, r.previous_version, r.inputs
  FROM ontology.release_pointers p
  JOIN ontology.releases r ON r.version = p.version
 WHERE p.name = 'active';

CREATE VIEW ontology.v_object_type_cards AS
SELECT ot.version, ot.domain_key, ot.api_name, ot.display_name, ot.description,
       ot.status, ot.source_relation, ot.primary_key,
       (SELECT count(*) FROM ontology.properties p
         WHERE p.version = ot.version AND p.object_type = ot.api_name) AS property_count
  FROM ontology.v_active_release a
  JOIN ontology.object_types ot ON ot.version = a.version;

CREATE VIEW ontology.v_term_glossary AS
SELECT t.version, t.term, t.normalized_term, t.definition, t.aliases, t.domain_key,
       array_remove(array_agg(
         CASE WHEN b.target_kind = 'object_type' THEN b.target_api_name
              WHEN b.target_object_type IS NOT NULL THEN b.target_object_type || '.' || b.target_api_name
              ELSE b.target_kind || ':' || b.target_api_name END
         ORDER BY b.target_kind, b.target_api_name), NULL) AS targets
  FROM ontology.terms t
  LEFT JOIN ontology.term_bindings b
    ON b.version = t.version AND b.term = t.term
 WHERE t.version = (SELECT version FROM ontology.v_active_release)
 GROUP BY t.version, t.term, t.normalized_term, t.definition, t.aliases, t.domain_key;
```

索引：各快照表主键已覆盖 `(version, …)` 的前缀；另建
`terms (version, normalized_term)`、`proposals (status, created_at)`、
`release_pointers` 单行足够。需要模糊检索时再评估 `pg_trgm`，不建向量。

## 4. 给 Agent 的"本体说明书"长什么样

`describe('InventoryBalance')` 的返回（由 `v_active_release` + 各表按 version 组装）：

```json
{
  "version": "ont_5f3c9a1e7b2d4c08",
  "domain": "inventory",
  "objectType": "InventoryBalance",
  "displayName": "库存结存",
  "description": "当前在手量，按 (stock_key, warehouse_id, unit) 粒度；不含 __EXTERNAL__。",
  "source": { "relation": "analytics.inventory_balances", "kind": "view", "lineage": ["erp.stock_quantities_current", "erp.stock_quantities"] },
  "status": "active",
  "primaryKey": ["stock_key", "warehouse_id", "unit"],
  "granularity": "每个 (商品, 仓库, 单位) 一行",
  "properties": [
    { "apiName": "stock_key", "displayName": "商品编码", "dataType": "text", "role": "identifier",
      "description": "商品（SKU）业务键。", "isNullable": false, "primaryKeyOrdinal": 1,
      "filterable": true, "groupable": true, "aggregatable": false },
    { "apiName": "warehouse_id", "displayName": "仓库", "dataType": "text", "role": "identifier",
      "description": "仓库 ID；__EXTERNAL__ 表示外部来源，不计入在手量。", "isNullable": false, "primaryKeyOrdinal": 2 },
    { "apiName": "unit", "displayName": "单位", "dataType": "text", "role": "identifier",
      "description": "计量单位（默认 pcs）；不同单位不合并、不可换算。", "isNullable": false, "primaryKeyOrdinal": 3 },
    { "apiName": "on_hand", "displayName": "在手量", "dataType": "numeric", "role": "measure",
      "unit": "pcs", "description": "当前在手数量 = 账本行按 (stock_key, warehouse_id, unit) 求和；排除 __EXTERNAL__。",
      "isNullable": false, "filterable": true, "groupable": false, "aggregatable": true }
  ],
  "links": [
    { "apiName": "movements_of_balance", "source": "InventoryBalance", "target": "InventoryMovement",
      "cardinality": "one_to_many", "join": { "sourceProperties": ["stock_key","warehouse_id","unit"],
      "targetProperties": ["stock_key","warehouse_id","unit"] } },
    { "apiName": "units_of_stock", "source": "InventoryBalance", "target": "InventoryBalance",
      "cardinality": "one_to_many", "join": { "sourceProperties": ["stock_key","warehouse_id"], "targetProperties": ["stock_key","warehouse_id"] },
      "description": "同商品同仓库的不同单位互不换算，需要分别查询。" }
  ],
  "measures": [
    { "apiName": "on_hand_total_by_warehouse", "objectType": "InventoryBalance",
      "aggregation": "sum", "measureProperty": "on_hand", "groupBy": ["warehouse_id"],
      "description": "按仓库汇总在手量（同单位内）。" }
  ],
  "constraints": [
    { "apiName": "unit_no_conversion", "kind": "invariant", "enforcement": "doc_only",
      "description": "不同单位不合并、不可换算；不能把箱折算为 pcs。", "enforcedBy": "docs/domains/inventory.md#口径" },
    { "apiName": "negative_stock_rejected", "kind": "guard", "enforcement": "write_path",
      "description": "任何写入不得使在手量为负。", "enforcedBy": "src/erp/ledgerWrite.ts + tests/invariants" }
  ],
  "terms": [
    { "term": "在手量", "aliases": ["结存", "现有库存", "on hand"], "target": "InventoryBalance.on_hand" }
  ],
  "examples": [
    { "question": "A 仓 SKU-001 pcs 现在有多少？", "intent": "answerable",
      "query": { "objectType": "InventoryBalance", "filter": { "stock_key": { "eq": "SKU-001" }, "warehouse_id": { "eq": "A" }, "unit": { "eq": "pcs" } } } },
    { "question": "一箱等于多少个 pcs？", "intent": "must_clarify",
      "explanation": "单位不可换算，只能分别按单位查询或请用户指定单位。" }
  ],
  "doc": { "path": "docs/domains/inventory.md", "sha256": "…" }
}
```

`query` 返回：

```json
{
  "objectType": "InventoryBalance",
  "objects": [{ "stock_key": "SKU-001", "warehouse_id": "A", "unit": "pcs", "on_hand": 42 }],
  "objectCount": 1, "truncated": false, "nextCursor": null,
  "asOf": "2026-12-15T23:00:00.000Z", "version": "ont_5f3c9a1e7b2d4c08"
}
```

## 5. 元数据服务与工具

模块放 `src/ontology/`（不新建服务进程）：

```
src/ontology/
  metadata/repository.ts    只读 ontology.*（固定 active version 的多次查询）
  metadata/spec.ts          组装 describe 输出（cards / object type spec）
  metadata/cache.ts         进程内 Map<version, Spec>，不可变快照天然可缓存
  query/builder.ts          白名单校验 → 参数化 SQL → RLS 会话
  tools/describe.ts         注册给 Agent 的 describe
  tools/query.ts            query（只读）
  tools/search.ts           业务词 / 描述检索
  tools/catalog.ts          物理 Catalog 与血缘（读最新 catalog_snapshots）
  routes.ts                 HTTP 路由，复用同一套 spec/query
  version.ts                哈希计算与校验（publish 与测试共用）
scripts/publish-ontology.ts 发布脚本（唯一写 ontology.* 的入口）
scripts/discover-catalog.ts 物理 Catalog 抽取（已有）
```

### 5.1 四个只读工具（渐进式披露）

| 工具 | 输入 | 输出 | 何时用 |
| --- | --- | --- | --- |
| `describe` | 无参数 / `{domain}` / `{objectType}` | ① 域与 Object type 索引 ② 域卡片列表 ③ 完整 Object type 说明（上面的 JSON） | 先看目录，再按需展开 |
| `query` | `{objectType, filter?, groupBy?, aggregate?, orderBy?, limit≤200, cursor?}` | Object set（`objects, objectCount, asOf, truncated, nextCursor, version`） | 取数、聚合、复算历史时点 |
| `search` | `{q, kinds?}` | 业务词、Property 描述、示例问题的匹配及目标（Object type / Property / Measure） | 遇到未知业务词先检索，找不到就追问 |
| `catalog` | `{relation?}` | 物理关系、列注释、主键、外键、视图血缘、行数 | 追溯字段来源、回答"数据从哪来" |

- `describe` 必须能**单独回答"有哪些业务对象、各自有什么、怎么关联、哪些规则、有哪些示例"**，不返回业务行；
- `query` 的所有校验都以 active release 的 `properties.is_filterable / is_groupable / is_aggregatable`
  和 `object_types.source_relation` 为准；未声明的 Object type、Property、聚合一律拒绝；
- 工具结果一律带 `version`；HTTP 路由：`GET /api/ontology`（索引）、
  `GET /api/ontology/:domain`、`GET /api/ontology/:objectType`、
  `POST /api/ontology/query`、`GET /api/ontology/search?q=`、`GET /api/ontology/catalog`；
- 权限：路由走既有认证 + capability；元数据本身全局只读，**数据行权限仍由 Object 视图的
  FORCE RLS 在 tenant 会话里执行**；`read_capability` 仅作可见性提示，不作为授权依据；
- `sensitivity=restricted` 的 Property：`describe` 里保留描述但不返回样本值（本来也没有），
  `query` 默认拒绝 select / groupBy，需要显式 capability 才放行。

### 5.2 查询生成与一致性

1. 读 `release_pointers` 得到 `version`（每次请求一次，极小）；
2. 若缓存无该 version，则在一个 `REPEATABLE READ` 只读事务里加载该版本全量 spec 并缓存；
3. 请求内无论多少次查询，**只用这个 version**，不会跨版本混读；
4. `query` 组装：`SELECT <声明列> FROM <source_relation> WHERE <filter> GROUP BY ... LIMIT min(limit,200)+1`，
   标识符来自元数据且经过 `^[a-z_][a-z0-9_]*$` 校验，值全部参数化；
5. 返回时截断多取 1 行用于判断 `truncated`；不下发任意 SQL，不暴露物理表给非声明对象；
6. 缓存无需失效通知：版本指针变了，缓存 key 自然变；旧版本缓存可懒淘汰。

### 5.3 给 Agent 的上下文策略

- 系统提示只注入：**域目录 + Object type 索引（apiName、一句话说明）+ 四个工具说明 + "回答必须带 version 与 asOf"**，
  约几十行；不注入完整 spec，更不注入业务行；
- Agent 需要细节时自己调 `describe`；遇到业务词调 `search`；取数调 `query`；
- `ContextCompiler` 的 `working_context` 不再直读 `erp.stock_balances_current`，改为通过 `describe/query`（或同一 spec 仓库）；
- 黄金规则：**describe 不命中 → 不猜；search 无结果 → 追问；query `truncated=true` → 结论必须声明不是全量。**

## 6. 元数据管理（生命周期与职责）

```
Discover → Propose → Review → Author → Publish → Serve → Verify → Deprecate / Rollback
  物理扫描   候选提案   人审通过   git 声明   快照发布   只读服务   漂移+golden   状态/指针
```

| 阶段 | 输入 | 产出 | 谁做 | 是否进运行时 |
| --- | --- | --- | --- | --- |
| Discover | `pg_catalog` / `information_schema` | `catalog_snapshots` 快照；候选 Object type / Property / Link / Term（带 `evidence`） | `discover-catalog.ts`（确定性）+ 可选离线草拟 | Catalog 快照可读；候选否 |
| Propose | 发现结果、DDL、注释、测试、文档行号 | `ontology.proposals`（`status='candidate'`，含证据） | 脚本/离线 LLM | 否 |
| Review | proposals | accepted / rejected + 备注 | 人 | 否 |
| Author | 评审结论 | 修改视图 DDL、`src/ontology/domains/*.ts`、`docs/domains/*.md`、golden 问题 | 工程师（PR 评审） | 否 |
| Publish | git 产物 | 新 `releases` + 全量快照 + `release_changes` + 切 `active` 指针 | `publish-ontology.ts`（owner 连接，单事务） | 是 |
| Serve | active release | `describe/query/search/catalog` | runtime（只读） | 是 |
| Verify | active release + 账本 | 契约测试、漂移测试、golden 回归、无权限/未知词用例 | CI（`npm run verify`） | — |
| Deprecate | 新版本把 `status` 置 `deprecated` | 一个版本提示弃用，下一版本才移除；历史版本保留 | 工程师 | 是 |
| Rollback | 旧版本指针 | `release_pointers.version` 指回旧版（要求底层视图兼容） | 发布脚本 | 是 |

**发布规则（写进 publish 脚本与测试）**：

1. 禁止手写 SQL 直接改 `ontology.*` 定义表；唯一写入口是 `scripts/publish-ontology.ts`；
2. 发布前校验：视图存在且 `security_invoker`、只授 SELECT；`properties` 与视图列一一对应（名称/顺序/类型/nullable 一致，恒等映射）；`primary_key` 与属性主键序号一致；Link 两端属性存在、类型一致、基数合法；`measures` 引用的属性可聚合；`constraints` / `question_examples` 引用的对象存在；所有视图列有中文注释；`terms` 的绑定目标存在；
3. 计算 `version = 'ont_' + sha256(canonical({viewDdlHash, declarations, docsHash}))[0..15]`；内容未变则**不产生新版本**；
4. 新版本与 active 快照逐资源 diff，写入 `release_changes`；同事务插入 `releases`、全量快照、切指针；
5. 漂移门禁：测试重算当前 git 产物的哈希，与 `v_active_release.version` 比较，不等则失败（"改了声明/文档/视图没发布"直接红）。

**分支与评审**：v1 用 git 分支 + PR 替代 Palantir 的 Ontology Branching；
不在 PG 里做运行时分支。`proposals` 只是评审台账，不参与 `describe/query`。
将来若需要业务人员在 UI 中编辑本体，再考虑 Ontology Manager 式编辑与 Proposal 合并，
把作者态从 git 切到数据库（届时也要改为"编辑草稿 → 校验 → 生成发布快照"同构流程）。

## 7. 安全、不可变与审计

- **写边界**：`ontology.*` 属 owner；`REVOKE ALL` 后只 `GRANT SELECT` 给
  `app_tenant_runtime, app_readonly_analytics`；`INSERT/UPDATE/DELETE` 不授任何运行角色；
- **不可变**：`releases`、快照定义表、`release_changes`、`catalog_snapshots` 挂
  `platform.forbid_append_only_mutation()` 触发器（禁止 UPDATE/DELETE）；
  `release_pointers` 仅一行、允许 UPDATE 但禁止 DELETE，并只允许切换到 `releases` 中存在的版本；
- **无业务数据**：元数据表不含库存行、单据、个人信息；样本值不落表；`sensitivity` 只是声明；
- **无 RLS 的理由与条件**：定义是平台全局，不含 `tenant_id`，租户隔离在 Object 视图层执行；
  一旦出现租户定制定义，必须加 `tenant_id`（null=全局）与 FORCE RLS 策略；
- **审计**：`releases.inputs` 记录视图 DDL / 声明 / 文档哈希；`release_changes` 记录每次增改删；
  Agent 回答与上下文快照都带 `version`，事后可回放到具体定义版本（结合账本双时态）；
- **注入面**：`describe` 的文本来自 git 评审过的声明/注释/文档，不来自模型输出与业务输入；
  `query` 不接受 SQL、不接受非声明标识符；`limit` 服务端硬上限 200。

## 8. 落地步骤与验收

> 进度（2026-12-15）：
> **M1 已完成** —— `migrations/0027_ontology_metadata.sql`（已应用到开发库：16 张表 + 3 个说明视图）
> 与 `tests/ontology.metadata.test.ts`（5 条契约测试）。
> **M2 已完成** —— `src/ontology/domains/inventory.ts`、`docs/domains/inventory.md`、
> `src/ontology/{types,canonical,publish}.ts`、`scripts/publish-ontology.ts`、
> `tests/ontology.publish.test.ts`；开发库首版 `ont_07a3cb56bd37beec`（2 Object type / 17 Property /
> 5 Link / 9 Term / 5 Measure / 7 Constraint / 10 示例问题）。
> **M3 已完成** —— `src/ontology/{queryable,errors}.ts`、`src/ontology/metadata/*`、
> `src/ontology/query/builder.ts`、`src/ontology/tools/*`、`src/web/ontologyRoutes.ts`、
> `packages/capability/src/builtins/ontology.ts`（四个 L0 能力 `ontology.describe/query/search/catalog`）、
> `tests/ontology.service.test.ts`（12 条契约测试）；`ContextCompiler` 的 `working_context`
> 已改为经本体 `InventoryBalance` 查询，快照记录真实 `ontologyVersion`。

M3 实现注记：

- 元数据每次请求只读一次 `release_pointers`，快照按 version 缓存在进程内（`Map<version, Spec>`）；
  未命中时加载快照 + 视图传递依赖血缘（`lineage`），缓存不失效、旧版本按需保留；
- `query` 所有校验以 active release 的 `is_filterable / is_groupable / is_aggregatable / sensitivity`
  为准：未声明 Object type / Property、非法操作符、`limit` 不在 1..200、`restricted` 属性一律拒绝；
  标识符正则校验后加双引号，值全部参数化，`limit+1` 判断 `truncated`，cursor 为 base64url 偏移；
- 响应固定带 `version` 与 `asOf`；数值字段归一为 JSON number，时间统一 ISO 字符串；
- `catalog` 只读最近的 `ontology.catalog_snapshots`（尚未写入时返回空列表，不现场扫描库）；
- 四个工具同时注册为 `world.capability_registry` 的 L0 能力（tool 名 `ontology_describe` 等），
  复用既有认证 + `erp.inventory.read`；数据行权限仍由 Object 视图的租户谓词 + FORCE RLS 收口；
- `ContextCompiler` 不再直读 `erp.stock_balances_current`：在租户事务内经同一 spec/query builder
  读取 `InventoryBalance`，保留 `world:read:erp` scope 门禁；未发布本体时不预载余额，
  以 `ontology-v1` 占位版本保持既有快照哈希可复算。

M2 实现注记：

- 版本输入三元组：`viewDdlHash`（来源视图及其**传递依赖视图的 DDL 闭包**，口径变更即变版本）、
  `declarationsHash`（归一化快照，不含文档哈希）、`docsHash`（域文档内容哈希）；
- 视图列在 `information_schema` 中 nullable 恒为 YES：发布校验强制「列名/顺序/类型一致」，
  声明 `isNullable` 可严于视图（仅当视图列 NOT NULL 时禁止声明为可空）；
- `term_bindings` 随业务词一起参与 diff，变更以 `resource_kind='term'` 记录；
  `question_example.query.aggregate` 形态为 `[{ op, property?, as? }]`，`op ∈ sum/count/min/max`；
- 发布事务使用 advisory lock + 指针行 `FOR UPDATE`；内容与历史版本一致时只切换指针（回滚），
  校验失败不写任何行。

| 步骤 | 内容 | 验收（先红后绿） |
| --- | --- | --- |
| M1 迁移 | `migrations/0027_ontology_metadata.sql`：schema、16 张表、说明视图、中文 COMMENT、append-only 触发器、授权 | 元数据契约测试：表/列存在且有中文注释；运行时角色只 SELECT；UPDATE/DELETE 被拒；release 指针仅 active |
| M2 声明与发布 | `src/ontology/domains/inventory.ts`、`docs/domains/inventory.md`、`scripts/publish-ontology.ts` | 首次发布生成 `ont_…`；`properties` 与 `analytics.inventory_movements` / `inventory_balances` 列逐一对齐；余额与 `erp.stock_balances_current` 逐键一致 |
| M3 服务与工具 | `src/ontology/` 仓库/spec/query builder/路由；Agent 注册四个工具；`ContextCompiler` 切走直读 SQL | `GET /api/ontology` 返回索引；`describe('InventoryBalance')` 结构完整；`query` 拒绝未声明字段与 >200；跨租户 0 行；缓存按 version |
| M4 管理闭环 | 发现候选写 proposals；漂移测试；8–10 条 golden 问题 + 未知词/无权限/must_clarify 用例 | `npm run verify` 全绿；手工改文档不改声明不发布 → 漂移测试红；发布后 version 必变 |
| M5（可选） | `action_types` 接 Phase 2 既有 COMMAND 声明外壳；指标扩展 | 只读声明，无新写路径；Action 仍走既有命令 |

golden 问题示例（`question_examples` 与测试共用）：

1. "A 仓 SKU-001 pcs 现在有多少？" → `InventoryBalance` 单行；
2. "按仓库汇总在手量" → `InventoryBalance` groupBy warehouse_id sum(on_hand)；
3. "上个月所有入库流水" → `InventoryMovement` filter posting_type=receipt + as_of_eff 区间；
4. "某笔调拨的两条腿" → `InventoryMovement` filter correlation_id（Link `sibling_legs` 只描述怎么查）；
5. "一箱等于多少 pcs？" → must_clarify（单位不可换算）；
6. "在手量包含 __EXTERNAL__ 吗？" → 文档/约束回答"不含"；
7. "你看一下我们的客户表" → 无此 Object type，先 search 再说明不在域内；
8. "给我查一下成本价" → 未声明 Property，拒绝并说明范围。

## 9. 明确不做

- 不做 Palantir 式 UI 建模、运行时分支/Proposal 合并（v1 用 git PR）；
- 不做图存储/图遍历、不做 embedding 向量检索、不做独立元数据服务进程；
- 不做 `interfaces`（共享形状）、`object sets` 持久化、自定义安全标记；
- 不把业务数据、样本值、PII 放进元数据；
- 不让 Agent 写元数据、不让元数据表成为写路径；
- 不把口径公式复制进 `measures`：`measures` 只存"对象 + 白名单聚合 + 过滤条件 + 分组"的配方。
