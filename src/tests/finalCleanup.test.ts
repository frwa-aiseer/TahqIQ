import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { applyToneAndComplexity } from "../lib/manuscriptTone";

const repositoryRoot = resolve(process.cwd());

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry.name) ? [path] : [];
  });
}

describe("TQ-VSC-096 final cleanup invariants", () => {
  it("removes the unreachable q1 generator and its one-off patch utilities", () => {
    const obsoletePaths = [
      "src/lib/q1ManuscriptEngine.ts",
      "fix_imports.cjs",
      "fix_lint.cjs",
      "fix_q1_import.cjs",
      "patch_q1ManuscriptEngine.cjs",
      "fix_phase6_test.cjs", "fix_test_numericGrounding.cjs",
      "patch_aiValidationService.cjs", "patch_datalab.cjs", "patch_server.cjs",
      "patch_server2.cjs", "patch_stateMachines.cjs", "patch_statsEngine.cjs",
      "patch_types.cjs", "patch_types.js", "patch_writingStudio.cjs",
      "src/components/AiProposalModal.tsx",
    ];

    expect(obsoletePaths.filter((path) => existsSync(resolve(repositoryRoot, path)))).toEqual([]);
  });

  it("keeps production generation on the standalone deterministic tone formatter", () => {
    const productionFiles = [
      resolve(repositoryRoot, "src/App.tsx"),
      resolve(repositoryRoot, "server.ts"),
      ...sourceFiles(resolve(repositoryRoot, "src/components")),
      ...sourceFiles(resolve(repositoryRoot, "src/lib")),
      ...sourceFiles(resolve(repositoryRoot, "src/server")),
    ];
    const q1References = productionFiles.filter((path) => readFileSync(path, "utf8").includes("q1ManuscriptEngine"));

    expect(q1References).toEqual([]);
    expect(readFileSync(resolve(repositoryRoot, "src/components/views/WritingStudioView.tsx"), "utf8")).toContain(
      'from "../../lib/manuscriptTone"'
    );
    expect(applyToneAndComplexity("Accumulating empirical evidence indicates that results were reviewed.", "Concise Technical")).toContain(
      "Empirical data show"
    );
  });
  it("removes the dead client proposal acceptance and arbitrary HTTP schema-validation shortcut", () => {
    const studio = readFileSync(resolve(repositoryRoot,"src/components/views/WritingStudioView.tsx"),"utf8");
    expect(studio).not.toMatch(/AiProposalModal|handleAcceptProposal|handleEditAndAcceptProposal|logLedgerEvent|aiProposalState/);
    expect(studio).toContain("Demo section AI drafting is unavailable.");
    expect(studio).toContain("Legacy direct insertion disabled.");
    const exports = readFileSync(resolve(repositoryRoot,"src/lib/exportUtils.ts"),"utf8");
    expect(exports).not.toMatch(/validateJatsWithConfiguredService|JATS_VALIDATOR_SERVICE_URL|Schema Validated/);
    const server = readFileSync(resolve(repositoryRoot,"server.ts"),"utf8");
    for (const route of ["/api/gemini/draft-section","/api/gemini/peer-review","/api/analysis/execute"]) {
      const line=server.split("\n").find(line=>line.includes('app.post("'+route+'"'));
      expect(line).toContain("status(409)");
    }
  });

  it("keeps direct model SDK construction and OpenRouter provider endpoint out of browser/source helpers", () => {
    const candidates = [...sourceFiles(resolve(repositoryRoot,"src/components")),...sourceFiles(resolve(repositoryRoot,"src/lib")),...sourceFiles(resolve(repositoryRoot,"src/server"))];
    const material = candidates.filter(p=>/new GoogleGenAI\(|models\.generateContent\(|https:\/\/openrouter\.ai\/api\/v1\/chat\/completions/.test(readFileSync(p,"utf8")));
    expect(material.map(p=>p.slice(repositoryRoot.length+1))).toEqual(["src/server/aiGateway.ts"]);
  });

});
