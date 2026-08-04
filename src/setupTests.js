// Registers the jest-dom matchers (toBeInTheDocument, toHaveTextContent, ...)
// for every test file. Create React App loads this automatically before the
// test suite runs; it is never part of the production bundle.
import { TextDecoder, TextEncoder } from "util";
import "@testing-library/jest-dom";

// jsdom does not expose the TextEncoder/TextDecoder globals that browsers do.
// jspdf pulls in fast-png, which reads them at import time, so any test that
// touches src/utils/reports.js fails to load without these. Test environment
// only - the browser already provides both.
if (typeof global.TextEncoder === "undefined") {
  global.TextEncoder = TextEncoder;
}
if (typeof global.TextDecoder === "undefined") {
  global.TextDecoder = TextDecoder;
}
