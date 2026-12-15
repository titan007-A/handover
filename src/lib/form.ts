import type { z } from "zod";

export type FormState = {
  ok?: boolean;
  message?: string;
  errors?: Record<string, string>;
  values?: Record<string, string>;
  link?: string;
};

export function valuesOf(form: FormData, skip: string[] = ["password", "newPassword", "code"]) {
  const values: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value !== "string" || skip.includes(key) || key.startsWith("$")) continue;
    values[key] = key in values ? `${values[key]},${value}` : value;
  }
  return values;
}

// Turns FormData into a typed object, or field errors keyed by name.
export function parseForm<T extends z.ZodType>(schema: T, form: FormData) {
  const raw: Record<string, unknown> = {};
  for (const key of new Set(form.keys())) {
    if (key.startsWith("$")) continue;
    const all = form.getAll(key).filter((v): v is string => typeof v === "string");
    raw[key] = all.length > 1 ? all : all[0];
  }
  const parsed = schema.safeParse(raw);
  if (parsed.success) return { data: parsed.data as z.infer<T>, errors: null };
  const errors: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const key = String(issue.path[0] ?? "form");
    errors[key] ??= issue.message;
  }
  return { data: null, errors };
}

export const fail = (form: FormData, errors: Record<string, string>, message?: string): FormState => ({
  errors,
  message,
  values: valuesOf(form),
});
