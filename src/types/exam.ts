export type OptionLetter = 'A' | 'B' | 'C' | 'D' | 'E';

export const OPTION_LETTERS: OptionLetter[] = ['A', 'B', 'C', 'D', 'E'];

export type AppView = 'config' | 'exam' | 'results';

export type GeminiModelId = 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';

export type QuizAiModelId = 'none' | 'gemini-3.1-flash-lite' | 'gemini-4-hydrogen';

export type ActiveTemplateId =
  | 'template_110'
  | 'template_60'
  | 'template_your_quiz';

export const AI_MODEL_OPTIONS: Array<{
  id: GeminiModelId;
  label: string;
}> = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Hydrogen',
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Flash Lite 3.1',
  },
];

export const QUIZ_AI_MODEL_OPTIONS: Array<{
  id: QuizAiModelId;
  label: string;
}> = [
  {
    id: 'none',
    label: 'None',
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Flash Lite 3.1',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Hydrogen',
  },
];

export interface QuestionTypeConfig {
  id: 1 | 2 | 3;
  enabled: boolean;
  title: string;
  questionCount: number;
  instructions: string;
}

export interface ExamConfig {
  activeTemplate: ActiveTemplateId;
  examTitle: string;
  durationMinutes: number;
  aiModel: GeminiModelId;
  useSearchGrounding: boolean;
  sections: [QuestionTypeConfig, QuestionTypeConfig, QuestionTypeConfig];
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface ExamQuestion {
  uid: string;
  number: number;
  sectionId: 1 | 2 | 3;
  sectionTitle: string;
  question: string;
  options: Record<OptionLetter, string>;
  correctAnswer: OptionLetter;
  explanation: string;
  sources?: GroundingSource[];
}

export interface SectionGenerationProgress {
  sectionId: 1 | 2 | 3;
  title: string;
  targetCount: number;
  generatedCount: number;
  status: 'queued' | 'generating' | 'completed' | 'error';
  error?: string;
}

export interface PresetTemplate {
  id: ActiveTemplateId;
  label: string;
  shortDesc: string;
  totalQuestions?: number;
  durationMinutes?: number;
  counts?: [number, number, number];
}

export const PRESET_TEMPLATES: PresetTemplate[] = [
  {
    id: 'template_110',
    label: '110 Questions',
    shortDesc: '110 Questions · 100 Min · Box 1 (35), Box 2 (40), Box 3 (35)',
    totalQuestions: 110,
    durationMinutes: 100,
    counts: [35, 40, 35],
  },
  {
    id: 'template_60',
    label: '60 Questions',
    shortDesc: '60 Questions · 60 Min · Box 1 (20), Box 2 (20), Box 3 (20)',
    totalQuestions: 60,
    durationMinutes: 60,
    counts: [20, 20, 20],
  },
  {
    id: 'template_your_quiz',
    label: 'Your Quiz',
    shortDesc: 'Quiz Settings · Your Quiz Box',
  },
];

export const APP_VERSION = '26.12.07';

export interface SavedExamSession {
  activeExamConfig: ExamConfig;
  questions: ExamQuestion[];
  answers: Record<string, OptionLetter>;
  currentIndex: number;
  remainingSeconds: number;
  isOvertime?: boolean;
  visitedUids: string[];
  savedAt: number;
}

export interface ManualQuizBoxConfig {
  id: 1 | 2 | 3;
  enabled: boolean;
  title: string;
  questionsText: string;
  answerKeyText: string;
}

export interface ManualQuizConfig {
  quizTitle: string;
  durationMinutes: number;
  aiModel: QuizAiModelId;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  boxes: [ManualQuizBoxConfig, ManualQuizBoxConfig, ManualQuizBoxConfig];
}

export const DEFAULT_EXAM_CONFIG: ExamConfig = {
  activeTemplate: 'template_110',
  examTitle: 'Comprehensive CAT Assessment',
  durationMinutes: 100,
  aiModel: 'gemini-4-hydrogen',
  useSearchGrounding: true,
  sections: [
    {
      id: 1,
      enabled: true,
      title: 'Question Type 1',
      questionCount: 35,
      instructions: '',
    },
    {
      id: 2,
      enabled: true,
      title: 'Question Type 2',
      questionCount: 40,
      instructions: '',
    },
    {
      id: 3,
      enabled: true,
      title: 'Question Type 3',
      questionCount: 35,
      instructions: '',
    },
  ],
};

export const DEFAULT_MANUAL_QUIZ_CONFIG: ManualQuizConfig = {
  quizTitle: 'Custom Quiz Exam',
  durationMinutes: 60,
  aiModel: 'none',
  shuffleQuestions: false,
  shuffleOptions: false,
  boxes: [
    {
      id: 1,
      enabled: true,
      title: 'Quiz 1',
      questionsText: '',
      answerKeyText: '',
    },
    {
      id: 2,
      enabled: true,
      title: 'Quiz 2',
      questionsText: '',
      answerKeyText: '',
    },
    {
      id: 3,
      enabled: true,
      title: 'Quiz 3',
      questionsText: '',
      answerKeyText: '',
    },
  ],
};
