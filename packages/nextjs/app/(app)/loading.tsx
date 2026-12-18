import { PanelSkeleton } from "@/components/app/Loaders";

/** Shown instantly on every in-app navigation while the next page renders on the server. */
export default function Loading() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="skeleton h-8 w-64" />
        <div className="skeleton h-4 w-96 max-w-full" />
      </div>
      <PanelSkeleton rows={4} />
    </div>
  );
}
