import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import s from "./ui.module.css";

type Variant = "primary" | "gold" | "dark" | "danger" | "ghost" | "plain";
type Size = "normal" | "small";

function btnClass(variant: Variant = "plain", size: Size = "normal", block = false, extra?: string) {
  return [s.btn, variant !== "plain" && s[variant], size === "small" && s.small, block && s.block, extra]
    .filter(Boolean)
    .join(" ");
}

// The main action on a page leans towards the pointer.
const magnetic = (variant?: Variant) => (variant === "primary" || variant === "gold" ? "" : undefined);

type ButtonProps = ComponentProps<"button"> & { variant?: Variant; size?: Size; block?: boolean; busy?: boolean };

export function Button({ variant, size, block, busy, disabled, className, type = "button", ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={btnClass(variant, size, block, className)}
      disabled={disabled || busy}
      data-busy={busy ? "" : undefined}
      data-magnetic={magnetic(variant)}
      {...rest}
    />
  );
}

type LinkButtonProps = ComponentProps<typeof Link> & { variant?: Variant; size?: Size; block?: boolean };

export function LinkButton({ variant, size, block, className, ...rest }: LinkButtonProps) {
  return <Link className={btnClass(variant, size, block, className)} data-magnetic={magnetic(variant)} {...rest} />;
}

type FieldProps = {
  label: string;
  name: string;
  hint?: ReactNode;
  error?: string;
  children?: ReactNode;
} & Omit<ComponentProps<"input">, "name">;

export function Field({ label, name, hint, error, children, id, ...input }: FieldProps) {
  const fieldId = id ?? `f-${name}`;
  const described = [hint && `${fieldId}-hint`, error && `${fieldId}-err`].filter(Boolean).join(" ") || undefined;
  return (
    <div className={s.field}>
      <label className={s.label} htmlFor={fieldId}>
        {label}
      </label>
      {children ?? (
        <input
          id={fieldId}
          name={name}
          className={s.input}
          aria-invalid={error ? true : undefined}
          aria-describedby={described}
          {...input}
        />
      )}
      {hint && (
        <span id={`${fieldId}-hint`} className={s.hint}>
          {hint}
        </span>
      )}
      {error && (
        <span id={`${fieldId}-err`} className={s.error}>
          {error}
        </span>
      )}
    </div>
  );
}

export const inputClass = s.input;
export const checkClass = s.check;
export const labelClass = s.label;
export const hintClass = s.hint;
export const errorClass = s.error;

type Tone = "plain" | "money" | "brand" | "dark" | "danger";
const badgeTone: Record<Tone, string | undefined> = {
  plain: undefined,
  money: s.badgeMoney,
  brand: s.badgeBrand,
  dark: s.badgeDark,
  danger: s.badgeDanger,
};

export function Badge({ tone = "plain", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={[s.badge, badgeTone[tone]].filter(Boolean).join(" ")}>{children}</span>;
}

const noticeTone = { ok: s.noticeOk, err: s.noticeErr, info: s.noticeInfo, plain: undefined };

export function Notice({ tone = "plain", children }: { tone?: keyof typeof noticeTone; children: ReactNode }) {
  return (
    <div className={[s.notice, noticeTone[tone]].filter(Boolean).join(" ")} role={tone === "err" ? "alert" : "status"}>
      {children}
    </div>
  );
}

export function Panel({ title, action, children }: { title?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className={s.panel}>
      {title && (
        <header className={s.panelHead}>
          <h2 className={s.panelTitle}>{title}</h2>
          {action}
        </header>
      )}
      <div className={s.panelBody}>{children}</div>
    </section>
  );
}
