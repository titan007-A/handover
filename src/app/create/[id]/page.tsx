import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { creationFor } from "@/lib/studio/creations";
import { Room } from "./Room";

export const metadata = { title: "Your video" };

export default async function VideoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/create/${id}`);
  const row = await creationFor(id, user.id);
  if (!row) notFound();
  // the studio is asked from the browser, so this page opens at once even when the studio is off
  return <Room key={id} id={id} idea={row.brief.idea} look={row.brief.look} pictures={row.brief.pictures} title={row.title} status={row.status} />;
}
