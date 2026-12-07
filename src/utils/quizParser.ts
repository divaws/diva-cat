import {
  ExamQuestion,
  ManualQuizBoxConfig,
  ManualQuizConfig,
  OPTION_LETTERS,
  OptionLetter,
  QuestionTypeConfig,
} from '../types/exam';

export interface ParsedQuizQuestion {
  sourceNumber: number;
  question: string;
  options: Record<OptionLetter, string>;
}

export interface QuizBoxValidationResult {
  boxId: 1 | 2 | 3;
  enabled: boolean;
  hasContent: boolean;
  isValid: boolean;
  questions: Array<ParsedQuizQuestion & { correctAnswer: OptionLetter }>;
  parsedCount: number;
  errors: string[];
}

export interface ManualQuizValidationResult {
  isValid: boolean;
  totalQuestions: number;
  enabledCount: number;
  boxResults: Record<1 | 2 | 3, QuizBoxValidationResult>;
  errors: string[];
}

const MAX_COLLECTED_ERRORS = 15;

function isBlockSeparator(trimmedLine: string): boolean {
  if (/^(?:\/-){2,}\/?$/.test(trimmedLine)) return true;
  if (trimmedLine.length >= 3 && /^-+$/.test(trimmedLine)) return true;
  return false;
}

function cleanOptionValue(raw: string): string {
  let s = raw.trim();
  if (s.endsWith(';')) {
    s = s.slice(0, -1).trim();
  }
  if (s.startsWith('{') && s.endsWith('}')) {
    let depth = 0;
    let wrapsWhole = true;
    for (let k = 0; k < s.length; k++) {
      if (s[k] === '{' && s[k - 1] !== '\\') {
        depth++;
      } else if (s[k] === '}' && s[k - 1] !== '\\') {
        depth--;
        if (depth === 0 && k < s.length - 1) {
          wrapsWhole = false;
          break;
        }
      }
    }
    if (wrapsWhole && depth === 0) {
      s = s.slice(1, -1).trim();
    }
  }
  return s;
}

function isEscapedChar(str: string, index: number): boolean {
  let backslashes = 0;
  for (let i = index - 1; i >= 0 && str[i] === '\\'; i--) {
    backslashes++;
  }
  return backslashes % 2 === 1;
}

function hasClosingInlineDollar(
  text: string,
  openIdx: number,
  stopAtBrace: boolean,
): boolean {
  const afterOpen = text[openIdx + 1];
  if (!afterOpen || /\s/.test(afterOpen) || afterOpen === '$') {
    return false;
  }
  let brace = 0;
  for (let j = openIdx + 1; j < text.length; j++) {
    const c = text[j];
    if (c === '\n' || c === '\r') return false;
    if (stopAtBrace) {
      if (c === '{' && !isEscapedChar(text, j)) brace++;
      else if (c === '}' && !isEscapedChar(text, j)) {
        if (brace === 0) return false;
        brace--;
      }
    }
    if (c === '$' && !isEscapedChar(text, j)) {
      const prev = text[j - 1];
      const next = text[j + 1];
      const isValidSingle = j === openIdx + 2 && prev !== '\\';
      const isValidMulti = !/\s/.test(prev);
      const followedByDigit = next !== undefined && /[0-9]/.test(next);
      return (isValidSingle || isValidMulti) && !followedByDigit && next !== '$';
    }
  }
  return false;
}

