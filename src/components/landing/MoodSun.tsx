"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { SUN_EXPLODES_AT, SUN_GIGGLES_AT } from "@/lib/landing";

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

/** What an explosion goes through: swelling, bursting, then coming back up scorched. */
type Blast = "whole" | "fuse" | "burst" | "scorched";
const FUSE_MILLISECONDS = 1100;
const BURST_MILLISECONDS = 1300;

/** The stage of the explosion. It goes off once each time the sun is pushed over the edge, and not at all for visitors who asked for less motion. */
function useBlast(exploding: boolean): Blast {
  const [blast, setBlast] = useState<Blast>("whole");
  useEffect(() => {
    if (!exploding) {
      setBlast("whole");
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setBlast("scorched");
      return;
    }
    setBlast("fuse");
    const burst = setTimeout(() => setBlast("burst"), FUSE_MILLISECONDS);
    const settle = setTimeout(() => setBlast("scorched"), FUSE_MILLISECONDS + BURST_MILLISECONDS);
    return () => {
      clearTimeout(burst);
      clearTimeout(settle);
    };
  }, [exploding]);
  return blast;
}

/** Pieces of the sun thrown out by the explosion: direction in degrees (0 is right, -90 up), distance and size in drawing units. */
const PIECES = Array.from({ length: 22 }, (_, index) => ({
  angle: -178 + index * 8.4,
  distance: 130 + ((index * 53) % 90),
  size: 7 + ((index * 5) % 13),
}));
const RAYS = [-165, -140, -115, -90, -65, -40, -15];

/** Where the sparkles of a giggling sun pop up. */
const SPARKLES = [
  { left: -8, top: 22 },
  { left: 40, top: -22 },
  { left: 162, top: -20 },
  { left: 208, top: 26 },
];

/** Mouth of a sun that has just blown itself up. */
const DAZED_MOUTH = "M76 76Q82 68 88 76T100 76T112 76T124 76";

/**
 * The logo's sun with a face. As `mood` nears 1 it smiles, blushes, shines and
 * bobs, and from SUN_GIGGLES_AT it giggles with its eyes shut; towards -1 it frowns and darkens; below that it turns red, trembles
 * and steams, and at SUN_EXPLODES_AT it blows up and comes back scorched.
 * Decoration only, so it is hidden from screen readers; the figures say the
 * same in words.
 */
