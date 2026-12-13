import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ArrowDownToLine,
  Check,
  FilePlus2,
  MessageSquare,
  Plus,
  RotateCcw,
  Send,
} from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/components/auth/auth-context";
import { AnalyticsState } from "@/components/cms/analytics-state";
import { PageHeader } from "@/components/cms/primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  addWorkspaceDesignReviewComment,
  createWorkspaceDesignReview,
  decideWorkspaceDesignReview,
  fetchWorkspaceDesignReviews,
  getWorkspaceFileUrl,
  removeWorkspaceFiles,
  safeExternalUrl,
  submitWorkspaceDesignReview,
  submitWorkspaceDesignReviewRevision,
  uploadWorkspaceFile,
  type DesignReviewStatus,
  type WorkspaceDesignReview,
  type WorkspaceDesignReviewRevision,
} from "@/lib/designer-workspace";

const STATUS_CLASSES: Record<DesignReviewStatus, string> = {
  Draft: "bg-muted text-muted-foreground",
  "In review": "bg-info-subtle text-info",
  "Changes requested": "bg-warning-subtle text-warning",
  Approved: "bg-success-subtle text-success",
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function dateTime(value: string | null): string {
  return value ? new Date(value).toLocaleString() : "—";
}

function openAttachment(path: string) {
  void getWorkspaceFileUrl(path)
    .then((url) => window.open(url, "_blank", "noopener,noreferrer"))
    .catch((cause: unknown) => toast.error(`Could not open attachment: ${errorMessage(cause)}`));
}

function ReviewRevision({ revision }: { revision: WorkspaceDesignReviewRevision }) {
  const filePath = revision.file_path;
  const externalUrl = safeExternalUrl(revision.external_url);

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-t py-3 first:border-t-0">
      <div className="min-w-0">
        <p className="text-sm font-medium">Revision {revision.revision_number}</p>
        <p className="text-xs text-muted-foreground">{dateTime(revision.created_at)}</p>
        {revision.note && (
          <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{revision.note}</p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {filePath && (
          <Button size="sm" variant="outline" onClick={() => openAttachment(filePath)}>
            <ArrowDownToLine className="size-4" />
            Open attachment
          </Button>
        )}
        {externalUrl && (
          <Button asChild size="sm" variant="outline">
            <a href={externalUrl} target="_blank" rel="noreferrer">
              Open material
            </a>
          </Button>
        )}
      </div>
    </li>
  );
}

function DesignReviewCard({
  review,
  userId,
  canReview,
  onChanged,
}: {
  review: WorkspaceDesignReview;
  userId: string | null;
  canReview: boolean;
  onChanged: () => Promise<void>;
}) {
  const [comment, setComment] = useState("");
  const [feedback, setFeedback] = useState("");
  const [saving, setSaving] = useState(false);
  const [revisionOpen, setRevisionOpen] = useState(false);
  const isSubmitter = userId === review.created_by;
  const canComment =
    canReview || (isSubmitter && ["In review", "Changes requested"].includes(review.status));
  const canRevise = isSubmitter && ["Draft", "Changes requested"].includes(review.status);

  const addComment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = comment.trim();
    if (!body) return;
    setSaving(true);
    try {
      await addWorkspaceDesignReviewComment(review.id, body);
      setComment("");
      toast.success("Comment added");
      await onChanged();
    } catch (cause) {
      toast.error(`Could not add comment: ${errorMessage(cause)}`);
    } finally {
      setSaving(false);
    }
  };

  const decide = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const status = submitter instanceof HTMLButtonElement ? submitter.value : "";
    if (status !== "Changes requested" && status !== "Approved") return;
    if (status === "Changes requested" && !feedback.trim()) {
      toast.error("Add feedback before requesting changes.");
      return;
    }
    setSaving(true);
    try {
      await decideWorkspaceDesignReview(review.id, status, feedback.trim());
      setFeedback("");
      toast.success(status === "Approved" ? "Design approved" : "Changes requested");
      await onChanged();
    } catch (cause) {
      toast.error(`Could not save review decision: ${errorMessage(cause)}`);
    } finally {
      setSaving(false);
    }
  };

  const submitDraft = async () => {
    setSaving(true);
    try {
      await submitWorkspaceDesignReview(review.id);
      toast.success("Design submitted for review");
      await onChanged();
    } catch (cause) {
      toast.error(`Could not submit design: ${errorMessage(cause)}`);
    } finally {
      setSaving(false);
    }
  };

  const addRevision = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const file = values.get("revision_file");
    const upload = file instanceof File && file.size > 0 ? file : null;
    const rawUrl = String(values.get("revision_url") ?? "").trim();
    const externalUrl = safeExternalUrl(rawUrl);
    if (rawUrl && !externalUrl) return toast.error("Enter a valid HTTP or HTTPS material link.");
    if (!upload && !externalUrl) {
      return toast.error("Attach a file or provide a material link for this revision.");
    }

    setSaving(true);
    let uploadedPath: string | null = null;
    try {
      uploadedPath = upload ? await uploadWorkspaceFile(upload) : null;
      await submitWorkspaceDesignReviewRevision({
        reviewId: review.id,
        note: String(values.get("revision_note") ?? "").trim(),
        filePath: uploadedPath,
        externalUrl,
      });
      form.reset();
      setRevisionOpen(false);
      toast.success("Revision submitted for review");
      await onChanged();
    } catch (cause) {
      if (uploadedPath) {
        try {
          await removeWorkspaceFiles([uploadedPath]);
        } catch (cleanupError) {
          toast.error(`Uploaded file could not be cleaned up: ${errorMessage(cleanupError)}`);
        }
      }
      toast.error(`Could not submit revision: ${errorMessage(cause)}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <article className="rounded-xl border bg-card shadow-soft">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b p-5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-lg font-semibold">{review.title}</h2>
            <span
              className={`rounded-full px-2.5 py-1 text-xs font-medium ${STATUS_CLASSES[review.status]}`}
            >
              {review.status}
            </span>
          </div>
          {review.brief && (
            <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{review.brief}</p>
          )}
          <p className="mt-2 text-xs text-muted-foreground">
            {review.revisions.length} {review.revisions.length === 1 ? "revision" : "revisions"}
            {review.submitted_at ? ` · submitted ${dateTime(review.submitted_at)}` : ""}
            {review.approved_at ? ` · approved ${dateTime(review.approved_at)}` : ""}
          </p>
        </div>
        {isSubmitter && review.status === "Draft" && (
          <Button size="sm" onClick={() => void submitDraft()} disabled={saving}>
            <Send className="size-4" />
            Submit for review
          </Button>
        )}
        {canRevise && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => setRevisionOpen((open) => !open)}
            disabled={saving}
          >
            <RotateCcw className="size-4" />
            {revisionOpen ? "Close revision" : "Add revision"}
          </Button>
        )}
      </div>

      {revisionOpen && canRevise && (
        <form
          onSubmit={(event) => void addRevision(event)}
          className="grid gap-3 border-b bg-muted/20 p-5"
        >
          <h3 className="text-sm font-semibold">Submit a revised design</h3>
          <Label>
            Revision notes
            <Textarea name="revision_note" rows={2} placeholder="Summarize what changed." />
          </Label>
          <Label>
            Attach a file (max 20 MB)
            <Input
              name="revision_file"
              type="file"
              accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip,.jpg,.jpeg,.png,.webp,.gif,.svg"
            />
          </Label>
          <Label>
            Or provide a material link
            <Input
              name="revision_url"
              type="url"
              placeholder="YouTube, Vimeo, Drive, or website URL"
            />
          </Label>
          <div>
            <Button type="submit" size="sm" disabled={saving}>
              <Send className="size-4" />
              {saving ? "Submitting…" : "Submit revision"}
            </Button>
          </div>
        </form>
      )}

      {canReview && review.status === "In review" && (
        <form
          onSubmit={(event) => void decide(event)}
          className="grid gap-3 border-b bg-muted/20 p-5"
        >
          <h3 className="text-sm font-semibold">Review decision</h3>
          <Label>
            Feedback
            <Textarea
              value={feedback}
              onChange={(event) => setFeedback(event.target.value)}
              rows={3}
              maxLength={5000}
              placeholder="Explain what needs changing, or leave a note with your approval."
            />
          </Label>
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              name="decision"
              value="Changes requested"
              variant="outline"
              disabled={saving}
            >
              <MessageSquare className="size-4" />
              Request changes
            </Button>
            <Button type="submit" name="decision" value="Approved" disabled={saving}>
              <Check className="size-4" />
              Approve
            </Button>
          </div>
        </form>
      )}

      <div className="grid gap-5 p-5 lg:grid-cols-2">
        <section>
          <h3 className="text-sm font-semibold">Version history</h3>
          {review.revisions.length ? (
            <ul className="mt-2">
              {review.revisions.map((revision) => (
                <ReviewRevision key={revision.id} revision={revision} />
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">No revisions have been submitted.</p>
          )}
        </section>

        <section>
          <h3 className="text-sm font-semibold">Comments</h3>
          <ul className="mt-2 space-y-3">
            {review.comments.map((item) => (
              <li key={item.id} className="rounded-lg bg-muted/40 p-3">
                <p className="whitespace-pre-wrap text-sm">{item.body}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {item.author_id === userId
                    ? "You"
                    : item.author_id === review.created_by
                      ? "Submitter"
                      : "Review team"}{" "}
                  · {dateTime(item.created_at)}
                </p>
              </li>
            ))}
            {!review.comments.length && (
              <li className="text-sm text-muted-foreground">No feedback yet.</li>
            )}
          </ul>
          {canComment && (
            <form onSubmit={(event) => void addComment(event)} className="mt-3 grid gap-2">
              <Textarea
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                rows={2}
                maxLength={5000}
                placeholder="Add a comment or question."
                aria-label={`Add a comment to ${review.title}`}
              />
              <div>
                <Button
                  type="submit"
                  size="sm"
                  variant="outline"
                  disabled={saving || !comment.trim()}
                >
                  <MessageSquare className="size-4" />
                  Add comment
                </Button>
              </div>
            </form>
          )}
        </section>
      </div>
    </article>
  );
}

export function WorkspaceDesignReviewPage() {
  const { state } = useAuth();
  const role = state.status === "signed-in" ? state.role : null;
  const userId = state.status === "signed-in" ? state.user.id : null;
  const canReview = role === "CEO" || role === "CONTENT EDITOR";
  const canSubmit = canReview || role === "DESIGNER";
  const [reviews, setReviews] = useState<WorkspaceDesignReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setReviews(await fetchWorkspaceDesignReviews());
      setError(null);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const createReview = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const file = values.get("design_file");
    const upload = file instanceof File && file.size > 0 ? file : null;
    const rawUrl = String(values.get("design_url") ?? "").trim();
    const externalUrl = safeExternalUrl(rawUrl);
    if (rawUrl && !externalUrl) return toast.error("Enter a valid HTTP or HTTPS material link.");
    if (!upload && !externalUrl) {
      return toast.error("Attach a design file or provide a material link.");
    }
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const submitForReview = submitter instanceof HTMLButtonElement && submitter.value === "submit";

    setSaving(true);
    let uploadedPath: string | null = null;
    try {
      uploadedPath = upload ? await uploadWorkspaceFile(upload) : null;
      await createWorkspaceDesignReview({
        title: String(values.get("title") ?? "").trim(),
        brief: String(values.get("brief") ?? "").trim(),
        note: String(values.get("revision_note") ?? "").trim(),
        filePath: uploadedPath,
        externalUrl,
        submitForReview,
      });
      form.reset();
      setCreateOpen(false);
      toast.success(submitForReview ? "Design submitted for review" : "Draft saved");
      await load();
    } catch (cause) {
      if (uploadedPath) {
        try {
          await removeWorkspaceFiles([uploadedPath]);
        } catch (cleanupError) {
          toast.error(`Uploaded file could not be cleaned up: ${errorMessage(cleanupError)}`);
        }
      }
      toast.error(`Could not save design review: ${errorMessage(cause)}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Design Review & Approval"
        description="Submit designs, review feedback, track revisions, and record final approval."
        actions={
          canSubmit ? (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" />
              Submit a design
            </Button>
          ) : undefined
        }
      />
      <AnalyticsState loading={loading} error={error} onRetry={() => void load()} />
      {!loading && !error && (
        <div className="space-y-4">
          {reviews.length ? (
            reviews.map((review) => (
              <DesignReviewCard
                key={review.id}
                review={review}
                userId={userId}
                canReview={canReview}
                onChanged={load}
              />
            ))
          ) : (
            <div className="rounded-xl border border-dashed bg-card px-6 py-12 text-center shadow-soft">
              <span className="mx-auto grid size-12 place-items-center rounded-xl bg-primary-subtle text-primary dark:text-primary-foreground">
                <FilePlus2 className="size-6" />
              </span>
              <h2 className="mt-4 font-display font-semibold">No design submissions yet</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Submit a design file or material link to start the review process.
              </p>
            </div>
          )}
        </div>
      )}

      {createOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4">
          <form
            onSubmit={(event) => void createReview(event)}
            className="max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-xl border bg-background p-5 shadow-xl sm:p-6"
          >
            <div>
              <h2 className="font-display text-lg font-semibold">Submit a design</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Add a file or link, then save it as a draft or send it for review.
              </p>
            </div>
            <Label>
              Design title
              <Input
                name="title"
                maxLength={160}
                required
                placeholder="e.g. Homepage hero redesign"
              />
            </Label>
            <Label>
              Project brief
              <Textarea
                name="brief"
                rows={3}
                maxLength={5000}
                placeholder="Share the goal and context."
              />
            </Label>
            <Label>
              Revision notes
              <Textarea
                name="revision_note"
                rows={2}
                maxLength={3000}
                placeholder="What should reviewers focus on?"
              />
            </Label>
            <Label>
              Attach design file (max 20 MB)
              <Input
                name="design_file"
                type="file"
                accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip,.jpg,.jpeg,.png,.webp,.gif,.svg"
              />
            </Label>
            <Label>
              Or add a material link
              <Input
                name="design_url"
                type="url"
                placeholder="YouTube, Vimeo, Drive, or website URL"
              />
            </Label>
            <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" name="intent" value="draft" variant="outline" disabled={saving}>
                {saving ? "Saving…" : "Save draft"}
              </Button>
              <Button type="submit" name="intent" value="submit" disabled={saving}>
                <Send className="size-4" />
                {saving ? "Submitting…" : "Submit for review"}
              </Button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