function parseOptionsBlock(rawOptionsText: string): Partial<Record<OptionLetter, string>> {
  const text = rawOptionsText.trim();
  if (!text) return {};

  const startMatch = text.match(/^([a-eA-E])[.)]\s*/);
  if (!startMatch) return {};

  const parsed: Partial<Record<OptionLetter, string>> = {};
  let currentLetter = startMatch[1].toUpperCase() as OptionLetter;
  let contentStart = startMatch[0].length;

  let braceDepth = 0;
  let inDisplayDollar = false;
  let inInlineDollar = false;
  let inBracketMath = false;
  let inParenMath = false;

  let i = contentStart;
  while (i < text.length) {
    const ch = text[i];

    // Track LaTeX delimiters so semicolons/labels inside math aren't split
    if (ch === '\\' && !isEscapedChar(text, i)) {
      const next = text[i + 1];
      if (!inDisplayDollar && !inInlineDollar) {
        if (next === '[') {
          inBracketMath = true;
          i += 2;
          continue;
        }
        if (next === ']' && inBracketMath) {
          inBracketMath = false;
          i += 2;
          continue;
        }
        if (next === '(') {
          inParenMath = true;
          i += 2;
          continue;
        }
        if (next === ')' && inParenMath) {
          inParenMath = false;
          i += 2;
          continue;
        }
      }
      i += 1;
      continue;
    }

    if (ch === '$' && !isEscapedChar(text, i) && !inBracketMath && !inParenMath) {
      if (text[i + 1] === '$') {
        inDisplayDollar = !inDisplayDollar;
        i += 2;
        continue;
      }
      if (!inDisplayDollar) {
        if (inInlineDollar) {
          inInlineDollar = false;
        } else if (hasClosingInlineDollar(text, i, braceDepth > 0)) {
          inInlineDollar = true;
        }
        i += 1;
        continue;
      }
    }

    if (ch === '\n' && inInlineDollar) {
      inInlineDollar = false;
    }

    if (!inDisplayDollar && !inInlineDollar && !inBracketMath && !inParenMath) {
      if (ch === '{' && !isEscapedChar(text, i)) {
        braceDepth++;
        i += 1;
        continue;
      }
      if (ch === '}' && !isEscapedChar(text, i) && braceDepth > 0) {
        braceDepth--;
        i += 1;
        continue;
      }

      if (braceDepth === 0 && (ch === ';' || ch === '\n')) {
        const rest = text.slice(i + 1);
        const nextOptMatch = rest.match(/^[ \t\r\n]*([a-eA-E])[.)]\s*/);
        if (nextOptMatch) {
          const nextLetter = nextOptMatch[1].toUpperCase() as OptionLetter;
          if (nextLetter !== currentLetter && parsed[nextLetter] === undefined) {
            const val = cleanOptionValue(text.slice(contentStart, i));
            if (val) {
              parsed[currentLetter] = val;
            }
            currentLetter = nextLetter;
            i = i + 1 + nextOptMatch[0].length;
            contentStart = i;
            continue;
          }
        }
      }
    }

    i += 1;
  }

  const lastVal = cleanOptionValue(text.slice(contentStart));
  if (lastVal) {
    parsed[currentLetter] = lastVal;
  }

  return parsed;
}

