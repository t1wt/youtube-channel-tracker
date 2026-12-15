import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { CircleCheck, CircleAlert, Copy, X } from "lucide-react";
import { number } from "./api";
import s from "./style.module.css";

const Notice = createContext((_text: string, _error = false) => {});
export const useNotice = () => useContext(Notice);

export function Feedback({ children }: { children: ReactNode }) {
  const [notice, set] = useState<{ text: string; error: boolean }>();
  const notify = useCallback(
    (text: string, error = false) => set({ text, error }),
    [],
  );
  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(
      () => set(undefined),
      notice.error ? 5500 : 3000,
    );
    return () => clearTimeout(timeout);
  }, [notice]);
  return (
    <Notice.Provider value={notify}>
      {children}
      <div role="status" aria-live="polite">
        {notice && (
          <div className={s.notice} data-error={notice.error}>
            {notice.error ? <CircleAlert /> : <CircleCheck />}
            {notice.text}
            <button
              aria-label="Закрыть уведомление"
              onClick={() => set(undefined)}
            >
              <X />
            </button>
          </div>
        )}
      </div>
    </Notice.Provider>
  );
}

export function CopyId({ id, kind }: { id: string; kind: "канала" | "видео" }) {
  const notify = useNotice();
  const label = "Скопировать ID " + kind;
  async function copy() {
    try {
      await navigator.clipboard.writeText(id);
      notify("ID " + kind + " скопирован");
    } catch {
      notify(
        "Не удалось скопировать ID. Проверьте доступ к буферу обмена.",
        true,
      );
    }
  }
  return (
    <button
      className={s.copy}
      type="button"
      aria-label={label}
      title={label}
      onClick={copy}
    >
      <Copy />
    </button>
  );
}

export function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <span className={s.skeleton} role="status" aria-label="Загрузка">
      {Array.from({ length: lines }, (_, i) => (
        <i key={i} />
      ))}
    </span>
  );
}

export function Count({ value }: { value: number | null | undefined }) {
  const [display, set] = useState(value);
  const last = useRef(value);
  const el = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const from = last.current;
    last.current = value;
    if (
      value == null ||
      from == null ||
      from === value ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      set(value);
      return;
    }
    const start = performance.now();
    const flash = el.current?.animate(
      [
        { color: value > from ? "var(--positive)" : "var(--link)" },
        { color: "var(--fg)" },
      ],
      800,
    );
    let frame = 0;
    function tick(now: number) {
      const t = Math.min(1, Math.max(0, (now - start) / 400));
      set(Math.round(from! + (value! - from!) * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      flash?.cancel();
    };
  }, [value]);
  return <span ref={el}>{number(display)}</span>;
}
