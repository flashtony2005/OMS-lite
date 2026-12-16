/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useState } from 'react';
import { Menu } from 'lucide-react';
import { GovernanceView } from './components/GovernanceView';
import { ObjectExplorerView } from './components/ObjectExplorerView';
import { OverviewView } from './components/OverviewView';
import { SchemaView } from './components/SchemaView';
import { NAV_ITEMS, Sidebar, type NavViewId } from './components/Sidebar';
import { ToolSandboxView } from './components/ToolSandboxView';
import {
  checkAuthoringDrift,
  computeAuthoringHashes,
  publishNewRelease,
} from './ontology/engine';
import {
  createSeedReleases,
  INITIAL_AUTHORING_STATE,
  INITIAL_PROPOSALS,
} from './ontology/seedData';
import type {
  AuthoringState,
  OntologyProposal,
  OntologyQueryRequest,
  OntologyRelease,
  ProposalStatus,
} from './ontology/types';

const STORAGE_KEY = 'oms_lite_workbench_state_v2';

interface PersistedState {
  releases: OntologyRelease[];
  activeVersion: string;
  authoring: AuthoringState;
  proposals: OntologyProposal[];
}

function loadInitialState(): PersistedState {
  const seed = createSeedReleases(computeAuthoringHashes);
  const fallback: PersistedState = {
    releases: seed.releases,
    activeVersion: seed.activeVersion,
    authoring: INITIAL_AUTHORING_STATE,
    proposals: INITIAL_PROPOSALS,
  };

  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    if (
      Array.isArray(parsed.releases) &&
      parsed.releases.length > 0 &&
      Array.isArray(parsed.releases[0]?.snapshot?.playbooks) &&
      typeof parsed.activeVersion === 'string' &&
      parsed.authoring &&
      Array.isArray(parsed.proposals)
    ) {
      return {
        releases: parsed.releases,
        activeVersion: parsed.activeVersion,
        authoring: parsed.authoring,
        proposals: parsed.proposals,
      };
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [state, setState] = useState<PersistedState>(loadInitialState);
  const [activeView, setActiveView] = useState<NavViewId>('overview');
  const [selectedObjectType, setSelectedObjectType] = useState<string>('InventoryBalance');
  const [tenantId, setTenantId] = useState<string>('tenant_acme');
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);
  const [queuedQuery, setQueuedQuery] = useState<{
    query: OntologyQueryRequest;
    label: string;
  } | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota failures
    }
  }, [state]);

  const activeRelease = useMemo(
    () =>
      state.releases.find((r) => r.version === state.activeVersion) ??
      state.releases[0],
    [state.releases, state.activeVersion]
  );

  const drift = useMemo(
    () => checkAuthoringDrift(state.authoring, activeRelease),
    [state.authoring, activeRelease]
  );

  const candidateCount = useMemo(
    () => state.proposals.filter((p) => p.status === 'candidate').length,
    [state.proposals]
  );

  const currentNavMeta =
    NAV_ITEMS.find((item) => item.id === activeView) ?? NAV_ITEMS[0];

  const handlePublish = (notes: string): { ok: boolean; message: string } => {
    const result = publishNewRelease(
      state.authoring,
      state.releases,
      state.activeVersion,
      notes
    );
    if (!result.ok || !result.release) {
      return { ok: false, message: result.error ?? '发布校验失败。' };
    }
    const published = result.release;
    if (result.reusedExisting) {
      setState((prev) => ({
        ...prev,
        activeVersion: published.version,
      }));
      return {
        ok: true,
        message: `作者态哈希与已有快照 ${published.version} 一致，未产生冗余新版本，已确保 active 指针指向该版本。`,
      };
    }
    setState((prev) => ({
      ...prev,
      releases: [published, ...prev.releases],
      activeVersion: published.version,
    }));
    return {
      ok: true,
      message: `发布成功：新不可变快照 ${published.version} 已写入 releases 并切换 active 指针（记录 ${published.changes.length} 项 diff）。`,
    };
  };

  const handleRollback = (targetVersion: string) => {
    setState((prev) => ({
      ...prev,
      activeVersion: targetVersion,
    }));
  };

  const handleReviewProposal = (
    id: number,
    status: ProposalStatus,
    note: string
  ) => {
    setState((prev) => ({
      ...prev,
      proposals: prev.proposals.map((p) =>
        p.id === id
          ? {
              ...p,
              status,
              note,
              reviewedBy: 'reviewer@erp',
              reviewedAt: new Date().toISOString(),
            }
          : p
      ),
    }));
  };

  const handleResetDemo = () => {
    const seed = createSeedReleases(computeAuthoringHashes);
    setState({
      releases: seed.releases,
      activeVersion: seed.activeVersion,
      authoring: INITIAL_AUTHORING_STATE,
      proposals: INITIAL_PROPOSALS,
    });
  };

  const handleOpenObjectType = (apiName: string) => {
    setSelectedObjectType(apiName);
    setActiveView('objects');
  };

  const handleRunQueryInSandbox = (query: OntologyQueryRequest, label: string) => {
    setQueuedQuery({ query, label });
    setActiveView('sandbox');
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <Sidebar
        activeView={activeView}
        onSelectView={setActiveView}
        activeVersion={activeRelease.version}
        hasDrift={drift.hasDrift}
        candidateCount={candidateCount}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean single-row workspace top bar */}
        <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="打开导航菜单"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="font-semibold text-slate-500 whitespace-nowrap">OMS-lite</span>
              <span aria-hidden="true" className="text-slate-300">/</span>
              <span className="font-semibold text-slate-900 truncate">
                {currentNavMeta.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-5 shrink-0">
            <div className="hidden sm:flex items-center gap-2 text-xs font-mono text-slate-600 whitespace-nowrap">
              <span className="text-slate-400">active:</span>
              <span className="text-slate-900 font-semibold">{activeRelease.version}</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className={drift.hasDrift ? 'text-rose-700 font-semibold' : 'text-emerald-700'}>
                {drift.hasDrift ? '漂移待发布' : '无漂移'}
              </span>
            </div>

            {activeView !== 'sandbox' ? (
              <button
                type="button"
                onClick={() => setActiveView('sandbox')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  activeView === 'overview'
                    ? 'text-slate-700 bg-white border border-slate-300 hover:bg-slate-50'
                    : 'text-white bg-blue-600 hover:bg-blue-700'
                }`}
              >
                打开只读工具台
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveView('governance')}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                管理发布快照
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
          {activeView === 'overview' && (
            <OverviewView
              activeRelease={activeRelease}
              onNavigate={setActiveView}
              onOpenObjectType={handleOpenObjectType}
            />
          )}

          {activeView === 'objects' && (
            <ObjectExplorerView
              activeRelease={activeRelease}
              selectedObjectType={selectedObjectType}
              onSelectObjectType={setSelectedObjectType}
              onRunQueryInSandbox={handleRunQueryInSandbox}
            />
          )}

          {activeView === 'sandbox' && (
            <ToolSandboxView
              activeRelease={activeRelease}
              tenantId={tenantId}
              onTenantChange={setTenantId}
              initialQueryRequest={queuedQuery}
              onClearInitialQuery={() => setQueuedQuery(null)}
            />
          )}

          {activeView === 'schema' && <SchemaView />}

          {activeView === 'governance' && (
            <GovernanceView
              releases={state.releases}
              activeVersion={state.activeVersion}
              authoring={state.authoring}
              proposals={state.proposals}
              onUpdateAuthoring={(next) =>
                setState((prev) => ({ ...prev, authoring: next }))
              }
              onPublish={handlePublish}
              onRollback={handleRollback}
              onReviewProposal={handleReviewProposal}
              onResetDemo={handleResetDemo}
            />
          )}
        </main>
      </div>
    </div>
  );
}
