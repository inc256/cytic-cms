import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { useAuth } from "@/components/auth/auth-context";
import { AnalyticsState } from "@/components/cms/analytics-state";
import { PageHeader, StatusBadge } from "@/components/cms/primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useBusinessAnalytics } from "@/hooks/use-business-analytics";
import { useWebsiteRows } from "@/hooks/use-website-rows";
import {
  getProjectFinancials,
  saveProjectDocumentLinks,
  updateBusinessProject,
  type BusinessProject,
  type ProjectInvoice,
  type ProjectQuotation,
} from "@/lib/business-analytics";
import type { WebsiteService } from "@/lib/website-cms";
import { formatMoney } from "@/lib/format";
import { meta } from "@/lib/seo";

export const Route = createFileRoute("/analytics/projects/$projectId")({
  head: () => meta("Edit Project", "Edit project details and attach related quotations and invoices."),
  component: Page,
});

const PROJECT_STATUSES: BusinessProject["status"][] = [
  "In Progress",
  "Completed",
  "On Hold",
  "Cancelled",
];

function Page() {
  const { projectId } = Route.useParams();
  return <ProjectDetails key={projectId} projectId={projectId} />;
}

function ProjectDetails({ projectId }: { projectId: string }) {
  const { data, error, loading, refresh } = useBusinessAnalytics();
  const {
    rows: services,
    loading: servicesLoading,
    error: servicesError,
  } = useWebsiteRows<WebsiteService>("cms_website_services", "sort_order");
  const { state } = useAuth();
  const [projectService, setProjectService] = useState("");
  const [selectedQuotationIds, setSelectedQuotationIds] = useState<string[] | null>(null);
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const canManage = state.status === "signed-in" && state.role === "CEO";

  const serviceOptions = useMemo(() => {
    const names = new Map(services.map((service) => [service.id, service.name]));
    return services.map((service) => ({
      id: service.id,
      label: service.parent_id
        ? `${names.get(service.parent_id) ?? "Service"} / ${service.name}`
        : service.name,
    }));
  }, [services]);

  const project = data?.projects.find((item) => item.id === projectId);
  const linkedQuotations = data?.quotations.filter((item) => item.project_id === projectId) ?? [];
  const linkedInvoices = data?.invoices.filter((item) => item.project_id === projectId) ?? [];
  const quotationIds =
    selectedQuotationIds ?? linkedQuotations.map((quotation) => quotation.id);
  const invoiceIds = selectedInvoiceIds ?? linkedInvoices.map((invoice) => invoice.id);
  const availableQuotations =
    data?.quotations.filter((item) => !item.project_id || item.project_id === projectId) ?? [];
  const availableInvoices =
    data?.invoices.filter((item) => !item.project_id || item.project_id === projectId) ?? [];
  const projectFinancials =
    project && data ? getProjectFinancials(data).find((item) => item.id === project.id) : null;

  useEffect(() => {
    if (!project) return;
    setProjectService(project.service_category);
  }, [project]);

  if (loading || error || !data) {
    return (
      <>
        <PageHeader title="Project" description="Edit project details and linked documents." />
        <AnalyticsState loading={loading} error={error} onRetry={() => void refresh()} />
      </>
    );
  }

  if (!project) {
    return (
      <>
        <PageHeader title="Project not found" description="This project may have been deleted." />
        <Button variant="outline" asChild>
          <Link to="/analytics/projects">Back to projects</Link>
        </Button>
      </>
    );
  }

  const toggleSelection = (
    selected: string[] | null,
    current: string[],
    id: string,
    checked: boolean,
    setSelected: (ids: string[]) => void,
  ) => {
    const ids = selected ?? current;
    setSelected(checked ? Array.from(new Set([...ids, id])) : ids.filter((item) => item !== id));
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canManage) return;

    const formData = new FormData(event.currentTarget);
    const serviceCategory =
      serviceOptions.find((service) => service.label === projectService)?.label ??
      (projectService === project.service_category ? project.service_category : undefined);
    if (!serviceCategory) {
      toast.error(servicesError ?? "Choose a service from the existing services list.");
      return;
    }

    const updatedProject = {
      name: String(formData.get("name")).trim(),
      client_name: String(formData.get("client")).trim(),
      service_category: serviceCategory,
      status: String(formData.get("status") ?? "In Progress") as BusinessProject["status"],
    };
    if (!updatedProject.name || !updatedProject.client_name) {
      toast.error("Project name and client are required.");
      return;
    }

    setSaving(true);
    try {
      await updateBusinessProject(projectId, updatedProject);
    } catch (cause) {
      toast.error(
        `Could not update project: ${cause instanceof Error ? cause.message : String(cause)}`,
      );
      setSaving(false);
      return;
    }

    try {
      await saveProjectDocumentLinks(projectId, quotationIds, invoiceIds);
    } catch (cause) {
      toast.error(
        `Project details were saved, but document links could not be updated: ${cause instanceof Error ? cause.message : String(cause)}`,
      );
      setSaving(false);
      await refresh();
      return;
    }

    setSelectedQuotationIds(quotationIds);
    setSelectedInvoiceIds(invoiceIds);
    setSaving(false);
    toast.success("Project and document links updated");
    await refresh();
  };

  const toggleQuotation = (quotation: ProjectQuotation, checked: boolean) => {
    toggleSelection(
      selectedQuotationIds,
      linkedQuotations.map((item) => item.id),
      quotation.id,
      checked,
      setSelectedQuotationIds,
    );
  };

  const toggleInvoice = (invoice: ProjectInvoice, checked: boolean) => {
    toggleSelection(
      selectedInvoiceIds,
      linkedInvoices.map((item) => item.id),
      invoice.id,
      checked,
      setSelectedInvoiceIds,
    );
  };

  return (
    <>
      <PageHeader
        title={project.name}
        description={`${project.project_code} · ${project.client_name}`}
        actions={
          <Button variant="outline" asChild>
            <Link to="/analytics/projects">Back to projects</Link>
          </Button>
        }
      />

      {projectFinancials && (
        <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Contract", projectFinancials.contract_value],
            ["Received", projectFinancials.received],
            ["Expenses", projectFinancials.cost],
            ["Outstanding", projectFinancials.outstanding],
          ].map(([label, amount]) => (
            <div key={label} className="rounded-lg border bg-card p-4">
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="mt-1 font-display text-lg font-semibold tabular-nums">
                {formatMoney(Number(amount))}
              </p>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={(event) => void save(event)} className="grid gap-5">
        <section className="grid gap-4 rounded-lg border bg-card p-5 sm:grid-cols-2">
          <h2 className="font-display text-base font-semibold sm:col-span-2">Project details</h2>
          <div className="grid gap-1.5">
            <Label htmlFor="project-name">Project name</Label>
            <Input id="project-name" name="name" defaultValue={project.name} required disabled={!canManage} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="project-client">Client</Label>
            <Input
              id="project-client"
              name="client"
              defaultValue={project.client_name}
              required
              disabled={!canManage}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="project-service">Service category</Label>
            <select
              id="project-service"
              value={projectService}
              onChange={(event) => setProjectService(event.target.value)}
              className="h-9 rounded-md border border-input bg-background px-3 text-sm disabled:opacity-50"
              required
              disabled={!canManage || servicesLoading || Boolean(servicesError)}
            >
              <option value="" disabled>
                {servicesLoading
                  ? "Loading services…"
                  : servicesError
                    ? "Could not load services"
                    : "Select an existing service"}
              </option>
              {project.service_category &&
                !serviceOptions.some((service) => service.label === project.service_category) && (
                  <option value={project.service_category}>{project.service_category}</option>
                )}
              {serviceOptions.map((service) => (
                <option key={service.id} value={service.label}>
                  {service.label}
                </option>
              ))}
            </select>
            {servicesError && <p className="text-xs text-destructive">{servicesError}</p>}
            {project.service_category &&
              !serviceOptions.some((service) => service.label === project.service_category) && (
                <p className="text-xs text-muted-foreground">
                  The saved category is preserved even though it is no longer in the services list.
                </p>
              )}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="project-status">Status</Label>
            <select
              id="project-status"
              name="status"
              defaultValue={project.status}
              className="h-9 rounded-md border border-input bg-background px-3 text-sm disabled:opacity-50"
              disabled={!canManage}
            >
              {PROJECT_STATUSES.map((status) => (
                <option key={status}>{status}</option>
              ))}
            </select>
          </div>
          {!canManage && <StatusBadge status={project.status} />}
        </section>

        <section className="grid gap-4 rounded-lg border bg-card p-5">
          <div>
            <h2 className="font-display text-base font-semibold">Related quotations</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              All linked quotations contribute to the project contract value. A quotation can be
              linked to one project. Only unassigned quotations and those linked here are listed;
              unlink one from its current project before moving it.
            </p>
          </div>
          <DocumentChecklist<ProjectQuotation>
            documents={availableQuotations}
            selectedIds={quotationIds}
            disabled={!canManage || saving}
            emptyLabel="No quotations are available to link."
            getId={(quotation) => quotation.id}
            getTitle={(quotation) =>
              `${quotation.proposal_code} · ${quotation.title} · ${quotation.client}`
            }
            getDetails={(quotation) => `${quotation.status} · ${formatMoney(Number(quotation.value))}`}
            onToggle={toggleQuotation}
          />
        </section>

        <section className="grid gap-4 rounded-lg border bg-card p-5">
          <div>
            <h2 className="font-display text-base font-semibold">Related invoices</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Paid invoices contribute to received payments. An invoice can be linked to one
              project. Only unassigned invoices and those linked here are listed; unlink one from
              its current project before moving it.
            </p>
          </div>
          <DocumentChecklist<ProjectInvoice>
            documents={availableInvoices}
            selectedIds={invoiceIds}
            disabled={!canManage || saving}
            emptyLabel="No invoices are available to link."
            getId={(invoice) => invoice.id}
            getTitle={(invoice) => `${invoice.invoice_number} · ${invoice.client}`}
            getDetails={(invoice) => `${invoice.status} · ${formatMoney(Number(invoice.total))}`}
            onToggle={toggleInvoice}
          />
        </section>

        {canManage && (
          <div className="flex justify-end gap-2">
            <Button type="submit" disabled={saving || servicesLoading || Boolean(servicesError)}>
              {saving ? "Saving…" : "Save project"}
            </Button>
          </div>
        )}
      </form>
    </>
  );
}

function DocumentChecklist<T extends { id: string }>({
  documents,
  selectedIds,
  disabled,
  emptyLabel,
  getId,
  getTitle,
  getDetails,
  onToggle,
}: {
  documents: T[];
  selectedIds: string[];
  disabled: boolean;
  emptyLabel: string;
  getId: (document: T) => string;
  getTitle: (document: T) => string;
  getDetails: (document: T) => string;
  onToggle: (document: T, checked: boolean) => void;
}) {
  if (!documents.length) {
    return <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">{emptyLabel}</p>;
  }

  return (
    <div className="max-h-72 overflow-y-auto rounded-md border">
      {documents.map((document) => {
        const id = getId(document);
        return (
          <label
            key={id}
            className="flex cursor-pointer items-start gap-3 border-b p-3 last:border-b-0 hover:bg-muted/40"
          >
            <input
              type="checkbox"
              className="mt-1 size-4 accent-primary"
              checked={selectedIds.includes(id)}
              disabled={disabled}
              onChange={(event) => onToggle(document, event.target.checked)}
            />
            <span className="grid gap-1">
              <span className="text-sm font-medium">{getTitle(document)}</span>
              <span className="text-xs text-muted-foreground">{getDetails(document)}</span>
            </span>
          </label>
        );
      })}
    </div>
  );
}
