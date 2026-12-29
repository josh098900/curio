import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { reportBrowserError } from "../browser-errors";
import { onDemand } from "./on-demand";

vi.mock("../browser-errors", () => ({ reportBrowserError: vi.fn() }));

const Greeting = ({ name }: { name: string }) => <p>Hello, {name}</p>;
const MESSAGES = {
  opening: "Opening the map…",
  failure: "The map couldn't load.",
};

it("WEB-UI-29 shows a component once its code has come, and says it's on its way", async () => {
  const Late = onDemand(async () => ({ default: Greeting }), MESSAGES);
  render(<Late name="Ana" />);
  expect(screen.getByRole("status")).toHaveTextContent(MESSAGES.opening);
  expect(await screen.findByText("Hello, Ana")).toBeInTheDocument();
  expect(screen.queryByRole("status")).toBeNull();
});

it("WEB-UI-29 says so when its code can't load, reports it (UT-ERR-02), and can be tried again", async () => {
  const error = new TypeError("offline");
  const load = vi
    .fn(async () => ({ default: Greeting }))
    .mockRejectedValueOnce(error);
  const Late = onDemand(load, MESSAGES);
  const { container } = render(<Late name="Ana" />);
  expect(await screen.findByRole("alert")).toHaveTextContent(MESSAGES.failure);
  expect(reportBrowserError).toHaveBeenCalledExactlyOnceWith(error);

  await act(async () =>
    fireEvent.click(screen.getByRole("button", { name: "Try again" })),
  );
  expect(screen.getByText("Hello, Ana")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(container.firstElementChild).toHaveFocus();
});
