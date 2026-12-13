import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useAuth } from "@/components/auth/auth-context";
import { AuthProvider } from "@/components/auth/auth-provider";

const authMocks = vi.hoisted(() => {
  const callbacks: Array<(event: string, session: { user: { id: string } } | null) => void> = [];
  const maybeSingle = vi.fn();
  const getSession = vi.fn();
  const onAuthStateChange = vi.fn();
  const user = { id: "user-1", email: "ceo@example.com" };
  const supabase = {
    auth: {
      getSession,
      onAuthStateChange,
      signInWithPassword: vi.fn(),
      signOut: vi.fn(),
    },
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({ maybeSingle })),
      })),
    })),
  };
  return { callbacks, getSession, maybeSingle, onAuthStateChange, supabase, user };
});

vi.mock("@/lib/supabase", () => ({
  getSupabaseClient: () => authMocks.supabase,
}));

function AuthStateProbe() {
  const { state } = useAuth();
  return (
    <p>
      {state.status}
      {state.status === "signed-in" ? `:${state.role}` : ""}
    </p>
  );
}

describe("AuthProvider", () => {
  beforeEach(() => {
    authMocks.callbacks.length = 0;
    authMocks.maybeSingle.mockReset().mockResolvedValue({
      data: { role: "CEO" },
      error: null,
    });
    authMocks.getSession.mockReset().mockResolvedValue({
      data: { session: { user: authMocks.user } },
      error: null,
    });
    authMocks.onAuthStateChange.mockReset().mockImplementation((callback) => {
      authMocks.callbacks.push(callback);
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    });
  });

  it("keeps the signed-in state when Supabase refreshes the session token", async () => {
    render(
      <AuthProvider>
        <AuthStateProbe />
      </AuthProvider>,
    );

    expect(await screen.findByText("signed-in:CEO")).toBeInTheDocument();
    expect(authMocks.maybeSingle).toHaveBeenCalledTimes(1);

    await act(async () => {
      authMocks.callbacks[0]?.("TOKEN_REFRESHED", { user: authMocks.user });
    });

    await waitFor(() => expect(screen.getByText("signed-in:CEO")).toBeInTheDocument());
    expect(authMocks.maybeSingle).toHaveBeenCalledTimes(1);
  });

  it("keeps the app mounted while rechecking the role for the current user", async () => {
    render(
      <AuthProvider>
        <AuthStateProbe />
      </AuthProvider>,
    );

    expect(await screen.findByText("signed-in:CEO")).toBeInTheDocument();

    let resolveRole: ((result: { data: { role: string }; error: null }) => void) | undefined;
    authMocks.maybeSingle.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRole = resolve;
        }),
    );

    await act(async () => {
      authMocks.callbacks[0]?.("SIGNED_IN", { user: authMocks.user });
      await Promise.resolve();
    });

    expect(screen.getByText("signed-in:CEO")).toBeInTheDocument();
    expect(authMocks.maybeSingle).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolveRole?.({ data: { role: "CEO" }, error: null });
    });

    expect(screen.getByText("signed-in:CEO")).toBeInTheDocument();
  });
});
