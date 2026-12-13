import { createFileRoute } from "@tanstack/react-router";

import { WorkspaceDesignReviewPage } from "@/components/cms/design-review";
import { meta } from "@/lib/seo";

export const Route = createFileRoute("/designer-workspace/reviews")({
  head: () =>
    meta("Design Review & Approval", "Submit designs, review feedback, and track approvals."),
  component: WorkspaceDesignReviewPage,
});
