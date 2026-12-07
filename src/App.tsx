import { useCallback, useEffect, useRef, useState } from 'react';
import {
  APP_VERSION,
  AppView,
  DEFAULT_EXAM_CONFIG,
  DEFAULT_MANUAL_QUIZ_CONFIG,
  ExamConfig,
  ExamQuestion,
  ManualQuizConfig,
  OptionLetter,
  SavedExamSession,
  SectionGenerationProgress,
} from './types/exam';
import { getSectionCount, getSectionRanges, validateExamConfig } from './utils/validation';
import {
  clearSavedConfig,
  clearSavedExamSession,
  clearSavedManualQuiz,
  loadSavedConfig,
  loadSavedExamSession,
  loadSavedExamSessionAsync,
  loadSavedManualQuiz,
  loadSavedManualQuizAsync,
  saveConfig,
  saveExamSession,
  saveManualQuiz,
} from './utils/storage';
import {
  buildManualExamQuestions,
  validateManualQuizConfig,
} from './utils/quizParser';
import { ConfigView } from './components/ConfigView';
import { ExamProgressSnapshot, ExamView } from './components/ExamView';
import { ResultsView } from './components/ResultsView';

const CHUNK_SIZE = 10;

export default function App() {
  const [view, setView] = useState<AppView>('config');
  const [config, setConfig] = useState<ExamConfig>(() => loadSavedConfig());
  const [manualQuiz, setManualQuiz] = useState<ManualQuizConfig>(() =>
    loadSavedManualQuiz(),
  );
  const [activeExamConfig, setActiveExamConfig] = useState<ExamConfig>(() =>
    loadSavedConfig(),
  );
  const [questions, setQuestions] = useState<ExamQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, OptionLetter>>({});
  const [timeSpentSeconds, setTimeSpentSeconds] = useState<number>(0);
  const [savedSession, setSavedSession] = useState<SavedExamSession | null>(() =>
    loadSavedExamSession(),
  );
  const [examResumeState, setExamResumeState] = useState<{
    key: number;
    initialIndex: number;
    initialRemainingSeconds?: number;
    initialIsOvertime?: boolean;
    initialVisitedUids?: string[];
  }>({ key: 0, initialIndex: 0 });

  const manualDirtyRef = useRef<boolean>(false);
  const sessionDirtyRef = useRef<boolean>(false);
  const latestManualQuizRef = useRef<ManualQuizConfig>(manualQuiz);
  latestManualQuizRef.current = manualQuiz;

  useEffect(() => {
    let active = true;
    void loadSavedManualQuizAsync().then((idbQuiz) => {
      if (active && idbQuiz && !manualDirtyRef.current) {
        setManualQuiz(idbQuiz);
      }
    });
    void loadSavedExamSessionAsync().then((idbSession) => {
      if (active && idbSession && !sessionDirtyRef.current) {
        setSavedSession(idbSession);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    saveConfig(config);
  }, [config]);

  useEffect(() => {
    if (!manualDirtyRef.current) return;
    const timer = window.setTimeout(() => {
      saveManualQuiz(manualQuiz);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [manualQuiz]);

  useEffect(() => {
    const handleBeforeUnload = () => {
      if (manualDirtyRef.current) {
        saveManualQuiz(latestManualQuizRef.current);
      }
    };
    window.addEventListener('pagehide', handleBeforeUnload);
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('pagehide', handleBeforeUnload);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, []);

  const handleChangeManualQuiz = useCallback((next: ManualQuizConfig) => {
    manualDirtyRef.current = true;
    setManualQuiz(next);
  }, []);

  const handleResetDefaults = useCallback(() => {
    clearSavedConfig();
    setConfig(DEFAULT_EXAM_CONFIG);
  }, []);

  const handleResetManualQuiz = useCallback(() => {
    manualDirtyRef.current = false;
    clearSavedManualQuiz();
    setManualQuiz(DEFAULT_MANUAL_QUIZ_CONFIG);
  }, []);

  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [generationProgress, setGenerationProgress] = useState<
    SectionGenerationProgress[]
  >([]);

  const abortControllerRef = useRef<AbortController | null>(null);

  const handleCancelGeneration = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsGenerating(false);
    setGenerationError(null);
  }, []);

  const handleGenerateAndStart = useCallback(async () => {
    const validation = validateExamConfig(config);
    if (!validation.isValid) {
      return;
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const enabledSections = config.sections.filter((sec) => sec.enabled);
    const sectionRanges = getSectionRanges(config.sections);

    const initialProgress: SectionGenerationProgress[] = enabledSections.map(
      (sec) => ({
        sectionId: sec.id,
        title: sec.title || `Question Type ${sec.id}`,
        targetCount: getSectionCount(sec),
        generatedCount: 0,
        status: 'queued',
      }),
    );

    setGenerationProgress(initialProgress);
    setGenerationError(null);
    setIsGenerating(true);

    const allGenerated: ExamQuestion[] = [];

    try {
      for (let sIdx = 0; sIdx < enabledSections.length; sIdx++) {
        const section = enabledSections[sIdx];
        const targetCount = getSectionCount(section);
        const rangeStart = sectionRanges[section.id]?.startNumber ?? 1;

        setGenerationProgress((prev) =>
          prev.map((item) =>
            item.sectionId === section.id
              ? { ...item, status: 'generating' }
              : item,
          ),
        );

        const sectionQuestions: ExamQuestion[] = [];

        while (sectionQuestions.length < targetCount) {
          if (controller.signal.aborted) {
            return;
          }

          const remaining = targetCount - sectionQuestions.length;
          const batchCount = Math.min(CHUNK_SIZE, remaining);
          const nextStartNumber = rangeStart + sectionQuestions.length;

          const response = await fetch('/api/generate-questions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              examTitle: config.examTitle,
              model: config.aiModel,
              sectionId: section.id,
              sectionTitle: section.title || `Question Type ${section.id}`,
              instructions: section.instructions,
              startNumber: nextStartNumber,
              count: batchCount,
              useSearchGrounding: config.useSearchGrounding,
              existingStems: sectionQuestions.map((q) => q.question),
            }),
          });

          const payload = await response.json();
          if (!response.ok) {
            throw new Error(
              payload.error ||
                `Failed to generate questions for Question Type ${section.id}.`,
            );
          }

          const batchItems = (payload.questions || []) as ExamQuestion[];
          if (batchItems.length === 0) {
            throw new Error(
              `No questions were returned for Question Type ${section.id}. Please check your prompt and retry.`,
            );
          }

          for (const item of batchItems) {
            if (sectionQuestions.length >= targetCount) break;
            const localIdx = sectionQuestions.length;
            const exactNumber = rangeStart + localIdx;
            sectionQuestions.push({
              ...item,
              uid: `s${section.id}-${localIdx}-${exactNumber}`,
              number: exactNumber,
              sectionId: section.id,
              sectionTitle: section.title || `Question Type ${section.id}`,
            });
          }

          setGenerationProgress((prev) =>
            prev.map((item) =>
              item.sectionId === section.id
                ? { ...item, generatedCount: sectionQuestions.length }
                : item,
            ),
          );
        }

        setGenerationProgress((prev) =>
          prev.map((item) =>
            item.sectionId === section.id
              ? { ...item, status: 'completed', generatedCount: targetCount }
              : item,
          ),
        );

        allGenerated.push(...sectionQuestions);
      }

      sessionDirtyRef.current = true;
      clearSavedExamSession();
      setSavedSession(null);
      setExamResumeState((prev) => ({
        key: prev.key + 1,
        initialIndex: 0,
      }));
      setActiveExamConfig(config);
      setQuestions(allGenerated);
      setAnswers({});
      setTimeSpentSeconds(0);
      setIsGenerating(false);
      setView('exam');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      const message =
        err instanceof Error
          ? err.message
          : 'An unexpected error occurred during question generation.';
      setGenerationError(message);
      setGenerationProgress((prev) =>
        prev.map((item) =>
          item.status === 'generating'
            ? { ...item, status: 'error', error: message }
            : item,
        ),
      );
      setIsGenerating(false);
    }
  }, [config]);

  const handleStartManualQuiz = useCallback(async () => {
    if (manualDirtyRef.current) {
      saveManualQuiz(manualQuiz);
    }

    const manualValidation = validateManualQuizConfig(manualQuiz);
    if (!manualValidation.isValid) {
      return;
    }

    const built = buildManualExamQuestions(manualQuiz);
    if (built.questions.length === 0) {
      return;
    }

    const nextExamConfig: ExamConfig = {
      ...config,
      examTitle: manualQuiz.quizTitle || 'Custom Quiz Exam',
      durationMinutes: manualQuiz.durationMinutes,
      sections: built.sections,
    };

    if (manualQuiz.aiModel === 'none') {
      sessionDirtyRef.current = true;
      clearSavedExamSession();
      setSavedSession(null);
      setExamResumeState((prev) => ({
        key: prev.key + 1,
        initialIndex: 0,
      }));
      setActiveExamConfig(nextExamConfig);
      setQuestions(built.questions);
      setAnswers({});
      setTimeSpentSeconds(0);
      setView('exam');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const activeSections = built.sections.filter((s) => s.enabled && s.questionCount > 0);
    setGenerationProgress(
      activeSections.map((sec) => ({
        sectionId: sec.id,
        title: sec.title || `Quiz ${sec.id}`,
        targetCount: sec.questionCount,
        generatedCount: 0,
        status: 'queued',
      })),
    );
    setGenerationError(null);
    setIsGenerating(true);

    try {
      const explanationMap = new Map<string, string>();

      for (const sec of activeSections) {
        const secQuestions = built.questions.filter((q) => q.sectionId === sec.id);

        setGenerationProgress((prev) =>
          prev.map((item) =>
            item.sectionId === sec.id ? { ...item, status: 'generating' } : item,
          ),
        );

        for (let i = 0; i < secQuestions.length; i += CHUNK_SIZE) {
          if (controller.signal.aborted) {
            return;
          }

          const batch = secQuestions.slice(i, i + CHUNK_SIZE);
          const response = await fetch('/api/explain-questions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              model: manualQuiz.aiModel,
              questions: batch.map((q) => ({
                uid: q.uid,
                question: q.question,
                options: q.options,
                correctAnswer: q.correctAnswer,
              })),
            }),
          });

          const payload = await response.json();
          if (!response.ok) {
            throw new Error(
              payload.error || `Failed to generate explanations for Quiz ${sec.id}.`,
            );
          }

          const explanations = (payload.explanations || []) as Array<{
            uid: string;
            explanation: string;
          }>;
          for (const exp of explanations) {
            if (exp?.uid && exp?.explanation) {
              explanationMap.set(exp.uid, exp.explanation.trim());
            }
          }

          const processed = Math.min(secQuestions.length, i + batch.length);
          setGenerationProgress((prev) =>
            prev.map((item) =>
              item.sectionId === sec.id
                ? { ...item, generatedCount: processed }
                : item,
            ),
          );
        }

        setGenerationProgress((prev) =>
          prev.map((item) =>
            item.sectionId === sec.id
              ? { ...item, status: 'completed', generatedCount: secQuestions.length }
              : item,
          ),
        );
      }

      const enrichedQuestions = built.questions.map((q) => ({
        ...q,
        explanation: explanationMap.get(q.uid) ?? '',
      }));

      sessionDirtyRef.current = true;
      clearSavedExamSession();
      setSavedSession(null);
      setExamResumeState((prev) => ({
        key: prev.key + 1,
        initialIndex: 0,
      }));
      setActiveExamConfig(nextExamConfig);
      setQuestions(enrichedQuestions);
      setAnswers({});
      setTimeSpentSeconds(0);
      setIsGenerating(false);
      setView('exam');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      const message =
        err instanceof Error
          ? err.message
          : 'An unexpected error occurred while preparing quiz explanations.';
      setGenerationError(message);
      setGenerationProgress((prev) =>
        prev.map((item) =>
          item.status === 'generating'
            ? { ...item, status: 'error', error: message }
            : item,
        ),
      );
      setIsGenerating(false);
    }
  }, [config, manualQuiz]);

  const handleSelectAnswer = useCallback(
    (questionUid: string, option: OptionLetter | null) => {
      setAnswers((prev) => {
        const next = { ...prev };
        if (option === null) {
          delete next[questionUid];
        } else {
          next[questionUid] = option;
        }
        return next;
      });
    },
    [],
  );

  const handleFinishExam = useCallback((elapsedSeconds: number) => {
    sessionDirtyRef.current = true;
    clearSavedExamSession();
    setSavedSession(null);
    setTimeSpentSeconds(elapsedSeconds);
    setView('results');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleExitAndContinueLater = useCallback(
    (snapshot: ExamProgressSnapshot) => {
      if (questions.length === 0) {
        setView('config');
        return;
      }
      sessionDirtyRef.current = true;
      const nextSession: SavedExamSession = {
        activeExamConfig,
        questions,
        answers,
        currentIndex: snapshot.currentIndex,
        remainingSeconds: snapshot.isOvertime
          ? Math.trunc(snapshot.remainingSeconds)
          : Math.max(1, snapshot.remainingSeconds),
        isOvertime: snapshot.isOvertime,
        visitedUids: snapshot.visitedUids,
        savedAt: Date.now(),
      };
      saveExamSession(nextSession);
      setSavedSession(nextSession);
      setQuestions([]);
      setAnswers({});
      setView('config');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [activeExamConfig, questions, answers],
  );

  const handleExitWithoutSaving = useCallback(() => {
    sessionDirtyRef.current = true;
    clearSavedExamSession();
    setSavedSession(null);
    setQuestions([]);
    setAnswers({});
    setView('config');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleContinueSavedSession = useCallback(() => {
    if (!savedSession || savedSession.questions.length === 0) {
      return;
    }
    setActiveExamConfig(savedSession.activeExamConfig);
    setQuestions(savedSession.questions);
    setAnswers(savedSession.answers);
    setExamResumeState((prev) => ({
      key: prev.key + 1,
      initialIndex: savedSession.currentIndex,
      initialRemainingSeconds: savedSession.remainingSeconds,
      initialIsOvertime: savedSession.isOvertime,
      initialVisitedUids: savedSession.visitedUids,
    }));
    setView('exam');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [savedSession]);

  const handleCreateNewExam = useCallback(() => {
    setView('config');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const isConfigValid = validateExamConfig(config).isValid;
  const isManualValid = validateManualQuizConfig(manualQuiz).isValid;
  const isYourQuizMode = config.activeTemplate === 'template_your_quiz';
  const canStartActive = isYourQuizMode ? isManualValid : isConfigValid;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {view !== 'exam' && (
        <header className="bg-white border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-4 sm:gap-8">
            {/* Zone 1: Brand Wordmark + GMT+7 Version */}
            <button
              type="button"
              onClick={handleCreateNewExam}
              className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer min-h-[44px] inline-flex items-center gap-2"
            >
              <span>Meridian CAT Studio</span>
              <span className="text-[11px] font-mono font-medium text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                v{APP_VERSION}
              </span>
            </button>

            {/* Zone 2: Clean Single-Line Navigation Links */}
            <nav
              aria-label="Exam workflow"
              className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
            >
              <button
                type="button"
                onClick={() => setView('config')}
                className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  view === 'config'
                    ? 'text-slate-900 underline underline-offset-8 decoration-2 decoration-sky-600'
                    : 'hover:text-slate-900'
                }`}
              >
                Configuration
              </button>
              <button
                type="button"
                disabled={questions.length === 0}
                onClick={() => questions.length > 0 && setView('exam')}
                className="whitespace-nowrap shrink-0 transition-colors disabled:opacity-40 disabled:cursor-not-allowed hover:text-slate-900 cursor-pointer"
              >
                Exam Session
              </button>
              <button
                type="button"
                disabled={questions.length === 0 || view !== 'results'}
                onClick={() => setView('results')}
                className={`whitespace-nowrap shrink-0 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                  view === 'results'
                    ? 'text-slate-900 underline underline-offset-8 decoration-2 decoration-sky-600'
                    : 'hover:text-slate-900'
                }`}
              >
                Results & Review
              </button>
            </nav>

            {/* Zone 3: Single Primary Action */}
            <div className="flex items-center shrink-0">
              {view === 'config' ? (
                <button
                  type="button"
                  onClick={isYourQuizMode ? handleStartManualQuiz : handleGenerateAndStart}
                  disabled={!canStartActive || isGenerating}
                  className="px-4 min-h-[40px] sm:min-h-[38px] rounded-lg bg-sky-600 text-white text-xs sm:text-sm font-semibold hover:bg-sky-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Start Exam
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleCreateNewExam}
                  className="px-4 min-h-[40px] sm:min-h-[38px] rounded-lg bg-sky-600 text-white text-xs sm:text-sm font-semibold hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  New Exam
                </button>
              )}
            </div>
          </div>
        </header>
      )}

      <div className="flex-1">
        {view === 'config' && (
          <ConfigView
            config={config}
            onChangeConfig={setConfig}
            onResetDefaults={handleResetDefaults}
            onGenerateAndStart={handleGenerateAndStart}
            manualQuiz={manualQuiz}
            onChangeManualQuiz={handleChangeManualQuiz}
            onResetManualQuiz={handleResetManualQuiz}
            onStartManualQuiz={handleStartManualQuiz}
            savedSession={savedSession}
            onContinueSavedSession={handleContinueSavedSession}
            isGenerating={isGenerating}
            generationProgress={generationProgress}
            generationError={generationError}
            onCancelGeneration={handleCancelGeneration}
          />
        )}

        {view === 'exam' && (
          <ExamView
            key={examResumeState.key}
            config={activeExamConfig}
            questions={questions}
            answers={answers}
            initialIndex={examResumeState.initialIndex}
            initialRemainingSeconds={examResumeState.initialRemainingSeconds}
            initialIsOvertime={examResumeState.initialIsOvertime}
            initialVisitedUids={examResumeState.initialVisitedUids}
            onSelectAnswer={handleSelectAnswer}
            onFinishExam={handleFinishExam}
            onExitAndContinueLater={handleExitAndContinueLater}
            onExitWithoutSaving={handleExitWithoutSaving}
          />
        )}

        {view === 'results' && (
          <ResultsView
            config={activeExamConfig}
            questions={questions}
            answers={answers}
            timeSpentSeconds={timeSpentSeconds}
            onCreateNewExam={handleCreateNewExam}
          />
        )}
      </div>
    </div>
  );
}
