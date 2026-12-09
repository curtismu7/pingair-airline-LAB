import { vi } from "vitest";

// Legacy lab suites render the existing Details route. The vendored Console suites exercise their own default.
const legacyLabSuite = !/[\\/]src[\\/](agent-run|evidence|top-menu|diagram-kit|error-boundary|story)[\\/]/.test(globalThis.__vitest_worker__?.filepath || "");
vi.stubEnv("VITE_START_VIEW", legacyLabSuite ? "details" : "console");