export function MoodSun({ mood }: { mood: number }) {
  const shown = useSpring(mood);
  const blast = useBlast(mood <= SUN_EXPLODES_AT);
  const giggling = mood >= SUN_GIGGLES_AT;
  const joy = Math.max(0, shown);
  const anger = Math.min(1, Math.max(0, -shown));
  const fury = Math.min(1, Math.max(0, -shown - 0.6) / 0.6);
  const face = Math.max(-1, shown);
  const mouthHalf = 20 + joy * 8 + fury * 6;
  const mouthY = 72 - face * 4;
  const bend = face * 22;
  const openness = Math.max(0, joy - 0.35) * (giggling ? 56 : 34);
  const browTilt = anger * 26 + fury * 6;
  const brow = `M-13 0Q0 ${(-joy * 12).toFixed(2)} 13 0`;
  const browY = 33 + anger * 5 + fury * 3 - joy * 5;
  const temper = blast === "scorched" ? "scorched" : mood < -1 ? "furious" : mood < -0.35 ? "angry" : giggling ? "giggling" : mood > 0.55 ? "happy" : "calm";
  const heated = `color-mix(in srgb, var(--warn) ${Math.round(anger * 75)}%, var(--logo-sun))`;

  return (
    <div className={`land-sun ${temper} blast-${blast}`} data-mood={temper} aria-hidden>
      <svg viewBox="0 0 200 100">
        <g className="land-sun-rays" style={{ opacity: Math.min(1, Math.max(0, joy - 0.4) * 3) }}>
          {RAYS.map((angle) => (
            <path key={angle} d="M117 0H132" transform={`translate(100 100) rotate(${angle})`} />
          ))}
        </g>
        {giggling && (
          <g className="land-sun-sparkles">
            {SPARKLES.map((sparkle) => (
              <path key={sparkle.left} d="M0-11L3-3L11 0L3 3L0 11L-3 3L-11 0L-3-3Z" transform={`translate(${sparkle.left} ${sparkle.top})`} />
            ))}
          </g>
        )}
        <g className="land-sun-steam">
          <circle cx="22" cy="32" r="8" />
          <circle cx="178" cy="32" r="8" />
          <circle cx="60" cy="4" r="7" />
          <circle cx="140" cy="4" r="7" />
        </g>
        <g className="land-sun-whole">
          <g className="land-sun-swell" style={{ transform: `scale(${(1 + face * 0.07 + fury * 0.09).toFixed(4)})` }}>
            <path className="land-sun-body" d="M0 130V100a100 100 0 0 1 200 0V130z" style={{ fill: `color-mix(in srgb, var(--loss-line) ${Math.round(fury * 100)}%, ${heated})` }} />
            <g className="land-sun-soot">
              <ellipse cx="28" cy="72" rx="13" ry="8" />
              <ellipse cx="104" cy="16" rx="17" ry="8" />
              <ellipse cx="170" cy="62" rx="10" ry="13" />
            </g>
            <g className="land-sun-cheeks" style={{ opacity: Math.min(1, joy) * 0.6 }}>
              <ellipse cx="50" cy="68" rx="11" ry="7" />
              <ellipse cx="150" cy="68" rx="11" ry="7" />
            </g>
            {blast === "scorched" ? (
              <g className="land-sun-line">
                <path d="M60 43L76 59M76 43L60 59M124 43L140 59M140 43L124 59" />
                <path d={DAZED_MOUTH} />
              </g>
            ) : (
              <>
                <g className="land-sun-line">
                  <path d={brow} transform={`translate(68 ${browY.toFixed(2)}) rotate(${browTilt.toFixed(2)})`} />
                  <path d={brow} transform={`translate(132 ${browY.toFixed(2)}) rotate(${(-browTilt).toFixed(2)})`} />
                  <path className="land-sun-mouth" d={`M${100 - mouthHalf} ${mouthY}Q100 ${mouthY + bend} ${100 + mouthHalf} ${mouthY}Q100 ${mouthY + bend + openness} ${100 - mouthHalf} ${mouthY}Z`} />
                </g>
                {giggling ? (
                  <g className="land-sun-line">
                    <path className="land-sun-tongue" d="M88 90Q100 79 112 90Q100 99 88 90Z" />
                    <path d="M57 54Q68 40 79 54M121 54Q132 40 143 54" />
                  </g>
                ) : (
                  <g className="land-sun-eyes">
                    <ellipse cx="68" cy="51" rx="6" ry={7.5 - anger * 3} />
                    <ellipse cx="132" cy="51" rx="6" ry={7.5 - anger * 3} />
                  </g>
                )}
              </>
            )}
          </g>
        </g>
        {blast === "burst" && (
          <g className="land-sun-burst">
            <circle className="land-sun-flash" cx="100" cy="70" r="70" />
            <circle className="land-sun-ring" cx="100" cy="70" r="70" />
            {PIECES.map((piece, index) => {
              const radians = (piece.angle * Math.PI) / 180;
              const flight = { "--fly-x": `${(Math.cos(radians) * piece.distance).toFixed(1)}px`, "--fly-y": `${(Math.sin(radians) * piece.distance).toFixed(1)}px` } as CSSProperties;
              return <path key={piece.angle} className={`land-sun-piece piece-${index % 3}`} style={flight} d={`M${-piece.size} ${piece.size * 0.7}L0 ${-piece.size}L${piece.size} ${piece.size * 0.5}Z`} />;
            })}
          </g>
        )}
      </svg>
    </div>
  );
}
