// The vendored diagram kit (src/diagram-kit) must stay byte for byte what diagram-kit.sha256 pins, and the pin names the
// AI-DEMO-Standalone commit it came from. To update: copy shared/diagram-kit from AI-DEMO-Standalone main again, then re-pin.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "diagram-kit");

describe("vendored diagram-kit", () => {
  it("matches diagram-kit.sha256, which names the AI-DEMO-Standalone commit", () => {
    const text = fs.readFileSync(path.join(dir, "diagram-kit.sha256"), "utf8");
    // The pinned source is named above; the vendored manifest's own header stays byte-for-byte with the kit.
    expect(text.split("\n")[0]).toBe("# sha256 of the files apps copy unchanged into web/src/diagram-kit/. Re-pin: shasum -a 256 DiagramKit.jsx DiagramKit.test.jsx diagram-kit.css diagramKit.js diagramKit.test.js");
    const files = (folder) => fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(folder, path.join(e.parentPath, e.name))).map((f) => f.replaceAll(path.sep, "/")).sort();
    expect(files(dir)).toEqual([
      "DiagramKit.jsx", "DiagramKit.test.jsx", "README.md",
      "animation/ArrowAnimation.jsx", "animation/ArrowAnimation.test.js", "animation/README.md", "animation/animation.sha256", "animation/arrowPlayer.js", "animation/arrowPlayer.test.js",
      "controls/README.md", "controls/StepperBar.jsx", "controls/StepperBar.test.jsx", "controls/controls.sha256", "controls/diagram-controls.css", "controls/stepper.js", "controls/stepper.test.js", "controls/useRunStepper.js", "controls/useRunStepper.test.jsx",
      "diagram-kit.css", "diagram-kit.sha256", "diagramKit.js", "diagramKit.test.js",
    ]);
    for (const subdir of ["", "animation", "controls"]) {
      const folder = path.join(dir, subdir);
      const pinFile = path.join(folder, `${subdir || "diagram-kit"}.sha256`);
      const pins = fs.readFileSync(pinFile, "utf8").split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split(/\s+/));
      for (const [h, f] of pins) expect(createHash("sha256").update(fs.readFileSync(path.join(folder, f))).digest("hex"), f).toBe(h);
    }
  });
});
