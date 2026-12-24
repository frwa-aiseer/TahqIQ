import React from "react";
import {cleanup,render,screen} from "@testing-library/react";
import {afterEach,describe,expect,it} from "vitest";
import {OperationFeedback} from "../components/OperationFeedback";
import {readOperationResponse,safeOperationMessage,type OperationState} from "../lib/operationState";
afterEach(cleanup);
const response=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers:{"Content-Type":"application/json"}});
describe("current operation response and visible status",()=>{
 it.each([400,401,403,409,413,429,500,502,503])("HTTP %s never returns a successful receipt",async status=>{await expect(readOperationResponse(response({status:"ok",error:"Synthetic bounded failure"},status))).rejects.toThrow("Synthetic bounded failure");});
 it.each(["failed","Failed","error","Not Configured","Unavailable"])("HTTP 200 logical %s rejects before receipt",async status=>{await expect(readOperationResponse(response({status,error:"Synthetic failure"}))).rejects.toThrow("Synthetic failure");});
 it.each([null,[],"success",42])("rejects nonobject body %#",async data=>{await expect(readOperationResponse(response(data))).rejects.toThrow("Invalid server response");});
 it("rejects malformed JSON and wrong mutation acknowledgment",async()=>{await expect(readOperationResponse(new Response("<html>internal stack</html>"))).rejects.toThrow("Invalid server response");await expect(readOperationResponse(response({status:"ok"}),{expected:["reviewed"]})).rejects.toThrow("Unexpected operation receipt");});
 it("allows only explicitly chosen known durable failure readback; never infers success",async()=>{const d={status:"Failed",result:{status:"Failed"}};expect(await readOperationResponse(response(d,502),{allowDurableFailure:true,allowFailed502:true})).toEqual(d);await expect(readOperationResponse(response(d,502),{allowDurableFailure:true})).rejects.toThrow();expect(await readOperationResponse(response({status:"Partial"}))).toEqual({status:"Partial"});});
 it.each(["Bearer abcDEF12345","API_KEY=PRIVATE","https://example.invalid/?token=hidden","<html>internal</html>","sk-test-SECRET123456","file:///internal/path","stack at handler ("])("redacts secret/stack-like reason %#",value=>{expect(safeOperationMessage(value)).not.toContain(value);});
 it("preserves safe actionable bounded reason",()=>expect(safeOperationMessage("Approval is stale. Inspect the saved record.")).toBe("Approval is stale. Inspect the saved record."));
 it("running and failure override prior completion; no previous success text displayed",()=>{const {rerender}=render(<OperationFeedback notice="Prior saved"/>);expect(screen.getByText("Completed")).toBeTruthy();rerender(<OperationFeedback busy notice="Prior saved"/>);expect(screen.getByText("Running")).toBeTruthy();expect(screen.queryByText("Prior saved")).toBeNull();rerender(<OperationFeedback error="Synthetic timeout" notice="Prior saved"/>);expect(screen.getByRole("alert").dataset.operationState).toBe("Failed");expect(screen.queryByText("Completed")).toBeNull();});
 it.each(["Pending","Partial","Needs Review","Failed","Not Configured"] as OperationState[])("explicit %s is not completed",state=>{render(<OperationFeedback notice="Exact result" state={state}/>);expect(screen.getByText(state)).toBeTruthy();expect(screen.queryByText("Completed")).toBeNull();});
 it("unconfigured failure shows a distinct accessible state",()=>{render(<OperationFeedback error="Local service Not Configured."/>);expect(screen.getByRole("alert").dataset.operationState).toBe("Not Configured");});
});
