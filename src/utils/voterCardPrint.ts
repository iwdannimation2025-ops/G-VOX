export interface PrintVoterCardOptions {
  elementId: string;
  requiredFields?: Array<{ label: string; value?: string | null }>;
  onPreparingChange?: (preparing: boolean) => void;
  settleDelayMs?: number;
}

const waitForImages = async (container: HTMLElement, timeoutMs = 4500): Promise<void> => {
  const images = Array.from(container.querySelectorAll('img'));
  await Promise.all(
    images.map(async (img) => {
      const src = img.getAttribute('src');
      if (!src) return;

      if (!img.complete) {
        await new Promise<void>((resolve) => {
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          setTimeout(done, timeoutMs);
        });
      }

      if (typeof img.decode === 'function') {
        try {
          await Promise.race([
            img.decode(),
            new Promise<void>((resolve) => setTimeout(resolve, 1200)),
          ]);
        } catch {
          // Safe fallback if browser rejects decode on cross-origin or vector images
        }
      }
    })
  );
};

const nextAnimationFrames = (count = 2): Promise<void> =>
  new Promise((resolve) => {
    const step = (remaining: number) => {
      if (remaining <= 0) {
        resolve();
        return;
      }
      requestAnimationFrame(() => step(remaining - 1));
    };
    step(count);
  });

/**
 * Validates voter card data and asset readiness (fonts, photographs, QR codes),
 * mounts an isolated white-background A4 print layout in #gvox-print-portal-root,
 * opens the browser's native print dialog via window.print(), and cleanly restores
 * the active session once printing finishes or is cancelled.
 */
export async function prepareAndPrintVoterCard(options: PrintVoterCardOptions): Promise<void> {
  const { elementId, requiredFields = [], onPreparingChange, settleDelayMs = 240 } = options;

  onPreparingChange?.(true);

  const missingField = requiredFields.find((f) => !f.value || !f.value.trim());
  if (missingField) {
    onPreparingChange?.(false);
    throw new Error(`Voter card cannot be printed because ${missingField.label} is missing.`);
  }

  if (typeof window === 'undefined' || typeof window.print !== 'function') {
    onPreparingChange?.(false);
    throw new Error('Native printing is not supported or is blocked in this browser environment.');
  }

  const sourceEl = document.getElementById(elementId);
  if (!sourceEl || !sourceEl.textContent?.trim()) {
    onPreparingChange?.(false);
    throw new Error('Voter card layout is not ready for printing yet. Please try again.');
  }

  // Remove any stale print container before creating a fresh isolated sheet
  const staleRoot = document.getElementById('gvox-print-portal-root');
  if (staleRoot) {
    staleRoot.remove();
  }

  const portalRoot = document.createElement('div');
  portalRoot.id = 'gvox-print-portal-root';
  portalRoot.setAttribute('aria-hidden', 'true');

  const clone = sourceEl.cloneNode(true) as HTMLElement;
  clone.removeAttribute('id');
  clone.classList.add('gvox-print-card');
  clone.style.boxShadow = 'none';
  clone.style.margin = '0 auto';
  clone.style.transform = 'none';

  portalRoot.appendChild(clone);
  document.body.appendChild(portalRoot);

  let cleanedUp = false;
  let printMediaQuery: MediaQueryList | null = null;
  let mediaListener: ((e: MediaQueryListEvent) => void) | null = null;
  let focusCleanupTimer: number | null = null;

  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    window.removeEventListener('afterprint', cleanup);
    window.removeEventListener('focus', handleWindowFocus);
    if (printMediaQuery && mediaListener) {
      printMediaQuery.removeEventListener?.('change', mediaListener);
    }
    if (focusCleanupTimer !== null) {
      window.clearTimeout(focusCleanupTimer);
    }
    document.body.classList.remove('gvox-printing-voter-card');
    if (portalRoot.parentNode) {
      portalRoot.parentNode.removeChild(portalRoot);
    }
    onPreparingChange?.(false);
  };

  const handleWindowFocus = () => {
    focusCleanupTimer = window.setTimeout(() => {
      if (!printMediaQuery || !printMediaQuery.matches) {
        cleanup();
      }
    }, 250);
  };

  try {
    if (document.fonts && document.fonts.ready) {
      await Promise.race([
        document.fonts.ready,
        new Promise<void>((resolve) => setTimeout(resolve, 1500)),
      ]);
    }

    await waitForImages(sourceEl);
    await waitForImages(portalRoot);

    if (settleDelayMs > 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, settleDelayMs));
    }

    document.body.classList.add('gvox-printing-voter-card');
    await nextAnimationFrames(2);

    printMediaQuery = window.matchMedia ? window.matchMedia('print') : null;
    if (printMediaQuery && typeof printMediaQuery.addEventListener === 'function') {
      mediaListener = (event: MediaQueryListEvent) => {
        if (!event.matches) {
          cleanup();
        }
      };
      printMediaQuery.addEventListener('change', mediaListener);
    }

    window.addEventListener('afterprint', cleanup, { once: true });
    window.addEventListener('focus', handleWindowFocus, { once: true });

    try {
      window.print();
    } catch {
      throw new Error('The browser blocked opening the print dialog. Please allow printing or try again.');
    }

    // Fallback cleanup if the browser omits afterprint after the print dialog closes
    setTimeout(() => {
      if (!printMediaQuery || !printMediaQuery.matches) {
        cleanup();
      }
    }, 1000);
  } catch (err) {
    cleanup();
    throw err;
  }
}
