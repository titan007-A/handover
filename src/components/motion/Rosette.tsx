import { rosettePath } from "./rosette";
import s from "./motion.module.css";

const PATH = rosettePath(9, 60, 22);

export function Rosette({ rings = 22, className }: { rings?: number; className?: string }) {
  return (
    <svg viewBox="-130 -130 260 260" aria-hidden="true" className={[s.rosette, className].filter(Boolean).join(" ")}>
      <g className={s.turn}>
        {Array.from({ length: rings }, (_, i) => (
          <path
            key={i}
            d={PATH}
            pathLength={1}
            transform={`rotate(${(i * 0.9).toFixed(1)}) scale(${(1 + i * 0.021).toFixed(3)})`}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </g>
    </svg>
  );
}
