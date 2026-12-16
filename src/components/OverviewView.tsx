import { ArrowRight, CheckCircle2, ShieldAlert } from 'lucide-react';
import { MILESTONES } from '../ontology/seedData';
import type { OntologyRelease } from '../ontology/types';
import type { NavViewId } from './Sidebar';

interface OverviewViewProps {
  activeRelease: OntologyRelease;
  onNavigate: (view: NavViewId) => void;
  onOpenObjectType: (apiName: string) => void;
}

const BOUNDARY_ROWS = [
  {
    is: '本体定义的只读服务态（TBox：Object / Property / Link / Action / Term / Constraint / Measure / 示例问题）',
    isNot: '业务事实表（ABox），不存库存数量、单据、订单或任何 PII',
  },
  {
    is: '声明、注释、视图 DDL、域文档的结构化编译产物',
    isNot: '手工维护的第二份口径；公式仍只在视图 SQL 与迁移脚本里',
  },
  {
    is: '带版本、可 diff、可回滚的不可变发布快照（ont_<16hex>）',
    isNot: '运行时可变配置；禁止运行时改定义或原地 upsert',
  },
  {
    is: 'Agent 的业务说明书 + 白名单查询入口元数据',
    isNot: '权限模型（租户数据行隔离仍由 capability + FORCE RLS 执行）',
  },
  {
    is: '纯 PostgreSQL 关系表 + 说明视图，单库零新组件',
    isNot: '图数据库、向量库或独立元数据中间件进程',
  },
];

const EXPLICIT_NON_GOALS = [
  '不做 Palantir 式 UI 建模、运行时分支或 Proposal 自动合并（v1 以 git PR 为唯一评审流）',
  '不做图存储/图遍历、不做 embedding 向量检索、不新建独立元数据服务进程（铁律 12）',
  '不做 interfaces（共享形状）、object sets 持久化或自定义安全标记体系',
  '不把业务数据、样本值、PII 写入元数据表；sensitivity 仅作字段策略声明',
  '不让 Agent 写元数据，不让 ontology.* 成为任何写路径的入口',
  '不把口径公式复制进 measures：指标表只存对象 + 白名单聚合 + 过滤条件 + 分组配方',
];

const ARCH_LAYERS = [
  {
    step: '01',
    title: 'Authoring（git 唯一作者态）',
    role: '唯一可写源头',
    items: [
      'migrations/*.sql（视图 DDL + 中文 COMMENT）',
      'src/ontology/domains/*.ts（对象 / 属性 / 关系 / 词表 / 约束 / 指标）',
      'docs/domains/*.md（业务口径文档）',
      'reports/ontology/*（discover-catalog 物理扫描快照）',
    ],
    bridge: 'scripts/publish-ontology.ts（校验 → 编译 → SHA-256 哈希 → 单事务快照发布）',
  },
  {
    step: '02',
    title: 'Serving（PG schema: ontology 不可变快照）',
    role: '只追加 · 只读 SELECT',
    items: [
      'releases / release_pointers / release_changes / catalog_snapshots',
      'domains / object_types / properties / value_types / link_types / action_types',
      'terms(mapped/unmapped) / constraints / measures / diagnostic_playbooks / examples',
      'v_active_release / v_object_type_cards / v_term_glossary',
    ],
    bridge: '每次请求读一次 release_pointers，按 active version 进程内缓存全量 Spec',
  },
  {
    step: '03',
    title: 'Runtime（src/ontology 进程内模块）',
    role: '零新服务进程',
    items: [
      'metadataRepository → spec 组装 → Map<version, Spec> 缓存',
      'query/builder.ts（白名单校验 → asOfEff 历史复算下推 → 参数化 SQL → FORCE RLS）',
      '四个 L0 只读工具：describe / query / search（含未建模概念消歧）/ catalog',
      'HTTP 路由 /api/ontology/* 与 ContextCompiler 复用同一仓库',
    ],
    bridge: 'Agent / Web / ContextCompiler 按需渐进披露，回答强制附带 version 与 asOf',
  },
];

