import { toCanvas } from 'html-to-image';

export type ImageExportOrientation = 'portrait' | 'landscape';

const ORIENTATION_WIDTH: Record<ImageExportOrientation, number> = {
  portrait: 720,
  landscape: 1080,
};

const ORIENTATION_FONT_SIZE: Record<ImageExportOrientation, number> = {
  portrait: 28,
  landscape: 28,
};

export function getFormattedTimestamp(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const yyyy = date.getFullYear();
  const mm = pad(date.getMonth() + 1);
  const dd = pad(date.getDate());
  const hh = pad(date.getHours());
  const min = pad(date.getMinutes());
  return `${yyyy}${mm}${dd}.${hh}${min}`;
}

export interface SaveImageOptions {
  orientation?: ImageExportOrientation;
  headerLabel?: string;
  cardPadding?: string;
}

export async function saveElementAsJpeg(
  element: HTMLElement,
  filenamePrefix: string = 'exam',
  options: SaveImageOptions = {},
): Promise<boolean> {
  const orientation = options.orientation ?? 'landscape';
  const exportWidth = ORIENTATION_WIDTH[orientation];
  const exportFontSize = ORIENTATION_FONT_SIZE[orientation];

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-99999px';
  host.style.top = '0';
  host.style.width = `${exportWidth}px`;
  host.style.margin = '0';
  host.style.padding = '0';
  host.style.pointerEvents = 'none';
  host.style.zIndex = '-1';
  host.setAttribute('aria-hidden', 'true');

  try {
    const clone = element.cloneNode(true) as HTMLElement;

    // Remove interactive controls/navigation that should not appear in exported question images
    clone.querySelectorAll('[data-export-ignore="true"]').forEach((node) => {
      node.remove();
    });

    // Ensure exact width rendering (720px portrait / 1080px landscape)
    clone.style.width = `${exportWidth}px`;
    clone.style.minWidth = `${exportWidth}px`;
    clone.style.maxWidth = `${exportWidth}px`;
    clone.style.margin = '0';
    clone.style.boxSizing = 'border-box';
    clone.style.borderRadius = '0';
    if (options.cardPadding) {
      clone.style.padding = options.cardPadding;
    }

    // Let question stem fill the exported width cleanly
    clone.querySelectorAll<HTMLElement>('[class*="max-w-[75ch]"]').forEach((node) => {
      node.style.maxWidth = 'none';
    });

    // Enforce orientation-specific font size (26px portrait / 30px landscape)
    clone.querySelectorAll<HTMLElement>('[data-export-font]').forEach((node) => {
      node.style.fontSize = `${exportFontSize}px`;
      node.style.lineHeight = '1.5';
    });

    if (options.headerLabel) {
      const header = document.createElement('div');
      header.textContent = options.headerLabel;
      header.style.fontSize = `${exportFontSize}px`;
      header.style.fontWeight = '700';
      header.style.color = '#0f172a';
      header.style.paddingBottom = '12px';
      header.style.marginBottom = '4px';
      header.style.borderBottom = '1px solid #e2e8f0';
      clone.insertBefore(header, clone.firstChild);
    }

    host.appendChild(clone);
    document.body.appendChild(host);

    // Wait one animation frame so layout settles at exact target width
    await new Promise<void>((resolve) => {
      window.requestAnimationFrame(() => resolve());
    });

    const measuredHeight = Math.max(
      1,
      Math.ceil(clone.getBoundingClientRect().height || clone.scrollHeight),
    );

    const canvas = await toCanvas(clone, {
      width: exportWidth,
      height: measuredHeight,
      canvasWidth: exportWidth,
      canvasHeight: measuredHeight,
      pixelRatio: 1,
      skipFonts: true,
      backgroundColor: '#ffffff',
    });

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/jpeg', 0.8);
    });

    if (!blob) {
      throw new Error('Canvas failed to produce JPEG blob');
    }

    const timestamp = getFormattedTimestamp();
    const filename = `${filenamePrefix}.${timestamp}.jpg`;
    const objectUrl = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    window.setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, 1500);

    return true;
  } catch (err) {
    console.error('Failed to save element as image:', err);
    return false;
  } finally {
    if (host.parentNode) {
      host.parentNode.removeChild(host);
    }
  }
}
