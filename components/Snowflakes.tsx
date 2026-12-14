'use client';

import { useEffect, useState } from 'react';

interface Flake {
  id: number;
  left: number;
  size: number;
  delay: number;
  duration: number;
  opacity: number;
  char: string;
}

const CHARS = ['❄', '❅', '❆'];
const COUNT = 28;

export default function Snowflakes() {
  const [flakes, setFlakes] = useState<Flake[]>([]);

  useEffect(() => {
    const generated: Flake[] = Array.from({ length: COUNT }, (_, i) => ({
      id: i,
      left: Math.random() * 100,
      size: 10 + Math.random() * 16,
      delay: Math.random() * 8,
      duration: 6 + Math.random() * 7,
      opacity: 0.5 + Math.random() * 0.5,
      char: CHARS[i % CHARS.length],
    }));
    setFlakes(generated);
  }, []);

  if (flakes.length === 0) return null;

  return (
    <div className="snowflakes-wrap" aria-hidden="true">
      {flakes.map(f => (
        <span
          key={f.id}
          className="snowflake"
          style={{
            left: `${f.left}%`,
            fontSize: `${f.size}px`,
            animationDelay: `${f.delay}s`,
            animationDuration: `${f.duration}s`,
            opacity: f.opacity,
          }}
        >
          {f.char}
        </span>
      ))}
    </div>
  );
}
