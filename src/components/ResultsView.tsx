import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  MinusCircle,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import {
  ExamConfig,
  ExamQuestion,
  OPTION_LETTERS,
  OptionLetter,
} from '../types/exam';
import { copyTextToClipboard, formatQuestionForCopy } from '../utils/clipboard';
import { formatDurationReadable, getSectionRanges } from '../utils/validation';
import { MathText } from './MathText';
import { SaveImageModal } from './SaveImageModal';
import { ImageExportOrientation, saveElementAsJpeg } from '../utils/imageExport';

interface ResultsViewProps {
  config: ExamConfig;
  questions: ExamQuestion[];
  answers: Record<string, OptionLetter>;
  timeSpentSeconds: number;
  onCreateNewExam: () => void;
}

type StatusFilter = 'all' | 'incorrect' | 'correct' | 'unanswered';
type TypeFilter = 'all' | 1 | 2 | 3;

const REVIEW_BATCH_SIZE = 30;

export const ResultsView: React.FC<ResultsViewProps> = ({
  config,
  questions,
  answers,
  timeSpentSeconds,
  onCreateNewExam,
}) => {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [visibleCount, setVisibleCount] = useState<number>(REVIEW_BATCH_SIZE);
  const [copiedUid, setCopiedUid] = useState<string | null>(null);
  const [pendingSaveQuestion, setPendingSaveQuestion] = useState<ExamQuestion | null>(null);
  const [savingUid, setSavingUid] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const cardRefs = useRef<Record<string, HTMLElement | null>>({});

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyQuestion = async (q: ExamQuestion) => {
    const ok = await copyTextToClipboard(formatQuestionForCopy(q));
    if (ok) {
      setCopiedUid(q.uid);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedUid(null);
      }, 1800);
    }
  };

  const handleSaveQuestionAsImage = async (orientation: ImageExportOrientation) => {
    const q = pendingSaveQuestion;
    setPendingSaveQuestion(null);
    if (!q) return;
    const cardElement = cardRefs.current[q.uid] ?? null;
    if (!cardElement) return;
    setSavingUid(q.uid);
    await saveElementAsJpeg(cardElement, `Q${q.number}`, { orientation });
    setSavingUid(null);
  };

  const summary = useMemo(() => {
    let correct = 0;
    let incorrect = 0;
    let unanswered = 0;

    questions.forEach((q) => {
      const userAns = answers[q.uid];
      if (!userAns) {
        unanswered += 1;
      } else if (userAns === q.correctAnswer) {
        correct += 1;
      } else {
        incorrect += 1;
      }
    });

    const total = questions.length;
    const percentage = total > 0 ? (correct / total) * 100 : 0;

    const sectionRanges = getSectionRanges(config.sections);

    const bySection = config.sections
      .filter((section) => section.enabled)
      .map((section) => {
        const sectionQuestions = questions.filter(
          (q) => q.sectionId === section.id,
        );
        const secCorrect = sectionQuestions.filter(
          (q) => answers[q.uid] === q.correctAnswer,
        ).length;
        const secIncorrect = sectionQuestions.filter(
          (q) => answers[q.uid] && answers[q.uid] !== q.correctAnswer,
        ).length;
        const secUnanswered =
          sectionQuestions.length - secCorrect - secIncorrect;
        const secPercent =
          sectionQuestions.length > 0
            ? (secCorrect / sectionQuestions.length) * 100
            : 0;

        return {
          section,
          range: sectionRanges[section.id],
          total: sectionQuestions.length,
          correct: secCorrect,
          incorrect: secIncorrect,
          unanswered: secUnanswered,
          percentage: secPercent,
        };
      });

    return {
      total,
      correct,
      incorrect,
      unanswered,
      percentage,
      bySection,
    };
  }, [questions, answers, config.sections]);

  const filteredQuestions = useMemo(() => {
    return questions.filter((q) => {
      if (typeFilter !== 'all' && q.sectionId !== typeFilter) {
        return false;
      }
      const userAns = answers[q.uid];
      if (statusFilter === 'correct') return userAns === q.correctAnswer;
      if (statusFilter === 'incorrect')
        return Boolean(userAns && userAns !== q.correctAnswer);
      if (statusFilter === 'unanswered') return !userAns;
      return true;
    });
  }, [questions, answers, statusFilter, typeFilter]);

  const visibleQuestions = useMemo(
    () => filteredQuestions.slice(0, visibleCount),
    [filteredQuestions, visibleCount],
  );

  const totalConfiguredSeconds = config.durationMinutes * 60;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-[max(2rem,env(safe-area-inset-bottom))] space-y-6 sm:space-y-8">
      {/* Top Score Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="text-xs font-medium text-slate-500">
            Exam Results & Answer Review
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 text-balance">
            {config.examTitle || 'Comprehensive CAT Assessment'}
          </h1>
        </div>

        <button
          type="button"
          onClick={onCreateNewExam}
          className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-sky-600 text-white text-sm font-semibold hover:bg-sky-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Create New Exam</span>
        </button>
      </div>

      {/* Overall Score & Timing Summary Card */}
      <section
        aria-label="Overall score summary"
        className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          {/* Primary Score */}
          <div className="md:col-span-4 space-y-1 md:border-r md:border-slate-100 md:pr-6">
            <div className="text-xs font-medium text-slate-500">Total Score</div>
            <div className="flex items-baseline gap-3">
              <span className="text-4xl sm:text-5xl font-semibold tracking-tight text-slate-900 font-mono tabular-nums">
                {summary.correct}
                <span className="text-2xl text-slate-400">/{summary.total}</span>
              </span>
              <span className="text-xl font-semibold text-sky-700 font-mono tabular-nums">
                {summary.percentage.toFixed(1)}%
              </span>
            </div>
            <div className="text-xs text-slate-500 pt-1">
              {summary.correct} correct answers out of {summary.total} total questions
            </div>
          </div>

          {/* 4 Breakdown Metrics */}
          <div className="md:col-span-8 grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="p-4 rounded-lg bg-emerald-50/70 border border-emerald-200">
              <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-800">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Correct</span>
              </div>
              <div className="text-2xl font-mono font-semibold text-emerald-900 tabular-nums mt-1">
                {summary.correct}
              </div>
            </div>

            <div className="p-4 rounded-lg bg-red-50/70 border border-red-200">
              <div className="flex items-center gap-1.5 text-xs font-medium text-red-800">
                <XCircle className="w-3.5 h-3.5" />
                <span>Incorrect</span>
              </div>
              <div className="text-2xl font-mono font-semibold text-red-900 tabular-nums mt-1">
                {summary.incorrect}
              </div>
            </div>

            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <MinusCircle className="w-3.5 h-3.5" />
                <span>Unanswered</span>
              </div>
              <div className="text-2xl font-mono font-semibold text-slate-900 tabular-nums mt-1">
                {summary.unanswered}
              </div>
            </div>

            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <Clock className="w-3.5 h-3.5" />
                <span>Time Used</span>
              </div>
              <div className="text-xl font-mono font-semibold text-slate-900 tabular-nums mt-1">
                {formatDurationReadable(timeSpentSeconds)}
              </div>
              <div className="text-[11px] text-slate-500 tabular-nums">
                of {formatDurationReadable(totalConfiguredSeconds)}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section Breakdown (Enabled Question Types) */}
      <section aria-labelledby="section-breakdown-heading" className="space-y-3">
        <h2
          id="section-breakdown-heading"
          className="text-sm font-semibold text-slate-700"
        >
          Performance by Question Type
        </h2>
        <div
          className={`grid grid-cols-1 gap-5 ${
            summary.bySection.length === 1
              ? 'md:grid-cols-1'
              : summary.bySection.length === 2
              ? 'md:grid-cols-2'
              : 'md:grid-cols-3'
          }`}
        >
          {summary.bySection.map(
            ({ section, range, total, correct, incorrect, unanswered, percentage }) => (
              <div
                key={section.id}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs text-slate-500 font-mono tabular-nums">
                      Type {section.id}
                      {range ? ` · Q${range.startNumber}–${range.endNumber}` : ''}
                    </div>
                    <h3 className="text-base font-semibold text-slate-900 truncate mt-0.5">
                      {section.title || `Question Type ${section.id}`}
                    </h3>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-lg font-mono font-semibold text-slate-900 tabular-nums">
                      {correct}/{total}
                    </div>
                    <div className="text-xs font-mono text-sky-700 tabular-nums">
                      {percentage.toFixed(1)}%
                    </div>
                  </div>
                </div>

                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-sky-600 transition-all"
                    style={{ width: `${percentage}%` }}
                  />
                </div>

                <div className="flex items-center gap-3 text-xs text-slate-600 tabular-nums">
                  <span>{correct} Correct</span>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span>{incorrect} Incorrect</span>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span>{unanswered} Blank</span>
                </div>
              </div>
            ),
          )}
        </div>
      </section>

      {/* Filter Toolbar & Question Review List */}
      <section aria-labelledby="review-heading" className="space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="space-y-0.5">
            <h2 id="review-heading" className="text-lg font-semibold text-slate-900">
              Question-by-Question Review
            </h2>
            <p className="text-xs text-slate-500 tabular-nums">
              Showing {filteredQuestions.length} of {questions.length} questions
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 max-w-full">
            {/* Status Filters */}
            <div
              role="group"
              aria-label="Filter by answer status"
              className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full"
            >
              {(
                [
                  { id: 'all', label: `All (${summary.total})` },
                  { id: 'incorrect', label: `Incorrect (${summary.incorrect})` },
                  { id: 'correct', label: `Correct (${summary.correct})` },
                  { id: 'unanswered', label: `Unanswered (${summary.unanswered})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setStatusFilter(tab.id);
                    setVisibleCount(REVIEW_BATCH_SIZE);
                  }}
                  className={`px-3 min-h-[38px] sm:min-h-[34px] text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Question Type Filters */}
            {summary.bySection.length > 1 && (
              <div
                role="group"
                aria-label="Filter by question type"
                className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full"
              >
                <button
                  type="button"
                  onClick={() => {
                    setTypeFilter('all');
                    setVisibleCount(REVIEW_BATCH_SIZE);
                  }}
                  className={`px-3 min-h-[38px] sm:min-h-[34px] text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    typeFilter === 'all'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All Types
                </button>
                {summary.bySection.map(({ section }) => (
                  <button
                    key={section.id}
                    type="button"
                    onClick={() => {
                      setTypeFilter(section.id);
                      setVisibleCount(REVIEW_BATCH_SIZE);
                    }}
                    className={`px-3 min-h-[38px] sm:min-h-[34px] text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      typeFilter === section.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Type {section.id}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Questions List */}
        {filteredQuestions.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-800">
              No questions match the selected filters.
            </p>
            <button
              type="button"
              onClick={() => {
                setStatusFilter('all');
                setTypeFilter('all');
                setVisibleCount(REVIEW_BATCH_SIZE);
              }}
              className="text-xs font-semibold text-sky-700 hover:text-sky-800 underline underline-offset-2 cursor-pointer"
            >
              Reset all filters
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {visibleQuestions.map((q) => {
              const userAns = answers[q.uid];
              const isCorrect = userAns === q.correctAnswer;
              const isBlank = !userAns;

              const cardBorder = isCorrect
                ? 'border-emerald-300'
                : isBlank
                ? 'border-yellow-400'
                : 'border-red-300';

              const topbarStyle = isCorrect
                ? 'bg-emerald-600 border-emerald-700'
                : isBlank
                ? 'bg-yellow-400 border-yellow-500'
                : 'bg-red-600 border-red-700';

              const titleColor = isBlank ? 'text-yellow-950' : 'text-white';

              const metaColor = isBlank ? 'text-yellow-950/90' : 'text-white/90';

              return (
                <article
                  key={q.uid}
                  ref={(el) => {
                    (cardRefs.current as Record<string, HTMLElement | null>)[q.uid] = el;
                  }}
                  className={`bg-white border-2 rounded-xl overflow-hidden ${cardBorder}`}
                >
                  {/* Card Metadata & Status Topbar */}
                  <div
                    className={`px-5 sm:px-6 py-3 border-b flex flex-wrap items-center justify-between gap-3 ${topbarStyle}`}
                  >
                    <div className={`flex flex-wrap items-center gap-2 text-xs sm:text-sm ${metaColor}`}>
                      <span className={`font-mono font-bold tabular-nums ${titleColor}`}>
                        Question {q.number}
                      </span>
                      <span className="opacity-50" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-medium">
                        Type {q.sectionId}
                        {q.sectionTitle ? `: ${q.sectionTitle}` : ''}
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5">
                      {isCorrect ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Correct</span>
                        </span>
                      ) : isBlank ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-yellow-950">
                          <MinusCircle className="w-4 h-4" />
                          <span>Unanswered</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                          <XCircle className="w-4 h-4" />
                          <span>Incorrect</span>
                        </span>
                      )}

                      <button
                        type="button"
                        data-export-ignore="true"
                        onClick={() => void handleCopyQuestion(q)}
                        aria-label={`Copy question ${q.number} and options`}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white border border-black/10 text-xs font-semibold text-slate-800 hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        {copiedUid === q.uid ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span className="text-emerald-700">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        data-export-ignore="true"
                        disabled={savingUid === q.uid}
                        onClick={() => setPendingSaveQuestion(q)}
                        aria-label={`Save question ${q.number} as image`}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white border border-black/10 text-xs font-semibold text-slate-800 hover:bg-slate-100 inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        <ImageIcon className="w-3.5 h-3.5 text-slate-700" />
                        <span>{savingUid === q.uid ? 'Saving...' : 'Save as Image'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="p-5 sm:p-6 space-y-4">

                  {/* Stem */}
                  <div
                    data-export-font="16"
                    className="min-w-0 w-full text-sm sm:text-base font-medium text-slate-900 leading-relaxed whitespace-pre-line break-words [overflow-wrap:anywhere] max-w-[75ch]"
                  >
                    <MathText text={q.question} />
                  </div>

                  {/* 5 Options with Answer Key Comparison */}
                  <div className="grid grid-cols-1 gap-2">
                    {OPTION_LETTERS.map((letter) => {
                      const isKey = q.correctAnswer === letter;
                      const isUserChoice = userAns === letter;

                      let rowStyle =
                        'bg-white border-slate-200 text-slate-700';
                      let badgeStyle =
                        'bg-slate-50 border-slate-300 text-slate-600';

                      if (isKey) {
                        rowStyle =
                          'bg-emerald-50/70 border-emerald-400 text-emerald-950';
                        badgeStyle =
                          'bg-emerald-600 border-emerald-600 text-white';
                      } else if (isUserChoice && !isKey) {
                        rowStyle = 'bg-red-50/70 border-red-300 text-red-950';
                        badgeStyle = 'bg-red-600 border-red-600 text-white';
                      }

                      return (
                        <div
                          key={letter}
                          className={`px-3.5 py-2.5 rounded-lg border text-sm flex flex-col sm:flex-row sm:items-start justify-between gap-2 sm:gap-3 ${rowStyle}`}
                        >
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            <span
                              className={`w-6 h-6 rounded-sm border font-mono text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5 ${badgeStyle}`}
                            >
                              {letter}
                            </span>
                            <span
                              data-export-font="16"
                              className="leading-relaxed min-w-0 flex-1 whitespace-pre-line break-words [overflow-wrap:anywhere]"
                            >
                              <MathText text={q.options[letter]} />
                            </span>
                          </div>

                          {(isUserChoice || isKey) && (
                            <div className="flex items-center gap-2 shrink-0 text-xs font-semibold pl-9 sm:pl-0 sm:pt-0.5">
                              {isUserChoice && (
                                <span
                                  className={
                                    isKey ? 'text-emerald-800' : 'text-red-700'
                                  }
                                >
                                  Your Answer
                                </span>
                              )}
                              {isKey && (
                                <span className="text-emerald-800">
                                  Correct Key
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Concise Explanation */}
                  {(q.explanation || (q.sources && q.sources.length > 0)) && (
                    <div className="rounded-lg bg-slate-50 border border-slate-200 p-4 space-y-2">
                      {q.explanation && (
                        <>
                          <div className="text-xs font-semibold text-slate-800">
                            Explanation
                          </div>
                          <div
                            data-export-font="16"
                            className="text-sm text-slate-700 leading-relaxed whitespace-pre-line"
                          >
                            <MathText text={q.explanation} />
                          </div>
                        </>
                      )}

                      {q.sources && q.sources.length > 0 && (
                        <div
                          className={`${
                            q.explanation
                              ? 'pt-2 border-t border-slate-200/80'
                              : ''
                          } flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600`}
                        >
                          <span className="font-medium text-slate-700">
                            Search Sources:
                          </span>
                          {q.sources.map((src, idx) => (
                            <a
                              key={idx}
                              href={src.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-sky-700 hover:text-sky-800 underline underline-offset-2"
                            >
                              <span className="truncate max-w-[200px]">
                                {src.title}
                              </span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  </div>
                </article>
              );
            })}

            {filteredQuestions.length > visibleCount && (
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + REVIEW_BATCH_SIZE)}
                  className="min-h-[44px] px-5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                >
                  Show More ({Math.min(REVIEW_BATCH_SIZE, filteredQuestions.length - visibleCount)} more)
                </button>
                <button
                  type="button"
                  onClick={() => setVisibleCount(filteredQuestions.length)}
                  className="min-h-[44px] px-5 py-2.5 rounded-lg border border-slate-300 bg-slate-50 text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Show All ({filteredQuestions.length})
                </button>
              </div>
            )}
          </div>
        )}

        {/* Bottom Return CTA */}
        <div className="pt-4 flex justify-end">
          <button
            type="button"
            onClick={onCreateNewExam}
            className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-sky-600 text-white text-sm font-semibold hover:bg-sky-700 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Create New Exam</span>
          </button>
        </div>
      </section>

      <SaveImageModal
        isOpen={pendingSaveQuestion !== null}
        onSelectOrientation={(orientation) => void handleSaveQuestionAsImage(orientation)}
        onClose={() => setPendingSaveQuestion(null)}
      />
    </div>
  );
};
