"use client";

import { useEffect, useRef, useState } from "react";

/** How hard the face is pulled to its new mood, and how quickly it settles; the pair lets it overshoot once. */
const SPRING = { pull: 130, drag: 13 };

/** `target`, reached with a small bounce. Jumps straight there when the visitor asked for less motion. */
function useSpring(target: number): number {
  const [value, setValue] = useState(target);
  const motion = useRef({ value: target, speed: 0 });
  useEffect(() => {
    const state = motion.current;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      state.value = target;
      state.speed = 0;
      setValue(target);
      return;
    }
    let frame = 0;
    let last = performance.now();
    const step = (now: number) => {
      const seconds = Math.min(0.032, (now - last) / 1000);
      last = now;
      state.speed += ((target - state.value) * SPRING.pull - state.speed * SPRING.drag) * seconds;
      state.value += state.speed * seconds;
      const settled = Math.abs(target - state.value) < 0.002 && Math.abs(state.speed) < 0.01;
      if (settled) {
        state.value = target;
        state.speed = 0;
      } else {
        frame = requestAnimationFrame(step);
      }
      setValue(state.value);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return value;
}

/**
 * The logo's sun with a face: it smiles, blushes and swells as `mood` nears 1,
 * and frowns, reddens and shakes as it nears -1. Decoration only, so it is
 * hidden from screen readers; the figures say the same in words.
 */
export function MoodSun({ mood }: { mood: number }) {
  const shown = useSpring(mood);
  const joy = Math.max(0, shown);
  const anger = Math.max(0, -shown);
  const mouthHalf = 20 + joy * 8;
  const mouthY = 72 - shown * 4;
  const bend = shown * 22;
  const openness = Math.max(0, joy - 0.35) * 34;
  const browTilt = anger * 26;
  const brow = `M-13 0Q0 ${(-joy * 12).toFixed(2)} 13 0`;
  const browY = 33 + anger * 5 - joy * 5;
  const temper = mood < -0.35 ? "angry" : mood > 0.55 ? "happy" : "calm";

  return (
    <div className={`land-sun ${temper}`} data-mood={temper} aria-hidden>
      <svg viewBox="0 0 200 100" style={{ transform: `scale(${(1 + shown * 0.07).toFixed(4)})` }}>
        <path className="land-sun-body" d="M0 100a100 100 0 0 1 200 0z" style={{ fill: `color-mix(in srgb, var(--warn) ${Math.round(Math.min(1, anger) * 75)}%, var(--logo-sun))` }} />
        <g className="land-sun-cheeks" style={{ opacity: Math.min(1, joy) * 0.6 }}>
          <ellipse cx="50" cy="68" rx="11" ry="7" />
          <ellipse cx="150" cy="68" rx="11" ry="7" />
        </g>
        <g className="land-sun-line">
          <path d={brow} transform={`translate(68 ${browY.toFixed(2)}) rotate(${browTilt.toFixed(2)})`} />
          <path d={brow} transform={`translate(132 ${browY.toFixed(2)}) rotate(${(-browTilt).toFixed(2)})`} />
          <path className="land-sun-mouth" d={`M${100 - mouthHalf} ${mouthY}Q100 ${mouthY + bend} ${100 + mouthHalf} ${mouthY}Q100 ${mouthY + bend + openness} ${100 - mouthHalf} ${mouthY}Z`} />
        </g>
        <g className="land-sun-eyes">
          <ellipse cx="68" cy="51" rx="6" ry={7.5 - anger * 3} />
          <ellipse cx="132" cy="51" rx="6" ry={7.5 - anger * 3} />
        </g>
      </svg>
    </div>
  );
}
