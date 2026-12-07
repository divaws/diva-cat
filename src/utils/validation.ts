import { ExamConfig, QuestionTypeConfig } from '../types/exam';

export interface SectionRange {
  startNumber: number;
  endNumber: number;
}

export interface ConfigValidationResult {
  isValid: boolean;
  totalQuestions: number;
  enabledCount: number;
  errors: string[];
}

export function getSectionCount(section: QuestionTypeConfig): number {
  if (
    !section.enabled ||
    !Number.isFinite(section.questionCount) ||
    section.questionCount < 1
  ) {
    return 0;
  }
  return Math.floor(section.questionCount);
}

export function getTotalQuestions(
  sections: [QuestionTypeConfig, QuestionTypeConfig, QuestionTypeConfig],
): number {
  return sections.reduce((acc, sec) => acc + getSectionCount(sec), 0);
}

export function getSectionRanges(
  sections: [QuestionTypeConfig, QuestionTypeConfig, QuestionTypeConfig],
): Record<1 | 2 | 3, SectionRange | null> {
  let cursor = 1;
  const ranges: Record<1 | 2 | 3, SectionRange | null> = {
    1: null,
    2: null,
    3: null,
  };

  for (const sec of sections) {
    const count = getSectionCount(sec);
    if (sec.enabled && count > 0) {
      ranges[sec.id] = {
        startNumber: cursor,
        endNumber: cursor + count - 1,
      };
      cursor += count;
    }
  }

  return ranges;
}

export function validateExamConfig(config: ExamConfig): ConfigValidationResult {
  const errors: string[] = [];
  const enabledSections = config.sections.filter((s) => s.enabled);

  if (enabledSections.length === 0) {
    errors.push('At least 1 Question Type must be enabled.');
  }

  if (
    !Number.isInteger(config.durationMinutes) ||
    config.durationMinutes < 1 ||
    config.durationMinutes > 600
  ) {
    errors.push('Exam Duration must be a whole number between 1 and 600 minutes.');
  }

  enabledSections.forEach((sec) => {
    if (!Number.isInteger(sec.questionCount) || sec.questionCount < 1) {
      errors.push(
        `Question Type ${sec.id} must have at least 1 question.`,
      );
    } else if (sec.questionCount > 300) {
      errors.push(
        `Question Type ${sec.id} cannot exceed 300 questions.`,
      );
    }
  });

  const totalQuestions = getTotalQuestions(config.sections);

  if (errors.length === 0 && (totalQuestions < 1 || totalQuestions > 300)) {
    errors.push('Total Questions across active boxes must be between 1 and 300.');
  }

  return {
    isValid:
      errors.length === 0 &&
      enabledSections.length > 0 &&
      totalQuestions >= 1 &&
      totalQuestions <= 300,
    totalQuestions,
    enabledCount: enabledSections.length,
    errors,
  };
}

export function formatDurationMMSS(totalSeconds: number): string {
  const truncated = Math.trunc(totalSeconds);
  const isNegative = truncated < 0;
  const absSeconds = Math.abs(truncated);
  const minutes = Math.floor(absSeconds / 60);
  const seconds = absSeconds % 60;
  const minStr = String(minutes).padStart(2, '0');
  const secStr = String(seconds).padStart(2, '0');
  return `${isNegative ? '-' : ''}${minStr}:${secStr}`;
}

export function formatDurationReadable(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(clamped / 60);
  const seconds = clamped % 60;
  if (minutes === 0) return `${seconds}s`;
  if (seconds === 0) return `${minutes}m`;
  return `${minutes}m ${seconds}s`;
}
