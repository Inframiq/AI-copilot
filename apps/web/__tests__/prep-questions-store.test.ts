// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createElement } from "react";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/api-client", () => ({
  apiClient: { generateJdPrepQuestions: vi.fn(), getJdDetails: vi.fn(), getMyQuestions: vi.fn() },
}));

import { usePrepQuestionsStore, startPrepQuestions, useWatchPrepQuestions } from "../stores/prep-questions-store";
import { apiClient } from "../lib/api-client";

describe("startPrepQuestions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    usePrepQuestionsStore.setState({ pending: {}, errors: {} });
  });

  it("shows the JD as preparing until the questions exist, then refreshes every view of them", async () => {
    let finish!: (v: unknown) => void;
    vi.mocked(apiClient.generateJdPrepQuestions).mockReturnValue(new Promise((r) => (finish = r)) as never);
    const qc = new QueryClient();
    const invalidate = vi.spyOn(qc, "invalidateQueries");

    const run = startPrepQuestions(qc, "jd-1", { sessionId: "run-7", title: "Backend Engineer" });
    expect(usePrepQuestionsStore.getState().pending).toEqual({ "jd-1": "Backend Engineer" });
    expect(apiClient.generateJdPrepQuestions).toHaveBeenCalledWith("jd-1", "run-7");
    // Lists are refreshed when the questions exist — not before, which is
    // what left them empty and cached.
    expect(invalidate).not.toHaveBeenCalled();

    finish({ session_id: "run-7", questions_total: 10 });
    await run;

    expect(usePrepQuestionsStore.getState().pending).toEqual({});
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["jdDetails", "jd-1"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["myQuestions"] });
  });

  it("starts nothing new while the same JD is already preparing", async () => {
    vi.mocked(apiClient.generateJdPrepQuestions).mockReturnValue(new Promise(() => {}) as never);
    const qc = new QueryClient();
    void startPrepQuestions(qc, "jd-1");
    await startPrepQuestions(qc, "jd-1");
    expect(apiClient.generateJdPrepQuestions).toHaveBeenCalledTimes(1);
  });

  it("keeps the reason when it fails, and never throws", async () => {
    vi.mocked(apiClient.generateJdPrepQuestions).mockRejectedValue(new Error("Model timed out"));
    await expect(startPrepQuestions(new QueryClient(), "jd-1")).resolves.toBeUndefined();
    expect(usePrepQuestionsStore.getState().errors).toEqual({ "jd-1": "Model timed out" });
    expect(usePrepQuestionsStore.getState().pending).toEqual({});
  });
});

const lost = () => Object.assign(new Error("Couldn't reach the server."), { status: 0 });
const details = (d: Record<string, unknown> = {}) => ({ questions_pending: false, questions_total: 10, ...d }) as never;
const mine = (...ids: string[]) => ids.map((id) => ({ id, jd_id: "jd-1" })) as never;

describe("a set whose reply doesn't come", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    usePrepQuestionsStore.setState({ pending: {}, errors: {} });
  });
  afterEach(() => vi.useRealTimers());

  function client(...ids: string[]) {
    const qc = new QueryClient();
    qc.setQueryData(["myQuestions"], mine(...ids));
    return qc;
  }

  it("is waited for, and isn't a failure when it was made", async () => {
    vi.mocked(apiClient.generateJdPrepQuestions).mockRejectedValue(lost());
    vi.mocked(apiClient.getJdDetails)
      .mockRejectedValueOnce(lost())
      .mockResolvedValueOnce(details({ questions_pending: true }))
      .mockResolvedValue(details());
    vi.mocked(apiClient.getMyQuestions).mockResolvedValue(mine("new"));
    const run = startPrepQuestions(client("old"), "jd-1", { regenerate: true, title: "Analyst" });
    await vi.advanceTimersByTimeAsync(4000);
    expect(usePrepQuestionsStore.getState().pending).toEqual({ "jd-1": "Analyst" });
    await vi.advanceTimersByTimeAsync(10_000);
    await run;
    expect(usePrepQuestionsStore.getState()).toMatchObject({ pending: {}, errors: {} });
    expect(apiClient.generateJdPrepQuestions).toHaveBeenCalledTimes(1);
  });

  it("is a failure when the old set is still there", async () => {
    vi.mocked(apiClient.generateJdPrepQuestions).mockRejectedValue(lost());
    vi.mocked(apiClient.getJdDetails).mockResolvedValue(details());
    vi.mocked(apiClient.getMyQuestions).mockResolvedValue(mine("old"));
    const run = startPrepQuestions(client("old"), "jd-1", { regenerate: true });
    await vi.runAllTimersAsync();
    await run;
    expect(usePrepQuestionsStore.getState().errors).toEqual({ "jd-1": "Couldn't reach the server." });
  });

  it("stops waiting when the server stays out of reach", async () => {
    vi.mocked(apiClient.generateJdPrepQuestions).mockRejectedValue(lost());
    vi.mocked(apiClient.getJdDetails).mockRejectedValue(lost());
    const run = startPrepQuestions(client(), "jd-1");
    await vi.advanceTimersByTimeAsync(30_000);
    await run;
    expect(usePrepQuestionsStore.getState()).toMatchObject({
      pending: {}, errors: { "jd-1": "Couldn't reach the server." },
    });
  });

  it("already being made elsewhere, it is waited for instead of paid for again", async () => {
    vi.mocked(apiClient.generateJdPrepQuestions).mockResolvedValue({ session_id: "s", questions_total: 0, pending: true });
    vi.mocked(apiClient.getJdDetails).mockResolvedValueOnce(details({ questions_pending: true })).mockResolvedValue(details());
    vi.mocked(apiClient.getMyQuestions).mockResolvedValue(mine("new"));
    const run = startPrepQuestions(client(), "jd-1");
    await vi.advanceTimersByTimeAsync(4000);
    await run;
    expect(usePrepQuestionsStore.getState()).toMatchObject({ pending: {}, errors: {} });
  });

  it("out of credits leaves no message behind the dialog that says it", async () => {
    vi.mocked(apiClient.generateJdPrepQuestions).mockRejectedValue(Object.assign(new Error("Out of credits"), { status: 402 }));
    await startPrepQuestions(client(), "jd-1");
    expect(usePrepQuestionsStore.getState().errors).toEqual({});
  });

  it("begun before a refresh, it shows as being made once and stops when done", async () => {
    vi.mocked(apiClient.getJdDetails).mockResolvedValueOnce(details({ questions_pending: true })).mockResolvedValue(details());
    vi.mocked(apiClient.getMyQuestions).mockResolvedValue(mine("new"));
    const qc = client();
    const job = { id: "jd-1", title: "Analyst", questions_pending: true };
    qc.setQueryData(["jds"], [job]);
    const wrapper = ({ children }: { children: React.ReactNode }) => createElement(QueryClientProvider, { client: qc }, children);
    const { rerender } = renderHook(({ jobs }) => useWatchPrepQuestions(jobs), { wrapper, initialProps: { jobs: [job] } });
    expect(usePrepQuestionsStore.getState().pending).toEqual({ "jd-1": "Analyst" });
    await act(() => vi.advanceTimersByTimeAsync(4000));
    expect(usePrepQuestionsStore.getState()).toMatchObject({ pending: {}, errors: {} });
    // The list on screen no longer says so, or it would be watched again.
    expect(qc.getQueryData<{ questions_pending: boolean }[]>(["jds"])![0].questions_pending).toBe(false);
    rerender({ jobs: qc.getQueryData(["jds"])! });
    expect(apiClient.getJdDetails).toHaveBeenCalledTimes(2);
  });
});
