/** OECD Frascati Manual 2015, Table 2.2 (FORD): all 42 second-level research fields.
 * Specialty suggestions are application extensions, not additional OECD codes.
 * Source: https://doi.org/10.1787/9789264239012-en */
export const FORD_GROUPS = [
 {code:"1",name:"Natural sciences",fields:["Mathematics","Computer and information sciences","Physical sciences","Chemical sciences","Earth and related environmental sciences","Biological sciences","Other natural sciences"]},
 {code:"2",name:"Engineering and technology",fields:["Civil engineering","Electrical, electronic and information engineering","Mechanical engineering","Chemical engineering","Materials engineering","Medical engineering","Environmental engineering","Environmental biotechnology","Industrial biotechnology","Nanotechnology","Other engineering and technologies"]},
 {code:"3",name:"Medical and health sciences",fields:["Basic medicine","Clinical medicine","Health sciences","Medical biotechnology","Other medical science"]},
 {code:"4",name:"Agricultural and veterinary sciences",fields:["Agriculture, forestry and fisheries","Animal and dairy science","Veterinary science","Agricultural biotechnology","Other agricultural sciences"]},
 {code:"5",name:"Social sciences",fields:["Psychology and cognitive sciences","Economics and business","Education","Sociology","Law","Political science","Social and economic geography","Media and communications","Other social sciences"]},
 {code:"6",name:"Humanities and the arts",fields:["History and archaeology","Languages and literature","Philosophy, ethics and religion","Arts","Other humanities"]}
] as const;
export const SPECIALTIES = [
 ["Entomology","Biological sciences"], ["Ecology and biodiversity","Biological sciences"], ["Zoology","Biological sciences"], ["Botany","Biological sciences"], ["Genetics and genomics","Biological sciences"], ["Microbiology","Biological sciences"], ["Biochemistry","Biological sciences"], ["Agricultural entomology","Agriculture, forestry and fisheries"], ["Agronomy and crop science","Agriculture, forestry and fisheries"], ["Plant pathology","Agriculture, forestry and fisheries"], ["Soil science","Agriculture, forestry and fisheries"], ["Food science","Other agricultural sciences"], ["Statistics and biostatistics","Mathematics"], ["Artificial intelligence and machine learning","Computer and information sciences"], ["Data science","Computer and information sciences"], ["Cybersecurity","Computer and information sciences"], ["Climate science","Earth and related environmental sciences"], ["Geology and geophysics","Earth and related environmental sciences"], ["Renewable energy and power systems","Electrical, electronic and information engineering"], ["Robotics and control systems","Electrical, electronic and information engineering"], ["Public health and epidemiology","Health sciences"], ["Nursing","Health sciences"], ["Pharmacy and pharmacology","Basic medicine"], ["Dentistry","Clinical medicine"], ["Sports science and biomechanics","Health sciences"], ["Neuroscience","Basic medicine"], ["Finance and accounting","Economics and business"], ["Management and entrepreneurship","Economics and business"], ["Linguistics","Languages and literature"], ["Anthropology","Sociology"], ["Architecture and urban planning","Civil engineering"]
] as const;
export const RESEARCH_DISCIPLINE_CUSTOM = "custom:discipline";
export function resolveResearchDiscipline(selected:string, custom:string, detail:string){
 const specialty=SPECIALTIES.find(([name])=>selected===`specialty:${name}`);
 const known=FORD_GROUPS.some(g=>g.fields.some(f=>f===selected));
 const discipline=specialty?.[1]||(selected===RESEARCH_DISCIPLINE_CUSTOM?custom.trim():known?selected:"Researcher input required");
 return {discipline:discipline||"Researcher input required",subdiscipline:detail.trim()||specialty?.[0]||""};
}
