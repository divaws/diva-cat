import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '25mb' }));

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

type AllowedModel = 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';

interface GenerateBatchRequest {
  examTitle?: string;
  model?: AllowedModel;
  sectionId: 1 | 2 | 3;
  sectionTitle: string;
  instructions: string;
  startNumber: number;
  count: number;
  useSearchGrounding?: boolean;
  existingStems?: string[];
}

interface RawGeneratedQuestion {
  question: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  optionE: string;
  correctAnswer: 'A' | 'B' | 'C' | 'D' | 'E';
  explanation: string;
}

const QUESTION_ARRAY_SCHEMA = {
  type: Type.ARRAY,
  description: 'List of multiple-choice questions with 5 options (A to E), correct answer key, and concise explanation.',
  items: {
    type: Type.OBJECT,
    properties: {
      question: {
        type: Type.STRING,
        description: 'Clear, complete multiple-choice question stem.',
      },
      optionA: {
        type: Type.STRING,
        description: 'Choice A text without leading "A." prefix.',
      },
      optionB: {
        type: Type.STRING,
        description: 'Choice B text without leading "B." prefix.',
      },
      optionC: {
        type: Type.STRING,
        description: 'Choice C text without leading "C." prefix.',
      },
      optionD: {
        type: Type.STRING,
        description: 'Choice D text without leading "D." prefix.',
      },
      optionE: {
        type: Type.STRING,
        description: 'Choice E text without leading "E." prefix.',
      },
      correctAnswer: {
        type: Type.STRING,
        description: 'Exact single uppercase letter of the correct option: A, B, C, D, or E.',
      },
      explanation: {
        type: Type.STRING,
        description: 'Concise 1-3 sentence explanation stating why the correct option is right.',
      },
    },
    required: [
      'question',
      'optionA',
      'optionB',
      'optionC',
      'optionD',
      'optionE',
      'correctAnswer',
      'explanation',
    ],
  },
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function cleanOptionText(text: string, letter: string): string {
  const trimmed = (text ?? '').trim();
  const regex = new RegExp(`^${letter}[\\).:\\-\\s]+`, 'i');
  return trimmed.replace(regex, '').trim() || trimmed;
}

function normalizeAnswerLetter(raw: string): 'A' | 'B' | 'C' | 'D' | 'E' {
  const cleaned = (raw ?? '').trim().toUpperCase().charAt(0);
  if (cleaned === 'A' || cleaned === 'B' || cleaned === 'C' || cleaned === 'D' || cleaned === 'E') {
    return cleaned;
  }
  return 'A';
}

function parseJsonArrayFromText(rawText: string): RawGeneratedQuestion[] {
  let cleaned = (rawText ?? '').trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  }
  const firstBracket = cleaned.indexOf('[');
  const lastBracket = cleaned.lastIndexOf(']');
  if (firstBracket !== -1 && lastBracket > firstBracket) {
    cleaned = cleaned.slice(firstBracket, lastBracket + 1);
  }
  const parsed = JSON.parse(cleaned);
  if (!Array.isArray(parsed)) {
    throw new Error('Model response did not contain a JSON array of questions.');
  }
  return parsed as RawGeneratedQuestion[];
}

