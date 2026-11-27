import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeAll } from "vitest";

// jsdom has no scrollIntoView, which every browser has; a test that cares who was scrolled to puts its own here
beforeAll(() => {
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    value: () => undefined,
    configurable: true,
    writable: true,
  });
});

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
});