export function parseQuizQuestions(rawText: string): {
  questions: ParsedQuizQuestion[];
  errors: string[];
} {
  const normalized = rawText
    .replace(/[\uFEFF\u200B-\u200D]/g, '')
    .replace(/\r\n?/g, '\n')
    .trim();

  if (!normalized) {
    return { questions: [], errors: [] };
  }

  const lines = normalized.split('\n');
  const errors: string[] = [];

  const pushError = (msg: string) => {
    if (errors.length < MAX_COLLECTED_ERRORS) {
      errors.push(msg);
    }
  };

  interface DraftQuestion {
    sourceNumber: number;
    questionLines: string[];
    optionLines: string[];
    state: 'question' | 'options';
  }

  const drafts: DraftQuestion[] = [];
  let current: DraftQuestion | null = null;

  const finalizeDraft = (draft: DraftQuestion | null) => {
    if (draft) {
      drafts.push(draft);
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (isBlockSeparator(trimmed)) {
      finalizeDraft(current);
      current = null;
      continue;
    }

    const qMatch = rawLine.match(/^\s*Q\s*(\d+)\s*=\s*(.*)$/i);
    if (qMatch) {
      finalizeDraft(current);
      const sourceNumber = parseInt(qMatch[1], 10);
      const initialText = qMatch[2].trim();
      current = {
        sourceNumber,
        questionLines: initialText ? [initialText] : [],
        optionLines: [],
        state: 'question',
      };
      continue;
    }

    if (!current) {
      if (trimmed.length > 0) {
        pushError(`Unexpected text outside Q block: "${trimmed.slice(0, 32)}"`);
      }
      continue;
    }

    if (current.state === 'question') {
      const optHeaderMatch = rawLine.match(/^\s*OPTIONS?\s*\d*\s*=\s*(.*)$/i);
      if (optHeaderMatch) {
        current.state = 'options';
        const trailing = optHeaderMatch[1].trim();
        if (trailing) {
          current.optionLines.push(trailing);
        }
        continue;
      }

      if (trimmed.length > 0 || current.questionLines.length > 0) {
        current.questionLines.push(rawLine.trimEnd());
      }
      continue;
    }

    if (trimmed.length > 0) {
      current.optionLines.push(trimmed);
    }
  }

  finalizeDraft(current);

  if (drafts.length === 0) {
    return {
      questions: [],
      errors: errors.length > 0 ? errors : ['No Q1 = ... blocks found'],
    };
  }

  const seenNumbers = new Set<number>();
  const questions: ParsedQuizQuestion[] = [];

  for (let i = 0; i < drafts.length; i++) {
    const draft = drafts[i];
    if (seenNumbers.has(draft.sourceNumber)) {
      pushError(`Duplicate Q${draft.sourceNumber}`);
      continue;
    }
    seenNumbers.add(draft.sourceNumber);

    const questionStem = draft.questionLines.join('\n').trim();
    if (!questionStem) {
      pushError(`Q${draft.sourceNumber} text is empty`);
      continue;
    }

    const parsedOpts = parseOptionsBlock(draft.optionLines.join('\n'));
    const missingOptions: OptionLetter[] = [];
    const completeOptions = {} as Record<OptionLetter, string>;

    for (const letter of OPTION_LETTERS) {
      const val = parsedOpts[letter] ?? '';
      if (!val) {
        missingOptions.push(letter);
      } else {
        completeOptions[letter] = val;
      }
    }

    if (missingOptions.length > 0) {
      pushError(
        `Q${draft.sourceNumber} missing option ${missingOptions.join(', ')}`,
      );
      continue;
    }

    questions.push({
      sourceNumber: draft.sourceNumber,
      question: questionStem,
      options: completeOptions,
    });
  }

  return { questions, errors };
}

export function parseAnswerKey(rawText: string): {
  answers: Map<number, OptionLetter>;
  errors: string[];
} {
  const trimmed = rawText.replace(/[\uFEFF\u200B-\u200D]/g, '').trim();
  if (!trimmed) {
    return { answers: new Map(), errors: [] };
  }

  const cleaned = trimmed.replace(/^\s*ANSWER\s+OPTIONS\s*:?\s*/i, '');
  const answers = new Map<number, OptionLetter>();
  const errors: string[] = [];

  const pairRegex = /(\d+)\s*=\s*([^\s;,\n]+)/g;
  let match: RegExpExecArray | null;

  while ((match = pairRegex.exec(cleaned)) !== null) {
    const num = parseInt(match[1], 10);
    const rawLetter = match[2]
      .replace(/^[([{"']+|[)\]}"'.;,]+$/g, '')
      .trim()
      .toUpperCase();

    if (OPTION_LETTERS.includes(rawLetter as OptionLetter)) {
      answers.set(num, rawLetter as OptionLetter);
    } else if (errors.length < MAX_COLLECTED_ERRORS) {
      errors.push(`Invalid key for Q${num}`);
    }
  }

  if (answers.size === 0 && errors.length === 0) {
    errors.push('Invalid answer key format');
  }

  return { answers, errors };
}

export function validateManualQuizBox(
  box: ManualQuizBoxConfig,
): QuizBoxValidationResult {
  const hasQuestionsText = box.questionsText.trim().length > 0;
  const hasKeyText = box.answerKeyText.trim().length > 0;
  const hasContent = hasQuestionsText || hasKeyText;

  if (!box.enabled || !hasContent) {
    return {
      boxId: box.id,
      enabled: box.enabled,
      hasContent,
      isValid: true,
      questions: [],
      parsedCount: 0,
      errors: [],
    };
  }

  const errors: string[] = [];
  const pushError = (msg: string) => {
    if (errors.length < MAX_COLLECTED_ERRORS) {
      errors.push(msg);
    }
  };

  if (!hasQuestionsText) {
    pushError(`Box ${box.id}: Questions required`);
  }
  if (!hasKeyText) {
    pushError(`Box ${box.id}: Answer key required`);
  }

  const parsedQuestions = parseQuizQuestions(box.questionsText);
  const parsedKey = parseAnswerKey(box.answerKeyText);

  for (const e of parsedQuestions.errors) {
    pushError(`Box ${box.id}: ${e}`);
  }
  for (const e of parsedKey.errors) {
    pushError(`Box ${box.id}: ${e}`);
  }

  const matchedQuestions: Array<
    ParsedQuizQuestion & { correctAnswer: OptionLetter }
  > = [];

  for (const q of parsedQuestions.questions) {
    const keyLetter = parsedKey.answers.get(q.sourceNumber);
    if (!keyLetter) {
      pushError(`Box ${box.id}: Missing key for Q${q.sourceNumber}`);
    } else {
      matchedQuestions.push({
        ...q,
        correctAnswer: keyLetter,
      });
    }
  }

  return {
    boxId: box.id,
    enabled: box.enabled,
    hasContent,
    isValid: errors.length === 0 && matchedQuestions.length > 0,
    questions: matchedQuestions,
    parsedCount: matchedQuestions.length,
    errors,
  };
}

export function combineBoxValidations(
  quizConfig: ManualQuizConfig,
  boxResults: Record<1 | 2 | 3, QuizBoxValidationResult>,
): ManualQuizValidationResult {
  const errors: string[] = [];

  if (
    !Number.isInteger(quizConfig.durationMinutes) ||
    quizConfig.durationMinutes < 1 ||
    quizConfig.durationMinutes > 600
  ) {
    errors.push('Duration must be 1–600 minutes');
  }

  const enabledBoxes = quizConfig.boxes.filter((b) => b.enabled);
  let totalQuestions = 0;

  for (const box of enabledBoxes) {
    const res = boxResults[box.id];
    totalQuestions += res.parsedCount;
    for (const err of res.errors) {
      if (errors.length < MAX_COLLECTED_ERRORS) {
        errors.push(err);
      }
    }
  }

  if (errors.length === 0 && totalQuestions === 0) {
    errors.push('Add questions and answer key in at least 1 active quiz box');
  }

  return {
    isValid: errors.length === 0 && totalQuestions > 0,
    totalQuestions,
    enabledCount: enabledBoxes.length,
    boxResults,
    errors,
  };
}

export function validateManualQuizConfig(
  quizConfig: ManualQuizConfig,
): ManualQuizValidationResult {
  const boxResults = {
    1: validateManualQuizBox(quizConfig.boxes[0]),
    2: validateManualQuizBox(quizConfig.boxes[1]),
    3: validateManualQuizBox(quizConfig.boxes[2]),
  };
  return combineBoxValidations(quizConfig, boxResults);
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function buildManualExamQuestions(quizConfig: ManualQuizConfig): {
  questions: ExamQuestion[];
  sections: [QuestionTypeConfig, QuestionTypeConfig, QuestionTypeConfig];
} {
  const combined: ExamQuestion[] = [];
  let runningNumber = 1;

  const builtSections = quizConfig.boxes.map((box) => {
    if (!box.enabled) {
      return {
        id: box.id,
        enabled: false,
        title: box.title || `Quiz ${box.id}`,
        questionCount: 0,
        instructions: '',
      };
    }

    const boxValidation = validateManualQuizBox(box);
    if (!boxValidation.isValid || boxValidation.questions.length === 0) {
      return {
        id: box.id,
        enabled: false,
        title: box.title || `Quiz ${box.id}`,
        questionCount: 0,
        instructions: '',
      };
    }

    const orderedQuestions = quizConfig.shuffleQuestions
      ? shuffleArray(boxValidation.questions)
      : boxValidation.questions;

    orderedQuestions.forEach((item, localIdx) => {
      let finalOptions = item.options;
      let finalCorrect = item.correctAnswer;

      if (quizConfig.shuffleOptions) {
        const entries = OPTION_LETTERS.map(
          (letter) => [letter, item.options[letter]] as const,
        );
        const shuffledEntries = shuffleArray(entries);
        const remappedOptions = {} as Record<OptionLetter, string>;
        let matchedCorrect: OptionLetter = 'A';

        shuffledEntries.forEach(([origLetter, text], optIdx) => {
          const newLetter = OPTION_LETTERS[optIdx];
          remappedOptions[newLetter] = text;
          if (origLetter === item.correctAnswer) {
            matchedCorrect = newLetter;
          }
        });

        finalOptions = remappedOptions;
        finalCorrect = matchedCorrect;
      }

      const assignedNumber = runningNumber++;
      combined.push({
        uid: `quiz-s${box.id}-${localIdx}-${assignedNumber}`,
        number: assignedNumber,
        sectionId: box.id,
        sectionTitle: box.title || `Quiz ${box.id}`,
        question: item.question,
        options: finalOptions,
        correctAnswer: finalCorrect,
        explanation: '',
      });
    });

    return {
      id: box.id,
      enabled: true,
      title: box.title || `Quiz ${box.id}`,
      questionCount: orderedQuestions.length,
      instructions: '',
    };
  }) as [QuestionTypeConfig, QuestionTypeConfig, QuestionTypeConfig];

  return {
    questions: combined,
    sections: builtSections,
  };
}
