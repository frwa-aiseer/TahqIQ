#!/usr/bin/env python3
"""Independent authored synthetic relevance pairs, NOT scientific evidence or a broad benchmark."""
import argparse, hashlib, importlib.util, json, pathlib, sys
spec=importlib.util.spec_from_file_location("local_bge",pathlib.Path(__file__).with_name("local-bge-embedding.py"))
mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
# Distinct domains, lexical decoys, related wording without exact keyword dependence.
DOCS=[
 ("water","Drip delivery to plant root zones reduced evaporation relative to overhead sprinklers."),
 ("birds","Migratory bird routes shifted toward higher latitudes during warmer seasons."),
 ("light","Photovoltaic panels generated less electricity when covered by dust."),
 ("storage","A lithium battery's available charge declined after many charge-discharge cycles."),
 ("ocean","Dissolved oxygen concentration in seawater declined as the temperature rose."),
 ("language","A translation system preserved sentence meaning across two languages."),
 ("soil","Rainfall infiltration increased in porous ground compared with compacted ground."),
 ("noise","Acoustic insulation reduced sound transmission between adjacent offices."),
 ("decoy-water","The water colour in a laboratory display was changed to blue for demonstration."),
 ("decoy-birds","Flight of an aircraft was simulated with a fixed departure time."),
 ("decoy-light","A classroom reading lamp illuminated the paper brightly."),
 ("decoy-storage","The research team stored paper documents in a cabinet."),
]
CASES=[
 ("q1","Which technique conserves water by supplying moisture directly to crops?","water"),
 ("q2","How does global warming affect seasonal movement of avian species?","birds"),
 ("q3","What affects solar module output when particulate matter accumulates?","light"),
 ("q4","Rechargeable cells degrade through repeated use; what is the relevant passage?","storage"),
 ("q5","Relationship between heating marine water and dissolved gas levels","ocean"),
 ("q6","Which passage concerns conveying equivalent concepts in another language?","language"),
 ("q7","What happens to surface precipitation when earth has greater permeability?","soil"),
 ("q8","How can the transfer of voices through walls be decreased?","noise"),
]
def main():
    p=argparse.ArgumentParser();p.add_argument("--cache",required=True,type=pathlib.Path);p.add_argument("--output",required=True,type=pathlib.Path);p.add_argument("--model",choices=["bge","e5"],default="bge");a=p.parse_args()
    m=(mod.LocalBGE if a.model=="bge" else mod.LocalE5)(a.cache);np=m.np
    docs=np.asarray(m.embed([d[1] for d in DOCS],"document"));q=np.asarray(m.embed([c[1] for c in CASES],"query"))
    # Independent repeat and numerical unit norm. Ranking ties deterministic by doc identifier.
    q2=np.asarray(m.embed([c[1] for c in CASES],"query"));assert np.allclose(q,q2,atol=1e-7,rtol=0)
    assert np.allclose(np.linalg.norm(docs,axis=1),1,atol=1e-7)
    scores=q@docs.T
    cases=[]
    for i,(cid,query,expected) in enumerate(CASES):
        ranking=sorted(range(len(DOCS)),key=lambda j:(-float(scores[i,j]),DOCS[j][0]))
        rank=next(j+1 for j,x in enumerate(ranking) if DOCS[x][0]==expected)
        cases.append({"caseId":cid,"expected":expected,"top3":[{"document":DOCS[j][0],"score":float(scores[i,j])} for j in ranking[:3]],"rank":rank})
    result={"syntheticOnly":True,"model":m.model_id,"version":m.model_version,"dimension":384,"corpusDigest":hashlib.sha256(json.dumps(DOCS,separators=(",",":")).encode()).hexdigest(),"cases":cases,"top1Accuracy":sum(c["rank"]==1 for c in cases)/len(cases),"recallAt3":sum(c["rank"]<=3 for c in cases)/len(cases),"meanReciprocalRank":sum(1/c["rank"] for c in cases)/len(cases),"repeatTolerance":1e-7}
    a.output.write_text(json.dumps(result,indent=2)+"\n")
    print(json.dumps(result))
    if result["top1Accuracy"]<.75 or result["recallAt3"]<1:raise SystemExit("Small independent fixture acceptance threshold not met")
if __name__=="__main__":main()
