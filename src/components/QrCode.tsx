import { useMemo } from "react";
import qrcode from "qrcode-generator";

/**
 * Renders a QR code as an inline SVG.
 *
 * No canvas, no network, no `dangerouslySetInnerHTML`: the module matrix is
 * drawn as a single <path> so the code keeps working under the app's CSP and
 * stays crisp at any device pixel ratio. Used for the safety-number comparison
 * (scan instead of reading 60 digits aloud) and for TOTP enrolment.
 */

/** Module matrix cache — generating a QR is cheap but not free on every render. */
const matrixCache = new Map<string, boolean[][]>();

function modules(value: string): boolean[][] {
  const cached = matrixCache.get(value);
  if (cached) return cached;
  try {
    const qr = qrcode(0, "M");
    qr.addData(value);
    qr.make();
    const n = qr.getModuleCount();
    const grid = Array.from({ length: n }, (_, row) =>
      Array.from({ length: n }, (_, col) => qr.isDark(row, col))
    );
    if (matrixCache.size > 12) matrixCache.clear();
    matrixCache.set(value, grid);
    return grid;
  } catch {
    return [];
  }
}

export default function QrCode({
  value,
  size = 176,
  label,
  className = "",
}: {
  value: string;
  size?: number;
  label?: string;
  className?: string;
}) {
  const { path, total } = useMemo(() => {
    const grid = modules(value);
    if (!grid.length) return { path: "", total: 0 };
    const quiet = 2;
    const runs: string[] = [];
    for (let row = 0; row < grid.length; row += 1) {
      let run = 0;
      for (let col = 0; col <= grid.length; col += 1) {
        if (col < grid.length && grid[row][col]) {
          run += 1;
        } else if (run > 0) {
          runs.push(`M${col - run + quiet} ${row + quiet}h${run}v1h-${run}z`);
          run = 0;
        }
      }
    }
    return { path: runs.join(""), total: grid.length + quiet * 2 };
  }, [value]);

  if (!path) {
    return (
      <div
        className="grid place-items-center rounded-xl border border-white/10 bg-white/5 text-[11px] text-luma-300"
        style={{ width: size, height: size }}
      >
        QR unavailable
      </div>
    );
  }

  return (
    <svg
      role="img"
      aria-label={label ?? "QR code"}
      viewBox={`0 0 ${total} ${total}`}
      width={size}
      height={size}
      className={className}
    >
      <path d={path} fill="currentColor" shapeRendering="crispEdges" />
    </svg>
  );
}
