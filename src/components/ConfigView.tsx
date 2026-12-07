import React, { useDeferredValue, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  Download,
  Eye,
  EyeOff,
  Globe,
  Layers,
  Loader2,
  Lock,
  Play,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  AI_MODEL_OPTIONS,
  ExamConfig,
  GeminiModelId,
  ManualQuizConfig,
  PRESET_TEMPLATES,
  PresetTemplate,
  QUIZ_AI_MODEL_OPTIONS,
  QuizAiModelId,
  SavedExamSession,
  SectionGenerationProgress,
} from '../types/exam';
import {
  formatDurationMMSS,
  getSectionCount,
  getSectionRanges,
  validateExamConfig,
} from '../utils/validation';
import {
  combineBoxValidations,
  validateManualQuizBox,
} from '../utils/quizParser';

interface ConfigViewProps {
  config: ExamConfig;
  onChangeConfig: (next: ExamConfig) => void;
  onResetDefaults: () => void;
  onGenerateAndStart: () => void;
  manualQuiz: ManualQuizConfig;
  onChangeManualQuiz: (next: ManualQuizConfig) => void;
  onResetManualQuiz: () => void;
  onStartManualQuiz: () => void;
  savedSession: SavedExamSession | null;
  onContinueSavedSession: () => void;
  isGenerating: boolean;
  generationProgress: SectionGenerationProgress[];
  generationError: string | null;
  onCancelGeneration: () => void;
}

const QUESTIONS_PLACEHOLDER = `/-/-/

Q1 = ...
OPTION1 = a. {...}; b. {...}; c. {...}; d. {...}; e. {...};

/-/-/

Q2 = ...
OPTION2 = a. {...}; b. {...}; c. {...}; d. {...}; e. {...};

/-/-/`;

const ANSWER_KEY_PLACEHOLDER = `ANSWER OPTIONS

1 = A; 2 = B; 3 = C;`;

