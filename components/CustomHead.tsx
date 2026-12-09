'use client';

import { useEffect } from 'react';

export default function CustomHead({ html }: { html: string }) {
  useEffect(() => {
    if (!html) return;
    const fragment = document.createRange().createContextualFragment(html);
    document.head.appendChild(fragment);
  }, [html]);
  return null;
}
