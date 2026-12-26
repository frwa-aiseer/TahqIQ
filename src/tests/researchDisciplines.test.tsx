import React from "react";
import {describe,it,expect,vi} from "vitest";
import {render,screen,fireEvent} from "@testing-library/react";
import {FORD_GROUPS,SPECIALTIES,resolveResearchDiscipline,RESEARCH_DISCIPLINE_CUSTOM} from "../data/researchDisciplines";
import {ProjectWizardModal} from "../components/views/ProjectWizardModal";
describe("global research discipline selection",()=>{
 it("covers six OECD groups and exactly 42 unique second-level fields",()=>{expect(FORD_GROUPS.map(g=>g.fields.length)).toEqual([7,11,5,5,9,5]);const fields=FORD_GROUPS.flatMap(g=>[...g.fields]);expect(new Set(fields).size).toBe(42);expect(SPECIALTIES.every(([,f])=>fields.some(x=>x===f))).toBe(true);});
 it("maps Entomology without inventing an OECD code",()=>{expect(resolveResearchDiscipline("specialty:Entomology","","")).toEqual({discipline:"Biological sciences",subdiscipline:"Entomology"});});
 it("preserves custom interdisciplinary fields and specialty detail",()=>{expect(resolveResearchDiscipline(RESEARCH_DISCIPLINE_CUSTOM,"  Digital humanities and archaeology  ","  computational archives  ")).toEqual({discipline:"Digital humanities and archaeology",subdiscipline:"computational archives"});});
 it("submits an Entomology review through the actual project wizard",()=>{const create=vi.fn();render(<ProjectWizardModal onClose={()=>{}} onCreateProject={create}/>);fireEvent.change(screen.getByPlaceholderText(/Investigation of Biomarker/),{target:{value:"TEST pollinator systematic review"}});fireEvent.change(screen.getByLabelText("Primary Academic Discipline"),{target:{value:"specialty:Entomology"}});fireEvent.change(screen.getByLabelText("Study Methodology Architecture"),{target:{value:"Systematic review"}});fireEvent.click(screen.getByRole("button",{name:"Initialize Project Workspace"}));expect(create).toHaveBeenCalledWith(expect.objectContaining({discipline:"Biological sciences",subdiscipline:"Entomology",projectType:"Systematic review",isDemoProject:false}));});
});
