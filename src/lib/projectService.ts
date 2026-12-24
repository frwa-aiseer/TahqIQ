import { getFirebaseServices } from "./firebase";
import { doc, getDoc, getDocFromServer, setDoc, updateDoc, deleteDoc, collection, getDocs, query, where, addDoc, runTransaction } from "firebase/firestore";
import { ProjectState, ProjectRole, ProjectMember, ProjectVersionSnapshot } from "../types";
import { createEmptyProject, isDemoRecord } from "../data/demoProject";
import { hydrateProjectResearchArtifacts } from "./researchArtifacts";

const firestore = () => getFirebaseServices().db;

export interface ProjectSaveResult {
  success: boolean;
  version: number;
  updatedAt: string;
  error?: string;
  conflict?: boolean;
  status?: "Saved" | "Conflict" | "Failed";
  remoteProject?: ProjectState;
}

export class ProjectVersionConflictError extends Error {
  readonly code = "PROJECT_VERSION_CONFLICT" as const;

  constructor(
    message: string,
    readonly expectedVersion: number,
    readonly actualVersion: number,
    readonly remoteProject?: ProjectState
  ) {
    super(message);
    this.name = "ProjectVersionConflictError";
  }
}

type LockableProjectCollection = "datasets" | "analysisOutputs" | "sections";

/**
 * Returns identifiers for locked records that a candidate save attempts to
 * remove or rewrite. These records are immutable after trusted approval.
 */
export function findImmutableProjectConflicts(
  current: ProjectState,
  candidate: ProjectState
): string[] {
  const conflicts: string[] = [];
  const collections: LockableProjectCollection[] = ["datasets", "analysisOutputs", "sections"];

  for (const collectionName of collections) {
    const currentRecords = (current[collectionName] || []) as unknown as Array<Record<string, unknown>>;
    const candidateRecords = (candidate[collectionName] || []) as unknown as Array<Record<string, unknown>>;
    const candidateById = new Map(candidateRecords.map((record) => [String(record.id), record]));

    for (const currentRecord of currentRecords) {
      const isLocked = ["Locked","Approved for Analysis","Approved for Manuscript"].includes(String(currentRecord.state)) || currentRecord.locked === true;
      if (!isLocked) continue;

      const id = String(currentRecord.id || "unknown");
      const candidateRecord = candidateById.get(id);
      if (!candidateRecord || JSON.stringify(candidateRecord) !== JSON.stringify(currentRecord)) {
        conflicts.push(`${collectionName}:${id}`);
      }
    }
  }

  return conflicts;
}

function buildVersionSnapshot(
  project: ProjectState,
  version: number,
  uid: string,
  email: string,
  summary: string
): ProjectVersionSnapshot {
  return {
    id: `ver-${version}-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    version,
    timestamp: new Date().toISOString(),
    createdByUid: uid,
    createdByEmail: email,
    summary,
    titleSnapshot: project.title,
    sectionCountSnapshot: project.sections?.length || 0,
  };
}

export async function getUserProjects(uid: string): Promise<ProjectState[]> {
  try {
    const projectsRef = collection(firestore(), "projects");
    // Fetch user projects where members[uid] exists or ownerUid == uid
    const q = query(projectsRef, where(`members.${uid}`, "!=", null));
    const snap = await getDocs(q);
    
    const projects: ProjectState[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data() as ProjectState;
      if (!data.isDeleted) {
        projects.push(hydrateProjectResearchArtifacts(data));
      }
    });
    return projects;
  } catch (err) {
    console.warn("Firestore getUserProjects notice:", err);
    return [];
  }
}

export async function getProjectById(projectId: string, serverOnly = false): Promise<ProjectState | null> {
  try {
    const docRef = doc(firestore(), "projects", projectId);
    const snap = await (serverOnly ? getDocFromServer(docRef) : getDoc(docRef));
    if (snap.exists()) {
      return hydrateProjectResearchArtifacts(snap.data() as ProjectState);
    }
    return null;
  } catch (err) {
    console.error("Error getting project by ID:", err);
    return null;
  }
}

export async function createProjectInFirestore(
  projectData: Partial<ProjectState>,
  ownerUid: string,
  ownerEmail: string,
  ownerName?: string,
  organizationId: string = "default-org"
): Promise<ProjectState> {
  const base = createEmptyProject(projectData);
  const now = new Date().toISOString();
  
  const newProject = hydrateProjectResearchArtifacts({
    ...base,
    id: `proj-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    isDemoProject: false,
    isArchived: false,
    isDeleted: false,
    ownerUid,
    organizationId,
    version: 1,
    members: {
      [ownerUid]: "Owner",
    },
    memberList: [
      {
        uid: ownerUid,
        email: ownerEmail,
        displayName: ownerName || ownerEmail.split("@")[0],
        role: "Owner",
        joinedAt: now,
      },
    ],
    createdAt: now,
    updatedAt: now,
    userRole: "Owner",
  });

  if (!newProject.isDemoProject) {
    const docRef = doc(firestore(), "projects", newProject.id);
    const baseline=buildVersionSnapshot(newProject,1,ownerUid,ownerEmail,"Initial project baseline creation");
    await runTransaction(firestore(),async tx=>{
      // A unique new ID; rule rejects update at v1 if that ID already exists.
      tx.set(docRef,newProject);
      tx.set(doc(collection(firestore(),"projects",newProject.id,"versions"),baseline.id),baseline);
    });
  }

  return newProject;
}

