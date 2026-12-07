import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Grid,
  Image as ImageIcon,
  LogOut,
  Pause,
  Play,
  Send,
  X,
} from 'lucide-react';
import {
  ExamConfig,
  ExamQuestion,
  OPTION_LETTERS,
  OptionLetter,
} from '../types/exam';
import { copyTextToClipboard, formatQuestionForCopy } from '../utils/clipboard';
import {
  formatDurationMMSS,
  getSectionRanges,
  SectionRange,
} from '../utils/validation';
import { MathText } from './MathText';
import { SaveImageModal } from './SaveImageModal';
import { ImageExportOrientation, saveElementAsJpeg } from '../utils/imageExport';

export interface ExamProgressSnapshot {
  currentIndex: number;
  remainingSeconds: number;
  isOvertime: boolean;
  visitedUids: string[];
}

interface ExamViewProps {
  config: ExamConfig;
  questions: ExamQuestion[];
  answers: Record<string, OptionLetter>;
  initialIndex?: number;
  initialRemainingSeconds?: number;
  initialIsOvertime?: boolean;
  initialVisitedUids?: string[];
  onSelectAnswer: (questionUid: string, option: OptionLetter | null) => void;
  onFinishExam: (timeSpentSeconds: number) => void;
  onExitAndContinueLater: (snapshot: ExamProgressSnapshot) => void;
  onExitWithoutSaving: () => void;
}

interface GroupedSectionQuestions {
  section: ExamConfig['sections'][number];
  range: SectionRange | null;
  items: Array<{ question: ExamQuestion; index: number }>;
  sectionAnswered: number;
}

