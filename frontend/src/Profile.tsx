import { createContext, useContext, useState, type ReactNode } from "react";
import { useNotice } from "./Feedback";
import { Link } from "react-router-dom";
import * as Menu from "@radix-ui/react-dropdown-menu";
import {
  ChevronDown,
  LogOut,
  Settings,
  Moon,
  Sun,
  CalendarDays,
  House,
  Palette,
} from "lucide-react";
import { Choice, periods } from "./Controls";
import type { User } from "./api";
import c from "./controls.module.css";
import d from "./dashboard.module.css";

const defaults = { period: "28", landing: "/" };
type Preferences = typeof defaults;
const Context = createContext({
  ...defaults,
  update: (_patch: Partial<Preferences>) => {},
});
export const usePreferences = () => useContext(Context);
export function preferences(id: number) {
  const saved = localStorage.getItem("profile-" + id);
  if (saved)
    try {
      return { ...defaults, ...JSON.parse(saved) } as Preferences;
    } catch {}
  return defaults;
}
export function Profile({
  user,
  children,
}: {
  user: User;
  children: ReactNode;
}) {
  const notify = useNotice();
  const [state, set] = useState(() => preferences(user.id));
  function update(patch: Partial<Preferences>) {
    const next = { ...state, ...patch };
    try {
      localStorage.setItem("profile-" + user.id, JSON.stringify(next));
      set(next);
      notify("Настройки сохранены");
    } catch {
      notify("Не удалось сохранить настройки", true);
    }
  }
  return (
    <Context.Provider value={{ ...state, update }}>{children}</Context.Provider>
  );
}
export function Account({ user, logout }: { user: User; logout: () => void }) {
  return (
    <Menu.Root>
      <Menu.Trigger aria-label="Профиль" className={d.account}>
        <b>{user.login[0].toUpperCase()}</b>
        <span title={user.login}>{user.login}</span>
        <ChevronDown />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          className={c.popup}
          style={{ width: 204 }}
          align="end"
          sideOffset={10}
        >
          <Menu.Label className={d.login}>{user.login}</Menu.Label>
          <Menu.Item asChild>
            <Link className={c.option} to="/settings">
              <Settings />
              Настройки
            </Link>
          </Menu.Item>
          <Menu.Item className={c.option} onSelect={logout}>
            <LogOut />
            Выйти
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
export function SettingsPage({
  user,
  theme,
  setTheme,
}: {
  user: User;
  theme: string;
  setTheme: (v: string) => void;
}) {
  const { period, landing, update } = usePreferences();
  return (
    <>
      <h1>Настройки</h1>
      <div className={d.settings}>
        <div className={d.owner}>
          <b>{user.login[0].toUpperCase()}</b>
          <h2>{user.login}</h2>
        </div>
        <div>
          <Palette />
          <span>Оформление</span>
          <div className={c.presets}>
            <button
              aria-pressed={theme === "light"}
              onClick={() => setTheme("light")}
            >
              <Sun />
              Светлое
            </button>
            <button
              aria-pressed={theme === "dark"}
              onClick={() => setTheme("dark")}
            >
              <Moon />
              Тёмное
            </button>
          </div>
        </div>
        <div>
          <House />
          <span>Страница после входа</span>
          <Choice
            label="Страница после входа"
            value={landing}
            options={{
              "/": "Главная",
              "/channels": "Каналы",
              "/compare": "Сравнение",
            }}
            onChange={(v) => update({ landing: v })}
          />
        </div>
        <div>
          <CalendarDays />
          <span>Период аналитики по умолчанию</span>
          <Choice
            label="Период аналитики по умолчанию"
            value={period}
            options={periods}
            onChange={(v) => update({ period: v })}
          />
        </div>
      </div>
    </>
  );
}
