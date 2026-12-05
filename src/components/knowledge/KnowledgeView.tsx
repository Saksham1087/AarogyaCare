import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Check, History, Plus, RotateCcw, Search, Sparkles, X } from 'lucide-react';
import type {
  ImprovementProposal,
  KnowledgeDoc,
  KnowledgeVersion,
} from '../../types';
import { api } from '../../api';
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  Input,
  Select,
} from '../ui';

interface KnowledgeViewProps {
  documents: KnowledgeDoc[];
  versions: KnowledgeVersion[];
  proposals: ImprovementProposal[];
  onRefresh: () => void;
}

export const KnowledgeView: React.FC<KnowledgeViewProps> = ({
  documents,
  versions,
  proposals,
  onRefresh,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDocId, setSelectedDocId] = useState<string | null>(documents[0]?.id ?? null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);

  const [docTitle, setDocTitle] = useState('');
  const [docCategory, setDocCategory] = useState<KnowledgeDoc['category']>('policies');
  const [docContent, setDocContent] = useState('');
  const [docKeywords, setDocKeywords] = useState('');
  const [savingDoc, setSavingDoc] = useState(false);

  const [analyzing, setAnalyzing] = useState(false);
  const [busyProposalId, setBusyProposalId] = useState<string | null>(null);
  const [rollbackTargetVersion, setRollbackTargetVersion] = useState<number | null>(null);
  const [rollingBack, setRollingBack] = useState(false);
  const [banner, setBanner] = useState<{ type: 'error' | 'info'; text: string } | null>(null);

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return documents;
    return documents.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        d.content.toLowerCase().includes(q) ||
        d.keywords.some((k) => k.toLowerCase().includes(q))
    );
  }, [documents, searchQuery]);

  const selectedDoc = useMemo(
    () => (isCreatingNew ? null : documents.find((d) => d.id === selectedDocId) ?? documents[0] ?? null),
    [documents, selectedDocId, isCreatingNew]
  );

  // Keep editor synced when selecting an article or refreshing from server
  useEffect(() => {
    if (isCreatingNew) return;
    if (selectedDoc) {
      setDocTitle(selectedDoc.title);
      setDocCategory(selectedDoc.category);
      setDocContent(selectedDoc.content);
      setDocKeywords(selectedDoc.keywords.join(', '));
    }
  }, [selectedDoc, isCreatingNew]);

  const handleStartNewArticle = () => {
    setIsCreatingNew(true);
    setDocTitle('');
    setDocCategory('policies');
    setDocContent('');
    setDocKeywords('');
  };

  const handleSelectArticle = (doc: KnowledgeDoc) => {
    setIsCreatingNew(false);
    setSelectedDocId(doc.id);
  };

  const handleSaveArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docTitle.trim() || !docContent.trim()) {
      setBanner({ type: 'error', text: 'Enter both a title and an approved answer.' });
      return;
    }
    setSavingDoc(true);
    setBanner(null);
    try {
      const res = await api.saveKnowledgeDoc({
        id: isCreatingNew ? undefined : selectedDoc?.id,
        title: docTitle.trim(),
        category: docCategory,
        content: docContent.trim(),
        keywords: docKeywords
          .split(',')
          .map((k) => k.trim().toLowerCase())
          .filter(Boolean),
      });
      setIsCreatingNew(false);
      setSelectedDocId(res.document.id);
      setBanner({
        type: 'info',
        text: isCreatingNew
          ? `Added "${res.document.title}" to the clinic guide.`
          : `Saved changes to "${res.document.title}".`,
      });
      onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save article.',
      });
    } finally {
      setSavingDoc(false);
    }
  };

  const handleReviewEscalations = async () => {
    setAnalyzing(true);
    setBanner(null);
    try {
      await api.analyzeTranscripts();
      setBanner({
        type: 'info',
        text: 'Reviewed recent unanswered calls and drafted suggestions below.',
      });
      onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not analyze recent calls.',
      });
    } finally {
      setAnalyzing(false);
    }
  };

  const handleApproveProposal = async (id: string) => {
    setBusyProposalId(id);
    setBanner(null);
    try {
      await api.approveProposal(id);
      setBanner({
        type: 'info',
        text: 'Published approved update to the live clinic guide.',
      });
      onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not publish suggestion.',
      });
    } finally {
      setBusyProposalId(null);
    }
  };

  const handleRejectProposal = async (id: string) => {
    setBusyProposalId(id);
    setBanner(null);
    try {
      await api.rejectProposal(id);
      setBanner({ type: 'info', text: 'Dismissed suggested update.' });
      onRefresh();
    } finally {
      setBusyProposalId(null);
    }
  };

  const handleConfirmRollback = async () => {
    if (rollbackTargetVersion === null) return;
    setRollingBack(true);
    setBanner(null);
    try {
      await api.rollbackKnowledge(rollbackTargetVersion);
      setBanner({
        type: 'info',
        text: `Restored clinic guide to version v${rollbackTargetVersion}.`,
      });
      setRollbackTargetVersion(null);
      onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to restore prior version.',
      });
    } finally {
      setRollingBack(false);
    }
  };

  const currentVersion = versions[versions.length - 1]?.version ?? 1;

  return (
    <div className="space-y-6">
      {banner && banner.type === 'error' && (
        <ErrorState
          message={banner.text}
          onRetry={() => setBanner(null)}
          retryLabel="Dismiss"
        />
      )}

      {banner && banner.type === 'info' && (
        <div
          role="status"
          className="px-4 py-3 rounded-[var(--radius-panel)] bg-teal-soft border border-teal text-sm font-medium text-teal-text flex items-center justify-between gap-3"
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-sm font-semibold underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Side-by-Side Clinic Guide Article List + Editor */}
      <section className="bg-surface border border-hairline rounded-[var(--radius-panel)] overflow-hidden">
        <div className="px-5 py-4 border-b border-hairline flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-ink">
              Clinic guide (v{currentVersion})
            </h2>
            <p className="text-sm text-slate">
              Approved answers used when callers ask about clinic hours, doctors, fees, or preparation.
            </p>
          </div>
          <Button
            variant="primary"
            size="sm"
            onClick={handleStartNewArticle}
            leftIcon={<Plus className="w-4 h-4" />}
          >
            New article
          </Button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-hairline">
          {/* Article List */}
          <div className="lg:col-span-5 flex flex-col">
            <div className="p-4 border-b border-hairline">
              <Input
                id="kb-search"
                label="Search articles"
                hideLabel
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search clinic guide..."
                leadingIcon={<Search className="w-4 h-4" />}
              />
            </div>

            {filteredDocs.length === 0 ? (
              <EmptyState
                icon={<BookOpen className="w-6 h-6" />}
                title="No matching articles"
                description="Clear the search filter or add a new guide entry."
                actionLabel="Clear search"
                onAction={() => setSearchQuery('')}
              />
            ) : (
              <div className="divide-y divide-hairline max-h-[460px] overflow-y-auto">
                {filteredDocs.map((doc) => {
                  const active = !isCreatingNew && selectedDoc?.id === doc.id;
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => handleSelectArticle(doc)}
                      aria-current={active ? 'true' : undefined}
                      className={`w-full p-4 text-left space-y-1 transition-colors cursor-pointer ${
                        active ? 'bg-teal-soft' : 'bg-surface hover:bg-surface-subtle'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-base font-semibold ${
                            active ? 'text-teal-text' : 'text-ink'
                          }`}
                        >
                          {doc.title}
                        </span>
                        <Badge tone="neutral">{doc.category}</Badge>
                      </div>
                      <p className="text-sm text-slate line-clamp-2">{doc.content}</p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Side-by-Side Editor */}
          <form onSubmit={handleSaveArticle} className="lg:col-span-7 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-hairline">
              <h3 className="text-lg font-semibold text-ink">
                {isCreatingNew ? 'New clinic article' : 'Edit selected article'}
              </h3>
              {!isCreatingNew && selectedDoc && (
                <span className="font-mono text-sm text-slate">{selectedDoc.id}</span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <Input
                  id="kb-editor-title"
                  label="Title"
                  required
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="Pediatric consultation hours"
                />
              </div>
              <Select
                id="kb-editor-category"
                label="Topic"
                value={docCategory}
                onChange={(e) => setDocCategory(e.target.value as KnowledgeDoc['category'])}
              >
                <option value="hours">Hours</option>
                <option value="doctors">Doctors</option>
                <option value="services">Services</option>
                <option value="policies">Policies</option>
                <option value="preparation">Preparation</option>
                <option value="location">Location</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="kb-editor-content" className="block text-sm font-medium text-ink">
                Approved answer
              </label>
              <textarea
                id="kb-editor-content"
                rows={5}
                required
                value={docContent}
                onChange={(e) => setDocContent(e.target.value)}
                placeholder="Write the exact policy or clinic answer receptionists and callers can rely on..."
                className="w-full rounded-[var(--radius-control)] bg-surface border border-input-border focus:border-teal-text text-base text-ink p-3"
              />
            </div>

            <Input
              id="kb-editor-keywords"
              label="Keywords callers might say (comma-separated)"
              value={docKeywords}
              onChange={(e) => setDocKeywords(e.target.value)}
              placeholder="sunday, timings, fees, opd"
            />

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              {isCreatingNew && documents.length > 0 && (
                <Button
                  variant="secondary"
                  onClick={() => handleSelectArticle(documents[0])}
                >
                  Cancel
                </Button>
              )}
              <Button type="submit" variant="primary" loading={savingDoc}>
                {isCreatingNew ? 'Add to clinic guide' : 'Save changes'}
              </Button>
            </div>
          </form>
        </div>
      </section>

      {/* Suggested Improvements (Before / After Diff + Suggested Test) */}
      <section className="bg-surface border border-hairline rounded-[var(--radius-panel)] overflow-hidden">
        <div className="px-5 py-4 border-b border-hairline flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-ink">Suggested guide updates</h2>
            <p className="text-sm text-slate">
              Drafted from escalated calls when the clinic guide missed an answer. Nothing goes live without your approval.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            loading={analyzing}
            onClick={handleReviewEscalations}
            leftIcon={<Sparkles className="w-4 h-4" />}
          >
            {analyzing ? 'Reviewing calls...' : 'Review escalated calls'}
          </Button>
        </div>

        <div className="p-5">
          {proposals.length === 0 ? (
            <EmptyState
              icon={<Sparkles className="w-6 h-6" />}
              title="No pending update suggestions"
              description="Click Review escalated calls to check recent unanswered questions and draft a safe clinic guide update."
              actionLabel="Review escalated calls"
              onAction={handleReviewEscalations}
            />
          ) : (
            <div className="divide-y divide-hairline">
              {proposals.map((p) => {
                const existingMatch =
                  documents.find(
                    (d) => d.title.toLowerCase() === p.proposedDoc.title.toLowerCase()
                  ) ??
                  documents.find((d) => d.category === p.proposedDoc.category);

                return (
                  <div key={p.id} className="py-5 first:pt-0 last:pb-0 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-1 max-w-2xl">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-lg font-semibold text-ink">{p.theme}</span>
                          <Badge
                            tone={
                              p.status === 'approved_deployed'
                                ? 'confirmed'
                                : p.status === 'rejected'
                                  ? 'neutral'
                                  : 'attention'
                            }
                          >
                            {p.status === 'approved_deployed'
                              ? 'Approved & live'
                              : p.status === 'rejected'
                                ? 'Dismissed'
                                : 'Needs approval'}
                          </Badge>
                        </div>
                        <p className="text-base text-slate">{p.gapSummary}</p>
                        <p className="text-sm text-slate tabular-nums">
                          Based on {p.failureCount} unanswered call(s):{' '}
                          <span className="font-mono">{p.evidenceCallIds.join(', ')}</span>
                        </p>
                      </div>

                      {p.status === 'pending_approval' && (
                        <div className="flex items-center gap-2 shrink-0">
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={busyProposalId === p.id}
                            onClick={() => handleRejectProposal(p.id)}
                            leftIcon={<X className="w-4 h-4" />}
                          >
                            Reject
                          </Button>
                          <Button
                            variant="primary"
                            size="sm"
                            loading={busyProposalId === p.id}
                            onClick={() => handleApproveProposal(p.id)}
                            leftIcon={<Check className="w-4 h-4" />}
                          >
                            Approve &amp; publish
                          </Button>
                        </div>
                      )}
                    </div>

                    {/* Before / After Diff */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="rounded-[var(--radius-panel)] border border-hairline bg-surface-subtle p-4 space-y-1.5">
                        <span className="text-sm font-semibold text-slate">
                          Before (current clinic guide)
                        </span>
                        {existingMatch ? (
                          <>
                            <p className="text-base font-semibold text-ink">{existingMatch.title}</p>
                            <p className="text-sm text-slate leading-relaxed">
                              {existingMatch.content}
                            </p>
                          </>
                        ) : (
                          <p className="text-sm text-slate">
                            No existing article covers this topic yet.
                          </p>
                        )}
                      </div>

                      <div className="rounded-[var(--radius-panel)] border border-teal bg-teal-soft p-4 space-y-1.5">
                        <span className="text-sm font-semibold text-teal-text">
                          After (proposed update)
                        </span>
                        <p className="text-base font-semibold text-ink">
                          {p.proposedDoc.title}
                        </p>
                        <p className="text-sm text-ink leading-relaxed">{p.proposedDoc.content}</p>
                        <p className="text-sm font-mono text-slate">
                          Keywords: {p.proposedDoc.keywords.join(', ')}
                        </p>
                      </div>
                    </div>

                    {/* Suggested verification check */}
                    <div className="rounded-[var(--radius-panel)] border border-hairline bg-surface-subtle p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
                      <div className="space-y-0.5">
                        <span className="font-semibold text-ink">Suggested caller check: </span>
                        <span className="text-slate">
                          &ldquo;{p.generatedRegressionTest.callerPrompt}&rdquo;
                        </span>
                      </div>
                      <Badge
                        tone={
                          p.generatedRegressionTest.validatedInDraft ? 'confirmed' : 'attention'
                        }
                      >
                        {p.generatedRegressionTest.validatedInDraft
                          ? 'Check verified'
                          : 'Needs review'}
                      </Badge>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Version History & Rollback Confirmation */}
      <section className="bg-surface border border-hairline rounded-[var(--radius-panel)] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <History className="w-5 h-5 text-slate" aria-hidden="true" />
          <h2 className="text-lg font-semibold text-ink">Version history</h2>
        </div>

        <div className="divide-y divide-hairline">
          {[...versions].reverse().map((v) => {
            const isCurrent = v.version === currentVersion;
            return (
              <div
                key={v.version}
                className="py-3.5 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-semibold text-ink tabular-nums">
                      Version {v.version}
                    </span>
                    <span className="text-sm text-slate tabular-nums">
                      {v.documents.length} articles
                    </span>
                    {isCurrent && <Badge tone="confirmed">Live now</Badge>}
                  </div>
                  <p className="text-sm text-slate">
                    {v.note} · {v.approvedBy} ·{' '}
                    {new Date(v.deployedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                </div>

                {!isCurrent && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setRollbackTargetVersion(v.version)}
                    leftIcon={<RotateCcw className="w-4 h-4" />}
                  >
                    Roll back
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <Dialog
        open={rollbackTargetVersion !== null}
        onClose={() => setRollbackTargetVersion(null)}
        title={`Roll back clinic guide to version ${rollbackTargetVersion ?? ''}?`}
        subtitle="Call answers will immediately switch back to the articles saved in that version."
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setRollbackTargetVersion(null)}
              disabled={rollingBack}
            >
              Keep current version
            </Button>
            <Button variant="danger" loading={rollingBack} onClick={handleConfirmRollback}>
              {rollingBack ? 'Rolling back...' : 'Confirm rollback'}
            </Button>
          </>
        }
      >
        <p className="text-base text-slate">
          You can always switch forward again or save a newer update later. Nothing in your appointment schedule is affected.
        </p>
      </Dialog>
    </div>
  );
};
