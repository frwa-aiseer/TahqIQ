import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createEmptyProject } from "../data/demoProject";

const projectServiceMocks = vi.hoisted(() => ({
  getProjectById: vi.fn(),
  saveProjectToFirestore: vi.fn(),
}));
const authUser = { uid: "researcher-1", email: "researcher@example.org" };

vi.mock("../lib/projectService", () => projectServiceMocks);
vi.mock("../context/AuthContext", () => ({ useAuth: () => ({ user: authUser }) }));

import { useAutosave } from "../hooks/useAutosave";
import type { ProjectState } from "../types";

function baseProject(): ProjectState {
  return createEmptyProject({ id: "autosave-project", version: 1, title: "Autosave manuscript" });
}

function setBrowserOnline(online: boolean) {
  Object.defineProperty(window.navigator, "onLine", { configurable: true, value: online });
}

async function flushSaveTimer(milliseconds = 1500) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(milliseconds);
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe("TQ-VSC-091 truthful autosave states", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setBrowserOnline(true);
    projectServiceMocks.getProjectById.mockResolvedValue(baseProject());
    projectServiceMocks.saveProjectToFirestore.mockResolvedValue({ success: true, status: "Saved", version: 2, updatedAt: "2026-09-15T00:00:00.000Z" });
  });

  afterEach(() => {
    vi.useRealTimers();
    setBrowserOnline(true);
    vi.clearAllMocks();
  });

  it("shows Saving then Saved and acknowledges the new version", async () => {
    const saved = vi.fn();
    const initial = baseProject();
    const { result, rerender } = renderHook(({ value }) => useAutosave(value, saved), { initialProps: { value: initial } });

    rerender({ value: { ...initial, title: "Researcher edit" } });
    expect(result.current.autosaveState).toBe("Saving");
    await flushSaveTimer();

    expect(result.current.autosaveState).toBe("Saved");
    expect(projectServiceMocks.saveProjectToFirestore).toHaveBeenCalledWith(expect.objectContaining({ title: "Researcher edit", version: 1 }), authUser.uid, authUser.email, 1);
    expect(saved).toHaveBeenCalledWith(expect.objectContaining({ title: "Researcher edit", version: 2 }));
  });

  it("shows Conflict and never calls the writer when the remote client is newer", async () => {
    const initial = baseProject();
    projectServiceMocks.getProjectById.mockResolvedValue({ ...initial, version: 2, title: "Remote revision" });
    const { result, rerender } = renderHook(({ value }) => useAutosave(value), { initialProps: { value: initial } });

    rerender({ value: { ...initial, title: "Stale local edit" } });
    await flushSaveTimer();

    expect(result.current.autosaveState).toBe("Conflict");
    expect(result.current.errorMessage).toMatch(/remote project is v2/i);
    expect(projectServiceMocks.saveProjectToFirestore).not.toHaveBeenCalled();
  });

  it("keeps an offline edit pending and retries it after reconnect", async () => {
    const initial = baseProject();
    const { result, rerender } = renderHook(({ value }) => useAutosave(value), { initialProps: { value: initial } });

    setBrowserOnline(false);
    rerender({ value: { ...initial, title: "Offline edit" } });
    expect(result.current.autosaveState).toBe("Offline");
    expect(projectServiceMocks.saveProjectToFirestore).not.toHaveBeenCalled();

    setBrowserOnline(true);
    await act(async () => {
      window.dispatchEvent(new Event("online"));
      await vi.advanceTimersByTimeAsync(0);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(projectServiceMocks.saveProjectToFirestore).toHaveBeenCalledOnce();
    expect(result.current.autosaveState).toBe("Saved");
  });

  it.each([
    ["Failed", { success: false, status: "Failed", error: "Cloud unavailable" }],
    ["Conflict", { success: false, status: "Conflict", conflict: true, version: 2, error: "Immutable approved artifact conflict" }],
  ] as const)("surfaces a truthful %s result from the persistence boundary", async (state, response) => {
    const initial = baseProject();
    projectServiceMocks.getProjectById.mockResolvedValue(initial);
    projectServiceMocks.saveProjectToFirestore.mockResolvedValue(response);
    const { result, rerender } = renderHook(({ value }) => useAutosave(value), { initialProps: { value: initial } });

    rerender({ value: { ...initial, title: `Edit resulting in ${state}` } });
    await flushSaveTimer();

    expect(result.current.autosaveState).toBe(state);
    expect(result.current.errorMessage).toContain(response.error);
  });
  it("adopts a server mutation without writing it again, rejects dirty or unrelated readback", async()=>{
    const initial=baseProject();const updated={...initial,version:2,title:"Server mutation"};
    const {result,rerender}=renderHook(({value})=>useAutosave(value),{initialProps:{value:initial}});
    expect(result.current.adoptServerProject({...updated,id:"other"})).toBe(false);
    act(()=>{expect(result.current.adoptServerProject(updated)).toBe(true);});
    rerender({value:updated});await flushSaveTimer();
    expect(projectServiceMocks.saveProjectToFirestore).not.toHaveBeenCalled();
    rerender({value:{...updated,title:"Unsaved local edit"}});
    expect(result.current.adoptServerProject({...updated,version:3})).toBe(false);
  });

  it("retains later edits during an in-flight acknowledgment and uses the committed version for the next save",async()=>{
    const initial=baseProject();let finish:(r:any)=>void=()=>{};
    projectServiceMocks.saveProjectToFirestore.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
    const saved=vi.fn(),{result,rerender}=renderHook(({value})=>useAutosave(value,saved),{initialProps:{value:initial}});
    rerender({value:{...initial,title:"First pending edit"}});await flushSaveTimer();
    rerender({value:{...initial,title:"Later pending edit"}});expect(result.current.autosaveState).toBe("Saving");
    projectServiceMocks.getProjectById.mockResolvedValue({...initial,version:2});
    await act(async()=>{finish({success:true,status:"Saved",version:2,updatedAt:"2026-12-24"});await Promise.resolve();});
    expect(result.current.autosaveState).toBe("Saving");
    rerender({value:{...initial,title:"Later pending edit",version:2}});await flushSaveTimer();
    expect(projectServiceMocks.saveProjectToFirestore).toHaveBeenLastCalledWith(expect.objectContaining({title:"Later pending edit",version:2}),authUser.uid,authUser.email,2);
  });
  it("does not retry failures endlessly; explicit retry only and failed authoritative read never writes",async()=>{
    const initial=baseProject(),{result,rerender}=renderHook(({value})=>useAutosave(value),{initialProps:{value:initial}});
    projectServiceMocks.getProjectById.mockResolvedValue(null);
    rerender({value:{...initial,title:"Unsaved local change"}});await flushSaveTimer();expect(result.current.autosaveState).toBe("Failed");
    await flushSaveTimer(30000);expect(projectServiceMocks.getProjectById).toHaveBeenCalledOnce();expect(projectServiceMocks.saveProjectToFirestore).not.toHaveBeenCalled();
    projectServiceMocks.getProjectById.mockResolvedValue(initial);
    await act(async()=>{await result.current.triggerManualSave();});
    expect(result.current.autosaveState).toBe("Saved");expect(projectServiceMocks.saveProjectToFirestore).toHaveBeenCalledOnce();
  });
  it("isolates new project scope from an old pending save acknowledgement",async()=>{
    const initial=baseProject();let finish:(r:any)=>void=()=>{};
    projectServiceMocks.saveProjectToFirestore.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
    const saved=vi.fn(),{result,rerender}=renderHook(({value})=>useAutosave(value,saved),{initialProps:{value:initial}});
    rerender({value:{...initial,title:"Old tab pending"}});await flushSaveTimer();
    rerender({value:{...initial,id:"new-project",version:7,title:"New project"}});await flushSaveTimer();
    await act(async()=>{finish({success:true,status:"Saved",version:2,updatedAt:"2026-12-24"});await Promise.resolve();});
    expect(saved).not.toHaveBeenCalled();expect(result.current.autosaveState).toBe("Saved");expect(projectServiceMocks.saveProjectToFirestore).toHaveBeenCalledOnce();
  });

});
