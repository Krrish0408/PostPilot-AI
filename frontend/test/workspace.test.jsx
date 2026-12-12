// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  render,
  screen,
  within,
  cleanup,
  fireEvent,
  waitFor,
  act,
} from "@testing-library/react";
import * as matchers from "@testing-library/jest-dom/matchers";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Dashboard from "../src/pages/Dashboard.jsx";
import CreatePost from "../src/pages/CreatePost.jsx";
import PostDetail from "../src/pages/PostDetail.jsx";
import { BusinessForm } from "../src/pages/Businesses.jsx";
import { AttemptTimeline } from "../src/pages/Jobs.jsx";
import { useResource } from "../src/hooks/useResource.js";

expect.extend(matchers);

const row = {
  id: "p",
  businessId: "b",
  revision: 7,
  topic: "Kite studio",
  caption: "A paper kite",
  hashtags: ["#Kite"],
  cta: "Explore",
  approvalStatus: "DRAFT",
  validationStatus: "PASSED",
  validationFindings: [],
};
let data, respond;
const wrap = (element) => render(<MemoryRouter>{element}</MemoryRouter>);
async function detail(changes = {}) {
  Object.assign(data["/posts/p"], changes);
  render(
    <MemoryRouter initialEntries={["/posts/p"]}>
      <Routes>
        <Route path="/posts/:id" element={<PostDetail />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByText("Kite studio");
}
function approved() {
  data["/posts/p/history"] = [
    {
      id: "h",
      action: "APPROVED",
      revision: 7,
      snapshot: { caption: row.caption, hashtags: row.hashtags, cta: row.cta },
    },
  ];
  return detail({ approvalStatus: "APPROVED" });
}
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  data = {
    "/posts/p": { ...row },
    "/posts/p/history": [],
    "/businesses": [{ id: "b", name: "Studio" }],
  };
  respond = (path) => Response.json(data[path] ?? []);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url, options) =>
      respond(new URL(url).pathname.replace("/api", ""), options),
    ),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("renders distinct post totals separately from delivery counts", async () => {
  data["/dashboard/stats"] = {
    totalPosts: 19,
    distinctPublishedPosts: 4,
    distinctScheduledPosts: 2,
    failedJobs: 1,
    draftPosts: 12,
    approvedPosts: 5,
    rejectedPosts: 2,
    scheduledJobs: 3,
    queuedJobs: 1,
    processingJobs: 0,
    publishedJobs: 8,
  };
  wrap(<Dashboard />);
  expect(
    (await screen.findByText("Published posts")).closest("article"),
  ).toHaveTextContent("4");
  expect(
    screen.getByText("Scheduled posts").closest("article"),
  ).toHaveTextContent("2");
  expect(screen.getByText("Total jobs").parentElement).toHaveTextContent("13");
});
it("rejects blank profile fields and overlong verified facts without sending", async () => {
  wrap(<BusinessForm />);
  expect(screen.getByLabelText("Business name")).toBeInvalid();
  for (const label of [
    "Business name",
    "Description",
    "Industry",
    "Target audience",
    "Preferred tone",
  ])
    fireEvent.change(screen.getByLabelText(label), {
      target: { value: "Studio" },
    });
  fireEvent.change(screen.getByLabelText("Verified business facts"), {
    target: { value: "x".repeat(501) },
  });
  fireEvent.click(screen.getByText("Save business"));
  expect(await screen.findByRole("alert")).toHaveTextContent("500 characters");
  expect(fetch).not.toHaveBeenCalled();
});
it("shows generation in flight then the real provider error", async () => {
  let finish;
  respond = (path) =>
    path === "/posts/generate"
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : Response.json(data[path]);
  wrap(<CreatePost />);
  fireEvent.change(await screen.findByLabelText("Content topic"), {
    target: { value: "Summer" },
  });
  fireEvent.click(screen.getByText("Generate draft"));
  expect(screen.getByText("Generating and validating…")).toBeDisabled();
  await act(async () =>
    finish(Response.json({ error: "Model not configured" }, { status: 503 })),
  );
  expect(screen.getByRole("alert")).toHaveTextContent("Model not configured");
});
it("shows real findings and blocks approval/publishing for failed content", async () => {
  await detail({
    validationStatus: "FAILED",
    validationFindings: [
      {
        claim: "Half price",
        severity: "HIGH",
        reason: "No price evidence",
        suggestedCorrection: "Remove discount",
      },
    ],
  });
  expect(screen.getByText("No price evidence")).toBeVisible();
  expect(screen.getByText("Approve revision")).toBeDisabled();
  expect(screen.getByText("Publish now")).toBeDisabled();
});
it("requires a rejection reason and sends the saved revision", async () => {
  await detail();
  expect(screen.getByText("Approve revision")).toBeEnabled();
  expect(screen.getByText("Reject revision")).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/Review comments/), {
    target: { value: "Clarify offer" },
  });
  fireEvent.click(screen.getByText("Reject revision"));
  fireEvent.click(screen.getByText("Confirm"));
  await waitFor(() =>
    expect(
      fetch.mock.calls.some(
        ([url, o]) =>
          url.endsWith("/reject") &&
          JSON.parse(o.body).revision === 7 &&
          JSON.parse(o.body).comments === "Clarify offer",
      ),
    ).toBe(true),
  );
});
it("preserves unsaved content on a stale revision and disables submission until refreshed", async () => {
  await detail();
  fireEvent.change(screen.getByLabelText("Caption"), {
    target: { value: "Keep my edit" },
  });
  expect(screen.getByText("Unsaved changes")).toBeVisible();
  expect(screen.getByText("Approve revision")).toBeDisabled();
  respond = (path, o) =>
    o.method === "PATCH"
      ? Response.json({ error: "Stale revision" }, { status: 409 })
      : Response.json(data[path]);
  fireEvent.click(screen.getByText("Save changes"));
  await screen.findByText("Refresh revision");
  expect(screen.getByLabelText("Caption")).toHaveValue("Keep my edit");
  expect(screen.getByText("Save changes")).toBeDisabled();
});
it("requires a matching explicit approval snapshot even if status is APPROVED", async () => {
  await detail({ approvalStatus: "APPROVED" });
  expect(screen.getByLabelText("FACEBOOK")).toBeDisabled();
});
it("converts a local schedule to UTC and distinguishes acceptance from delivery", async () => {
  await approved();
  const when = "2038-06-04T14:10";
  fireEvent.click(screen.getByLabelText("FACEBOOK"));
  fireEvent.change(screen.getByLabelText(/Schedule in/), {
    target: { value: when },
  });
  fireEvent.click(screen.getByText("Schedule post"));
  expect(screen.getByRole("dialog")).toHaveTextContent(
    "revision 7 to FACEBOOK",
  );
  respond = () =>
    Response.json(
      { dispatchPending: true, jobs: [{ id: "job", platform: "FACEBOOK" }] },
      { status: 202 },
    );
  fireEvent.click(screen.getByText("Confirm"));
  await screen.findByText(/Accepted, not necessarily published/);
  const [, opts] = fetch.mock.calls.find(([url]) => url.endsWith("/schedule"));
  expect(JSON.parse(opts.body)).toEqual({
    revision: 7,
    platforms: ["FACEBOOK"],
    scheduledAt: new Date(when).toISOString(),
  });
  expect(screen.getByText(/worker will reconcile/)).toBeVisible();
});
it("displays actual attempt statuses and sanitized job errors", () => {
  wrap(
    <AttemptTimeline
      attempts={[
        {
          id: "a",
          attemptNumber: 1,
          status: "FAILED",
          errorMessage: "Temporary failure",
        },
        { id: "b", attemptNumber: 2, status: "SUCCEEDED" },
      ]}
    />,
  );
  expect(screen.getByText("Temporary failure")).toBeVisible();
  expect(
    within(screen.getByText("Attempt 2").parentElement).getByText("Succeeded"),
  ).toBeVisible();
});
it("waits for a poll to settle, shows network failure and stops on unmount", async () => {
  vi.useFakeTimers();
  let reject;
  respond = () =>
    new Promise((_, r) => {
      reject = r;
    });
  function Probe() {
    const r = useResource("/probe", 1000);
    return <p>{r.error}</p>;
  }
  const view = render(<Probe />);
  await act(() => vi.advanceTimersByTimeAsync(5000));
  expect(fetch).toHaveBeenCalledTimes(1);
  await act(async () => reject(new Error("offline")));
  expect(screen.getByText(/Cannot reach the backend/)).toBeVisible();
  await act(() => vi.advanceTimersByTimeAsync(1000));
  expect(fetch).toHaveBeenCalledTimes(2);
  view.unmount();
  expect(fetch.mock.calls[1][1].signal.aborted).toBe(true);
  await act(() => vi.advanceTimersByTimeAsync(5000));
  expect(fetch).toHaveBeenCalledTimes(2);
});
