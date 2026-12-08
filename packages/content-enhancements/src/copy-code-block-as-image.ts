/**
 * Converts a DOM element to a PNG blob.
 * Temporarily shrinks the element to fit its content so the image is tightly cropped.
 */
export async function renderElementAsPng(
  element: HTMLElement,
  { backgroundColor, padding }: { backgroundColor: string; padding?: string },
): Promise<Blob> {
  const { domToBlob } = await import('modern-screenshot');

  const previousWidth = element.style.width;
  const previousOverflow = element.style.overflow;
  const previousPadding = element.style.padding;
  element.style.width = 'fit-content';
  element.style.overflow = 'visible';
  if (padding) element.style.padding = padding;

  try {
    const blob = await domToBlob(element, {
      scale: 2,
      backgroundColor,
    });

    if (!blob) {
      throw new Error('Failed to generate image from element');
    }

    return blob;
  } finally {
    element.style.width = previousWidth;
    element.style.overflow = previousOverflow;
    element.style.padding = previousPadding;
  }
}

/**
 * Renders with the same background as the site's code blocks.
 */
export function renderCodeBlockAsPng(element: HTMLElement): Promise<Blob> {
  return renderElementAsPng(element, { backgroundColor: '#011627' });
}
