import { useState } from "react";
import * as Select from "@radix-ui/react-select";
import * as Popover from "@radix-ui/react-popover";
import { DayPicker, type DateRange } from "react-day-picker";
import { ru } from "react-day-picker/locale";
import { format } from "date-fns";
import { Check, ChevronDown, CalendarDays } from "lucide-react";
import "react-day-picker/style.css";
import s from "./controls.module.css";

export function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: Record<string, string>;
  onChange: (v: string) => void;
}) {
  return (
    <Select.Root
      value={value || "_all"}
      onValueChange={(v) => onChange(v === "_all" ? "" : v)}
    >
      <Select.Trigger className={s.trigger} aria-label={label}>
        <Select.Value />
        <ChevronDown />
      </Select.Trigger>
      <Select.Portal>
        <Select.Content
          position="popper"
          sideOffset={6}
          collisionPadding={10}
          className={s.popup}
        >
          <Select.Viewport>
            {Object.entries(options).map(([v, text]) => (
              <Select.Item key={v} value={v || "_all"} className={s.option}>
                <Select.ItemText>{text}</Select.ItemText>
                <Select.ItemIndicator>
                  <Check />
                </Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}

export const periods: Record<string, string> = {
  "7": "7 дней",
  "28": "28 дней",
  "90": "90 дней",
  "365": "365 дней",
};
export function Presets({
  value,
  onChange,
  options = periods,
}: {
  value: string;
  onChange: (v: string) => void;
  options?: Record<string, string>;
}) {
  return (
    <div className={s.presets} role="group" aria-label="Период">
      {Object.entries(options).map(([v, label]) => (
        <button key={v} aria-pressed={value === v} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

const parse = (day: string) => new Date(day + "T00:00:00");
const display = (day: Date) => format(day, "d MMM yyyy", { locale: ru });
export function Dates({
  start,
  end,
  onChange,
  active,
}: {
  start: string;
  end: string;
  onChange: (from: string, to: string) => void;
  active: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [range, setRange] = useState<DateRange>();
  const today = new Date();
  return (
    <Popover.Root
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v)
          setRange(start ? { from: parse(start), to: parse(end) } : undefined);
      }}
    >
      <Popover.Trigger
        className={s.trigger}
        data-active={active}
        aria-label="Выбрать даты"
      >
        <CalendarDays />
        {start
          ? display(parse(start)) +
            (start === end ? "" : " – " + display(parse(end)))
          : "Все даты"}
        <ChevronDown />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className={s.calendar}
          align="end"
          sideOffset={6}
          collisionPadding={8}
        >
          <DayPicker
            mode="range"
            locale={ru}
            defaultMonth={range?.to || today}
            endMonth={today}
            disabled={{ after: today }}
            selected={range}
            onSelect={(_, d) => {
              if (!range?.from || range.to) setRange({ from: d });
              else
                setRange(
                  d < range.from
                    ? { from: d, to: range.from }
                    : { from: range.from, to: d },
                );
            }}
          />
          <div className={s.actions}>
            <Popover.Close>Отмена</Popover.Close>
            <button
              disabled={!range?.from}
              onClick={() => {
                if (!range?.from) return;
                onChange(
                  format(range.from, "yyyy-MM-dd"),
                  format(range.to || range.from, "yyyy-MM-dd"),
                );
                setOpen(false);
              }}
            >
              Применить
            </button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function day(offset = 0) {
  const now = new Date();
  now.setDate(now.getDate() + offset);
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
}
