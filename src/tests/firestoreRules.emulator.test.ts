import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from "firebase/firestore";
import * as fs from "node:fs";
import * as path from "node:path";

const emulatorAvailable = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const emulatorDescribe = emulatorAvailable ? describe : describe.skip;

emulatorDescribe("Firestore RBAC rules against the emulator", () => {
  let environment: RulesTestEnvironment;

  const project = (ownerUid: string, members: Record<string, string>) => ({
    ownerUid,
    members,
    memberList: Object.entries(members).map(([uid, role]) => ({ uid, role })),
    organizationId: "test-organization",
    title: "Rules test project",
    isDemoProject: false,
  });

  beforeAll(async () => {
    environment = await initializeTestEnvironment({
      projectId: "demo-tehqiq",
      firestore: { rules: fs.readFileSync(path.resolve(process.cwd(), "firestore.rules"), "utf8") },
    });
  });

  beforeEach(async () => {
    await environment.clearFirestore();
    await environment.withSecurityRulesDisabled(async (context) => {
      const firestore = context.firestore();
      await setDoc(doc(firestore, "users/user-a"), { email: "a@test.invalid", privateNote: "private-a" });
      await setDoc(doc(firestore, "users/user-b"), { email: "b@test.invalid", privateNote: "private-b" });
      await setDoc(doc(firestore, "projects/project-a"), project("owner-a", {
        "owner-a": "Owner", "coauthor-a": "Co-author", "viewer-a": "Viewer",
      }));
      await setDoc(doc(firestore, "projects/project-b"), project("owner-b", { "owner-b": "Owner" }));
      await setDoc(doc(firestore, "projects/project-a/versions/version-1"), {
        createdByUid: "owner-a", version: 1, titleSnapshot: "Immutable snapshot",
      });
    });
  });

  afterAll(async () => {
    await environment.cleanup();
  });

  it("denies all direct legacy bearer records, private receipts and audits; access is server-mediated",async()=>{
    const owner=environment.authenticatedContext("owner-a").firestore();
    const other=environment.authenticatedContext("owner-b").firestore();
    const value={id:"file-a",projectId:"project-a",storagePath:"projects/project-a/files/file-a_fixture.txt",accessMode:"Authenticated SDK",sha256:"a".repeat(64),sizeBytes:3,uploadedByUid:"owner-a",provenance:{origin:"Researcher Upload"}};
    await assertFails(setDoc(doc(owner,"projects/project-a/files/file-a"),value));
    await environment.withSecurityRulesDisabled(async ctx=>{await setDoc(doc(ctx.firestore(),"projects/project-a/files/file-a"),value);await setDoc(doc(ctx.firestore(),"projects/project-a/privateFiles/test"),value);await setDoc(doc(ctx.firestore(),"projects/project-a/privateFileAudits/test"),value);});
    await assertFails(getDoc(doc(owner,"projects/project-a/privateFiles/test")));
    await assertFails(getDoc(doc(owner,"projects/project-a/privateFileAudits/test")));
    await assertFails(setDoc(doc(owner,"projects/project-a/privateFiles/new"),value));
    await assertFails(deleteDoc(doc(owner,"projects/project-a/files/file-a")));
    await assertFails(getDoc(doc(other,"projects/project-a/files/file-a")));
    await assertFails(updateDoc(doc(owner,"projects/project-a/files/file-a"),{downloadUrl:"https://example.invalid/?token=synthetic"}));
    await assertFails(setDoc(doc(owner,"projects/project-a/files/file-b"),{...value,id:"file-b",storagePath:"projects/project-a/files/file-b_fixture.txt",downloadUrl:"https://example.invalid/?token=synthetic"}));
    await environment.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),"projects/project-a/files/legacy"),{downloadUrl:"https://example.invalid/?token=synthetic"}));
    await assertFails(getDoc(doc(owner,"projects/project-a/files/legacy")));
    await assertFails(getDoc(doc(owner,"projects/project-a/files/file-a")));
    await environment.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),"projects/project-a/legacyFileAudits/test"),value));
    await assertFails(getDoc(doc(owner,"projects/project-a/legacyFileAudits/test")));
    await assertFails(getDoc(doc(other,"projects/project-a/files/legacy")));
  });
  it("denies all direct ingestion receipt read, creation, modification and deletion",async()=>{
    const path="projects/project-a/documentIngestionReceipts/fixture";await environment.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),path),{jobId:"fixture",immutable:true,approved:false}));
    for(const uid of ["owner-a","coauthor-a","owner-b"]){const db=environment.authenticatedContext(uid).firestore();await assertFails(getDoc(doc(db,path)));await assertFails(setDoc(doc(db,"projects/project-a/documentIngestionReceipts/forged"),{approved:true}));await assertFails(updateDoc(doc(db,path),{approved:true}));await assertFails(deleteDoc(doc(db,path)));}
  });
  it("rejects all eight direct sealed privileged mutations and client transition records",async()=>{
    await environment.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),"projects/project-sealed"),{...project("owner-a",{"owner-a":"Owner","coauthor-a":"Co-author"}),version:1,trustedTransitionIntegrity:{schemaVersion:2,revision:1,digest:"a".repeat(64),lastTransitionId:"existing",trustedServerCreated:true},sources:[],claims:[],datasets:[],analysisOutputs:[],sections:[],authors:[],ethicsInfo:{approvalState:"Pending"},submissionState:"Draft"}));
    const patches=[{sources:[{verificationState:"Verified"}]},{claims:[{state:"Verified"}]},{datasets:[{state:"Approved for Analysis"}]},{analysisOutputs:[{state:"Approved for Manuscript"}]},{sections:[{state:"Locked"}]},{ethicsInfo:{approvalState:"Approved"}},{authors:[{finalApproval:true}]},{submissionState:"Submission Ready"}];
    for(const uid of ["owner-a","coauthor-a","owner-b"]){const db=environment.authenticatedContext(uid).firestore();for(const patch of patches)await assertFails(updateDoc(doc(db,"projects/project-sealed"),{...patch,version:2}));await assertFails(setDoc(doc(db,"projects/project-sealed/stateTransitions/forged"),{trustedServerCreated:true,immutable:true}));}
    const db=environment.authenticatedContext("owner-a").firestore();expect((await getDoc(doc(db,"projects/project-sealed"))).data()?.version).toBe(1);
  });
  it("rejects unsealed direct official ethics or submission flags, preserves clean draft edits",async()=>{
    const owner=environment.authenticatedContext("owner-a").firestore();
    await assertFails(setDoc(doc(owner,"projects/forged-ethics"),{...project("owner-a",{"owner-a":"Owner"}),ethicsInfo:{approvalState:"Approved"},version:1}));
    await assertFails(setDoc(doc(owner,"projects/forged-submission"),{...project("owner-a",{"owner-a":"Owner"}),submissionState:"Submission Ready",version:1}));
    await assertFails(updateDoc(doc(owner,"projects/project-a"),{ethicsInfo:{approvalState:"Approved"},version:2}));
    await assertFails(updateDoc(doc(owner,"projects/project-a"),{submissionState:"Submission Ready",version:2}));
    await assertSucceeds(updateDoc(doc(owner,"projects/project-a"),{title:"Clean draft",version:2}));
  });
  it("prevents user A from reading user B's private profile", async () => {
    const firestore = environment.authenticatedContext("user-a").firestore();
    await assertSucceeds(getDoc(doc(firestore, "users/user-a")));
    await assertFails(getDoc(doc(firestore, "users/user-b")));
  });

  it("prevents a non-member from reading a project", async () => {
    const firestore = environment.authenticatedContext("outsider").firestore();
    await assertFails(getDoc(doc(firestore, "projects/project-a")));
  });

  it("allows an authorized member to read only their project", async () => {
    const firestore = environment.authenticatedContext("coauthor-a").firestore();
    await assertSucceeds(getDoc(doc(firestore, "projects/project-a")));
    await assertFails(getDoc(doc(firestore, "projects/project-b")));
  });

  it("prevents a Viewer from editing project content", async () => {
    const firestore = environment.authenticatedContext("viewer-a").firestore();
    await assertFails(updateDoc(doc(firestore, "projects/project-a"), { title: "Viewer edit" }));
  });

  it("prevents a Co-author from self-promoting or changing membership", async () => {
    const firestore = environment.authenticatedContext("coauthor-a").firestore();
    await assertFails(updateDoc(doc(firestore, "projects/project-a"), { "members.coauthor-a": "Owner" }));
    await assertFails(updateDoc(doc(firestore, "projects/project-a"), { ownerUid: "coauthor-a" }));
  });

  it("denies even Owner direct member-role changes; trusted server required", async () => {
    const firestore = environment.authenticatedContext("owner-a").firestore();
    await assertFails(updateDoc(doc(firestore, "projects/project-a"), {
      version:2, "members.viewer-a": "Reviewer",
      memberList: [
        { uid: "owner-a", role: "Owner" },
        { uid: "coauthor-a", role: "Co-author" },
        { uid: "viewer-a", role: "Reviewer" },
      ],
    }));
  });

  it("denies owner and outsider forging trusted operation history or initial extra members",async()=>{
    const owner=environment.authenticatedContext("owner-a").firestore();
    const outsider=environment.authenticatedContext("owner-b").firestore();
    const ref=doc(owner,"projects/project-a/trustedOperationAudits/forged");
    await assertFails(setDoc(ref,{actor:{uid:"owner-a"},trustedServerCreated:true,immutable:true,action:"AUTHOR_SIGNED_OFF"}));
    await assertFails(setDoc(doc(outsider,"projects/project-a/trustedOperationAudits/forged"),{trustedServerCreated:true}));
    await assertFails(setDoc(doc(owner,"projects/project-with-forged-member"),{...project("owner-a",{"owner-a":"Owner","owner-b":"Co-author"}),version:1}));
    await environment.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),"projects/project-a/trustedOperationAudits/server-fixture"),{immutable:true,action:"ROLE_CHANGED"}));
    await assertFails(getDoc(doc(owner,"projects/project-a/trustedOperationAudits/server-fixture")));
    await assertFails(updateDoc(doc(owner,"projects/project-a/trustedOperationAudits/server-fixture"),{action:"FORGED"}));
    await assertFails(deleteDoc(doc(owner,"projects/project-a/trustedOperationAudits/server-fixture")));
  });

  it("rejects unversioned, stale and skipped revisions and collaborator privilege changes",async()=>{
    const owner=environment.authenticatedContext("owner-a").firestore(),coauthor=environment.authenticatedContext("coauthor-a").firestore();
    const ref=doc(owner,"projects/project-a"),other=doc(coauthor,"projects/project-a");
    await assertFails(updateDoc(ref,{title:"Unversioned rewrite"}));
    await assertSucceeds(updateDoc(ref,{title:"Owner version 2",version:2}));
    await assertFails(updateDoc(other,{title:"Stale edit",version:2}));
    await assertFails(updateDoc(other,{title:"Skipped revision",version:4}));
    await assertFails(updateDoc(other,{version:3,userRole:"Owner"}));
    await assertSucceeds(updateDoc(other,{title:"Coauthor next",version:3}));
    expect((await getDoc(ref)).data()?.title).toBe("Coauthor next");
  });

  it("rejects demo contamination of persisted project creation and mutation",async()=>{
    const db=environment.authenticatedContext("owner-a").firestore();
    await assertFails(updateDoc(doc(db,"projects/project-a"),{version:2,isDemoProject:true}));
    await assertFails(setDoc(doc(db,"projects/demo-attempt"),{...project("owner-a",{"owner-a":"Owner"}),isDemoProject:true,version:1}));
  });
  it("keeps finalized version snapshots immutable", async () => {
    const firestore = environment.authenticatedContext("owner-a").firestore();
    const snapshot = doc(firestore, "projects/project-a/versions/version-1");
    await assertFails(updateDoc(snapshot, { titleSnapshot: "Rewritten" }));
    await assertFails(deleteDoc(snapshot));
  });

  it("prevents even an Owner client from forging privileged audit history", async () => {
    const firestore = environment.authenticatedContext("owner-a").firestore();
    await assertFails(setDoc(doc(firestore, "projects/project-a/auditEvents/forged-event"), {
      actor: { uid: "owner-a", email: "forged@test.invalid" },
      action: "ANALYSIS_APPROVED",
      entityType: "AnalysisOutput",
      entityId: "analysis-1",
      projectId: "project-a",
      timestamp: new Date().toISOString(),
      before: null,
      after: { state: "Approved for Manuscript" },
      rationale: "Forged directly by an authenticated client.",
      evidenceIds: [],
      trustedServerCreated: true,
    }));
  });

  it("prevents an Owner client from forging trusted integrity or Submission Ready state", async () => {
    const firestore = environment.authenticatedContext("owner-a").firestore();
    const projectRef = doc(firestore, "projects/project-a");
    await assertFails(updateDoc(projectRef, { submissionState: "Submission Ready" }));
    await assertFails(updateDoc(projectRef, { trustedTransitionIntegrity: { revision: 99, digest: "forged", trustedServerCreated: true } }));
    await assertFails(setDoc(doc(firestore,"projects/forged-project"),{...project("owner-a",{"owner-a":"Owner"}),trustedTransitionIntegrity:{revision:1,digest:"forged",trustedServerCreated:true}}));
  });

  it("prevents owners and coauthors from rewriting v2 sealed source/evidence fields while permitting ordinary edits",async()=>{
    await environment.withSecurityRulesDisabled(async context=>{await updateDoc(doc(context.firestore(),"projects/project-a"),{trustedTransitionIntegrity:{schemaVersion:2,revision:1,digest:"synthetic-seal",trustedServerCreated:true},sources:[{id:"s1",verificationState:"Verified"}],evidenceRecords:[{evidenceId:"e1",verification:"Researcher Verified"}]});});
    for(const uid of ["owner-a","coauthor-a"]){const db=environment.authenticatedContext(uid).firestore(),ref=doc(db,"projects/project-a");await assertFails(updateDoc(ref,{sources:[{id:"s1",verificationState:"Verified",title:"forged"}]}));await assertFails(updateDoc(ref,{evidenceRecords:[{evidenceId:"e1",verification:"Researcher Verified",exactPassage:"forged"}]}));await assertFails(updateDoc(ref,{claims:[{id:"forged",verificationStatus:"Verified"}]}));await assertFails(updateDoc(ref,{claimEvidenceLinks:[{id:"forged",approvalState:"Approved"}]}));await assertFails(updateDoc(ref,{manuscriptSentenceClaimLinks:[{sentenceId:"forged"}]}));const saved=(await getDoc(ref)).data()!;await assertSucceeds(updateDoc(ref,{title:"Ordinary edit",version:(saved.version||1)+1}));}
  });
  it("denies all client access to durable orchestration and spend state", async () => {
    const paths = [
      "workflowOrchestrationProjects/project-hash/runs/operation-hash",
      "workflowOrchestrationProjects/project-hash/literatureApprovals/operation-hash",
      "workflowOrchestrationProjects/project-hash/literatureReviews/operation-hash",
      "workflowOrchestrationProjects/project-hash/literatureImports/operation-hash",
      "workflowOrchestrationProjects/project-hash/literatureDocuments/doc-hash",
      "workflowOrchestrationProjects/project-hash/literaturePassageReviews/review-hash",
      "workflowOrchestrationProjects/project-hash/sourceRegistryChecks/check-hash",
      "workflowOrchestrationProjects/project-hash/latestSourceRegistryChecks/source-hash",
      "workflowOrchestrationProjects/project-hash/sourceRegistryApprovals/check-hash",
      "workflowOrchestrationProjects/project-hash/passageEvidenceApprovals/evidence-hash",
      "workflowOrchestrationProjects/project-hash/claimProposals/claim-hash",
      "workflowOrchestrationProjects/project-hash/claimDispositions/claim-hash",
      "workflowOrchestrationProjects/project-hash/claimConflictIndex/claim-hash",
      "workflowOrchestrationProjects/project-hash/governedAnalysis/run-hash",
      "workflowOrchestrationProjects/project-hash/governedAnalysis/run-hash/decisions/result",
      "workflowOrchestrationProjects/project-hash/manuscriptDrafts/draft-hash",
      "workflowOrchestrationProjects/project-hash/manuscriptDraftReviews/draft-hash",
      "workflowOrchestrationProjects/project-hash/resultManuscriptApprovals/approval-hash",
      "workflowOrchestrationProjects/project-hash/resultManuscriptDrafts/draft-hash",
      "workflowOrchestrationProjects/project-hash/resultManuscriptDraftReviews/draft-hash",
      "workflowOrchestrationProjects/project-hash/manuscriptCritiques/critique-hash",
      "workflowOrchestrationProjects/project-hash/manuscriptDraftHeads/section-hash",
      "workflowOrchestrationProjects/project-hash/methodsDrafts/draft-hash",
      "workflowOrchestrationProjects/project-hash/methodsDraftReviews/draft-hash",
      "workflowOrchestrationProjects/project-hash/synthesisDrafts/draft-hash",
      "workflowOrchestrationProjects/project-hash/synthesisDraftReviews/draft-hash",
      "workflowOrchestrationProjects/project-hash/publicationOutletProfiles/profile-hash",
      "workflowOrchestrationProjects/project-hash/publicationPackages/package-hash",
      "workflowOrchestrationProjects/project-hash/publicationPackageReviews/package-hash",
      "aiOpenRouterSpendProjects/project-hash/reservations/operation-hash",
    ];
    await environment.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      for (const target of paths) await setDoc(doc(db, target), { immutable: true });
    });
    const contexts = [
      environment.authenticatedContext("owner-a"),
      environment.authenticatedContext("coauthor-a"),
      environment.authenticatedContext("viewer-a"),
      environment.authenticatedContext("outsider"),
      environment.unauthenticatedContext(),
    ];
    for (const context of contexts) {
      const db = context.firestore();
      for (const target of paths) {
        const record = doc(db, target);
        const parent = target.slice(0, target.lastIndexOf("/"));
        await assertFails(getDoc(record));
        await assertFails(getDocs(collection(db, parent)));
        await assertFails(setDoc(doc(db, `${parent}/forged`), { immutable: false }));
        await assertFails(updateDoc(record, { immutable: false }));
        await assertFails(deleteDoc(record));
      }
    }
    await environment.withSecurityRulesDisabled(async (context) => {
      for (const target of paths) {
        const snap = await getDoc(doc(context.firestore(), target));
        expect(snap.data()).toEqual({ immutable: true });
      }
    });
  }, 30_000);

  it("prevents a non-owner from relabeling project sensitivity to enable external routing", async () => {
    const db = environment.authenticatedContext("coauthor-a").firestore();
    await assertFails(updateDoc(doc(db, "projects/project-a"), { dataSensitivity: "Public" }));
  });

  it("prevents every client from creating, updating, or deleting trusted transition history", async () => {
    const admin = environment.withSecurityRulesDisabled((context) => setDoc(doc(context.firestore(), "projects/project-a/stateTransitions/transition-1"), { immutable: true }));
    await admin;
    const firestore = environment.authenticatedContext("owner-a").firestore();
    const transition = doc(firestore, "projects/project-a/stateTransitions/transition-1");
    await assertFails(setDoc(doc(firestore, "projects/project-a/stateTransitions/forged"), { trustedServerCreated: true }));
    await assertFails(updateDoc(transition, { immutable: false }));
    await assertFails(deleteDoc(transition));
  });
});
