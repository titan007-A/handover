import s from "@/components/create/create.module.css";

export default function CreateLayout({ children }: { children: React.ReactNode }) {
  return <div className={s.section}>{children}</div>;
}
