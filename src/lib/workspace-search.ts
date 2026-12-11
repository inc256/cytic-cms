import { canAccessPath, type CmsRole } from "@/lib/cms-access";
import { getSupabaseClient } from "@/lib/supabase";
import { NAV } from "@/components/cms/nav";

export type WorkspaceSearchResult = {
  id: string;
  title: string;
  description: string;
  type: string;
  href: string;
};

type SearchResponse = {
  data: unknown[] | null;
  error: { message: string } | null;
};

type SearchableRow = Record<string, unknown> & { id: string };

function text(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

function rows<T extends SearchableRow>(response: SearchResponse | null): T[] {
  return (response?.data ?? []) as T[];
}

export function buildPostgrestSearchFilter(fields: string[], query: string): string {
  const term = query
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[\\%_,()"]/g, "\\$&");
  return fields.map((field) => `${field}.ilike.%${term}%`).join(",");
}

export function searchWorkspacePages(query: string, role: CmsRole): WorkspaceSearchResult[] {
  const normalized = query.toLocaleLowerCase();
  const pages = NAV.flatMap((group) => {
    if (group.to) {
      return [{ title: group.title, href: group.to, section: "Workspace" }];
    }
    return (group.sections ?? []).flatMap((section) =>
      section.items
        .filter((item) => !item.visibleTo || item.visibleTo.includes(role))
        .map((item) => ({ title: item.title, href: item.to, section: group.title })),
    );
  });

  return pages
    .filter(
      (page) =>
        canAccessPath(role, page.href) &&
        `${page.title} ${page.section}`.toLocaleLowerCase().includes(normalized),
    )
    .slice(0, 5)
    .map((page) => ({
      id: `page:${page.href}`,
      title: page.title,
      description: page.section,
      type: "Page",
      href: page.href,
    }));
}

export async function searchWorkspace(
  query: string,
  role: CmsRole,
  signal: AbortSignal,
): Promise<WorkspaceSearchResult[]> {
  const term = query.trim();
  if (term.length < 2) return [];

  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");

  const search = (fields: string[]) => buildPostgrestSearchFilter(fields, term);
  const [
    projectsResult,
    invoicesResult,
    receiptsResult,
    proposalsResult,
    transactionsResult,
    servicesResult,
    portfolioResult,
    blogResult,
    inquiriesResult,
  ] = await Promise.all([
    canAccessPath(role, "/analytics/projects")
      ? supabase
          .from("cms_projects")
          .select("id,project_code,name,client_name,status")
          .or(search(["project_code", "name", "client_name"]))
          .limit(5)
          .abortSignal(signal)
      : Promise.resolve(null),
    canAccessPath(role, "/analytics/invoices")
      ? supabase
          .from("cms_invoices")
          .select("id,invoice_number,client,status,total")
          .or(search(["invoice_number", "client", "status"]))
          .limit(5)
          .abortSignal(signal)
      : Promise.resolve(null),
    canAccessPath(role, "/analytics/receipts")
      ? supabase
          .from("cms_receipts")
          .select("id,receipt_number,client_name,paid_for,amount_paid")
          .or(search(["receipt_number", "client_name", "paid_for"]))
          .limit(5)
          .abortSignal(signal)
      : Promise.resolve(null),
    canAccessPath(role, "/website/proposals")
      ? supabase
          .from("cms_proposals")
          .select("id,proposal_code,client,title,status")
          .or(search(["proposal_code", "client", "title", "status"]))
          .limit(5)
          .abortSignal(signal)
      : Promise.resolve(null),
    canAccessPath(role, "/analytics/finance")
      ? supabase
          .from("cms_financial_transactions")
          .select("id,transaction_ref,party,description,receipt_number")
          .or(search(["transaction_ref", "party", "description", "receipt_number"]))
          .limit(5)
          .abortSignal(signal)
      : Promise.resolve(null),
    canAccessPath(role, "/website/services")
      ? supabase
          .from("cms_website_services")
          .select("id,name,description,status")
          .or(search(["name", "description"]))
          .limit(5)
          .abortSignal(signal)
      : Promise.resolve(null),
    canAccessPath(role, "/website/portfolio")
      ? supabase
          .from("cms_portfolio_projects")
          .select("id,title,service,year,status")
          .or(search(["title", "service", "status"]))
          .limit(5)
          .abortSignal(signal)
      : Promise.resolve(null),
    canAccessPath(role, "/website/blog")
      ? supabase
          .from("cms_blog_posts")
          .select("id,title,slug,category,status")
          .or(search(["title", "slug", "category", "status"]))
          .limit(5)
          .abortSignal(signal)
      : Promise.resolve(null),
    canAccessPath(role, "/website/inquiries")
      ? supabase
          .from("quote_requests")
          .select("id,quote_id,full_name,business_name,email,phone,status")
          .or(search(["quote_id", "full_name", "business_name", "email", "phone"]))
          .limit(5)
          .abortSignal(signal)
      : Promise.resolve(null),
  ]);

  const responses = [
    projectsResult,
    invoicesResult,
    receiptsResult,
    proposalsResult,
    transactionsResult,
    servicesResult,
    portfolioResult,
    blogResult,
    inquiriesResult,
  ];
  for (const response of responses) {
    if (response?.error) throw new Error(`Workspace search failed: ${response.error.message}`);
  }

  const projectRows = rows<{
    id: string;
    project_code: string;
    name: string;
    client_name: string;
    status: string;
  }>(projectsResult);
  const invoiceRows = rows<{
    id: string;
    invoice_number: string;
    client: string;
    status: string;
    total: number;
  }>(invoicesResult);
  const receiptRows = rows<{
    id: string;
    receipt_number: string;
    client_name: string;
    paid_for: string;
    amount_paid: number;
  }>(receiptsResult);
  const proposalRows = rows<{
    id: string;
    proposal_code: string;
    client: string;
    title: string;
    status: string;
  }>(proposalsResult);
  const transactionRows = rows<{
    id: string;
    transaction_ref: string;
    party: string;
    description: string;
    receipt_number: string | null;
  }>(transactionsResult);
  const serviceRows = rows<{ id: string; name: string; description: string; status: string }>(
    servicesResult,
  );
  const portfolioRows = rows<{
    id: string;
    title: string;
    service: string;
    year: number;
    status: string;
  }>(portfolioResult);
  const blogRows = rows<{
    id: string;
    title: string;
    category: string;
    status: string;
  }>(blogResult);
  const inquiryRows = rows<{
    id: string;
    quote_id: string;
    full_name: string;
    business_name: string;
    email: string;
    phone: string;
    status: string;
  }>(inquiriesResult);

  const recordResults: WorkspaceSearchResult[] = [
    ...projectRows.map((row) => ({
      id: `project:${row.id}`,
      title: `${text(row.project_code)} · ${text(row.name)}`,
      description: `${text(row.client_name)} · ${text(row.status)}`,
      type: "Project",
      href: `/analytics/projects/${row.id}`,
    })),
    ...invoiceRows.map((row) => ({
      id: `invoice:${row.id}`,
      title: text(row.invoice_number),
      description: `${text(row.client)} · ${text(row.status)} · UGX ${text(row.total)}`,
      type: "Invoice",
      href: "/analytics/invoices",
    })),
    ...receiptRows.map((row) => ({
      id: `receipt:${row.id}`,
      title: text(row.receipt_number),
      description: `${text(row.client_name)} · ${text(row.paid_for)} · UGX ${text(row.amount_paid)}`,
      type: "Receipt",
      href: "/analytics/receipts",
    })),
    ...proposalRows.map((row) => ({
      id: `proposal:${row.id}`,
      title: `${text(row.proposal_code)} · ${text(row.title)}`,
      description: `${text(row.client)} · ${text(row.status)}`,
      type: "Quotation",
      href: "/website/proposals",
    })),
    ...transactionRows.map((row) => ({
      id: `transaction:${row.id}`,
      title: text(row.transaction_ref),
      description: [text(row.party), text(row.description), text(row.receipt_number)]
        .filter(Boolean)
        .join(" · "),
      type: "Transaction",
      href: "/analytics/finance",
    })),
    ...serviceRows.map((row) => ({
      id: `service:${row.id}`,
      title: text(row.name),
      description: text(row.status),
      type: "Service page",
      href: "/website/services",
    })),
    ...portfolioRows.map((row) => ({
      id: `portfolio:${row.id}`,
      title: text(row.title),
      description: `${text(row.service)} · ${text(row.year)} · ${text(row.status)}`,
      type: "Portfolio page",
      href: "/website/portfolio",
    })),
    ...blogRows.map((row) => ({
      id: `blog:${row.id}`,
      title: text(row.title),
      description: `${text(row.category)} · ${text(row.status)}`,
      type: "Blog page",
      href: "/website/blog",
    })),
    ...inquiryRows.map((row) => ({
      id: `inquiry:${row.id}`,
      title: `${text(row.business_name)} · ${text(row.quote_id)}`,
      description: `${text(row.full_name)} · ${text(row.email)} · ${text(row.status)}`,
      type: "Client inquiry",
      href: "/website/inquiries",
    })),
  ];

  return recordResults.slice(0, 20);
}