async function generateBatchWithRetry(
  prompt: string,
  systemInstruction: string,
  useSearchGrounding: boolean,
  selectedModel: AllowedModel,
): Promise<{
  items: RawGeneratedQuestion[];
  sources: Array<{ title: string; uri: string }>;
}> {
  const maxAttempts = 3;
  let lastError: unknown = null;
  const thinkingLevel =
    selectedModel === 'gemini-3.1-flash-lite'
      ? ThinkingLevel.MINIMAL
      : ThinkingLevel.LOW;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const config: Record<string, unknown> = {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: QUESTION_ARRAY_SCHEMA,
        thinkingConfig: { thinkingLevel },
      };

      if (useSearchGrounding) {
        config.tools = [{ googleSearch: {} }];
      }

      const response = await ai.models.generateContent({
        model: selectedModel,
        contents: prompt,
        config,
      });

      const rawText = response.text ?? '[]';
      const items = parseJsonArrayFromText(rawText);

      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const seenUris = new Set<string>();
      const sources: Array<{ title: string; uri: string }> = [];

      for (const chunk of chunks) {
        const uri = chunk.web?.uri;
        const title = chunk.web?.title;
        if (uri && !seenUris.has(uri)) {
          seenUris.add(uri);
          sources.push({
            title: title || uri,
            uri,
          });
        }
      }

      return { items, sources };
    } catch (err: unknown) {
      lastError = err;
      const errMsg = err instanceof Error ? err.message : String(err);

      // If search grounding fails due to tool/schema incompatibility or search quota exhaustion,
      // fall back to a standard grounded-free structured JSON request on the selected model.
      if (
        useSearchGrounding &&
        (errMsg.includes('400') ||
          errMsg.includes('429') ||
          errMsg.includes('RESOURCE_EXHAUSTED') ||
          errMsg.toLowerCase().includes('tool') ||
          errMsg.toLowerCase().includes('schema'))
      ) {
        try {
          const fallbackResponse = await ai.models.generateContent({
            model: selectedModel,
            contents: prompt,
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema: QUESTION_ARRAY_SCHEMA,
              thinkingConfig: { thinkingLevel },
            },
          });
          const items = parseJsonArrayFromText(fallbackResponse.text ?? '[]');
          return { items, sources: [] };
        } catch (fallbackErr) {
          lastError = fallbackErr;
        }
      }

      // Do not retry auth errors
      if (
        errMsg.includes('API_KEY_INVALID') ||
        errMsg.includes('PERMISSION_DENIED') ||
        errMsg.includes('403')
      ) {
        throw err;
      }

      if (attempt < maxAttempts) {
        await sleep(1000 * Math.pow(2, attempt - 1));
      }
    }
  }

  const finalMsg = lastError instanceof Error ? lastError.message : String(lastError);
  if (
    finalMsg.includes('503') ||
    finalMsg.includes('UNAVAILABLE') ||
    finalMsg.toLowerCase().includes('high demand')
  ) {
    const fallbackModel: AllowedModel =
      selectedModel === 'gemini-4-hydrogen'
        ? 'gemini-3.1-flash-lite'
        : 'gemini-4-hydrogen';
    const fallbackThinking =
      fallbackModel === 'gemini-3.1-flash-lite'
        ? ThinkingLevel.MINIMAL
        : ThinkingLevel.LOW;
    try {
      const altResponse = await ai.models.generateContent({
        model: fallbackModel,
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: QUESTION_ARRAY_SCHEMA,
          thinkingConfig: { thinkingLevel: fallbackThinking },
        },
      });
      const items = parseJsonArrayFromText(altResponse.text ?? '[]');
      return { items, sources: [] };
    } catch (altErr) {
      lastError = altErr;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Failed to generate questions.');
}

