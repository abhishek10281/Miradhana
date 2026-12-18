import Link from "next/link";

/** 404 page for routes that don't exist . */
export default function NotFound() {
  return (
    <div className="state-page">
      <h1>Nothing here</h1>
      <p className="mute">That page doesn&apos;t exist in Miradhana. It may have moved, or the link has a typo.</p>
      <div className="row">
        <Link className="btn primary" href="/">
          Go to Overview
        </Link>
        <Link className="btn" href="/plan">
          Plan
        </Link>
      </div>
    </div>
  );
}
