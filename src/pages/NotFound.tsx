import { Link } from "react-router";
import { PageHeader } from "../components/ui";

export function NotFoundPage({ what = "page" }: { what?: string }) {
  return (
    <>
      <PageHeader title={`There is no such ${what}`} />
      <p>
        The address does not lead anywhere. <Link to="/">Back to the overview</Link>.
      </p>
    </>
  );
}