app.post('/api/generate-questions', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured on the server. Please check Settings > Secrets.',
      });
      return;
    }

    const body = req.body as GenerateBatchRequest;
    const sectionId = body.sectionId;
    const sectionTitle = (body.sectionTitle || `Question Type ${sectionId}`).trim();
    const instructions = (body.instructions || '').trim();
    const startNumber = Math.max(1, Number(body.startNumber) || 1);
    const count = Math.min(20, Math.max(1, Number(body.count) || 1));
    const useSearchGrounding = body.useSearchGrounding !== false;
    const existingStems = Array.isArray(body.existingStems) ? body.existingStems.slice(-25) : [];

    const systemInstruction = [
      'You are an expert Computer Assisted Test (CAT) item writer and psychometrician.',
      'Generate high-quality, unambiguous multiple-choice questions with exactly 5 distinct options labeled A, B, C, D, and E.',
      'Always return a valid JSON array matching the requested schema with exact item count.',
      'Never include option prefixes like "A." inside the option fields.',
      'Every question must have exactly one clearly defensible correctAnswer (A, B, C, D, or E) and a concise, accurate explanation.',
      'Language rule: Write the questions, options, and explanations in the same language as the user-provided section instructions or reference material. If the instructions are empty or written in English, write in English. If written in Indonesian, write in Indonesian.',
      'Math formatting: Format mathematical expressions, fractions, exponents, roots, symbols, and scientific/numeric notation using valid LaTeX delimiters ($...$ for inline, $$...$$ for block).',
      'Do not mention difficulty levels in the questions or explanations.',
    ].join(' ');

    const avoidanceBlock =
      existingStems.length > 0
        ? `\nAvoid repeating or closely paraphrasing any of these already-generated questions:\n${existingStems
            .map((s, idx) => `${idx + 1}. ${s.slice(0, 140)}`)
            .join('\n')}`
        : '';

    const topicBlock = instructions
      ? `Custom Instructions / Topics / Reference Material:\n"""\n${instructions}\n"""`
      : `No specific syllabus or text was provided for "${sectionTitle}". Generate well-rounded, factual, standard CAT assessment questions appropriate for "${sectionTitle}" (covering analytical reasoning, general knowledge, comprehension, or applied logic).`;

    const prompt = [
      `Exam Title: ${body.examTitle || 'Online CAT Assessment'}`,
      `Section: Question Type ${sectionId} — "${sectionTitle}"`,
      `Generate EXACTLY ${count} distinct multiple-choice questions (representing exam numbers ${startNumber} through ${startNumber + count - 1}).`,
      '',
      topicBlock,
      avoidanceBlock,
      '',
      `Requirements:`,
      `- Output exactly ${count} items in the JSON array.`,
      `- Ensure balanced distribution of correctAnswer letters across A, B, C, D, and E.`,
      `- All 5 options (A, B, C, D, E) must be plausible and distinct.`,
      `- Keep explanations crisp and informative (1–3 sentences).`,
    ].join('\n');

    const selectedModel: AllowedModel =
      body.model === 'gemini-3.1-flash-lite'
        ? 'gemini-3.1-flash-lite'
        : 'gemini-4-hydrogen';

    const { items, sources } = await generateBatchWithRetry(
      prompt,
      systemInstruction,
      useSearchGrounding,
      selectedModel,
    );

    const normalized = items.slice(0, count).map((item, idx) => ({
      number: startNumber + idx,
      sectionId,
      sectionTitle,
      question: (item.question || '').trim(),
      options: {
        A: cleanOptionText(item.optionA, 'A'),
        B: cleanOptionText(item.optionB, 'B'),
        C: cleanOptionText(item.optionC, 'C'),
        D: cleanOptionText(item.optionD, 'D'),
        E: cleanOptionText(item.optionE, 'E'),
      },
      correctAnswer: normalizeAnswerLetter(item.correctAnswer),
      explanation: (item.explanation || '').trim(),
      sources: sources.length > 0 ? sources.slice(0, 4) : undefined,
    }));

    if (normalized.length === 0) {
      res.status(502).json({
        error: 'Gemini returned an empty question list. Please try adjusting your section instructions and retry.',
      });
      return;
    }

    res.json({ questions: normalized });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unexpected server error while generating questions.';
    console.error('Error in /api/generate-questions:', err);

    if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED') || message.includes('403')) {
      res.status(403).json({
        error: 'Gemini API key is invalid or unauthorized. Please verify your API key in Settings > Secrets.',
      });
      return;
    }

    if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
      res.status(429).json({
        error: 'Gemini API rate limit or quota exceeded. Please wait a moment and try again.',
      });
      return;
    }

    if (
      message.includes('503') ||
      message.includes('UNAVAILABLE') ||
      message.toLowerCase().includes('high demand')
    ) {
      res.status(503).json({
        error: 'The Gemini AI service is temporarily experiencing high demand (503). Please wait a few seconds and click Retry Generation.',
      });
      return;
    }

    res.status(500).json({ error: message });
  }
});

const EXPLANATION_ARRAY_SCHEMA = {
  type: Type.ARRAY,
  description: 'List of concise explanations for the provided multiple-choice questions.',
  items: {
    type: Type.OBJECT,
    properties: {
      uid: {
        type: Type.STRING,
        description: 'Exact question uid provided in the input.',
      },
      explanation: {
        type: Type.STRING,
        description: 'Concise 1-3 sentence explanation explaining why the correctAnswer is right.',
      },
    },
    required: ['uid', 'explanation'],
  },
};

