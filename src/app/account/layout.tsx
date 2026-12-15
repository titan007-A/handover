import { Tabs } from "./Tabs";

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Tabs />
      {children}
    </>
  );
}
