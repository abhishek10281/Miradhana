import { AppLink } from "@/components/AppLink";
import { HOME_PATH } from "@/lib/appPath";

/** 404 page for routes that don't exist . */
export default function NotFound() {
  return (
    <div className="state-page">
      <h1>Nothing here</h1>
      <p className="mute">That page doesn&apos;t exist in Miradhana. It may have moved, or the link has a typo.</p>
      <div className="row">
        <AppLink className="btn primary" href={HOME_PATH}>
          Go to Overview
        </AppLink>
        <AppLink className="btn" href="/plan">
          Plan
        </AppLink>
      </div>
    </div>
  );
}