function formatGmt7Timestamp(): string {
  const gmt7 = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const yyyy = gmt7.getUTCFullYear();
  const mm = String(gmt7.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(gmt7.getUTCDate()).padStart(2, '0');
  const hh = String(gmt7.getUTCHours()).padStart(2, '0');
  const min = String(gmt7.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}${mm}${dd}.${hh}${min}`;
}

function downloadUtf16TextFile(filename: string, content: string): void {
  const buffer = new ArrayBuffer(2 + content.length * 2);
  const view = new DataView(buffer);
  view.setUint8(0, 0xff);
  view.setUint8(1, 0xfe);
  for (let i = 0; i < content.length; i++) {
    view.setUint16(2 + i * 2, content.charCodeAt(i), true);
  }
  const blob = new Blob([buffer], { type: 'text/plain;charset=utf-16le' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const ConfigView: React.FC<ConfigViewProps> = ({
  config,
  onChangeConfig,
  onResetDefaults,
  onGenerateAndStart,
  manualQuiz,
  onChangeManualQuiz,
  onResetManualQuiz,
  onStartManualQuiz,
  savedSession,
  onContinueSavedSession,
  isGenerating,
  generationProgress,
  generationError,
  onCancelGeneration,
}) => {
  const isYourQuizMode = config.activeTemplate === 'template_your_quiz';
  const validation = validateExamConfig(config);
  const sectionRanges = getSectionRanges(config.sections);
  const deferredBoxes = useDeferredValue(manualQuiz.boxes);
  const box1Res = useMemo(
    () => validateManualQuizBox(deferredBoxes[0]),
    [
      deferredBoxes[0].enabled,
      deferredBoxes[0].questionsText,
      deferredBoxes[0].answerKeyText,
    ],
  );
  const box2Res = useMemo(
    () => validateManualQuizBox(deferredBoxes[1]),
    [
      deferredBoxes[1].enabled,
      deferredBoxes[1].questionsText,
      deferredBoxes[1].answerKeyText,
    ],
  );
  const box3Res = useMemo(
    () => validateManualQuizBox(deferredBoxes[2]),
    [
      deferredBoxes[2].enabled,
      deferredBoxes[2].questionsText,
      deferredBoxes[2].answerKeyText,
    ],
  );
  const manualValidation = useMemo(
    () =>
      combineBoxValidations(manualQuiz, {
        1: box1Res,
        2: box2Res,
        3: box3Res,
      }),
    [manualQuiz.durationMinutes, manualQuiz.boxes, box1Res, box2Res, box3Res],
  );
  const [revealedKeys, setRevealedKeys] = useState<Record<1 | 2 | 3, boolean>>({
    1: false,
    2: false,
    3: false,
  });

  const applyTemplate = (tpl: PresetTemplate) => {
    if (tpl.id === 'template_your_quiz') {
      onChangeConfig({
        ...config,
        activeTemplate: 'template_your_quiz',
      });
      return;
    }

    const counts = tpl.counts ?? [35, 40, 35];
    const durationMinutes = tpl.durationMinutes ?? 100;

    onChangeConfig({
      ...config,
      activeTemplate: tpl.id,
      durationMinutes,
      sections: [
        { ...config.sections[0], enabled: true, questionCount: counts[0] },
        { ...config.sections[1], enabled: true, questionCount: counts[1] },
        { ...config.sections[2], enabled: true, questionCount: counts[2] },
      ],
    });
  };

  const handleDurationChange = (rawVal: string) => {
    const parsed = parseInt(rawVal, 10);
    const durationMinutes = Number.isNaN(parsed) ? 0 : Math.max(0, parsed);
    onChangeConfig({
      ...config,
      durationMinutes,
    });
  };

  const handleQuizDurationChange = (rawVal: string) => {
    const parsed = parseInt(rawVal, 10);
    const durationMinutes = Number.isNaN(parsed) ? 0 : Math.max(0, parsed);
    onChangeManualQuiz({
      ...manualQuiz,
      durationMinutes,
    });
  };

  const handleToggleSection = (index: 0 | 1 | 2) => {
    const targetSection = config.sections[index];
    const currentlyEnabledCount = config.sections.filter((s) => s.enabled).length;
    if (targetSection.enabled && currentlyEnabledCount <= 1) {
      return;
    }

    const nextSections = [...config.sections] as ExamConfig['sections'];
    nextSections[index] = {
      ...nextSections[index],
      enabled: !targetSection.enabled,
    };

    onChangeConfig({
      ...config,
      sections: nextSections,
    });
  };

  const updateSection = (
    index: 0 | 1 | 2,
    patch: Partial<ExamConfig['sections'][0]>,
  ) => {
    const nextSections = [...config.sections] as ExamConfig['sections'];
    nextSections[index] = { ...nextSections[index], ...patch };
    onChangeConfig({
      ...config,
      sections: nextSections,
    });
  };

  const handleToggleQuizBox = (index: 0 | 1 | 2) => {
    const targetBox = manualQuiz.boxes[index];
    const enabledCount = manualQuiz.boxes.filter((b) => b.enabled).length;
    if (targetBox.enabled && enabledCount <= 1) {
      return;
    }

    const nextBoxes = [...manualQuiz.boxes] as ManualQuizConfig['boxes'];
    nextBoxes[index] = {
      ...nextBoxes[index],
      enabled: !targetBox.enabled,
    };

    onChangeManualQuiz({
      ...manualQuiz,
      boxes: nextBoxes,
    });
  };

  const updateQuizBox = (
    index: 0 | 1 | 2,
    patch: Partial<ManualQuizConfig['boxes'][0]>,
  ) => {
    const nextBoxes = [...manualQuiz.boxes] as ManualQuizConfig['boxes'];
    nextBoxes[index] = { ...nextBoxes[index], ...patch };
    onChangeManualQuiz({
      ...manualQuiz,
      boxes: nextBoxes,
    });
  };

  const isPresetMatched = useMemo(() => {
    if (isYourQuizMode) return true;
    const activeTpl = PRESET_TEMPLATES.find((t) => t.id === config.activeTemplate);
    if (!activeTpl || !activeTpl.counts) return false;
    return (
      config.sections.every((s) => s.enabled) &&
      config.durationMinutes === activeTpl.durationMinutes &&
      config.sections[0].questionCount === activeTpl.counts[0] &&
      config.sections[1].questionCount === activeTpl.counts[1] &&
      config.sections[2].questionCount === activeTpl.counts[2]
    );
  }, [config, isYourQuizMode]);

  const totalTarget = generationProgress.reduce((acc, s) => acc + s.targetCount, 0);
  const totalGenerated = generationProgress.reduce((acc, s) => acc + s.generatedCount, 0);
  const overallPercent = totalTarget > 0 ? Math.round((totalGenerated / totalTarget) * 100) : 0;

  const handleDownloadBoxQuestion = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    downloadUtf16TextFile(`Q.${formatGmt7Timestamp()}.txt`, trimmed);
  };

  const handleDownloadBoxAnswer = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    downloadUtf16TextFile(`A.${formatGmt7Timestamp()}.txt`, trimmed);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 sm:pb-8 space-y-6 sm:space-y-8">
      {/* Page Title & Primary CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
          Exam Configuration
        </h1>

        <div className="flex flex-wrap items-center gap-3">
          {savedSession && (
            <button
              type="button"
              onClick={onContinueSavedSession}
              disabled={isGenerating}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2.5 px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold shadow-sm hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Continue</span>
              <span className="font-mono text-xs bg-emerald-700/80 px-2 py-0.5 rounded tabular-nums">
                Q{savedSession.currentIndex + 1}/{savedSession.questions.length} ·{' '}
                {formatDurationMMSS(savedSession.remainingSeconds)}
              </span>
            </button>
          )}

          {isYourQuizMode ? (
            <button
              type="button"
              onClick={onStartManualQuiz}
              disabled={!manualValidation.isValid || isGenerating}
              className="hidden sm:inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-lg bg-sky-600 text-white text-sm font-semibold shadow-sm hover:bg-sky-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Start Quiz Exam</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onGenerateAndStart}
              disabled={!validation.isValid || isGenerating}
              className="hidden sm:inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-lg bg-sky-600 text-white text-sm font-semibold shadow-sm hover:bg-sky-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Generate Questions & Start Exam</span>
            </button>
          )}
        </div>
      </div>

      {/* 3 Templates Row */}
      <section aria-labelledby="preset-heading" className="space-y-3">
        <h2 id="preset-heading" className="text-sm font-semibold text-slate-700">
          Templates
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {PRESET_TEMPLATES.map((tpl) => {
            const isSelected = config.activeTemplate === tpl.id;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => applyTemplate(tpl)}
                className={`text-left p-5 rounded-xl border transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${
                  isSelected
                    ? 'bg-sky-50/60 border-sky-600 ring-1 ring-sky-600/20'
                    : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/50'
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-base font-semibold text-slate-900">
                      {tpl.label}
                    </div>
                    <div className="text-xs text-slate-600 tabular-nums">
                      {tpl.shortDesc}
                    </div>
                  </div>
                  <div
                    className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 border ${
                      isSelected
                        ? 'bg-sky-600 border-sky-600 text-white'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    {isSelected && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* TEMPLATE 1 & 2: Global Settings + Question Type Boxes */}
      {!isYourQuizMode && (
        <>
          {/* Global Settings */}
          <section
            aria-labelledby="global-settings-heading"
            className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-slate-500" />
                <h2 id="global-settings-heading" className="text-base font-semibold text-slate-900">
                  Global Settings
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                  <Check className="w-3.5 h-3.5" />
                  <span>Auto-saved</span>
                </span>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span>{isPresetMatched ? 'Preset Active' : 'Custom'}</span>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onResetDefaults}
                  className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-5">
              {/* Exam Title */}
              <div className="sm:col-span-2 space-y-1.5">
                <label htmlFor="exam-title" className="block text-sm font-medium text-slate-700">
                  Exam Title
                </label>
                <input
                  id="exam-title"
                  type="text"
                  value={config.examTitle}
                  onChange={(e) => onChangeConfig({ ...config, examTitle: e.target.value })}
                  placeholder="Comprehensive CAT Assessment"
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/15"
                />
              </div>

              {/* AI Model Selector */}
              <div className="space-y-1.5">
                <label htmlFor="ai-model" className="block text-sm font-medium text-slate-700">
                  AI Model
                </label>
                <select
                  id="ai-model"
                  value={config.aiModel}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      aiModel: e.target.value as GeminiModelId,
                    })
                  }
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/15 cursor-pointer"
                >
                  {AI_MODEL_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Total Questions (Auto-sum) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="total-questions" className="block text-sm font-medium text-slate-700">
                    Total Questions
                  </label>
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                    <Lock className="w-3 h-3" />
                    <span>Auto-sum</span>
                  </span>
                </div>
                <div className="relative">
                  <Layers className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="total-questions"
                    type="number"
                    readOnly
                    disabled
                    aria-readonly="true"
                    value={validation.totalQuestions}
                    className="w-full min-h-[44px] rounded-lg border border-slate-200 bg-slate-100 pl-9 pr-3.5 py-2.5 text-base sm:text-sm font-mono tabular-nums font-semibold text-slate-700 cursor-not-allowed select-none"
                  />
                </div>
              </div>

              {/* Exam Duration */}
              <div className="space-y-1.5">
                <label htmlFor="exam-duration" className="block text-sm font-medium text-slate-700">
                  Duration (Minutes)
                </label>
                <div className="relative">
                  <Clock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="exam-duration"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={600}
                    value={config.durationMinutes || ''}
                    onChange={(e) => handleDurationChange(e.target.value)}
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white pl-9 pr-3.5 py-2.5 text-base sm:text-sm font-mono tabular-nums text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/15"
                  />
                </div>
              </div>
            </div>

            {/* Sequence Summary & Google Search Grounding Toggle */}
            <div className="pt-2 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm tabular-nums">
                  <span className="font-semibold text-slate-900">
                    {validation.totalQuestions} Questions
                  </span>
                  {config.sections.map((sec) => {
                    const range = sectionRanges[sec.id];
                    return (
                      <span key={sec.id} className="inline-flex items-center gap-2 text-slate-600">
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className={sec.enabled ? '' : 'text-slate-400'}>
                          Box {sec.id}:{' '}
                          {sec.enabled && range
                            ? `${getSectionCount(sec)} (Q${range.startNumber}–${range.endNumber})`
                            : sec.enabled
                            ? '0'
                            : 'Off'}
                        </span>
                      </span>
                    );
                  })}
                </div>

                {validation.errors.length > 0 && (
                  <div className="flex flex-wrap items-center gap-3 text-xs text-red-700 pt-1">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{validation.errors[0]}</span>
                    </span>
                  </div>
                )}
              </div>

              <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer select-none shrink-0 min-h-[44px]">
                <input
                  type="checkbox"
                  checked={config.useSearchGrounding}
                  onChange={(e) =>
                    onChangeConfig({ ...config, useSearchGrounding: e.target.checked })
                  }
                  className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-600 cursor-pointer"
                />
                <Globe className="w-4 h-4 text-slate-500" />
                <span>Google Search Grounding</span>
              </label>
            </div>
          </section>

          {/* 3 Question Type Boxes */}
          <section aria-labelledby="boxes-heading" className="space-y-3">
            <h2 id="boxes-heading" className="text-sm font-semibold text-slate-700">
              Question Type
            </h2>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {config.sections.map((section, idx) => {
                const boxIndex = idx as 0 | 1 | 2;
                const count = getSectionCount(section);
                const range = sectionRanges[section.id];
                const isLastEnabled = section.enabled && validation.enabledCount <= 1;

                return (
                  <div
                    key={section.id}
                    className={`border rounded-xl p-5 sm:p-6 flex flex-col gap-4 transition-colors ${
                      section.enabled
                        ? 'bg-white border-slate-200'
                        : 'bg-slate-50/80 border-slate-200/80'
                    }`}
                  >
                    {/* Box Header with ON/OFF Switch */}
                    <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
                      <div className="min-w-0">
                        <h3
                          className={`text-base font-semibold ${
                            section.enabled ? 'text-slate-900' : 'text-slate-500'
                          }`}
                        >
                          Box {section.id} — Question Type {section.id}
                        </h3>
                        <div className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
                          {section.enabled
                            ? range
                              ? `${count} ${count === 1 ? 'question' : 'questions'} · Q${range.startNumber}–${range.endNumber}`
                              : '0 questions'
                            : 'Off'}
                        </div>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={section.enabled}
                        aria-label={`Toggle Question Type ${section.id}`}
                        disabled={isLastEnabled}
                        onClick={() => handleToggleSection(boxIndex)}
                        className={`inline-flex items-center gap-2 min-h-[44px] min-w-[44px] justify-end shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${
                          isLastEnabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                        }`}
                      >
                        <span
                          className={`text-xs font-semibold ${
                            section.enabled ? 'text-sky-700' : 'text-slate-500'
                          }`}
                        >
                          {section.enabled ? 'On' : 'Off'}
                        </span>
                        <span
                          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                            section.enabled ? 'bg-sky-600' : 'bg-slate-300'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                              section.enabled ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </span>
                      </button>
                    </div>

                    {/* Optional Section Title */}
                    <div className={`space-y-1.5 ${section.enabled ? '' : 'opacity-55'}`}>
                      <label
                        htmlFor={`sec-title-${section.id}`}
                        className="block text-xs font-medium text-slate-600"
                      >
                        Title (Optional)
                      </label>
                      <input
                        id={`sec-title-${section.id}`}
                        type="text"
                        disabled={!section.enabled}
                        value={section.title}
                        onChange={(e) => updateSection(boxIndex, { title: e.target.value })}
                        placeholder={`Question Type ${section.id}`}
                        className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/15 disabled:bg-slate-100 disabled:cursor-not-allowed"
                      />
                    </div>

                    {/* Number of Questions */}
                    <div className={`space-y-1.5 ${section.enabled ? '' : 'opacity-55'}`}>
                      <label
                        htmlFor={`sec-count-${section.id}`}
                        className="block text-xs font-medium text-slate-600"
                      >
                        Number of Questions
                      </label>
                      <input
                        id={`sec-count-${section.id}`}
                        type="number"
                        inputMode="numeric"
                        disabled={!section.enabled}
                        min={1}
                        max={300}
                        value={section.enabled ? section.questionCount || '' : ''}
                        placeholder={section.enabled ? '20' : '—'}
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10);
                          updateSection(boxIndex, {
                            questionCount: Number.isNaN(val) ? 0 : Math.max(0, val),
                          });
                        }}
                        className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm font-mono tabular-nums text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/15 disabled:bg-slate-100 disabled:cursor-not-allowed"
                      />
                    </div>

                    {/* Instructions / Reference Material */}
                    <div className={`space-y-1.5 flex-1 flex flex-col ${section.enabled ? '' : 'opacity-55'}`}>
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor={`sec-instructions-${section.id}`}
                          className="block text-xs font-medium text-slate-600"
                        >
                          Instructions & Reference Material
                        </label>
                        {section.enabled && section.instructions.length > 0 && (
                          <button
                            type="button"
                            onClick={() => updateSection(boxIndex, { instructions: '' })}
                            className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer min-h-[32px] px-1"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                      <textarea
                        id={`sec-instructions-${section.id}`}
                        rows={7}
                        spellCheck={false}
                        disabled={!section.enabled}
                        value={section.instructions}
                        onChange={(e) =>
                          updateSection(boxIndex, { instructions: e.target.value })
                        }
                        placeholder="Prompt, topics, or reference text..."
                        className="w-full flex-1 min-h-[168px] rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/15 resize-y leading-relaxed disabled:bg-slate-100 disabled:cursor-not-allowed"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Desktop Bottom CTA Bar */}
          <div className="hidden sm:flex justify-end pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onGenerateAndStart}
              disabled={!validation.isValid || isGenerating}
              className="inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-lg bg-sky-600 text-white text-sm font-semibold shadow-sm hover:bg-sky-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Generate Questions & Start Exam</span>
            </button>
          </div>
        </>
      )}

      {/* TEMPLATE 3: Quiz Settings + Your Quiz Box */}
      {isYourQuizMode && (
        <>
          {/* Quiz Settings */}
          <section
            aria-labelledby="quiz-settings-heading"
            className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-slate-500" />
                <h2 id="quiz-settings-heading" className="text-base font-semibold text-slate-900">
                  Quiz Settings
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                  <Check className="w-3.5 h-3.5" />
                  <span>Auto-saved</span>
                </span>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onResetManualQuiz}
                  className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-5">
              {/* Quiz Exam Title */}
              <div className="sm:col-span-2 space-y-1.5">
                <label htmlFor="quiz-exam-title" className="block text-sm font-medium text-slate-700">
                  Quiz Title
                </label>
                <input
                  id="quiz-exam-title"
                  type="text"
                  value={manualQuiz.quizTitle}
                  onChange={(e) =>
                    onChangeManualQuiz({ ...manualQuiz, quizTitle: e.target.value })
                  }
                  placeholder="Custom Quiz Exam"
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/15"
                />
              </div>

              {/* AI Model Selector (None, Flash Lite 3.1, Hydrogen) */}
              <div className="space-y-1.5">
                <label htmlFor="quiz-ai-model" className="block text-sm font-medium text-slate-700">
                  AI Model
                </label>
                <select
                  id="quiz-ai-model"
                  value={manualQuiz.aiModel}
                  onChange={(e) =>
                    onChangeManualQuiz({
                      ...manualQuiz,
                      aiModel: e.target.value as QuizAiModelId,
                    })
                  }
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/15 cursor-pointer"
                >
                  {QUIZ_AI_MODEL_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Total Questions (Auto-sum) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="quiz-total-questions" className="block text-sm font-medium text-slate-700">
                    Total Questions
                  </label>
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                    <Lock className="w-3 h-3" />
                    <span>Auto-sum</span>
                  </span>
                </div>
                <div className="relative">
                  <Layers className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="quiz-total-questions"
                    type="number"
                    readOnly
                    disabled
                    aria-readonly="true"
                    value={manualValidation.totalQuestions}
                    className="w-full min-h-[44px] rounded-lg border border-slate-200 bg-slate-100 pl-9 pr-3.5 py-2.5 text-base sm:text-sm font-mono tabular-nums font-semibold text-slate-700 cursor-not-allowed select-none"
                  />
                </div>
              </div>

              {/* Time Settings (Duration Minutes) */}
              <div className="space-y-1.5">
                <label htmlFor="quiz-duration" className="block text-sm font-medium text-slate-700">
                  Duration (Minutes)
                </label>
                <div className="relative">
                  <Clock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="quiz-duration"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={600}
                    value={manualQuiz.durationMinutes || ''}
                    onChange={(e) => handleQuizDurationChange(e.target.value)}
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white pl-9 pr-3.5 py-2.5 text-base sm:text-sm font-mono tabular-nums text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/15"
                  />
                </div>
              </div>
            </div>

            {/* Box 1-3 Toggles, Shuffle Controls & Validation */}
            <div className="pt-2 border-t border-slate-100 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-4 sm:gap-5">
                  {manualQuiz.boxes.map((box, idx) => {
                    const boxIndex = idx as 0 | 1 | 2;
                    const isLastEnabled =
                      box.enabled && manualValidation.enabledCount <= 1;
                    return (
                      <button
                        key={box.id}
                        type="button"
                        role="switch"
                        aria-checked={box.enabled}
                        aria-label={`Toggle Box ${box.id}`}
                        disabled={isLastEnabled}
                        onClick={() => handleToggleQuizBox(boxIndex)}
                        className={`inline-flex items-center gap-2 min-h-[44px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${
                          isLastEnabled
                            ? 'opacity-60 cursor-not-allowed'
                            : 'cursor-pointer'
                        }`}
                      >
                        <span className="text-sm font-medium text-slate-700">
                          Box {box.id}
                        </span>
                        <span
                          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                            box.enabled ? 'bg-sky-600' : 'bg-slate-300'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                              box.enabled ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </span>
                      </button>
                    );
                  })}

                  <span className="hidden sm:inline-block h-5 w-px bg-slate-200" aria-hidden="true" />

                  <button
                    type="button"
                    role="switch"
                    aria-checked={manualQuiz.shuffleQuestions}
                    onClick={() =>
                      onChangeManualQuiz({
                        ...manualQuiz,
                        shuffleQuestions: !manualQuiz.shuffleQuestions,
                      })
                    }
                    className="inline-flex items-center gap-2.5 min-h-[44px] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
                  >
                    <Shuffle className="w-4 h-4 text-slate-500" />
                    <span className="text-sm font-medium text-slate-700">
                      Shuffle Questions
                    </span>
                    <span
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                        manualQuiz.shuffleQuestions ? 'bg-sky-600' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                          manualQuiz.shuffleQuestions ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </span>
                  </button>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={manualQuiz.shuffleOptions}
                    onClick={() =>
                      onChangeManualQuiz({
                        ...manualQuiz,
                        shuffleOptions: !manualQuiz.shuffleOptions,
                      })
                    }
                    className="inline-flex items-center gap-2.5 min-h-[44px] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
                  >
                    <Shuffle className="w-4 h-4 text-slate-500" />
                    <span className="text-sm font-medium text-slate-700">
                      Shuffle Options
                    </span>
                    <span
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                        manualQuiz.shuffleOptions ? 'bg-sky-600' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                          manualQuiz.shuffleOptions ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </span>
                  </button>
                </div>

                {manualValidation.errors.length > 0 && (
                  <div className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{manualValidation.errors[0]}</span>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Your Quiz Box (3 Sequential Quiz Boxes) */}
          <section aria-labelledby="your-quiz-heading" className="space-y-3">
            <h2 id="your-quiz-heading" className="text-sm font-semibold text-slate-700">
              Your Quiz Box
            </h2>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {manualQuiz.boxes.map((box, idx) => {
                const boxIndex = idx as 0 | 1 | 2;
                const boxRes = manualValidation.boxResults[box.id];
                const isLastEnabled =
                  box.enabled && manualValidation.enabledCount <= 1;
                const isKeyRevealed = revealedKeys[box.id];

                return (
                  <div
                    key={box.id}
                    className={`border rounded-xl p-5 sm:p-6 flex flex-col gap-4 transition-colors ${
                      box.enabled
                        ? 'bg-white border-slate-200'
                        : 'bg-slate-50/80 border-slate-200/80'
                    }`}
                  >
                    {/* Quiz Box Header with ON/OFF Switch */}
                    <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
                      <div className="min-w-0">
                        <h3
                          className={`text-base font-semibold ${
                            box.enabled ? 'text-slate-900' : 'text-slate-500'
                          }`}
                        >
                          Box {box.id} — Quiz {box.id}
                        </h3>
                        <div className="text-xs font-mono tabular-nums mt-0.5">
                          {!box.enabled ? (
                            <span className="text-slate-400">Off</span>
                          ) : boxRes.errors.length > 0 ? (
                            <span className="text-red-600">{boxRes.errors[0]}</span>
                          ) : (
                            <span className="text-slate-500">
                              {boxRes.parsedCount}{' '}
                              {boxRes.parsedCount === 1 ? 'question' : 'questions'}
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={box.enabled}
                        aria-label={`Toggle Quiz Box ${box.id}`}
                        disabled={isLastEnabled}
                        onClick={() => handleToggleQuizBox(boxIndex)}
                        className={`inline-flex items-center gap-2 min-h-[44px] min-w-[44px] justify-end shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${
                          isLastEnabled
                            ? 'opacity-60 cursor-not-allowed'
                            : 'cursor-pointer'
                        }`}
                      >
                        <span
                          className={`text-xs font-semibold ${
                            box.enabled ? 'text-sky-700' : 'text-slate-500'
                          }`}
                        >
                          {box.enabled ? 'On' : 'Off'}
                        </span>
                        <span
                          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                            box.enabled ? 'bg-sky-600' : 'bg-slate-300'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                              box.enabled ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </span>
                      </button>
                    </div>

                    {/* Optional Quiz Box Title */}
                    <div className={`space-y-1.5 ${box.enabled ? '' : 'opacity-55'}`}>
                      <label
                        htmlFor={`quiz-title-${box.id}`}
                        className="block text-xs font-medium text-slate-600"
                      >
                        Title (Optional)
                      </label>
                      <input
                        id={`quiz-title-${box.id}`}
                        type="text"
                        disabled={!box.enabled}
                        value={box.title}
                        onChange={(e) =>
                          updateQuizBox(boxIndex, { title: e.target.value })
                        }
                        placeholder={`Quiz ${box.id}`}
                        className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/15 disabled:bg-slate-100 disabled:cursor-not-allowed"
                      />
                    </div>

                    {/* Input Area 1: Questions */}
                    <div className={`space-y-1.5 flex-1 flex flex-col ${box.enabled ? '' : 'opacity-55'}`}>
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor={`quiz-questions-${box.id}`}
                          className="block text-xs font-medium text-slate-600"
                        >
                          Questions
                        </label>
                        {box.enabled && box.questionsText.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateQuizBox(boxIndex, { questionsText: '' })
                            }
                            className="min-h-[28px] px-2.5 py-1 rounded-md border border-slate-300 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-red-50 hover:border-red-300 hover:text-red-700 transition-colors cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                      <textarea
                        id={`quiz-questions-${box.id}`}
                        rows={8}
                        spellCheck={false}
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="off"
                        disabled={!box.enabled}
                        value={box.questionsText}
                        onChange={(e) =>
                          updateQuizBox(boxIndex, { questionsText: e.target.value })
                        }
                        placeholder={QUESTIONS_PLACEHOLDER}
                        className="w-full flex-1 min-h-[190px] rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/15 resize-y leading-relaxed disabled:bg-slate-100 disabled:cursor-not-allowed"
                      />
                    </div>

                    {/* Input Area 2: Answer Key (Password-Masked) */}
                    <div className={`space-y-1.5 ${box.enabled ? '' : 'opacity-55'}`}>
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor={`quiz-key-${box.id}`}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600"
                        >
                          <Lock className="w-3 h-3 text-slate-400" />
                          <span>Answer Key</span>
                        </label>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={!box.enabled}
                            onClick={() =>
                              setRevealedKeys((prev) => ({
                                ...prev,
                                [box.id]: !prev[box.id],
                              }))
                            }
                            aria-label={
                              isKeyRevealed
                                ? `Hide Box ${box.id} answer key`
                                : `Show Box ${box.id} answer key`
                            }
                            className="inline-flex items-center justify-center min-w-[32px] min-h-[32px] rounded text-slate-500 hover:text-slate-800 cursor-pointer disabled:cursor-not-allowed"
                          >
                            {isKeyRevealed ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                          {box.enabled && box.answerKeyText.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                updateQuizBox(boxIndex, { answerKeyText: '' })
                              }
                              className="min-h-[28px] px-2.5 py-1 rounded-md border border-slate-300 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-red-50 hover:border-red-300 hover:text-red-700 transition-colors cursor-pointer"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      </div>
                      <textarea
                        id={`quiz-key-${box.id}`}
                        rows={3}
                        disabled={!box.enabled}
                        autoComplete="off"
                        spellCheck={false}
                        value={box.answerKeyText}
                        onChange={(e) =>
                          updateQuizBox(boxIndex, { answerKeyText: e.target.value })
                        }
                        placeholder={ANSWER_KEY_PLACEHOLDER}
                        className={`w-full min-h-[88px] rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/15 resize-y leading-relaxed disabled:bg-slate-100 disabled:cursor-not-allowed ${
                          isKeyRevealed ? '' : 'password-mask'
                        }`}
                      />
                    </div>

                    {/* Per-Box Download Buttons */}
                    <div className={`grid grid-cols-2 gap-2 pt-1 ${box.enabled ? '' : 'opacity-55'}`}>
                      <button
                        type="button"
                        disabled={!box.enabled || !box.questionsText.trim()}
                        onClick={() => handleDownloadBoxQuestion(box.questionsText)}
                        className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 shrink-0" />
                        <span>Download Question</span>
                      </button>
                      <button
                        type="button"
                        disabled={!box.enabled || !box.answerKeyText.trim()}
                        onClick={() => handleDownloadBoxAnswer(box.answerKeyText)}
                        className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 shrink-0" />
                        <span>Download Answer</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Desktop Bottom CTA Bar */}
          <div className="hidden sm:flex justify-end pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onStartManualQuiz}
              disabled={!manualValidation.isValid || isGenerating}
              className="inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-lg bg-sky-600 text-white text-sm font-semibold shadow-sm hover:bg-sky-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Start Quiz Exam ({manualValidation.totalQuestions} Qs)</span>
            </button>
          </div>
        </>
      )}

      {/* Mobile Thumb-Zone Sticky CTA Bar */}
      {!isGenerating && !generationError && (
        <div className="sm:hidden fixed bottom-0 left-0 right-0 z-20 bg-white/95 backdrop-blur-md border-t border-slate-200 px-4 py-2.5 pb-safe">
          {isYourQuizMode ? (
            <button
              type="button"
              onClick={onStartManualQuiz}
              disabled={!manualValidation.isValid || isGenerating}
              className="w-full h-12 rounded-xl bg-sky-600 text-white text-sm font-semibold shadow-sm active:scale-[0.99] transition-transform flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Start Quiz ({manualValidation.totalQuestions} Qs)</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onGenerateAndStart}
              disabled={!validation.isValid || isGenerating}
              className="w-full h-12 rounded-xl bg-sky-600 text-white text-sm font-semibold shadow-sm active:scale-[0.99] transition-transform flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Generate & Start ({validation.totalQuestions} Qs)</span>
            </button>
          )}
        </div>
      )}

      {/* Generation / Explanation Progress Modal */}
      {(isGenerating || generationError) && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gen-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-lg w-full p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <h2 id="gen-modal-title" className="text-lg font-semibold text-slate-900">
                  {generationError
                    ? 'Generation Failed'
                    : isYourQuizMode
                    ? 'Preparing Quiz Explanations'
                    : 'Generating Exam Questions'}
                </h2>
              </div>
              {!isGenerating && (
                <button
                  type="button"
                  onClick={onCancelGeneration}
                  aria-label="Close dialog"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Overall Progress Bar */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-slate-700 tabular-nums">
                <span>Overall Progress</span>
                <span>
                  {totalGenerated} / {totalTarget} ({overallPercent}%)
                </span>
              </div>
              <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    generationError ? 'bg-red-600' : 'bg-sky-600'
                  }`}
                  style={{ width: `${overallPercent}%` }}
                />
              </div>
            </div>

            {/* Per-Section Status Rows */}
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {generationProgress.map((item) => {
                const pct =
                  item.targetCount > 0
                    ? Math.round((item.generatedCount / item.targetCount) * 100)
                    : 0;
                return (
                  <div key={item.sectionId} className="p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        {item.status === 'completed' && (
                          <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                        )}
                        {item.status === 'generating' && (
                          <Loader2 className="w-4 h-4 text-sky-600 animate-spin shrink-0" />
                        )}
                        {item.status === 'queued' && (
                          <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        {item.status === 'error' && (
                          <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                        )}
                        <span className="text-sm font-medium text-slate-900 truncate">
                          Box {item.sectionId}: {item.title || `Section ${item.sectionId}`}
                        </span>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-slate-600 whitespace-nowrap shrink-0">
                        {item.generatedCount} / {item.targetCount}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>
                        {item.status === 'queued' && 'Queued'}
                        {item.status === 'generating' && 'Processing...'}
                        {item.status === 'completed' && 'Completed'}
                        {item.status === 'error' && (item.error || 'Error')}
                      </span>
                      <span className="tabular-nums">{pct}%</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {generationError && (
              <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 leading-relaxed">
                {generationError}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-1">
              {isGenerating ? (
                <button
                  type="button"
                  onClick={onCancelGeneration}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onCancelGeneration}
                    className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    onClick={isYourQuizMode ? onStartManualQuiz : onGenerateAndStart}
                    className="px-4 py-2 rounded-lg bg-sky-600 text-sm font-semibold text-white hover:bg-sky-700 cursor-pointer"
                  >
                    Retry
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
