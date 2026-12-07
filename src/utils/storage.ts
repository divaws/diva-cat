import {
  ActiveTemplateId,
  AI_MODEL_OPTIONS,
  DEFAULT_EXAM_CONFIG,
  DEFAULT_MANUAL_QUIZ_CONFIG,
  ExamConfig,
  GeminiModelId,
  ManualQuizBoxConfig,
  ManualQuizConfig,
  QuestionTypeConfig,
  QUIZ_AI_MODEL_OPTIONS,
  QuizAiModelId,
  SavedExamSession,
} from '../types/exam';

const STORAGE_KEY = 'meridian_cat_exam_config_v1';
const MANUAL_QUIZ_STORAGE_KEY = 'meridian_cat_manual_quiz_v1';
const SAVED_SESSION_STORAGE_KEY = 'meridian_cat_saved_session_v1';
const LOCAL_STORAGE_SAFE_CHAR_LIMIT = 400_000;

const IDB_NAME = 'meridian_cat_storage_v1';
const IDB_STORE = 'kv_store';

interface TimestampedRecord<T> {
  updatedAt: number;
  data: T;
}

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(IDB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbDelete(key: string): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

function sanitizeActiveTemplate(raw: unknown): ActiveTemplateId {
  if (
    raw === 'template_110' ||
    raw === 'template_60' ||
    raw === 'template_your_quiz'
  ) {
    return raw;
  }
  return DEFAULT_EXAM_CONFIG.activeTemplate;
}

function sanitizeAiModel(raw: unknown): GeminiModelId {
  if (
    typeof raw === 'string' &&
    AI_MODEL_OPTIONS.some((opt) => opt.id === raw)
  ) {
    return raw as GeminiModelId;
  }
  return DEFAULT_EXAM_CONFIG.aiModel;
}

function sanitizeQuizAiModel(raw: unknown): QuizAiModelId {
  if (
    typeof raw === 'string' &&
    QUIZ_AI_MODEL_OPTIONS.some((opt) => opt.id === raw)
  ) {
    return raw as QuizAiModelId;
  }
  return DEFAULT_MANUAL_QUIZ_CONFIG.aiModel;
}

function sanitizeSection(
  raw: unknown,
  fallback: QuestionTypeConfig,
): QuestionTypeConfig {
  if (!raw || typeof raw !== 'object') {
    return fallback;
  }
  const obj = raw as Record<string, unknown>;

  let questionCount = fallback.questionCount;
  if (typeof obj.questionCount === 'number' && Number.isFinite(obj.questionCount)) {
    questionCount = obj.questionCount;
  } else if (
    typeof obj.startNumber === 'number' &&
    typeof obj.endNumber === 'number' &&
    Number.isFinite(obj.startNumber) &&
    Number.isFinite(obj.endNumber) &&
    obj.endNumber >= obj.startNumber
  ) {
    questionCount = obj.endNumber - obj.startNumber + 1;
  }

  return {
    id: fallback.id,
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : fallback.enabled,
    title: typeof obj.title === 'string' ? obj.title : fallback.title,
    questionCount,
    instructions:
      typeof obj.instructions === 'string'
        ? obj.instructions
        : fallback.instructions,
  };
}

export function loadSavedConfig(): ExamConfig {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return DEFAULT_EXAM_CONFIG;
    }
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') {
      return DEFAULT_EXAM_CONFIG;
    }

    const rawSections = Array.isArray(parsed.sections) ? parsed.sections : [];
    const s1 = sanitizeSection(rawSections[0], DEFAULT_EXAM_CONFIG.sections[0]);
    const s2 = sanitizeSection(rawSections[1], DEFAULT_EXAM_CONFIG.sections[1]);
    const s3 = sanitizeSection(rawSections[2], DEFAULT_EXAM_CONFIG.sections[2]);

    if (!s1.enabled && !s2.enabled && !s3.enabled) {
      s1.enabled = true;
    }

    return {
      activeTemplate: sanitizeActiveTemplate(parsed.activeTemplate),
      examTitle:
        typeof parsed.examTitle === 'string'
          ? parsed.examTitle
          : DEFAULT_EXAM_CONFIG.examTitle,
      durationMinutes:
        typeof parsed.durationMinutes === 'number' &&
        Number.isFinite(parsed.durationMinutes)
          ? parsed.durationMinutes
          : DEFAULT_EXAM_CONFIG.durationMinutes,
      aiModel: sanitizeAiModel(parsed.aiModel),
      useSearchGrounding:
        typeof parsed.useSearchGrounding === 'boolean'
          ? parsed.useSearchGrounding
          : DEFAULT_EXAM_CONFIG.useSearchGrounding,
      sections: [s1, s2, s3],
    };
  } catch {
    return DEFAULT_EXAM_CONFIG;
  }
}

