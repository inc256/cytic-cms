import { getSupabaseClient } from "@/lib/supabase";

export const ATTENDANCE_TIME_ZONE = "Africa/Kampala";

export type AttendanceSession = {
  id: string;
  user_id: string;
  checked_in_at: string;
  checked_in_by: string;
  checked_out_at: string | null;
  checked_out_by: string | null;
};

export type AttendanceProfile = {
  user_id: string;
  full_name: string;
  job_title: string;
  employment_status: "Active" | "On leave" | "Inactive";
};

export type EmployeeAttendanceSnapshot = {
  kind: "employee";
  openSession: AttendanceSession | null;
  monthSessions: AttendanceSession[];
  recentSessions: AttendanceSession[];
};

export type OfficePresence = {
  id: string;
  full_name: string;
  job_title: string | null;
  checked_in_at: string;
};

export type DesignerAttendanceSnapshot = {
  kind: "designer";
  own: EmployeeAttendanceSnapshot;
  officePresence: OfficePresence[];
};

export type CeoAttendanceSnapshot = {
  kind: "ceo";
  profiles: AttendanceProfile[];
  openSessions: AttendanceSession[];
  monthSessions: AttendanceSession[];
  recentSessions: AttendanceSession[];
};

export type AttendanceSnapshot =
  EmployeeAttendanceSnapshot | DesignerAttendanceSnapshot | CeoAttendanceSnapshot;

export type AttendanceSummary = {
  checkIns: number;
  daysPresent: number;
  hoursRecorded: number;
};

export function formatAttendanceTimestamp(value: string): string {
  return `${new Date(value).toLocaleString(undefined, {
    timeZone: ATTENDANCE_TIME_ZONE,
  })} EAT`;
}

const SESSION_COLUMNS = "id,user_id,checked_in_at,checked_in_by,checked_out_at,checked_out_by";

// The Supabase client has no generated Database type for these RPC signatures.
type AttendanceRpcArguments = {
  record_cms_attendance_check_in: { target_user_id: string };
  record_cms_attendance_check_out: { target_session_id: string };
};

type AttendanceRpc = <Name extends keyof AttendanceRpcArguments>(
  name: Name,
  args: AttendanceRpcArguments[Name],
) => PromiseLike<{ data: unknown; error: { message: string } | null }>;

type OfficePresenceRpc = (
  name: "get_cms_office_presence",
) => PromiseLike<{ data: unknown; error: { message: string } | null }>;

function isAttendanceSession(value: unknown): value is AttendanceSession {
  if (!value || typeof value !== "object") return false;
  const session = value as Record<string, unknown>;
  return (
    typeof session["id"] === "string" &&
    typeof session["user_id"] === "string" &&
    typeof session["checked_in_at"] === "string" &&
    typeof session["checked_in_by"] === "string" &&
    (typeof session["checked_out_at"] === "string" || session["checked_out_at"] === null) &&
    (typeof session["checked_out_by"] === "string" || session["checked_out_by"] === null)
  );
}

function parseAttendanceSession(value: unknown): AttendanceSession {
  const row = Array.isArray(value) ? value[0] : value;
  if (!isAttendanceSession(row)) {
    throw new Error("Supabase returned an invalid attendance record.");
  }
  return row;
}

function isOfficePresence(value: unknown): value is OfficePresence {
  if (!value || typeof value !== "object") return false;
  const person = value as Record<string, unknown>;
  return (
    typeof person["id"] === "string" &&
    typeof person["full_name"] === "string" &&
    (typeof person["job_title"] === "string" || person["job_title"] === null) &&
    typeof person["checked_in_at"] === "string"
  );
}

function parseOfficePresence(value: unknown): OfficePresence[] {
  if (!Array.isArray(value)) {
    throw new Error("Supabase returned an invalid office presence list.");
  }
  return value.map((person) => {
    if (!isOfficePresence(person)) {
      throw new Error("Supabase returned an invalid office presence entry.");
    }
    return person;
  });
}

function monthStart(now: Date): string {
  return new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
}