export async function saveProjectToFirestore(
  project: ProjectState,
  currentUserUid: string,
  currentUserEmail: string,
  expectedVersion: number = project.version || 1
): Promise<ProjectSaveResult> {
  if (project.isDemoProject) {
    return {
      success: true,
      version: project.version || 1,
      updatedAt: new Date().toISOString(),
      status: "Saved",
    };
  }

  try {
    const docRef = doc(firestore(), "projects", project.id);
    const result = await runTransaction(firestore(), async (transaction) => {
      const snapshot = await transaction.get(docRef);
      if (!snapshot.exists()) throw new Error("Project not found.");

      const remoteProject = hydrateProjectResearchArtifacts(snapshot.data() as ProjectState);
      const actualVersion = remoteProject.version || 1;
      if (actualVersion !== expectedVersion) {
        throw new ProjectVersionConflictError(
          `Project version conflict: expected v${expectedVersion}, but the stored project is v${actualVersion}. Reload before saving.`,
          expectedVersion,
          actualVersion,
          remoteProject
        );
      }

      if (project.id!==remoteProject.id || (project.version||1)!==expectedVersion)throw new ProjectVersionConflictError("Candidate version/scope mismatch.",expectedVersion,actualVersion,remoteProject);
      const immutableConflicts = findImmutableProjectConflicts(remoteProject, project);
      if(JSON.stringify(remoteProject.trustedTransitionIntegrity??null)!==JSON.stringify(project.trustedTransitionIntegrity??null))immutableConflicts.push("trustedTransitionIntegrity");
      if (immutableConflicts.length > 0) {
        throw new ProjectVersionConflictError(
          `Immutable approved artifact conflict: ${immutableConflicts.join(", ")}. The newer approved record was not overwritten.`,
          expectedVersion,
          actualVersion,
          remoteProject
        );
      }

      const now = new Date().toISOString();
      const newVersion = actualVersion + 1;
      const updatedProject = hydrateProjectResearchArtifacts({ ...project, version: newVersion, updatedAt: now });
      const versionSnapshot = buildVersionSnapshot(updatedProject, newVersion, currentUserUid, currentUserEmail, "Autosave manuscript/project revision");
      const versionRef = doc(collection(firestore(), "projects", project.id, "versions"), versionSnapshot.id);

      transaction.set(docRef, updatedProject, { merge: true });
      transaction.set(versionRef, versionSnapshot);
      return { updatedProject, versionSnapshot };
    });

    return { success: true, version: result.updatedProject.version || expectedVersion + 1, updatedAt: result.updatedProject.updatedAt, status: "Saved" };
  } catch (err: any) {
    if (err instanceof ProjectVersionConflictError) {
      return {
        success: false,
        version: err.actualVersion,
        updatedAt: err.remoteProject?.updatedAt || project.updatedAt,
        error: err.message,
        conflict: true,
        status: "Conflict",
        remoteProject: err.remoteProject,
      };
    }
    console.error("Firestore save error:", err);
    return {
      success: false,
      version: project.version || 1,
      updatedAt: project.updatedAt,
      error: err.message || "Failed to save project to cloud storage.",
      status: "Failed",
    };
  }
}

async function mutateProjectMetadata(projectId:string,uid:string,email:string,summary:string,patch:(p:ProjectState)=>Partial<ProjectState>):Promise<boolean>{
 try{
  const ref=doc(firestore(),"projects",projectId);
  await runTransaction(firestore(),async tx=>{
   const snap=await tx.get(ref);if(!snap.exists())throw Error("Project unavailable.");
   const current=hydrateProjectResearchArtifacts(snap.data() as ProjectState);
   const version=(current.version||1)+1,updatedAt=new Date().toISOString(),changes=patch(current),updated={...current,...changes,version,updatedAt};
   const history=buildVersionSnapshot(updated,version,uid,email,summary);
   tx.set(ref,{...changes,version,updatedAt},{merge:true});tx.set(doc(collection(firestore(),"projects",projectId,"versions"),history.id),history);
  });return true;
 }catch{return false;}
}
export async function archiveProjectInFirestore(projectId:string,isArchived:boolean,uid:string,email:string):Promise<boolean>{
 return mutateProjectMetadata(projectId,uid,email,"Archive state changed",p=>{if(p.ownerUid!==uid)throw Error("Owner required.");return {isArchived};});
}
export async function deleteProjectInFirestore(projectId:string,softDelete:boolean,uid:string,email:string):Promise<boolean>{
 if(!softDelete)return false; // Preserve history; trash only.
 return mutateProjectMetadata(projectId,uid,email,"Moved to trash",p=>{if(p.ownerUid!==uid)throw Error("Owner required.");return {isDeleted:true};});
}
export async function updateMemberRoleInFirestore(projectId:string,targetUid:string,targetEmail:string,newRole:ProjectRole,executorUid:string,executorEmail:string):Promise<boolean>{
 return mutateProjectMetadata(projectId,executorUid,executorEmail,"Membership role updated",p=>{
  if(p.ownerUid!==executorUid||targetUid===p.ownerUid||newRole==="Owner")throw Error("Owner-only nonowner role update required.");
  const members={...p.members,[targetUid]:newRole},memberList=(p.memberList||[]).map(m=>m.uid===targetUid?{...m,role:newRole}:m);
  if(!memberList.some(m=>m.uid===targetUid))memberList.push({uid:targetUid,email:targetEmail,role:newRole,joinedAt:new Date().toISOString()});
  return {members,memberList};
 });
}

export async function createVersionSnapshot(
  projectId: string,
  project: ProjectState,
  uid: string,
  email: string,
  summary: string
): Promise<void> {
  try {
    const versionsRef = collection(firestore(), "projects", projectId, "versions");
    const snapshot = buildVersionSnapshot(project, project.version || 1, uid, email, summary);
    await addDoc(versionsRef, snapshot);
  } catch (err) {
    console.warn("Version snapshot notice:", err);
  }
}
