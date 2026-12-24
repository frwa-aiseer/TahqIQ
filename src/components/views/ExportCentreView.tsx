import React, { useState, useEffect } from "react";
import { ProjectState, CSLStyleOption, TargetOutlet } from "../../types";
import { calculateComplianceRules, evaluateExportGateChecks } from "../../lib/complianceEngine";
import { CSL_STYLES } from "../../lib/cslStyles";
import { JournalSelectorDropdown } from "../JournalSelectorDropdown";
import { ManuscriptPreviewPane } from "../ManuscriptPreviewPane";
import { getOutletMetricRecords, getVerifiedOutletMetrics } from "../../lib/outletMetrics";
import {
  OUTLET_REQUIREMENT_FIELDS,
  OUTLET_REQUIREMENT_LABELS,
  getLatestRequirement,
  getRequirementDisplayState,
} from "../../lib/outletRequirements";
import {
  ShieldCheck,
  Download,
  CheckCircle2,
  FileText,
  Code,
  AlertTriangle,
  Sliders,
  BookOpen,
  ExternalLink,
  Lock,
  History,
  Calendar,
  AlertOctagon,
  FileJson,
  Database,
  Check,
  X,
  RefreshCw,
} from "lucide-react";

interface ExportCentreViewProps {
  project: ProjectState;
  activeCslStyle: CSLStyleOption["id"];
  onSelectOutlet?: (outlet: TargetOutlet) => void;
  onUpdateProject?: (updated: Partial<ProjectState>) => void;
}