export function saveConfig(config: ExamConfig): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota or private mode failures
  }
}

export function clearSavedConfig(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function sanitizeQuizBox(
  raw: unknown,
  fallback: ManualQuizBoxConfig,
): ManualQuizBoxConfig {
  if (!raw || typeof raw !== 'object') {
    return fallback;
  }
  const obj = raw as Record<string, unknown>;
  return {
    id: fallback.id,
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : fallback.enabled,
    title: typeof obj.title === 'string' ? obj.title : fallback.title,
    questionsText:
      typeof obj.questionsText === 'string'
        ? obj.questionsText
        : fallback.questionsText,
    answerKeyText:
      typeof obj.answerKeyText === 'string'
        ? obj.answerKeyText
        : fallback.answerKeyText,
  };
}

function sanitizeManualQuizObject(parsed: unknown): ManualQuizConfig | null {
  if (!parsed || typeof parsed !== 'object') {
    return null;
  }
  const obj = parsed as Record<string, unknown>;
  const rawBoxes = Array.isArray(obj.boxes) ? obj.boxes : [];
  const b1 = sanitizeQuizBox(rawBoxes[0], DEFAULT_MANUAL_QUIZ_CONFIG.boxes[0]);
  const b2 = sanitizeQuizBox(rawBoxes[1], DEFAULT_MANUAL_QUIZ_CONFIG.boxes[1]);
  const b3 = sanitizeQuizBox(rawBoxes[2], DEFAULT_MANUAL_QUIZ_CONFIG.boxes[2]);

  if (!b1.enabled && !b2.enabled && !b3.enabled) {
    b1.enabled = true;
  }

  return {
    quizTitle:
      typeof obj.quizTitle === 'string'
        ? obj.quizTitle
        : DEFAULT_MANUAL_QUIZ_CONFIG.quizTitle,
    durationMinutes:
      typeof obj.durationMinutes === 'number' &&
      Number.isFinite(obj.durationMinutes)
        ? obj.durationMinutes
        : DEFAULT_MANUAL_QUIZ_CONFIG.durationMinutes,
    aiModel: sanitizeQuizAiModel(obj.aiModel),
    shuffleQuestions:
      typeof obj.shuffleQuestions === 'boolean'
        ? obj.shuffleQuestions
        : DEFAULT_MANUAL_QUIZ_CONFIG.shuffleQuestions,
    shuffleOptions:
      typeof obj.shuffleOptions === 'boolean'
        ? obj.shuffleOptions
        : DEFAULT_MANUAL_QUIZ_CONFIG.shuffleOptions,
    boxes: [b1, b2, b3],
  };
}

export function loadSavedManualQuiz(): ManualQuizConfig {
  try {
    const raw = window.localStorage.getItem(MANUAL_QUIZ_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_MANUAL_QUIZ_CONFIG;
    }
    const parsed = JSON.parse(raw) as unknown;
    return sanitizeManualQuizObject(parsed) ?? DEFAULT_MANUAL_QUIZ_CONFIG;
  } catch {
    return DEFAULT_MANUAL_QUIZ_CONFIG;
  }
}

export async function loadSavedManualQuizAsync(): Promise<ManualQuizConfig | null> {
  const rec = await idbGet<TimestampedRecord<unknown>>(MANUAL_QUIZ_STORAGE_KEY);
  if (!rec || !rec.data) return null;
  return sanitizeManualQuizObject(rec.data);
}

export function saveManualQuiz(quizConfig: ManualQuizConfig): void {
  void idbSet<TimestampedRecord<ManualQuizConfig>>(MANUAL_QUIZ_STORAGE_KEY, {
    updatedAt: Date.now(),
    data: quizConfig,
  });

  try {
    const totalChars = quizConfig.boxes.reduce(
      (sum, box) => sum + box.questionsText.length + box.answerKeyText.length,
      0,
    );
    if (totalChars > LOCAL_STORAGE_SAFE_CHAR_LIMIT) {
      window.localStorage.removeItem(MANUAL_QUIZ_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(
      MANUAL_QUIZ_STORAGE_KEY,
      JSON.stringify(quizConfig),
    );
  } catch {
    try {
      window.localStorage.removeItem(MANUAL_QUIZ_STORAGE_KEY);
    } catch {
      // Ignore storage quota or private mode failures
    }
  }
}

export function clearSavedManualQuiz(): void {
  void idbDelete(MANUAL_QUIZ_STORAGE_KEY);
  try {
    window.localStorage.removeItem(MANUAL_QUIZ_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function sanitizeSavedSessionObject(raw: unknown): SavedExamSession | null {
  const parsed = raw as Partial<SavedExamSession> | null;
  const isOvertime = parsed?.isOvertime === true;
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !Array.isArray(parsed.questions) ||
    parsed.questions.length === 0 ||
    !parsed.activeExamConfig ||
    typeof parsed.remainingSeconds !== 'number' ||
    !Number.isFinite(parsed.remainingSeconds) ||
    (!isOvertime && parsed.remainingSeconds < 1)
  ) {
    return null;
  }

  const total = parsed.questions.length;
  const clampedIndex =
    typeof parsed.currentIndex === 'number' && Number.isFinite(parsed.currentIndex)
      ? Math.min(total - 1, Math.max(0, Math.floor(parsed.currentIndex)))
      : 0;

  return {
    activeExamConfig: parsed.activeExamConfig,
    questions: parsed.questions,
    answers:
      parsed.answers && typeof parsed.answers === 'object'
        ? parsed.answers
        : {},
    currentIndex: clampedIndex,
    remainingSeconds: Math.trunc(parsed.remainingSeconds),
    isOvertime,
    visitedUids: Array.isArray(parsed.visitedUids) ? parsed.visitedUids : [],
    savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
  };
}

export function loadSavedExamSession(): SavedExamSession | null {
  try {
    const raw = window.localStorage.getItem(SAVED_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return sanitizeSavedSessionObject(parsed);
  } catch {
    return null;
  }
}

export async function loadSavedExamSessionAsync(): Promise<SavedExamSession | null> {
  const rec = await idbGet<TimestampedRecord<unknown>>(SAVED_SESSION_STORAGE_KEY);
  if (!rec || !rec.data) return null;
  return sanitizeSavedSessionObject(rec.data);
}

export function saveExamSession(session: SavedExamSession): void {
  void idbSet<TimestampedRecord<SavedExamSession>>(SAVED_SESSION_STORAGE_KEY, {
    updatedAt: Date.now(),
    data: session,
  });

  try {
    const serialized = JSON.stringify(session);
    if (serialized.length > LOCAL_STORAGE_SAFE_CHAR_LIMIT) {
      window.localStorage.removeItem(SAVED_SESSION_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(SAVED_SESSION_STORAGE_KEY, serialized);
  } catch {
    try {
      window.localStorage.removeItem(SAVED_SESSION_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}

export function clearSavedExamSession(): void {
  void idbDelete(SAVED_SESSION_STORAGE_KEY);
  try {
    window.localStorage.removeItem(SAVED_SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