export function OverviewView({
  activeRelease,
  onNavigate,
  onOpenObjectType,
}: OverviewViewProps) {
  const { snapshot, version, releasedAt } = activeRelease;

  return (
    <div className="space-y-8">
      {/* Executive summary strip */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 lg:p-8">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-6">
          <div className="max-w-3xl space-y-3">
            <div className="text-xs font-medium text-slate-500 flex flex-wrap items-center gap-2">
              <span>设计稿 · 2026-12-15</span>
              <span aria-hidden="true">/</span>
              <span>唯一写真相：erp.inventory_postings</span>
              <span aria-hidden="true">/</span>
              <span>单库零新组件（铁律 12）</span>
            </div>
            <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-900">
              本体元数据服务设计（OMS-lite）
            </h1>
            <p className="text-sm lg:text-base text-slate-600 leading-relaxed">
              作者态在 <code className="text-slate-900 font-medium">git</code>（迁移 DDL + 域声明 + 域文档），服务态在{' '}
              <code className="text-slate-900 font-medium">ontology.*</code> 的不可变发布快照，运行态只读。Agent 通过{' '}
              <code className="text-blue-700 font-medium">describe / query / search / catalog</code>{' '}
              四个只读工具按需、渐进地获取业务语义与数据，不再靠 grep 代码或猜表结构。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('sandbox')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <span>运行只读工具台</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('objects')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <span>浏览对象说明书</span>
            </button>
          </div>
        </div>

        {/* Clean tabular metric strip (no nested boxes, hairline top divider) */}
        <div className="mt-6 pt-6 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-x-5 gap-y-4">
          {[
            { label: '生效版本', value: version, mono: true, wide: true },
            { label: '对象 / 属性', value: `${snapshot.objectTypes.length} / ${snapshot.properties.length}`, mono: false, wide: false },
            { label: '关系类型', value: `${snapshot.linkTypes.length} 条`, mono: false, wide: false },
            {
              label: '词表 / 消歧',
              value: `${snapshot.terms.filter((t) => t.bindingStatus === 'mapped').length} / ${snapshot.terms.filter((t) => t.bindingStatus === 'unmapped_concept').length}`,
              mono: false,
              wide: false,
            },
            { label: '归因套路', value: `${snapshot.playbooks.length} 套`, mono: false, wide: false },
            { label: '动作守卫', value: `${snapshot.actionTypes.length} 个`, mono: false, wide: false },
            { label: '约束 / 示例', value: `${snapshot.constraints.length} / ${snapshot.questionExamples.length}`, mono: false, wide: false },
          ].map((metric) => (
            <div key={metric.label} className={`min-w-0 ${metric.wide ? 'col-span-2 sm:col-span-2 lg:col-span-2' : ''}`}>
              <div className="text-xs text-slate-500">{metric.label}</div>
              <div
                className={`mt-1 text-base font-semibold text-slate-900 tabular-nums ${
                  metric.mono ? 'font-mono text-sm text-blue-700 whitespace-nowrap' : ''
                }`}
                title={metric.value}
              >
                {metric.value}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* v1.1 Agent Business Understanding Enhancements */}
      <section aria-labelledby="enhancements-heading" className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
          <div>
            <h2 id="enhancements-heading" className="text-base font-semibold text-slate-900">
              Agent 业务理解力补强（v1.1 · 纯 PG 零新组件）
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              在不突破铁律 12（只读、零图库/向量库、不可变快照）前提下，补齐概念边界、多步归因、历史复算与动作守卫四项能力
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('objects')}
              className="text-blue-700 hover:underline whitespace-nowrap"
            >
              查看归因套路与消歧 →
            </button>
            <span aria-hidden="true" className="text-slate-300">|</span>
            <button
              type="button"
              onClick={() => onNavigate('sandbox')}
              className="text-blue-700 hover:underline whitespace-nowrap"
            >
              实测 asOfEff 复算 →
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {[
            {
              index: '01.',
              title: '未建模概念边界消歧',
              meta: 'terms · unmapped_concept',
              body: '显式录入可售库存、在途库存、预占库存、成本价等高频混淆词，search 命中时直接给出与 on_hand 的口径差异与追问话术。',
            },
            {
              index: '02.',
              title: '多步业务归因 Playbook',
              meta: 'diagnostic_playbooks',
              body: '沉淀库存突降归因、历史结存核对、调拨可行性预检 3 套版本化排查路径，指导 Agent 跨表串联查因并闭环汇报。',
            },
            {
              index: '03.',
              title: '受控历史时点复算下推',
              meta: 'query · asOfEff CTE',
              body: 'InventoryBalance 支持传入 ISO 时间戳 asOfEff，在数据库 CTE 层按 as_of_eff <= $1 截断求和，绕开 limit=200 行截断天花板。',
            },
            {
              index: '04.',
              title: '动作前置守卫联动声明',
              meta: 'action_types × constraints',
              body: '启用 PostInventoryReceipt 与 PostInventoryTransfer 只读声明外壳，关联负库存守卫与补救建议，让 Agent 理解写业务规则。',
            },
          ].map((item) => (
            <div key={item.index} className="border border-slate-200 rounded-lg p-4 bg-slate-50/50 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs font-mono">
                <span className="font-semibold text-blue-700">{item.index}</span>
                <span className="text-slate-500 truncate">{item.meta}</span>
              </div>
              <h3 className="text-sm font-semibold text-slate-900">{item.title}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">{item.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Three OMS core takeaways */}
      <section aria-labelledby="principles-heading" className="space-y-4">
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="principles-heading" className="text-lg font-semibold text-slate-900">
            Palantir OMS 的三条核心启示
          </h2>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            发布于 {releasedAt.slice(0, 10)}
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              index: '01.',
              title: '定义是服务',
              body: '把散落在 SQL 注释、代码声明和 Markdown 中的业务口径编译为可编程查询的元数据服务，Agent 无需翻源码即可拿到完整语义。',
            },
            {
              index: '02.',
              title: '类型与实例分离',
              body: 'TBox（对象/属性/关系/约束）放在平台全局只读的 ontology.*，ABox（业务行）仍留在受 FORCE RLS 隔离的 analytics.* 视图与账本中。',
            },
            {
              index: '03.',
              title: '定义必须可版本化',
              body: '按 ont_<16hex> 追加不可变快照而非原地 upsert：同版本全表一致、回滚只需切指针、版本变更 diff 可自动计算并留痕。',
            },
          ].map((p) => (
            <div
              key={p.index}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-2"
            >
              <div className="text-xs font-mono font-semibold text-blue-700">{p.index}</div>
              <h3 className="text-base font-semibold text-slate-900">{p.title}</h3>
              <p className="text-sm text-slate-600 leading-relaxed">{p.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Layered architecture flow */}
      <section aria-labelledby="arch-heading" className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 id="arch-heading" className="text-lg font-semibold text-slate-900">
              三层分层架构（Authoring → Serving → Runtime）
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              单向确定性编译链路，杜绝运行时漂移与第二份口径
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs text-slate-600">
            <button
              type="button"
              onClick={() => onOpenObjectType('InventoryBalance')}
              className="text-blue-700 hover:underline font-mono whitespace-nowrap"
            >
              查看 InventoryBalance →
            </button>
            <span aria-hidden="true" className="text-slate-300">|</span>
            <button
              type="button"
              onClick={() => onOpenObjectType('InventoryMovement')}
              className="text-blue-700 hover:underline font-mono whitespace-nowrap"
            >
              查看 InventoryMovement →
            </button>
          </div>
        </div>

        <div className="space-y-4">
          {ARCH_LAYERS.map((layer, idx) => (
            <div key={layer.step}>
              <div className="border border-slate-200 rounded-lg p-4 lg:p-5 bg-slate-50/60">
                <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-mono text-xs font-semibold text-blue-700">
                      {layer.step}.
                    </span>
                    <h3 className="text-base font-semibold text-slate-900">{layer.title}</h3>
                  </div>
                  <span className="text-xs font-medium text-slate-500">{layer.role}</span>
                </div>
                <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1.5 text-sm text-slate-700">
                  {layer.items.map((item) => (
                    <li key={item} className="font-mono text-xs leading-6 text-slate-700 truncate" title={item}>
                      · {item}
                    </li>
                  ))}
                </ul>
              </div>
              {idx < ARCH_LAYERS.length - 1 && (
                <div className="flex items-center gap-3 px-4 py-2 text-xs text-slate-600">
                  <span className="font-mono text-blue-600 font-semibold">↓</span>
                  <span>{layer.bridge}</span>
                </div>
              )}
              {idx === ARCH_LAYERS.length - 1 && (
                <div className="flex items-center gap-3 px-4 pt-2.5 text-xs text-slate-600">
                  <span className="font-mono text-blue-600 font-semibold">→</span>
                  <span>{layer.bridge}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Boundary matrix + Explicit Non-Goals */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">设计边界：是什么 / 不是什么</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-5 w-1/2">是（OMS-lite 职责）</th>
                  <th className="py-3 px-5 w-1/2">不是（严格排除）</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {BOUNDARY_ROWS.map((row) => (
                  <tr key={row.is} className="align-top hover:bg-slate-50/70">
                    <td className="py-3 px-5 text-slate-800 leading-relaxed">{row.is}</td>
                    <td className="py-3 px-5 text-slate-600 leading-relaxed">{row.isNot}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-slate-600 shrink-0" />
            <h2 className="text-base font-semibold text-slate-900">明确不做（红线约束）</h2>
          </div>
          <ul className="divide-y divide-slate-200 text-sm text-slate-700">
            {EXPLICIT_NON_GOALS.map((item, idx) => (
              <li key={item} className="py-2.5 first:pt-0 last:pb-0 flex gap-3 leading-relaxed">
                <span className="font-mono text-xs text-slate-400 tabular-nums mt-0.5 shrink-0">
                  0{idx + 1}
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Milestones M1-M5 */}
      <section aria-labelledby="milestones-heading" className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h2 id="milestones-heading" className="text-base font-semibold text-slate-900">
            落地里程碑与验收状态（M1–M5）
          </h2>
          <span className="text-xs text-slate-500">
            截至 2026-12-15 · M1 / M2 / M3 已验收，M4 进行中
          </span>
        </div>
        <div className="divide-y divide-slate-200">
          {MILESTONES.map((m) => (
            <div
              key={m.id}
              className="px-6 py-4 flex flex-col md:flex-row md:items-start gap-4 hover:bg-slate-50/70 transition-colors"
            >
              <div className="w-44 shrink-0">
                <div className="text-sm font-semibold text-slate-900">{m.title}</div>
                <div className="mt-1 flex items-center gap-1.5 text-xs">
                  {m.status === '已完成' ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span className="font-medium text-emerald-700">{m.status}</span>
                    </>
                  ) : m.status === '进行中' ? (
                    <span className="font-medium text-blue-700">{m.status}</span>
                  ) : (
                    <span className="font-medium text-slate-500">{m.status}</span>
                  )}
                </div>
              </div>
              <div className="flex-1 min-w-0 space-y-2">
                <p className="text-sm text-slate-700 leading-relaxed">{m.summary}</p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 font-mono">
                  {m.deliverables.map((d, i) => (
                    <span key={d} className="inline-flex items-center gap-2">
                      {i > 0 && <span aria-hidden="true">·</span>}
                      <span>{d}</span>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