export const ExportCentreView: React.FC<ExportCentreViewProps> = ({
  project,
  activeCslStyle,
  onSelectOutlet,
  onUpdateProject,
}) => {
  const exportMode = "Draft Review" as const;

  const outlet = project.selectedTargetOutlet;

  // Formatting Export Configurations - automatically pre-populated from outlet guidelines
  const [lineSpacing, setLineSpacing] = useState<1.0 | 1.15 | 1.5 | 2.0>(outlet?.lineSpacing || 1.5);
  const [fontFamily, setFontFamily] = useState<"Times New Roman" | "Arial" | "Calibri" | "Georgia">(outlet?.fontFamily || "Times New Roman");
  const [fontSizePt, setFontSizePt] = useState<number>(outlet?.fontSizePt || 12);
  const [includeTitlePage, setIncludeTitlePage] = useState<boolean>(true);
  const [includeTablesAndFigures, setIncludeTablesAndFigures] = useState<boolean>(true);
  const [includeReferences, setIncludeReferences] = useState<boolean>(true);
  const [includeEthicsAndAi, setIncludeEthicsAndAi] = useState<boolean>(true);
  const [selectedStyle, setSelectedStyle] = useState<string>(activeCslStyle || "apa");

  const verifiedReferenceStyle = outlet ? getLatestRequirement(outlet, "referenceStyle") : undefined;
  const verifiedStyleValue = verifiedReferenceStyle?.state === "Verified" && verifiedReferenceStyle.humanConfirmed && typeof verifiedReferenceStyle.value === "string" ? verifiedReferenceStyle.value : undefined;

  // Sync state when project selectedTargetOutlet changes
  useEffect(() => {
    if (outlet) {
      if (outlet.lineSpacing) setLineSpacing(outlet.lineSpacing);
      if (outlet.fontFamily) setFontFamily(outlet.fontFamily);
      if (outlet.fontSizePt) setFontSizePt(outlet.fontSizePt);
      if (verifiedStyleValue) setSelectedStyle(verifiedStyleValue.toLowerCase().includes("vancouver") ? "vancouver" : verifiedStyleValue.toLowerCase().includes("ieee") ? "ieee" : verifiedStyleValue.toLowerCase().includes("nature") ? "nature" : activeCslStyle || "apa");
    }
  }, [outlet, verifiedStyleValue, activeCslStyle]);

  // Calculated Compliance Rules & Gate Checks
  const calculatedRules = calculateComplianceRules(project, outlet);
  const gateChecks = evaluateExportGateChecks(project, "Submission-Ready");
  const hasBlockers = gateChecks.some((g) => g.status === "Blocker");
  const blockerCount = gateChecks.filter((g) => g.status === "Blocker").length;

  return (
    <div className="space-y-6">
      {/* Header & Export Mode Switcher */}
      <div className="bg-stone-50/80 p-4 rounded-xl border border-stone-200/80 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center space-x-3">
          <div className="w-9 h-9 rounded-lg bg-[#053B2E]/10 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-[#053B2E]" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-stone-900">Preview & Manuscript Review</h2>
            <p className="text-xs text-stone-500">
              Illustrative quality gates and manuscript formatting preview for {outlet?.title || "Target Journal"}.
            </p>
          </div>
        </div>

        <span className="rounded-lg bg-amber-100 text-amber-900 px-3 py-2 text-xs font-bold">DEMO PREVIEW ONLY</span>
      </div>
      <div role="note" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        Legacy demo downloads are unavailable: this preview is not backed by current authenticated reviewed evidence. All supported DOCX, PDF, BibTeX, RIS, CSL JSON, JATS, LaTeX and ZIP downloads are available in a saved research project's reviewed package; final submission is not authorized.
      </div>

      {/* Critical Export Blockers Banner */}
      {hasBlockers && (
        <div className="bg-rose-50 border-2 border-rose-300 p-5 rounded-xl space-y-3 shadow-sm">
          <div className="flex items-center space-x-2 text-rose-900 font-bold font-serif text-lg">
            <AlertOctagon className="w-6 h-6 text-rose-600 shrink-0" />
            <h3>Export Gate Blocked: {blockerCount} Unresolved Quality & Integrity Violation(s)</h3>
          </div>
          <p className="text-xs text-rose-800">
            Illustrative checks only. No submission-ready file is provided by this unverified demo.
          </p>

          <div className="space-y-2 pt-1">
            {gateChecks
              .filter((g) => g.status === "Blocker")
              .map((b) => (
                <div key={b.checkId} className="bg-white p-3 rounded-lg border border-rose-200 text-xs text-slate-800 space-y-1">
                  <div className="flex items-center justify-between font-bold text-rose-900">
                    <span className="flex items-center space-x-1.5">
                      <X className="w-4 h-4 text-rose-600" />
                      <span>{b.name}</span>
                    </span>
                    <span className="bg-rose-100 text-rose-800 px-2 py-0.5 rounded text-[10px] uppercase font-mono">
                      {b.category}
                    </span>
                  </div>
                  <p className="text-slate-700">{b.message}</p>
                  <p className="text-indigo-800 font-semibold bg-indigo-50 p-1.5 rounded text-[11px]">
                    <strong>Fix Action:</strong> {b.resolutionPath}
                  </p>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Section 1: Versioned Outlet Requirement Records & Dated Claims */}
      {outlet && (
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b pb-4 gap-3">
            <div className="flex items-center space-x-2">
              <BookOpen className="w-5 h-5 text-[#0B5D4B]" />
              <div>
                <h3 className="font-serif font-bold text-lg text-[#102A43]">
                  Versioned Outlet Requirements & Dated Claims
                </h3>
                <p className="text-xs text-slate-500">
                  Every factual requirement shows its review state and field-level provenance; missing sources remain explicit.
                </p>
              </div>
            </div>

            {onSelectOutlet && (
              <JournalSelectorDropdown selectedOutlet={project.selectedTargetOutlet} onSelectOutlet={onSelectOutlet} variant="toolbar" />
            )}
          </div>

          <div className="space-y-3">
            <h4 className="font-bold text-[#102A43] uppercase tracking-wider text-[11px]">Outlet requirement register</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {OUTLET_REQUIREMENT_FIELDS.map((field) => {
                const requirement = getLatestRequirement(outlet, field);
                const state = getRequirementDisplayState(outlet, field);
                const stateClass = state === "Verified"
                  ? "bg-emerald-100 text-emerald-800"
                  : state === "AI Extracted—Needs Review"
                  ? "bg-indigo-100 text-indigo-800"
                  : state === "Unverified"
                  ? "bg-amber-100 text-amber-900"
                  : "bg-slate-200 text-slate-700";
                const value = requirement?.value;
                const displayValue = Array.isArray(value) ? value.join(", ") : value === null || value === undefined || value === "" ? "Not available" : String(value);
                return (
                  <div key={field} className="bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-bold text-slate-900">{OUTLET_REQUIREMENT_LABELS[field]}</span>
                      <span className={`${stateClass} px-2 py-0.5 rounded text-[10px] font-bold whitespace-nowrap`}>{state}</span>
                    </div>
                    <p className="font-mono text-[11px] text-slate-800">{displayValue}</p>
                    <p className="text-[10px] text-slate-500">
                      {requirement ? `v${requirement.version} • ${requirement.confidence} confidence • ${requirement.history.length} prior version(s)` : "No requirement record"}
                    </p>
                    {requirement?.sourceProvider && <p className="text-[10px] text-slate-600">Provider: {requirement.sourceProvider}</p>}
                    {requirement?.retrievedAt && <p className="text-[10px] text-slate-600">Retrieved: {requirement.retrievedAt}</p>}
                    {requirement?.sourceUrl?.startsWith("https://") && (
                      <a href={requirement.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center space-x-1 text-indigo-700 hover:underline text-[10px] font-semibold">
                        <span>Requirement source</span><ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            {getOutletMetricRecords(outlet).length === 0 ? (
              <div className="md:col-span-3 bg-slate-50 p-4 rounded-lg border border-slate-200 text-slate-700">
                <strong>Metrics: Not Verified</strong>
                <p className="text-[11px] mt-1">No provider-, year-, and category-specific metric record is linked.</p>
              </div>
            ) : getOutletMetricRecords(outlet).map((metric) => {
              const verified = getVerifiedOutletMetrics(outlet).some((item) => item.id === metric.id);
              return (
                <div key={metric.id} className={`${verified ? "bg-slate-50 border-slate-200" : "bg-amber-50 border-amber-200"} p-3.5 rounded-lg border space-y-2`}>
                  <div className="flex items-center justify-between font-bold text-[#102A43]">
                    <span>{metric.provider}: {metric.metricName}</span>
                    <span className={`${verified ? "bg-emerald-100 text-emerald-800" : "bg-amber-200 text-amber-900"} px-2 py-0.5 rounded text-[10px] uppercase`}>
                      {verified ? "Verified" : "Not Verified"}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-700">Year: {metric.year || "Not available"} | Category: {metric.subjectCategory || "Not available"}</p>
                  <p className="font-mono text-[11px]">{metric.quartile ? `Quartile: ${metric.quartile}` : metric.percentile !== undefined ? `Percentile: ${metric.percentile}` : `Value: ${metric.value ?? "Not available"}`}</p>
                  {metric.sourceUrl?.startsWith("https://") && <a href={metric.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center space-x-1 text-indigo-700 hover:underline text-[11px] font-semibold"><span>Provider source</span><ExternalLink className="w-3 h-3" /></a>}
                </div>
              );
            })}
          </div>

          {/* Dated Claims Grid */}
          <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 space-y-3 text-xs">
            <h4 className="font-bold text-[#102A43] uppercase tracking-wider text-[11px] flex items-center space-x-1.5">
              <Calendar className="w-4 h-4 text-[#0B5D4B]" />
              <span>Publisher Dated Claims & Primary Sources</span>
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {(outlet.datedClaims || []).map((claim, idx) => (
                <div key={idx} className="bg-white p-3 rounded border border-slate-200 space-y-1">
                  <div className="flex items-center justify-between font-bold text-slate-800 capitalize">
                    <span>{claim.claimName.replace("_", " ")}</span>
                    <span className="text-[10px] font-mono text-slate-500">{claim.retrievalDate}</span>
                  </div>
                  <p className="font-semibold text-slate-900">{claim.value}</p>
                  {claim.officialSourceUrl?.startsWith("https://") ? (
                    <a href={claim.officialSourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center space-x-1 text-indigo-600 hover:underline text-[10px] font-mono truncate max-w-full">
                      <span className="truncate">{claim.officialSourceUrl}</span><ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  ) : <span className="text-[10px] text-amber-700">Official source URL: Unavailable</span>}
                  <span className="text-[10px] text-slate-500 block">{claim.humanConfirmed ? "Human confirmed" : "Unverified"}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Section 2: Dynamically Calculated Compliance Rules Table */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center space-x-2 border-b pb-3">
          <Sliders className="w-5 h-5 text-[#0B5D4B]" />
          <div>
            <h3 className="font-serif font-bold text-lg text-[#102A43]">
              Calculated Manuscript Compliance Rules
            </h3>
            <p className="text-xs text-slate-500">
              Evaluated in real-time from active manuscript draft and project state against {outlet?.title || "Target Guidelines"}.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-700 font-bold border-b">
                <th className="p-3">Category</th>
                <th className="p-3">Requirement</th>
                <th className="p-3">Target Standard</th>
                <th className="p-3">Actual Value</th>
                <th className="p-3">Status</th>
                <th className="p-3">Official Primary Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {calculatedRules.map((rule) => (
                <tr key={rule.id} className="hover:bg-slate-50">
                  <td className="p-3 font-semibold text-slate-600">{rule.category}</td>
                  <td className="p-3 font-bold text-slate-900">{rule.requirementName}</td>
                  <td className="p-3 font-mono text-slate-700">{rule.requiredValue}</td>
                  <td className="p-3 font-mono font-bold text-slate-800">{rule.actualValue}</td>
                  <td className="p-3">
                    <span
                      className={`inline-flex items-center space-x-1 px-2.5 py-0.5 rounded font-bold text-[11px] ${
                        rule.status === "Pass"
                          ? "bg-emerald-100 text-emerald-800"
                          : rule.status === "Warning"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-rose-100 text-rose-800"
                      }`}
                    >
                      {rule.status === "Pass" ? (
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      )}
                      <span>{rule.status}</span>
                    </span>
                    {rule.actionRequired && (
                      <p className="text-[10px] text-rose-700 font-semibold mt-1 max-w-xs">{rule.actionRequired}</p>
                    )}
                  </td>
                  <td className="p-3 font-mono text-[11px]">
                    {rule.officialSourceUrl?.startsWith("https://") ? (
                      <a href={rule.officialSourceUrl} target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline flex items-center space-x-1">
                        <span className="truncate max-w-[140px]">{rule.officialSourceUrl}</span><ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    ) : <span className="text-slate-500">Not applicable / Unverified</span>}
                    {rule.retrievalDate && <span className="text-[10px] text-slate-400 block">Retrieved: {rule.retrievalDate}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Section 3: Formatting & Export Configuration Controls */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
        <h3 className="font-serif font-bold text-lg text-[#102A43] border-b pb-3">
          Illustrative Preview Formatting Controls
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          {/* Line Spacing */}
          <div>
            <label className="block font-bold text-[#102A43] mb-1">Line Spacing:</label>
            <select
              value={lineSpacing}
              onChange={(e) => setLineSpacing(parseFloat(e.target.value) as 1.0 | 1.5 | 2.0)}
              className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-semibold text-[#102A43] focus:outline-none focus:border-[#0B5D4B]"
            >
                    <option value={2.0}>2.0 (Double Spaced - Journal preset)</option>
              <option value={1.5}>1.5 Line Spacing</option>
              <option value={1.0}>1.0 Single Spacing</option>
            </select>
          </div>

          {/* Typography Font */}
          <div>
            <label className="block font-bold text-[#102A43] mb-1">Font Family:</label>
            <select
              value={fontFamily}
              onChange={(e) => setFontFamily(e.target.value as any)}
              className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-semibold text-[#102A43] focus:outline-none focus:border-[#0B5D4B]"
            >
              <option value="Times New Roman">Times New Roman (Standard)</option>
              <option value="Arial">Arial (Sans-serif)</option>
              <option value="Calibri">Calibri</option>
              <option value="Georgia">Georgia</option>
            </select>
          </div>

          {/* Citation Style Selector */}
          <div>
            <label className="block font-bold text-[#102A43] mb-1">Bibliography Style:</label>
            <select
              value={selectedStyle}
              onChange={(e) => {
                const newStyle = e.target.value;
                setSelectedStyle(newStyle);
                if (onUpdateProject) {
                  onUpdateProject({ activeCslStyle: newStyle });
                }
              }}
              className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-semibold text-[#102A43] focus:outline-none focus:border-[#0B5D4B]"
            >
              {CSL_STYLES.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name} ({st.citationFormat})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Component Toggles */}
        <div className="flex flex-wrap items-center gap-6 pt-2 text-xs">
          <label className="flex items-center space-x-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeTitlePage}
              onChange={(e) => setIncludeTitlePage(e.target.checked)}
              className="rounded text-[#0B5D4B]"
            />
            <span className="font-semibold text-slate-700">Include Title Page & Author Metadata</span>
          </label>

          <label className="flex items-center space-x-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeTablesAndFigures}
              onChange={(e) => setIncludeTablesAndFigures(e.target.checked)}
              className="rounded text-[#0B5D4B]"
            />
            <span className="font-semibold text-slate-700">Include Tables & Figure Captions</span>
          </label>

          <label className="flex items-center space-x-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeReferences}
              onChange={(e) => setIncludeReferences(e.target.checked)}
              className="rounded text-[#0B5D4B]"
            />
            <span className="font-semibold text-slate-700">Include Formatted Bibliography</span>
          </label>

          <label className="flex items-center space-x-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeEthicsAndAi}
              onChange={(e) => setIncludeEthicsAndAi(e.target.checked)}
              className="rounded text-[#0B5D4B]"
            />
            <span className="font-semibold text-slate-700">Include Ethics & AI Disclosure Declarations</span>
          </label>
        </div>
      </div>

      {/* Interactive Read-Only Manuscript Proof Preview Pane */}
      <ManuscriptPreviewPane
        project={project}
        selectedStyle={selectedStyle}
        lineSpacing={lineSpacing}
        fontFamily={fontFamily}
        fontSizePt={fontSizePt}
        includeTitlePage={includeTitlePage}
        includeTablesAndFigures={includeTablesAndFigures}
        includeReferences={includeReferences}
        includeEthicsAndAi={includeEthicsAndAi}
        exportMode={exportMode}
      />

      {/* Section 5: Persisted Export Job History Log */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center space-x-2 border-b pb-3">
          <History className="w-5 h-5 text-[#102A43]" />
          <div>
            <h3 className="font-serif font-bold text-lg text-[#102A43]">Historical legacy export records (not verified)</h3>
            <p className="text-xs text-slate-500">
              Historical client records only; these do not establish actual downloads or publication readiness.
            </p>
          </div>
        </div>

        {(!project.exportHistory || project.exportHistory.length === 0) ? (
          <p className="text-xs text-slate-500 italic py-4">No export jobs recorded in project history yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-700 font-bold border-b">
                  <th className="p-3">Job ID</th>
                  <th className="p-3">Timestamp</th>
                  <th className="p-3">User Email</th>
                  <th className="p-3">Export Format</th>
                  <th className="p-3">Mode</th>
                  <th className="p-3">Outlet</th>
                  <th className="p-3">Gate Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 font-mono text-[11px]">
                {project.exportHistory.map((job) => (
                  <tr key={job.id} className="hover:bg-slate-50">
                    <td className="p-3 font-bold text-indigo-900">{job.jobId}</td>
                    <td className="p-3 text-slate-600">{new Date(job.timestamp).toLocaleString()}</td>
                    <td className="p-3 text-slate-700 font-sans">{job.userEmail}</td>
                    <td className="p-3 font-bold text-slate-800">{job.exportFormat}</td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-sans font-bold ${
                          job.exportMode === "Submission-Ready" ? "bg-indigo-100 text-indigo-800" : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {job.exportMode}
                      </span>
                    </td>
                    <td className="p-3 font-sans text-slate-800">{job.selectedOutletTitle || "Standard"}</td>
                    <td className="p-3 font-sans">
                      <span
                        className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                          job.status === "Success" ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        {job.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
