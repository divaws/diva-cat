import { ExamQuestion, OPTION_LETTERS } from '../types/exam';

export function formatQuestionForCopy(question: ExamQuestion): string {
  const optionsText = OPTION_LETTERS.map(
    (letter) => `${letter}. ${question.options[letter]}`,
  ).join('\n');
  return `${question.question}\n\n${optionsText}`;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below for iframe or WebView clipboard permission restrictions
    }
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}
