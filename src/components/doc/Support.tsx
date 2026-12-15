import { env } from "@/lib/env";

// Where to reach a person. Without SUPPORT_EMAIL set, point at the tools that reach our team.
export function Support() {
  const email = env().SUPPORT_EMAIL;
  if (email) return <a href={`mailto:${email}`}>{email}</a>;
  return <>the report button on a listing, or a dispute on an order</>;
}