const DesktopNavigator = React.memo<{
  groupedQuestions: GroupedSectionQuestions[];
  answeredCount: number;
  totalQuestions: number;
  currentIndex: number;
  answers: Record<string, OptionLetter>;
  visitedUids: Set<string>;
  isPaused: boolean;
  onSelectIndex: (index: number) => void;
}>(
  ({
    groupedQuestions,
    answeredCount,
    totalQuestions,
    currentIndex,
    answers,
    visitedUids,
    isPaused,
    onSelectIndex,
  }) => (
    <aside
      aria-label="Question navigator"
      className="hidden lg:flex lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex-col gap-5 sticky top-22 max-h-[calc(100vh-7rem)] overflow-y-auto"
    >
      <div className="space-y-3 pb-3 border-b border-slate-100">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            Question Navigator
          </h2>
          <span className="text-xs font-mono tabular-nums text-slate-600">
            {answeredCount}/{totalQuestions} Answered
          </span>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs text-slate-700 font-medium">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-emerald-600 inline-block" />
            <span>Answered</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-yellow-400 border border-yellow-500 inline-block" />
            <span>Unanswered</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-slate-950 inline-block" />
            <span>Unread</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs border-2 border-sky-600 bg-white inline-block" />
            <span>Active</span>
          </span>
        </div>
      </div>

      {/* Grouped Sections */}
      <div className="space-y-5">
        {groupedQuestions.map(({ section, range, items, sectionAnswered }) => (
          <div key={section.id} className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-800 truncate">
                Type {section.id}
                {section.title ? `: ${section.title}` : ''}
              </span>
              <span className="font-mono tabular-nums text-slate-500 shrink-0">
                {range ? `Q${range.startNumber}–${range.endNumber} ` : ''}(
                {sectionAnswered}/{items.length})
              </span>
            </div>

            <div className="grid grid-cols-5 xl:grid-cols-6 gap-2">
              {items.map(({ question, index }) => {
                const isActive = index === currentIndex;
                const isAnswered = answers[question.uid] !== undefined;
                const isVisited = visitedUids.has(question.uid);
                const statusLabel = isAnswered
                  ? 'answered'
                  : isVisited
                  ? 'unanswered'
                  : 'unread';

                return (
                  <button
                    key={question.uid}
                    type="button"
                    disabled={isPaused}
                    onClick={() => !isPaused && onSelectIndex(index)}
                    aria-label={`Question ${question.number}, ${statusLabel}${
                      isActive ? ', active' : ''
                    }`}
                    className={`h-9 rounded-md font-mono text-xs tabular-nums font-bold border transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                      isAnswered
                        ? 'bg-emerald-600 border-emerald-700 text-white hover:bg-emerald-700'
                        : isVisited
                        ? 'bg-yellow-400 border-yellow-500 text-yellow-950 hover:bg-yellow-500'
                        : 'bg-slate-950 border-slate-950 text-white hover:bg-slate-800'
                    } ${isActive ? 'ring-2 ring-sky-600 ring-offset-2' : ''}`}
                  >
                    {question.number}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </aside>
  ),
);

const EXAM_FONT_STORAGE_KEY = 'meridian_cat_exam_font_idx_v1';

const EXAM_FONT_SIZES = [
  { label: '12', stemClass: 'text-xs leading-relaxed', optionClass: 'text-xs leading-relaxed' },
  { label: '14', stemClass: 'text-sm leading-relaxed', optionClass: 'text-sm leading-relaxed' },
  { label: '16', stemClass: 'text-base leading-relaxed', optionClass: 'text-[15px] leading-relaxed' },
  { label: '18', stemClass: 'text-lg leading-relaxed', optionClass: 'text-base leading-relaxed' },
  { label: '20', stemClass: 'text-xl leading-relaxed', optionClass: 'text-lg leading-relaxed' },
  { label: '22', stemClass: 'text-[22px] leading-relaxed', optionClass: 'text-xl leading-relaxed' },
  { label: '24', stemClass: 'text-2xl leading-relaxed', optionClass: 'text-[22px] leading-relaxed' },
] as const;

const DEFAULT_FONT_INDEX = 2; // 16px

function loadSavedFontIndex(): number {
  try {
    const raw = window.localStorage.getItem(EXAM_FONT_STORAGE_KEY);
    if (!raw) return DEFAULT_FONT_INDEX;
    const parsed = parseInt(raw, 10);
    if (Number.isInteger(parsed) && parsed >= 0 && parsed < EXAM_FONT_SIZES.length) {
      return parsed;
    }
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_FONT_INDEX;
}

DesktopNavigator.displayName = 'DesktopNavigator';

export const ExamView: React.FC<ExamViewProps> = ({
  config,
  questions,
  answers,
  initialIndex = 0,
  initialRemainingSeconds,
  initialIsOvertime,
  initialVisitedUids,
  onSelectAnswer,
  onFinishExam,
  onExitAndContinueLater,
  onExitWithoutSaving,
}) => {
  const totalDurationSeconds = Math.max(60, config.durationMinutes * 60);
  const safeInitialIndex = Math.min(
    Math.max(0, initialIndex),
    Math.max(0, questions.length - 1),
  );
  const resolvedInitialOvertime = Boolean(
    initialIsOvertime ||
      (initialRemainingSeconds !== undefined && initialRemainingSeconds <= 0),
  );
  const [isOvertime, setIsOvertime] = useState<boolean>(resolvedInitialOvertime);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(() =>
    initialRemainingSeconds !== undefined &&
    (resolvedInitialOvertime || initialRemainingSeconds > 0)
      ? initialRemainingSeconds
      : totalDurationSeconds,
  );
  const [currentIndex, setCurrentIndex] = useState<number>(safeInitialIndex);
  const [visitedUids, setVisitedUids] = useState<Set<string>>(() => {
    const base = new Set<string>(initialVisitedUids ?? []);
    const activeUid = questions[safeInitialIndex]?.uid;
    if (activeUid) base.add(activeUid);
    return base;
  });
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [fontSizeIndex, setFontSizeIndex] = useState<number>(() =>
    loadSavedFontIndex(),
  );
  const [showTimeUpModal, setShowTimeUpModal] = useState<boolean>(false);
  const [showSubmitModal, setShowSubmitModal] = useState<boolean>(false);
  const [showExitModal, setShowExitModal] = useState<boolean>(false);
  const [showSaveImageModal, setShowSaveImageModal] = useState<boolean>(false);
  const [showMobileGrid, setShowMobileGrid] = useState<boolean>(false);
  const [copiedUid, setCopiedUid] = useState<string | null>(null);
  const [isSavingImage, setIsSavingImage] = useState<boolean>(false);
  const copyTimerRef = useRef<number | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const questionCardRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const activeFontSize = EXAM_FONT_SIZES[fontSizeIndex] ?? EXAM_FONT_SIZES[DEFAULT_FONT_INDEX];

  const handleChangeFontSize = (delta: -1 | 1) => {
    setFontSizeIndex((prev) => {
      const next = Math.min(EXAM_FONT_SIZES.length - 1, Math.max(0, prev + delta));
      try {
        window.localStorage.setItem(EXAM_FONT_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const currentQuestion = questions[currentIndex];
  const answeredCount = useMemo(() => Object.keys(answers).length, [answers]);
  const unansweredCount = questions.length - answeredCount;

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [currentIndex]);

  useEffect(() => {
    if (currentQuestion?.uid) {
      setVisitedUids((prev) => {
        if (prev.has(currentQuestion.uid)) return prev;
        const next = new Set(prev);
        next.add(currentQuestion.uid);
        return next;
      });
    }
  }, [currentQuestion?.uid]);

  const isLowTime =
    remainingSeconds < totalDurationSeconds * 0.05 || remainingSeconds < 180;

  // Countdown timer with pause support & time-up prompt / overtime countdown
  useEffect(() => {
    if (isPaused || showTimeUpModal) return;
    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (!isOvertime && prev <= 1) {
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isPaused, showTimeUpModal, isOvertime]);

  useEffect(() => {
    if (!isOvertime && remainingSeconds === 0 && !showTimeUpModal) {
      setShowTimeUpModal(true);
      setShowMobileGrid(false);
    }
  }, [isOvertime, remainingSeconds, showTimeUpModal]);

  // Keyboard navigation (disabled when paused or modal is open)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (showSubmitModal || showExitModal || showTimeUpModal || isPaused) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'ArrowLeft') {
        setCurrentIndex((prev) => Math.max(0, prev - 1));
      } else if (e.key === 'ArrowRight') {
        setCurrentIndex((prev) => Math.min(questions.length - 1, prev + 1));
      } else if (currentQuestion) {
        const upper = e.key.toUpperCase();
        if (upper === 'A' || e.key === '1') onSelectAnswer(currentQuestion.uid, 'A');
        else if (upper === 'B' || e.key === '2') onSelectAnswer(currentQuestion.uid, 'B');
        else if (upper === 'C' || e.key === '3') onSelectAnswer(currentQuestion.uid, 'C');
        else if (upper === 'D' || e.key === '4') onSelectAnswer(currentQuestion.uid, 'D');
        else if (upper === 'E' || e.key === '5') onSelectAnswer(currentQuestion.uid, 'E');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    currentQuestion,
    questions.length,
    showSubmitModal,
    showExitModal,
    showTimeUpModal,
    isPaused,
    onSelectAnswer,
  ]);

  const sectionRanges = useMemo(
    () => getSectionRanges(config.sections),
    [config.sections],
  );

  const activeSection = config.sections.find(
    (s) => s.id === currentQuestion?.sectionId,
  );
  const activeRange = currentQuestion
    ? sectionRanges[currentQuestion.sectionId]
    : null;

  const groupedQuestions = useMemo(() => {
    return config.sections
      .filter((section) => section.enabled)
      .map((section) => {
        const items = questions
          .map((q, idx) => ({ question: q, index: idx }))
          .filter(({ question }) => question.sectionId === section.id);
        const sectionAnswered = items.filter(
          ({ question }) => answers[question.uid] !== undefined,
        ).length;
        return {
          section,
          range: sectionRanges[section.id],
          items,
          sectionAnswered,
        };
      });
  }, [config.sections, sectionRanges, questions, answers]);

  const handleConfirmSubmit = () => {
    const timeSpent = Math.max(1, totalDurationSeconds - remainingSeconds);
    setShowSubmitModal(false);
    onFinishExam(timeSpent);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (isPaused || showTimeUpModal) return;
    const touch = e.touches[0];
    if (touch) {
      touchStartRef.current = { x: touch.clientX, y: touch.clientY };
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || isPaused || showTimeUpModal) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) > 64 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx < 0) {
        setCurrentIndex((prev) => Math.min(questions.length - 1, prev + 1));
      } else {
        setCurrentIndex((prev) => Math.max(0, prev - 1));
      }
    }
  };

  const handleTogglePause = () => {
    setIsPaused((prev) => {
      const next = !prev;
      if (next) {
        setShowMobileGrid(false);
      }
      return next;
    });
  };

  const handleCopyCurrentQuestion = async () => {
    if (!currentQuestion || isPaused) return;
    const ok = await copyTextToClipboard(formatQuestionForCopy(currentQuestion));
    if (ok) {
      setCopiedUid(currentQuestion.uid);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedUid(null);
      }, 1800);
    }
  };

  const handleSaveAsImage = async (orientation: ImageExportOrientation) => {
    setShowSaveImageModal(false);
    if (!questionCardRef.current || isPaused || isSavingImage) return;
    setIsSavingImage(true);
    await saveElementAsJpeg(questionCardRef.current, `Q${currentQuestion.number}`, {
      orientation,
      headerLabel: `Question ${currentIndex + 1} of ${questions.length}`,
      cardPadding: orientation === 'portrait' ? '24px' : '32px',
    });
    setIsSavingImage(false);
  };

  const handleSaveAndExit = () => {
    setShowExitModal(false);
    onExitAndContinueLater({
      currentIndex,
      remainingSeconds,
      isOvertime,
      visitedUids: Array.from(visitedUids),
    });
  };

  const handleTimeUpContinue = () => {
    setIsOvertime(true);
    setShowTimeUpModal(false);
  };

  const handleTimeUpDone = () => {
    setShowTimeUpModal(false);
    onFinishExam(totalDurationSeconds);
  };

  const handleDiscardAndExit = () => {
    setShowExitModal(false);
    onExitWithoutSaving();
  };

  const handleSelectQuestionIndex = useCallback((idx: number) => {
    setCurrentIndex(idx);
  }, []);

  if (!currentQuestion) {
    return null;
  }

  const selectedOption = answers[currentQuestion.uid];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Sticky Exam Top Bar (black when unanswered, green when answered) */}
      <header
        className={`sticky top-0 z-30 border-b transition-colors ${
          selectedOption
            ? 'bg-emerald-600 border-emerald-700 text-white'
            : 'bg-slate-950 border-slate-900 text-white'
        }`}
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2 sm:py-0 sm:h-16 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3">
          {/* Question Number, Exam Title & Mobile Font + Timer */}
          <div className="min-w-0 flex items-center justify-between sm:justify-start gap-2 sm:gap-3">
            <div className="min-w-0 flex items-center gap-2 sm:gap-3">
              <span className="text-xs sm:text-sm font-semibold text-white tabular-nums whitespace-nowrap shrink-0">
                Question {currentIndex + 1} of {questions.length}
              </span>
              <span className="hidden md:inline text-white/35" aria-hidden="true">
                ·
              </span>
              <span className="hidden md:inline text-xs sm:text-sm font-medium text-white/85 truncate max-w-[140px] lg:max-w-[200px]">
                {config.examTitle || 'Online CAT Exam'}
              </span>
              <span className="hidden xl:inline text-white/35" aria-hidden="true">
                ·
              </span>
              <span className="hidden xl:inline text-xs font-medium text-white/75 truncate max-w-[180px]">
                Type {currentQuestion.sectionId}
                {activeSection?.title ? `: ${activeSection.title}` : ''}
                {activeRange
                  ? ` (Q${activeRange.startNumber}–${activeRange.endNumber})`
                  : ''}
              </span>
            </div>

            <div className="sm:hidden flex items-center gap-1.5 shrink-0">
              <div
                role="group"
                aria-label="Font size"
                className="inline-flex items-center rounded-lg border border-white/25 bg-white/10 overflow-hidden"
              >
                <button
                  type="button"
                  disabled={fontSizeIndex === 0}
                  onClick={() => handleChangeFontSize(-1)}
                  aria-label="Decrease font size"
                  className="min-h-[30px] px-2 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-40 cursor-pointer"
                >
                  A-
                </button>
                <span className="px-1.5 text-[11px] font-mono font-semibold text-white tabular-nums border-x border-white/25">
                  {activeFontSize.label}
                </span>
                <button
                  type="button"
                  disabled={fontSizeIndex === EXAM_FONT_SIZES.length - 1}
                  onClick={() => handleChangeFontSize(1)}
                  aria-label="Increase font size"
                  className="min-h-[30px] px-2 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-40 cursor-pointer"
                >
                  A+
                </button>
              </div>

              <div
                aria-live="polite"
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-xs font-mono tabular-nums font-semibold transition-colors shrink-0 ${
                  isPaused
                    ? 'bg-amber-400 border-amber-300 text-slate-950'
                    : isLowTime
                    ? 'bg-red-50 border-red-200 text-red-700'
                    : 'bg-white/15 border-white/25 text-white'
                }`}
              >
                {isLowTime && !isPaused ? (
                  <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                ) : (
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{formatDurationMMSS(remainingSeconds)}</span>
              </div>
            </div>
          </div>

          {/* Copy + Font Size + Timer + Pause + Exit + Finish Button */}
          <div className="flex items-center justify-between sm:justify-end gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              disabled={isPaused}
              onClick={() => void handleCopyCurrentQuestion()}
              aria-label="Copy question and options"
              className={`min-h-[36px] sm:min-h-[38px] px-2.5 sm:px-3 rounded-lg border text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                copiedUid === currentQuestion.uid
                  ? 'border-white/40 bg-white/25 text-white'
                  : 'border-white/25 bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              {copiedUid === currentQuestion.uid ? (
                <>
                  <Check className="w-3.5 h-3.5 text-white" />
                  <span>Copied</span>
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
              disabled={isPaused || isSavingImage}
              onClick={() => setShowSaveImageModal(true)}
              aria-label="Save question as image"
              className="min-h-[36px] sm:min-h-[38px] px-2.5 sm:px-3 rounded-lg border border-white/25 bg-white/10 text-white text-xs sm:text-sm font-medium hover:bg-white/20 inline-flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>{isSavingImage ? 'Saving...' : 'Save as Image'}</span>
            </button>

            <div
              role="group"
              aria-label="Font size"
              className="hidden sm:inline-flex items-center rounded-lg border border-white/25 bg-white/10 overflow-hidden"
            >
              <button
                type="button"
                disabled={fontSizeIndex === 0}
                onClick={() => handleChangeFontSize(-1)}
                aria-label="Decrease font size"
                className="min-h-[36px] px-2.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-40 cursor-pointer"
              >
                A-
              </button>
              <span className="px-2 text-xs font-mono font-semibold text-white tabular-nums border-x border-white/25">
                {activeFontSize.label}px
              </span>
              <button
                type="button"
                disabled={fontSizeIndex === EXAM_FONT_SIZES.length - 1}
                onClick={() => handleChangeFontSize(1)}
                aria-label="Increase font size"
                className="min-h-[36px] px-2.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-40 cursor-pointer"
              >
                A+
              </button>
            </div>

            <div
              aria-live="polite"
              className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-sm font-mono tabular-nums font-semibold transition-colors ${
                isPaused
                  ? 'bg-amber-400 border-amber-300 text-slate-950'
                  : isLowTime
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : 'bg-white/15 border-white/25 text-white'
              }`}
            >
              {isLowTime && !isPaused ? (
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
              ) : (
                <Clock className="w-4 h-4 shrink-0" />
              )}
              <span>{formatDurationMMSS(remainingSeconds)}</span>
            </div>

            <button
              type="button"
              onClick={handleTogglePause}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 min-h-[36px] sm:min-h-[38px] rounded-lg border text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isPaused
                  ? 'bg-amber-400 border-amber-300 text-slate-950 hover:bg-amber-300'
                  : 'bg-white/10 border-white/25 text-white hover:bg-white/20'
              }`}
            >
              {isPaused ? (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Resume</span>
                </>
              ) : (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  <span>Pause</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowExitModal(true)}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 min-h-[36px] sm:min-h-[38px] rounded-lg border border-white/25 bg-white/10 text-white text-xs sm:text-sm font-medium hover:bg-white/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Exit</span>
            </button>

            <button
              type="button"
              disabled={isPaused}
              onClick={() => setShowSubmitModal(true)}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 min-h-[36px] sm:min-h-[38px] rounded-lg bg-white text-slate-950 text-xs sm:text-sm font-semibold hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span className="lg:hidden">Finish</span>
              <span className="hidden lg:inline">Finish & Submit</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 lg:py-8 pb-24 lg:pb-8">

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Primary Stage: Question & Options */}
          <section
            ref={questionCardRef}
            aria-label="Question workspace"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            className="relative lg:col-span-8 bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4 sm:p-8 flex flex-col gap-5 sm:gap-6 overflow-hidden"
          >
            {isPaused && (
              <div
                role="region"
                aria-label="Exam paused"
                className="absolute inset-0 z-20 bg-white/95 backdrop-blur-md flex flex-col items-center justify-center gap-4 p-6 text-center"
              >
                <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center">
                  <Pause className="w-6 h-6" />
                </div>
                <div className="text-lg font-semibold text-slate-900">
                  Exam Paused
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={handleTogglePause}
                    className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-sky-600 text-white text-sm font-semibold hover:bg-sky-700 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Resume</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowExitModal(true)}
                    className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Exit</span>
                  </button>
                </div>
              </div>
            )}

            {/* Question Stem */}
            <div
              data-export-font="16"
              className={`min-w-0 w-full ${activeFontSize.stemClass} text-slate-900 font-medium max-w-[75ch] whitespace-pre-line break-words [overflow-wrap:anywhere]`}
            >
              <MathText text={currentQuestion.question} />
            </div>

            {/* 5 Multiple Choice Options (A - E) */}
            <div className="space-y-3" role="radiogroup" aria-label="Answer choices">
              {OPTION_LETTERS.map((letter) => {
                const isSelected = selectedOption === letter;
                const optionText = currentQuestion.options[letter];
                return (
                  <button
                    key={letter}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    disabled={isPaused}
                    onClick={() =>
                      !isPaused &&
                      onSelectAnswer(
                        currentQuestion.uid,
                        isSelected ? null : letter,
                      )
                    }
                    className={`w-full min-w-0 text-left p-3.5 sm:p-4 min-h-[52px] rounded-xl border transition-all active:scale-[0.99] flex items-start gap-3.5 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${
                      isSelected
                        ? 'bg-sky-600 border-sky-700 text-white ring-2 ring-sky-600/30'
                        : 'bg-slate-900 border-slate-800 text-white hover:bg-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <span
                      className={`w-7 h-7 rounded-md flex items-center justify-center text-xs font-mono font-bold shrink-0 mt-0.5 border transition-colors ${
                        isSelected
                          ? 'bg-sky-800 border-sky-400 text-white'
                          : 'bg-slate-800 border-slate-600 text-white'
                      }`}
                    >
                      {letter}
                    </span>
                    <span
                      data-export-font="16"
                      className={`flex-1 min-w-0 ${activeFontSize.optionClass} text-white whitespace-pre-line break-words [overflow-wrap:anywhere]`}
                    >
                      <MathText text={optionText} />
                    </span>
                    {isSelected && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-white shrink-0 mt-1">
                        <Check className="w-4 h-4" />
                        <span className="hidden sm:inline">Selected</span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Desktop Previous / Next Bar */}
            <div
              data-export-ignore="true"
              className="hidden lg:flex mt-2 px-4 py-3 rounded-xl bg-blue-950 border border-blue-900 text-white items-center justify-between gap-4"
            >
              <button
                type="button"
                onClick={() => !isPaused && setCurrentIndex((prev) => Math.max(0, prev - 1))}
                disabled={isPaused || currentIndex === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-blue-700/80 bg-blue-900 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Previous</span>
              </button>

              <span className="text-xs text-blue-200 font-medium tabular-nums">
                {answeredCount} of {questions.length} answered
              </span>

              {currentIndex < questions.length - 1 ? (
                <button
                  type="button"
                  disabled={isPaused}
                  onClick={() =>
                    !isPaused &&
                    setCurrentIndex((prev) =>
                      Math.min(questions.length - 1, prev + 1),
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-blue-700 border border-blue-500 text-white text-sm font-semibold hover:bg-blue-600 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap transition-colors"
                >
                  <span>Next</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isPaused}
                  onClick={() => setShowSubmitModal(true)}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-sky-600 border border-sky-400 text-white text-sm font-semibold hover:bg-sky-500 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Finish & Submit</span>
                </button>
              )}
            </div>
          </section>

          {/* Right Sidebar: Question Number Grid (Desktop) */}
          <DesktopNavigator
            groupedQuestions={groupedQuestions}
            answeredCount={answeredCount}
            totalQuestions={questions.length}
            currentIndex={currentIndex}
            answers={answers}
            visitedUids={visitedUids}
            isPaused={isPaused}
            onSelectIndex={handleSelectQuestionIndex}
          />
        </div>
      </main>

      {/* Mobile Thumb-Zone Bottom Bar */}
      <nav
        aria-label="Mobile question navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-blue-950/95 backdrop-blur-md border-t border-blue-900 px-3 py-1.5 pb-safe"
      >
        <div className="max-w-lg mx-auto grid grid-cols-3 items-center gap-2">
          <button
            type="button"
            onClick={() => !isPaused && setCurrentIndex((prev) => Math.max(0, prev - 1))}
            disabled={isPaused || currentIndex === 0}
            className="min-h-[44px] rounded-xl border border-blue-700/80 bg-blue-900 text-xs font-semibold text-white hover:bg-blue-800 active:scale-[0.98] transition-all disabled:opacity-40 inline-flex items-center justify-center gap-1 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Prev</span>
          </button>

          <button
            type="button"
            disabled={isPaused}
            onClick={() => !isPaused && setShowMobileGrid(true)}
            aria-label="Open question navigator"
            className="min-h-[44px] rounded-xl border border-blue-700/80 bg-blue-900/60 text-xs font-mono font-semibold text-white tabular-nums hover:bg-blue-800/80 active:scale-[0.98] transition-all disabled:opacity-40 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Grid className="w-4 h-4 text-blue-200" />
            <span>
              {currentIndex + 1}/{questions.length}
            </span>
          </button>

          {currentIndex < questions.length - 1 ? (
            <button
              type="button"
              disabled={isPaused}
              onClick={() =>
                !isPaused &&
                setCurrentIndex((prev) =>
                  Math.min(questions.length - 1, prev + 1),
                )
              }
              className="min-h-[44px] rounded-xl bg-blue-700 border border-blue-500 text-white text-xs font-semibold hover:bg-blue-600 active:scale-[0.98] transition-all disabled:opacity-40 inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <span>Next</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={isPaused}
              onClick={() => setShowSubmitModal(true)}
              className="min-h-[44px] rounded-xl bg-sky-600 border border-sky-400 text-white text-xs font-semibold hover:bg-sky-500 active:scale-[0.98] transition-all disabled:opacity-40 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Submit</span>
            </button>
          )}
        </div>
      </nav>

      {/* Mobile Navigator Bottom Sheet */}
      {showMobileGrid && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mobile question navigator"
          onClick={() => setShowMobileGrid(false)}
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs lg:hidden flex items-end justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-lg max-h-[82vh] rounded-t-3xl px-5 pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))] flex flex-col gap-4 overflow-y-auto shadow-2xl"
          >
            {/* Drag Handle Affordance */}
            <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto my-1 shrink-0" />

            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Question Navigator
                </h2>
                <p className="text-xs text-slate-500 tabular-nums">
                  {answeredCount} of {questions.length} answered
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowMobileGrid(false)}
                aria-label="Close navigator"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3.5 text-xs text-slate-700 font-medium">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-emerald-600 inline-block" />
                <span>Answered</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-yellow-400 border border-yellow-500 inline-block" />
                <span>Unanswered</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-slate-950 inline-block" />
                <span>Unread</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs border-2 border-sky-600 bg-white inline-block" />
                <span>Active</span>
              </span>
            </div>

            <div className="space-y-5 flex-1">
              {groupedQuestions.map(({ section, range, items, sectionAnswered }) => (
                <div key={section.id} className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-800 truncate">
                      Type {section.id}
                      {section.title ? `: ${section.title}` : ''}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500 shrink-0">
                      {range ? `Q${range.startNumber}–${range.endNumber} ` : ''}(
                      {sectionAnswered}/{items.length})
                    </span>
                  </div>

                  <div className="grid grid-cols-5 sm:grid-cols-6 gap-2.5">
                    {items.map(({ question, index }) => {
                      const isActive = index === currentIndex;
                      const isAnswered = answers[question.uid] !== undefined;
                      const isVisited = visitedUids.has(question.uid);
                      return (
                        <button
                          key={question.uid}
                          type="button"
                          onClick={() => {
                            setCurrentIndex(index);
                            setShowMobileGrid(false);
                          }}
                          className={`min-h-[44px] rounded-xl font-mono text-xs tabular-nums font-bold border transition-colors cursor-pointer ${
                            isAnswered
                              ? 'bg-emerald-600 border-emerald-700 text-white'
                              : isVisited
                              ? 'bg-yellow-400 border-yellow-500 text-yellow-950'
                              : 'bg-slate-950 border-slate-950 text-white'
                          } ${isActive ? 'ring-2 ring-sky-600 ring-offset-2' : ''}`}
                        >
                          {question.number}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Early Submit Confirmation Modal */}
      {showSubmitModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="submit-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-6 space-y-5">
            <div className="space-y-1.5">
              <h2 id="submit-modal-title" className="text-lg font-semibold text-slate-900">
                Submit Exam Now?
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Once submitted, your answers will be graded immediately and you cannot return to modify your responses.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-4 text-center">
              <div>
                <div className="text-xs text-slate-500">Answered</div>
                <div className="text-lg font-mono font-semibold text-emerald-700 tabular-nums mt-0.5">
                  {answeredCount}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Unanswered</div>
                <div className="text-lg font-mono font-semibold text-amber-700 tabular-nums mt-0.5">
                  {unansweredCount}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Time Left</div>
                <div className="text-lg font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                  {formatDurationMMSS(remainingSeconds)}
                </div>
              </div>
            </div>

            {unansweredCount > 0 && (
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>
                  You still have {unansweredCount} unanswered{' '}
                  {unansweredCount === 1 ? 'question' : 'questions'}. Unanswered items will be scored as blank.
                </span>
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Continue Exam
              </button>
              <button
                type="button"
                onClick={handleConfirmSubmit}
                className="px-4 py-2 rounded-lg bg-sky-600 text-sm font-semibold text-white hover:bg-sky-700 cursor-pointer"
              >
                Submit Exam Now
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Exit Confirmation Modal */}
      {showExitModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="exit-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-sm w-full p-6 space-y-5">
            <h2 id="exit-modal-title" className="text-lg font-semibold text-slate-900">
              Exit Exam?
            </h2>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handleSaveAndExit}
                className="min-h-[44px] w-full px-4 py-2.5 rounded-lg bg-sky-600 text-sm font-semibold text-white hover:bg-sky-700 cursor-pointer"
              >
                Save & Continue Later
              </button>
              <button
                type="button"
                onClick={handleDiscardAndExit}
                className="min-h-[44px] w-full px-4 py-2.5 rounded-lg border border-red-300 bg-red-50 text-sm font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
              >
                Exit without Saving
              </button>
              <button
                type="button"
                onClick={() => setShowExitModal(false)}
                className="min-h-[44px] w-full px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Time Up Modal */}
      {showTimeUpModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="timeup-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-sm w-full p-6 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-red-100 text-red-700 flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5" />
              </div>
              <h2 id="timeup-modal-title" className="text-lg font-semibold text-slate-900">
                Time is Up
              </h2>
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={handleTimeUpContinue}
                className="min-h-[44px] flex-1 px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                Continue
              </button>
              <button
                type="button"
                onClick={handleTimeUpDone}
                className="min-h-[44px] flex-1 px-4 py-2 rounded-lg bg-sky-600 text-sm font-semibold text-white hover:bg-sky-700 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      <SaveImageModal
        isOpen={showSaveImageModal}
        onSelectOrientation={(orientation) => void handleSaveAsImage(orientation)}
        onClose={() => setShowSaveImageModal(false)}
      />
    </div>
  );
};