export async function fetchEmployeeAttendance(userId: string): Promise<EmployeeAttendanceSnapshot> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");

  const [openResult, monthResult, recentResult] = await Promise.all([
    supabase
      .from("cms_attendance_sessions")
      .select(SESSION_COLUMNS)
      .eq("user_id", userId)
      .is("checked_out_at", null)
      .order("checked_in_at", { ascending: false })
      .limit(1),
    supabase
      .from("cms_attendance_sessions")
      .select(SESSION_COLUMNS)
      .eq("user_id", userId)
      .gte("checked_in_at", monthStart(new Date()))
      .order("checked_in_at", { ascending: false }),
    supabase
      .from("cms_attendance_sessions")
      .select(SESSION_COLUMNS)
      .eq("user_id", userId)
      .order("checked_in_at", { ascending: false })
      .limit(30),
  ]);
  const failure = openResult.error ?? monthResult.error ?? recentResult.error;
  if (failure) throw new Error(failure.message);

  return {
    kind: "employee",
    openSession: ((openResult.data ?? []) as AttendanceSession[])[0] ?? null,
    monthSessions: (monthResult.data ?? []) as AttendanceSession[],
    recentSessions: (recentResult.data ?? []) as AttendanceSession[],
  };
}

export async function fetchDesignerAttendance(userId: string): Promise<DesignerAttendanceSnapshot> {
  const [own, officePresence] = await Promise.all([
    fetchEmployeeAttendance(userId),
    fetchDesignerOfficePresence(),
  ]);
  return { kind: "designer", own, officePresence };
}

async function fetchDesignerOfficePresence(): Promise<OfficePresence[]> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const rpc = supabase.rpc.bind(supabase) as unknown as OfficePresenceRpc;
  const { data, error } = await rpc("get_cms_office_presence");
  if (error) throw new Error(error.message);
  return parseOfficePresence(data);
}

export async function fetchCeoAttendance(): Promise<CeoAttendanceSnapshot> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");

  const [profilesResult, openResult, monthResult, recentResult] = await Promise.all([
    supabase
      .from("cms_team_profiles")
      .select("user_id,full_name,job_title,employment_status")
      .order("full_name"),
    supabase
      .from("cms_attendance_sessions")
      .select(SESSION_COLUMNS)
      .is("checked_out_at", null)
      .order("checked_in_at", { ascending: false }),
    supabase
      .from("cms_attendance_sessions")
      .select(SESSION_COLUMNS)
      .gte("checked_in_at", monthStart(new Date()))
      .order("checked_in_at", { ascending: false }),
    supabase
      .from("cms_attendance_sessions")
      .select(SESSION_COLUMNS)
      .order("checked_in_at", { ascending: false })
      .limit(100),
  ]);
  const failure =
    profilesResult.error ?? openResult.error ?? monthResult.error ?? recentResult.error;
  if (failure) throw new Error(failure.message);

  return {
    kind: "ceo",
    profiles: (profilesResult.data ?? []) as AttendanceProfile[],
    openSessions: (openResult.data ?? []) as AttendanceSession[],
    monthSessions: (monthResult.data ?? []) as AttendanceSession[],
    recentSessions: (recentResult.data ?? []) as AttendanceSession[],
  };
}

export function summarizeAttendance(
  sessions: AttendanceSession[],
  now = new Date(),
): AttendanceSummary {
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthSessions = sessions.filter(
    (session) => new Date(session.checked_in_at).getTime() >= startOfMonth.getTime(),
  );
  const days = new Set(
    monthSessions.map((session) => {
      const date = new Date(session.checked_in_at);
      return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
    }),
  );
  const elapsedMilliseconds = monthSessions.reduce((total, session) => {
    const checkedIn = Math.max(new Date(session.checked_in_at).getTime(), startOfMonth.getTime());
    const checkedOut = Math.min(
      session.checked_out_at ? new Date(session.checked_out_at).getTime() : now.getTime(),
      now.getTime(),
    );
    return total + Math.max(0, checkedOut - checkedIn);
  }, 0);

  return {
    checkIns: monthSessions.length,
    daysPresent: days.size,
    hoursRecorded: Math.round((elapsedMilliseconds / 3_600_000) * 10) / 10,
  };
}

export async function recordAttendanceCheckIn(userId: string): Promise<AttendanceSession> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const rpc = supabase.rpc.bind(supabase) as unknown as AttendanceRpc;
  const { data, error } = await rpc("record_cms_attendance_check_in", {
    target_user_id: userId,
  });
  if (error) throw new Error(error.message);
  return parseAttendanceSession(data);
}

export async function recordAttendanceCheckOut(sessionId: string): Promise<AttendanceSession> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const rpc = supabase.rpc.bind(supabase) as unknown as AttendanceRpc;
  const { data, error } = await rpc("record_cms_attendance_check_out", {
    target_session_id: sessionId,
  });
  if (error) throw new Error(error.message);
  return parseAttendanceSession(data);
}