interface ExplainItemInput {
  uid: string;
  question: string;
  options: Record<'A' | 'B' | 'C' | 'D' | 'E', string>;
  correctAnswer: 'A' | 'B' | 'C' | 'D' | 'E';
}

app.post('/api/explain-questions', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured on the server. Please check Settings > Secrets.',
      });
      return;
    }

    const body = req.body as {
      model?: AllowedModel;
      questions?: ExplainItemInput[];
    };

    const items = Array.isArray(body.questions) ? body.questions.slice(0, 20) : [];
    if (items.length === 0) {
      res.json({ explanations: [] });
      return;
    }

    const selectedModel: AllowedModel =
      body.model === 'gemini-3.1-flash-lite'
        ? 'gemini-3.1-flash-lite'
        : 'gemini-4-hydrogen';

    const thinkingLevel =
      selectedModel === 'gemini-3.1-flash-lite'
        ? ThinkingLevel.MINIMAL
        : ThinkingLevel.LOW;

    const systemInstruction = [
      'You are an expert exam reviewer.',
      'For each multiple-choice question and its provided correctAnswer, write a concise 1-3 sentence explanation justifying why that answer is correct.',
      'Write each explanation in the same language as the corresponding question.',
      'Format mathematical numbers, fractions, exponents, roots, and formulas using valid LaTeX delimiters ($...$ for inline, $$...$$ for block).',
      'Return a valid JSON array matching the requested schema with exact uid values.',
    ].join(' ');

    const prompt = items
      .map(
        (q, i) =>
          `${i + 1}. [uid: ${q.uid}]\nQuestion: ${q.question}\nA. ${q.options.A}\nB. ${q.options.B}\nC. ${q.options.C}\nD. ${q.options.D}\nE. ${q.options.E}\nCorrect Answer: ${q.correctAnswer}`,
      )
      .join('\n\n');

    let lastError: unknown = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model: selectedModel,
          contents: prompt,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: EXPLANATION_ARRAY_SCHEMA,
            thinkingConfig: { thinkingLevel },
          },
        });
        const parsed = JSON.parse((response.text ?? '[]').trim()) as Array<{
          uid: string;
          explanation: string;
        }>;
        res.json({ explanations: Array.isArray(parsed) ? parsed : [] });
        return;
      } catch (err: unknown) {
        lastError = err;
        const errMsg = err instanceof Error ? err.message : String(err);
        if (
          errMsg.includes('API_KEY_INVALID') ||
          errMsg.includes('PERMISSION_DENIED') ||
          errMsg.includes('403')
        ) {
          throw err;
        }
        if (attempt < 3) {
          await sleep(1000 * Math.pow(2, attempt - 1));
        }
      }
    }

    const finalMsg = lastError instanceof Error ? lastError.message : String(lastError);
    if (
      finalMsg.includes('503') ||
      finalMsg.includes('UNAVAILABLE') ||
      finalMsg.toLowerCase().includes('high demand')
    ) {
      const fallbackModel: AllowedModel =
        selectedModel === 'gemini-4-hydrogen'
          ? 'gemini-3.1-flash-lite'
          : 'gemini-4-hydrogen';
      const fallbackThinking =
        fallbackModel === 'gemini-3.1-flash-lite'
          ? ThinkingLevel.MINIMAL
          : ThinkingLevel.LOW;
      const altResponse = await ai.models.generateContent({
        model: fallbackModel,
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: EXPLANATION_ARRAY_SCHEMA,
          thinkingConfig: { thinkingLevel: fallbackThinking },
        },
      });
      const parsed = JSON.parse((altResponse.text ?? '[]').trim()) as Array<{
        uid: string;
        explanation: string;
      }>;
      res.json({ explanations: Array.isArray(parsed) ? parsed : [] });
      return;
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('Failed to generate explanations.');
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Unexpected error generating explanations.';
    res.status(500).json({ error: message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
