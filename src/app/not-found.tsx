import { LinkButton } from "@/components/ui";
import s from "@/components/doc/doc.module.css";

export default function NotFound() {
  return (
    <div className={`wrap ${s.missing}`}>
      <span className="kicker">404</span>
      <h1>Nothing here</h1>
      <p>The page may have moved, or the listing was sold or taken down.</p>
      <LinkButton href="/browse" variant="primary">Browse accounts</LinkButton>
    </div>
  );
}
