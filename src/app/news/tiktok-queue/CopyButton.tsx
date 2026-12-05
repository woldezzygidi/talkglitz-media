'use client';

import { useState } from 'react';

export function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="tq__btn tq__btn--solid"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 2000);
        } catch {
          /* clipboard blocked: the caption is on screen to copy by hand */
        }
      }}
    >
      {done ? 'Copied' : 'Copy caption'}
    </button>
  );
}
