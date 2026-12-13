import { useEffect, useRef } from "react";

export default function Artwork() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    function draw() {
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      canvas.width = w * 2;
      canvas.height = h * 2;
      ctx.scale(2, 2);
      let seed = 153;
      const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const cx = w * 0.55,
        cy = h * 0.425,
        r = Math.min(w * 0.23, h * 0.192);
      const sky = ctx.createRadialGradient(cx, cy, 0, cx, cy, h * 0.72);
      sky.addColorStop(0, "#a31e15");
      sky.addColorStop(0.51, "#431113");
      sky.addColorStop(1, "#130e11");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 450; i++) {
        ctx.fillStyle = "rgba(255,215,196," + random() * 0.6 + ")";
        ctx.fillRect(random() * w, random() * h * 0.62, random() * 1.7, 1);
      }
      const sun = ctx.createLinearGradient(0, cy - r, 0, cy + r);
      sun.addColorStop(0, "#ffb888");
      sun.addColorStop(0.5, "#ff4933");
      sun.addColorStop(1, "#ff1421");
      ctx.fillStyle = sun;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff4e8";
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.19, cy - r * 0.39);
      ctx.lineTo(cx + r * 0.34, cy - r * 0.08);
      ctx.lineTo(cx - r * 0.19, cy + r * 0.23);
      ctx.fill();
      for (let layer = 0; layer < 7; layer++) {
        const ridge = [0];
        for (let i = 1; i <= 512; i++)
          ridge.push(ridge[i - 1] * 0.92 + (random() - 0.5) * 0.021);
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let i = 0; i <= 512; i++) {
          const x = i / 512;
          const y =
            0.495 +
            layer * 0.071 +
            0.065 * Math.sin(x * 6 + layer * 2.7 - 1.6) +
            0.036 * Math.sin(x * 13 + layer * 3.4) +
            ridge[i];
          ctx.lineTo(x * w, h * y);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fillStyle = [
          "#ec4533",
          "#cd3026",
          "#a21b1d",
          "#76171a",
          "#49131a",
          "#290f15",
          "#140f12",
        ][layer];
        ctx.fill();
      }
      for (let i = 0; i < w * h * 0.19; i++) {
        ctx.fillStyle = random() > 0.5 ? "#ffdab51a" : "#14080a25";
        ctx.fillRect(random() * w, random() * h, 1, 1);
      }
    }
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);
  return <canvas aria-hidden ref={ref} />;
}
