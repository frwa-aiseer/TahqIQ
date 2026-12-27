"""Real Chromium + two synthetic Firebase-emulator users. No external browser network."""
import base64, hashlib, json, os, pathlib, time, re, zipfile
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect
OUT=pathlib.Path(os.environ.get("TEHQIQ_UAT_OUTPUT","/tmp/ilmora-uat-local"))
OUT.mkdir(parents=True,exist_ok=True)
BASE="http://127.0.0.1:3000"
OWNER="uat-owner-project"; OTHER="uat-other-project"; REVIEW="uat-review-project"
blocked=[]; ledger=[]
def check(label,condition):
    assert condition,label
    ledger.append({"check":label,"status":"PASS"})
    print("PASS",label,flush=True)
def api(page,project,suffix,body=None,expected=200):
    response=page.evaluate("""async ({project,suffix,body})=>{const {authenticatedProjectFetch}=await import('/src/lib/authenticatedFetch.ts');const res=await authenticatedProjectFetch('/api/projects/'+project+'/'+suffix,project,body===null?{}:{method:'POST',body:JSON.stringify(body)});return {status:res.status,data:await res.json()};}""",{"project":project,"suffix":suffix,"body":body})
    assert response["status"]==expected, f"{suffix}: HTTP {response['status']} expected {expected}: {response['data']}"
    ledger.append({"check":suffix,"http":expected,"status":"PASS"})
    print("PASS API",suffix,expected,flush=True)
    return response["data"]
def failed_ui(page,region,button,suffix,status=200,body=None):
    """Browser-route injected synthetic failure only; never call real provider or modify saved receipt."""
    url=re.compile(re.escape(BASE)+r"/api/projects/[^/]+/"+re.escape(suffix)+r"$")
    payload=body if body is not None else {"status":"failed","error":"Synthetic operation unavailable; inspect the saved record."}
    def respond(route):route.fulfill(status=status,content_type="application/json",body=json.dumps(payload))
    page.route(url,respond)
    try:
        button.click()
        expect(region.locator('[data-operation-state="Failed"]')).to_be_visible(timeout=30000)
        expect(region.locator('[data-operation-state="Completed"]')).to_have_count(0)
        check("actual mounted "+suffix+" simulated failure never displays Completed",True)
    finally:page.unroute(url,respond)
def verify_review_pdf(pdf_bytes,archive,mode,render=False):
    import io, pypdf, fitz, xml.etree.ElementTree as ET
    reader=pypdf.PdfReader(io.BytesIO(pdf_bytes),strict=True)
    idx=json.loads(archive.read("archive-manifest-REVIEW-ONLY.json"))
    meta=idx["formatValidation"]["pdf"]
    assert meta["status"]=="Generated review-only PDF" and meta["publicationReady"] is False and len(reader.pages)==meta["pageCount"] and len(reader.pages)>0
    actual=[]
    for i,page in enumerate(reader.pages,1):
        txt=page.extract_text()
        assert "TEHQIQ | REVIEW ONLY - NOT FOR SUBMISSION" in txt and f"Page {i} of {len(reader.pages)}" in txt
        assert len(txt)>100
        assert abs(float(page.mediabox.width)-595.28)<1 and abs(float(page.mediabox.height)-841.89)<1
        actual.extend(line for line in txt.splitlines() if not line.startswith("TEHQIQ | REVIEW ONLY") and not line.startswith("Review copy | package "))
    compact=lambda v:"".join(v.split())
    pdf_text="\n".join(actual);joined=compact(pdf_text)
    jats=ET.fromstring(archive.read("manuscript-REVIEW-ONLY.xml"));expected=jats.findall(".//p[@content-type='reviewed-section-text']")
    assert len(expected)==6 and all(compact(p.text or "") in joined for p in expected)
    manifest=json.loads(archive.read("manifest-REVIEW-ONLY.json"))
    assert all(s["textSha256"] in joined for s in manifest["selectedSections"])
    assert idx["sourceManifestSha256"] in joined and idx["sourceManuscriptSha256"] in joined and idx["packageDigest"] in joined
    assert all(c["doi"].lower() in joined.lower() for s in manifest["selectedSections"] for c in s["citations"])
    assert "NOTFORSUBMISSION" in joined and "publication" in pdf_text.lower() and "score,group" not in pdf_text and "Synthetic contradictory tool statement." not in pdf_text and "uat-other@example.invalid" not in pdf_text
    assert ("Synthetic supportive tool statement.".replace(" ","") in compact(pdf_text))==(mode=="qualitative")
    # Independent layout and embedded-font inspection using PyMuPDF.
    d=fitz.open(stream=pdf_bytes,filetype="pdf")
    for page in d:
        assert page.get_fonts()
        for x0,y0,x1,y1,*_ in page.get_text("blocks"):
            assert x0>=15 and x1<=page.rect.width-10 and y0>=0 and y1<=page.rect.height-5,(mode,x0,y0,x1,y1,page.rect)
    if render:
        d[0].get_pixmap(matrix=fitz.Matrix(1.1,1.1)).save(str(OUT/f"{mode}-review-pdf-page1.png"))
        d[-1].get_pixmap(matrix=fitz.Matrix(1.1,1.1)).save(str(OUT/f"{mode}-review-pdf-last.png"))
    d.close()
    return len(reader.pages)

def verify_standalone_pdf(path,archive_path,mode):
    import zipfile
    with zipfile.ZipFile(archive_path) as archive:
        pages=verify_review_pdf(path.read_bytes(),archive,mode)
    check("actual "+mode+" standalone PDF parsed with all exact approved text, provenance, no private raw data",pages>0)

def verify_review_archive(path,mode,selected=False):
    import zipfile, io, xml.etree.ElementTree as ET, subprocess, tempfile, shutil, re
    with zipfile.ZipFile(path) as archive:
        names=archive.namelist()
        assert len(names)==len(set(names))==(16 if selected else 15) and archive.testzip() is None
        index=json.loads(archive.read("archive-manifest-REVIEW-ONLY.json"))
        assert index["publicationReady"] is False
        style_report=json.loads(archive.read("citation-style-report-REVIEW-ONLY.json"))
        assert style_report["packageDigest"]==index["packageDigest"] and style_report["previewDigest"]==index["formatValidation"]["cslStyle"]["previewDigest"]
        style_preview=style_report["preview"]
        assert style_preview["publicationReady"] is False and style_preview["officialOutletVerified"] is False
        if mode=="qualitative":
            assert style_preview["status"]=="Rendered review-only CSL" and style_preview["selection"]["basis"]=="Researcher-reported outlet" and style_preview["style"]["format"]=="numeric"
            assert style_preview["inText"] and style_preview["bibliography"] and style_preview["inText"][0]["text"]=="[1]"
        else:assert style_preview["status"]=="Unavailable" and not style_preview["inText"] and not style_preview["bibliography"]
        check("actual "+mode+" archive reports genuine target citation style or truthful unavailable",True)
        assert re.fullmatch(r"reviewexport-[a-f0-9]{32}",index["exportId"]) and len(index["gateSnapshot"])==5 and index["manuscriptVersion"]>=1 and index["timestamp"]
        assert len(index["selectedArtifactIds"])==(1 if selected else 0)
        assert ("results-provenance-REVIEW-ONLY.json" in names)==selected
        assert not any("cover-letter" in x.lower() or x.startswith("figure") or x.startswith("table") for x in names)
        assert index["targetOutlet"] is None or (index["targetOutlet"]["version"] in [1,2] and index["targetOutlet"]["verifiedSource"] is False)
        checklist=json.loads(archive.read("review-checklist-REVIEW-ONLY.json"));ai=json.loads(archive.read("ai-disclosure-REVIEW-ONLY.json"));integrity=json.loads(archive.read("integrity-report-REVIEW-ONLY.json"))
        assert checklist["preflight"]["reportDigest"]==index["preflightReportDigest"]==integrity["reportDigest"] and checklist["preflight"]["gates"]==index["gateSnapshot"] and not checklist["publicationReady"] and not ai["publicationReady"] and not integrity["publicationReady"]
        comp=checklist["journalCompliance"];compDigest=comp["reportDigest"];compBody={k:v for k,v in comp.items() if k!="reportDigest"}
        assert comp["packageDigest"]==index["packageDigest"] and comp["selectedArtifactIds"]==index["selectedArtifactIds"] and not comp["publicationReady"] and not comp["officialOutletVerified"] and comp["preflightReportDigest"]==index["preflightReportDigest"]
        assert hashlib.sha256(json.dumps(compBody,sort_keys=True,ensure_ascii=False,separators=(",",":")).encode()).hexdigest()==compDigest

        assert ai["status"] and ai["ledgerCompleteness"].startswith("Unknown") and "raw prompts" in ai["note"]
        known=ai["knownServerLedger"];assert known["scope"].endswith("Unknown/Incomplete") and not known["scientificApproval"] and known["status"]=="server-ai-ledger"
        if mode=="quantitative":assert known["currentAccepted"]==(12 if selected else 13) and known["currentRejected"]==1 and known["modelFailed"]==7 and known["historicalDispositions"]==(4 if selected else 3)
        assert known["embeddingDisclosure"]["scope"].endswith("not authorship or evidence approval") and known["embeddingDisclosure"]["tokenUsage"]=="Not reported by embedding adapter"
        if mode=="qualitative":assert known["currentEditedAccepted"]==1
        if selected:
            supplement=json.loads(archive.read("results-provenance-REVIEW-ONLY.json"));assert supplement["artifactId"]==index["selectedArtifactIds"][0] and supplement["binding"]==index["selectedArtifactBindings"][0] and supplement["binding"]["packageDigest"]==index["packageDigest"]
            assert hashlib.sha256(json.dumps(supplement["links"],sort_keys=True,ensure_ascii=False,separators=(",",":")).encode()).hexdigest()==supplement["binding"]["evidenceDigest"]
            assert supplement["numericEvidence"]["coverageAudit"]["version"]=="numeric-occurrence-coverage-v1"
            assert "score,group" not in json.dumps(supplement) and "exactPassage" not in json.dumps(supplement)
        check("actual "+mode+(" selected" if selected else " default")+" archive has real preflight/AI/integrity reports and no unselected placeholders",True)

        assert set(names)=={x["filename"] for x in index["files"]}|{"archive-manifest-REVIEW-ONLY.json"}
        for f in index["files"]:
            b=archive.read(f["filename"]);assert len(b)==f["size"] and hashlib.sha256(b).hexdigest()==f["sha256"]
        gov=json.loads(archive.read("governance-REVIEW-ONLY.json"))
        manifest=json.loads(archive.read("manifest-REVIEW-ONLY.json"))
        expected_doi="10.1234/uat-fixture"
        if mode=="systematic":
            sr=manifest["systematicReview"]
            assert sr["flow"]["includedReports"]==2 and sr["flow"]["includedStudies"] is None and sr["gap"]["decision"]=="Evidence-limited gap" and not sr["publicationReady"]
            assert len(sr["sections"])==6 and all(x["status"]=="Current reviewed" for x in sr["sections"]) and all(x["sourceScope"] for x in gov["citationMapping"])
            expected_dois=sorted(set(x["doi"] for s in manifest["selectedSections"] for x in s["citations"]));assert len(expected_dois)==2;expected_doi=expected_dois[0]
            assert expected_doi.startswith("10.1234/review-") and "Synthetic systematic review report. This test document is not real scientific research." not in json.dumps(manifest)
            assert "Synthetic section-specific systematic reviewer critique" not in json.dumps(gov)
            for forbidden in ["Fixture B describes no increase","The synthetic fixtures agree on an increase."]:
                assert forbidden not in json.dumps(manifest) and forbidden not in archive.read("manuscript-REVIEW-ONLY.md").decode()

        assert gov["publicationReady"] is False and "exactPassage" not in json.dumps(gov) and "uat-other@example.invalid" not in json.dumps(gov)
        if mode=="quantitative":assert gov["declarations"]["allAuthorsAttested"] is False and any(a["status"]=="Withdrawn" for a in gov["declarations"]["authors"]) and gov["specialist"]["reviews"][0]["overall"]=="Hold"
        else:assert gov["specialist"]["reviews"][0]["overall"]=="Hold" and gov["specialist"]["reviews"][0]["unresolved"]
        with zipfile.ZipFile(io.BytesIO(archive.read("manuscript-REVIEW-ONLY.docx"))) as doc:
            assert doc.testzip() is None and "[Content_Types].xml" in doc.namelist()
            root=ET.fromstring(doc.read("word/document.xml"));text=" ".join(x.text or "" for x in root.iter() if x.tag.endswith("}t"))
            assert "REVIEW ONLY" in text and expected_doi in text and "score,group" not in text and "Synthetic contradictory tool statement." not in text
            assert ("Synthetic supportive tool statement." in text)==(mode=="qualitative")
        tex=archive.read("manuscript-REVIEW-ONLY.tex").decode();bib=archive.read("references-REVIEW-ONLY.bib").decode()
        assert tex.startswith("\\documentclass") and tex.count("\\begin{document}")==tex.count("\\end{document}")==1 and "\\bibliography{references-REVIEW-ONLY}" in tex
        assert len(re.findall(r"@misc\{ref[a-f0-9]{24},",bib))==(2 if mode=="systematic" else 1) and expected_doi in bib
        if mode=="systematic":assert all(x in bib and x in text for x in expected_dois)
        pdf_pages=verify_review_pdf(archive.read("manuscript-REVIEW-ONLY.pdf"),archive,mode,render=True)
        check("actual "+mode+" archive review PDF independently parsed, all six reviewed sections and citations, readable bounds",pdf_pages>0)
        # All exact reviewed section text is independently checked in Word XML, not just its ZIP signature.
        exact_sections=ET.fromstring(archive.read("manuscript-REVIEW-ONLY.xml")).findall(".//p[@content-type='reviewed-section-text']")
        assert manifest["schemaVersion"]==2
        assert len(manifest["selectedSections"])==len(exact_sections)==6
        ledger=[]
        for sec,para in zip(manifest["selectedSections"],exact_sections):
            n=sec["numericEvidence"];assert n["draftId"]==sec["draftId"] and n["draftDigest"]==sec["draftDigest"] and n["schemaVersion"]==(6 if sec["kind"] in ("Abstract","Discussion","Conclusion") else 5 if mode=="quantitative" and sec["kind"]=="Results" else 1)
            assert n["unresolved"]==sum(r["verificationState"]=="Unverified" for r in n["records"])
            raw=(para.text or "").encode("utf-16-le")
            coverage=n["coverageAudit"];assert coverage["version"]=="numeric-occurrence-coverage-v1" and coverage["textDigest"]==n["textDigest"] and coverage["issueCount"]==len(coverage["issues"])
            assert all(raw[i["start"]*2:i["end"]*2].decode("utf-16-le")==i["rawToken"] and all(any(r["id"]==rid for r in n["records"]) for rid in i["recordIds"]) for i in coverage["issues"])
            assert coverage["status"]==("Needs review" if coverage["issues"] else "No flagged coverage gaps")
            import unicodedata
            cursor=0
            for ch in para.text or "":
                width=len(ch.encode("utf-16-le"))//2
                if unicodedata.category(ch).startswith("N"):assert any(r["start"]<=cursor and r["end"]>=cursor+width for r in n["records"]+coverage["issues"])
                cursor+=width
            ids=set()
            for r in n["records"]:
                assert r["id"] not in ids;ids.add(r["id"])
                assert raw[r["start"]*2:r["end"]*2].decode("utf-16-le")==r["rawToken"]
                assert r["value"]==r["normalizedValue"] and r["sourceId"] and r["receiptDigest"] and r["unit"] and r["createdAt"]
                if r["sourceType"]=="ADMINISTRATIVE":assert r["value"] is None
                if r["sourceType"] in ("RESEARCHER_PROTOCOL","UNCLASSIFIED"):assert r["verificationState"]=="Unverified"
                if r["sourceType"]=="ANALYSIS_OUTPUT":assert any(x.get("analysisId")==r["analysisRunId"] and x.get("datasetHash")==r["datasetHash"] and x.get("resultHash")==r["receiptDigest"] for x in sec["evidenceLinks"])
            ledger.extend(n["records"])
        sections_by_draft={sec["draftId"]:(sec,exact_sections[i].text or "") for i,sec in enumerate(manifest["selectedSections"])}
        if mode=="quantitative":
            discussion_section=next(s for s in manifest["selectedSections"] if s["kind"]=="Discussion");pr=discussion_section["localDiscussionWriter"];assert pr["draftId"]==discussion_section["draftId"] and pr["scientificApproval"] is False and pr["gateway"]["promptVersion"]=="local-discussion-framing-v1" and pr["gateway"]["usage"]["totalTokens"]==pr["gateway"]["usage"]["promptTokens"]+pr["gateway"]["usage"]["outputTokens"]
            for k in ("Conclusion","Abstract"):
                sec=next(s for s in manifest["selectedSections"] if s["kind"]==k);proof=sec["localDownstreamWriter"];assert proof["draftId"]==sec["draftId"] and proof["scientificApproval"] is False and proof["gateway"]["promptVersion"]=="local-"+k.lower()+"-framing-v1" and proof["gateway"]["usage"]["totalTokens"]==proof["gateway"]["usage"]["promptTokens"]+proof["gateway"]["usage"]["outputTokens"]


        traced=[]
        for sec in manifest["selectedSections"]:
            for record in sec["numericEvidence"]["records"]:
                if record["sourceType"]!="REVIEWED_DRAFT_EXCERPT":continue
                hops=record.get("transitiveChain") or []
                if not hops:
                    assert record["verificationState"]=="Unverified"
                    continue
                current=record
                for hop in hops:
                    upstream,upstream_text=sections_by_draft[hop["draftId"]]
                    assert upstream["draftDigest"]==hop["draftDigest"] and upstream["reviewDigest"]==hop["reviewDigest"]
                    prior=next(r for r in upstream["numericEvidence"]["records"] if r["id"]==hop["recordId"])
                    raw=upstream_text.encode("utf-16-le")
                    assert raw[hop["recordStart"]*2:hop["recordEnd"]*2].decode("utf-16-le")==current["rawToken"]==prior["rawToken"]
                    assert hop["excerptStart"]<=hop["recordStart"]<hop["recordEnd"]<=hop["excerptEnd"] and prior["start"]==hop["recordStart"] and prior["end"]==hop["recordEnd"]
                    assert current["value"]==prior["value"] and current["unit"]==prior["unit"] and current["receiptDigest"]==prior["receiptDigest"] and current["sourceId"]==prior["sourceId"] and current.get("fieldPath")==prior.get("fieldPath")
                    assert (prior["verificationState"]=="Verified" or current["verificationState"]=="Unverified")
                    assert len(hop["recordDigest"])==len(hop["ledgerDigest"])==64
                    current=prior
                assert current["sourceType"]==record["originSourceType"]
                traced.append(record)
        if mode=="quantitative":
            known=[r for r in ledger if r.get("fieldPath")=="numericResults.meanDifference"]
            assert known and all(r["unit"]=="points" and r["unitBasis"]=="Researcher-reported" and len(r["unitDeclarationDigest"])==64 and r["unitInputs"]==[{"variableName":"score","unit":"points"}] for r in known)
            assert any(x.get("fieldPath")=="numericResults.meanDifference" and x.get("unitBasis")=="Researcher-reported" and x["unit"]=="points" and x.get("unitDeclarationDigest")==known[0]["unitDeclarationDigest"] for x in traced)
            check("actual reported unit declaration linked to exact reviewed numeric Results and transitive manuscript fields",True)
        if mode=="quantitative":
            assert any(x["originSourceType"]=="ANALYSIS_OUTPUT" and x.get("fieldPath") and x["verificationState"]=="Verified" for x in traced)
            assert any(x["originSourceType"]=="ANALYSIS_OUTPUT" and len(x["transitiveChain"])>=2 for x in traced)
            check("actual quantitative review archive exact multi-hop field and immutable upstream excerpt lineage without numeric Unit substitution",True)

        if mode=="quantitative":
            assert any(r["value"]==12 and r["sourceType"]=="VERIFIED_SOURCE" and r["evidencePassageId"] for r in ledger)
            assert any(r["sourceType"]=="ANALYSIS_OUTPUT" for r in ledger)
            computed=[r for r in ledger if r.get("fieldPath")]
            for f in ("n1","n2","mean1","mean2","meanDifference","t","df","pValue","ciLower","ciUpper"):
                assert any(r["fieldPath"]=="numericResults."+f and r["verificationState"]=="Verified" and r["measure"] and r["planHash"] and r["algorithmVersion"] for r in computed),f
            assert any(r["fieldPath"]=="parameters.interval" and r["rawToken"]=="95%" and r["unit"]=="Percent" for r in computed)
            assert all(r["verificationState"]=="Unverified" for r in ledger if r["sourceType"]=="ANALYSIS_OUTPUT" and not r.get("fieldPath"))
            check("actual quantitative archive numeric Results each named comparison field, exact receipt, measure and unit bound",True)

        if mode=="systematic":assert any(r["sourceType"]=="SYSTEMATIC_FLOW" for r in ledger)
        assert "exactPassage" not in json.dumps(manifest)
        check("actual "+mode+" six-section numeric ledger exact byte-offset context and immutable reviewed receipt binding",True)
        norm=lambda v:" ".join(v.split())
        assert len(exact_sections)==6 and all(norm(p.text or "") in norm(text) for p in exact_sections)
        assert all(s["textSha256"] in text and s["textSha256"] in tex for s in manifest["selectedSections"])
        assert all(m["key"] in text and m["key"] in tex for m in gov["citationMapping"])
        def latex_escape(v):
            mapping={"\\":r"\textbackslash{}","{":r"\{","}":r"\}","$":r"\$","&":r"\&","#":r"\#","%":r"\%","_":r"\_","^":r"\textasciicircum{}","~":r"\textasciitilde{}","<":r"\textless{}",">":r"\textgreater{}"}
            return "".join(mapping.get(c,c) for c in v)
        for section in exact_sections:
            expected_lines=re.split(r"\r\n|\r|\n",section.text or "")
            assert all(latex_escape(line)+r"\par" in tex for line in expected_lines)
        check("actual "+mode+" DOCX and LaTeX exact reviewed section text and citation mapping",True)
        # Independent parsing, preserving exact DOI/source identities and text hashes.
        expected={x["doi"].lower():x for s in manifest["selectedSections"] for x in s["citations"]}
        ris=archive.read("references-REVIEW-ONLY.ris").decode()
        ris_records=[];rec=None
        for line in ris.splitlines():
            if not line:continue
            match=re.fullmatch(r"([A-Z0-9]{2})  -(?: (.*))?",line);assert match,line
            tag,value=match.group(1),match.group(2) or ""
            if tag=="TY":assert rec is None and value=="GEN";rec={}
            elif tag=="ER":assert rec is not None and "DO" in rec;ris_records.append(rec);rec=None
            else:assert rec is not None;rec.setdefault(tag,[]).append(value)
        assert rec is None and len(ris_records)==len(expected)
        csl=json.loads(archive.read("references-CSL-REVIEW-ONLY.json"))
        assert len(csl)==len(expected) and {c["DOI"].lower() for c in csl}==set(expected)
        assert {r["DO"][0].lower() for r in ris_records}==set(expected)
        for c in csl:
            exact=expected[c["DOI"].lower()]
            assert c["type"]=="document" and c["title"]==exact["title"] and c.get("author",[])==[{"literal":a} for a in exact["authors"]]
            if exact.get("year"):assert c["issued"]["date-parts"]==[[exact["year"]]]
            else:assert "issued" not in c
        xmlbytes=archive.read("manuscript-REVIEW-ONLY.xml");assert b"<!DOCTYPE" not in xmlbytes
        jats=ET.fromstring(xmlbytes);assert jats.tag=="article"
        assert len(jats.findall(".//p[@content-type='reviewed-section-text']"))==6
        assert sorted(hashlib.sha256((p.text or "").encode()).hexdigest() for p in jats.findall(".//p[@content-type='reviewed-section-text']"))==sorted(s["textSha256"] for s in manifest["selectedSections"])
        refs={r.attrib["id"]:r.find(".//pub-id").text.lower() for r in jats.findall(".//ref-list/ref")}
        assert set(refs.values())==set(expected) and all(x.attrib["rid"] in refs for x in jats.findall(".//xref[@ref-type='bibr']"))
        assert not jats.findall(".//email") and not jats.findall(".//journal-title")
        assert index["formatValidation"]["jats"]=={"structure":"Structural Check Passed","schema":"Validator Not Configured","publicationReady":False}
        assert b"NOT FOR SUBMISSION" in xmlbytes
        for forbidden in [b"score,group",b"Synthetic contradictory tool statement.",b"uat-other@example.invalid"]:
            assert forbidden not in xmlbytes
        assert (b"Synthetic supportive tool statement." in xmlbytes)==(mode=="qualitative")
        if mode=="qualitative":
            qa=next(sec for sec in manifest["selectedSections"] if sec["kind"]=="Results")["evidenceLinks"][0]["syntheticQuote"]
            literal="Synthetic supportive tool statement.";ref=next(sec for sec in manifest["selectedSections"] if sec["kind"]=="Results")
            assert qa["quoteHash"]==hashlib.sha256(literal.encode()).hexdigest()==qa["locator"]["sha256"] and qa["locator"]["passageId"]=="p1" and qa["role"]=="Support" and qa["reviewOnly"] and not qa["scientificApproval"] and qa["approvalId"].startswith("qualquote-")
            assert literal not in json.dumps(manifest) and literal in archive.read("manuscript-REVIEW-ONLY.md").decode() and literal in tex and literal in text
            assert all(literal not in archive.read(n).decode("utf-8",errors="ignore") for n in names if n.endswith((".json",".bib",".ris")))
            assert b"Synthetic Public fixture quotation" in xmlbytes
            check("actual exact authorized synthetic quotation in manuscript formats and immutable source SHA/locator, no nonselected negative passage or raw metadata",True)
        check("actual "+mode+" RIS parsed, CSL literal records, JATS parsed exact six section SHA and bound xrefs; no schema claim",True)
        # Actual local BibTeX parser with a minimal test-only style, no external files.
        # Full XeLaTeX distribution is optional; cannot claim render when article/fontspec absent.
        with tempfile.TemporaryDirectory(prefix="ilmora-review-format-") as d:
            d=pathlib.Path(d)
            for fn in ["manuscript-REVIEW-ONLY.tex","references-REVIEW-ONLY.bib"]: (d/fn).write_bytes(archive.read(fn))
            (d/"fixture-check.aux").write_text("\\citation{*}\n\\bibstyle{fixture-check}\n\\bibdata{references-REVIEW-ONLY}\n")
            (d/"fixture-check.bst").write_text("ENTRY { title doi author year howpublished } {} {}\nFUNCTION {misc} { cite$ write$ newline$ title write$ newline$ doi write$ newline$ }\nREAD\nITERATE {call.type$}\n")
            p=subprocess.run(["bibtex","fixture-check"],cwd=d,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,timeout=15)
            assert p.returncode==0,p.stdout
            assert expected_doi in (d/"fixture-check.bbl").read_text()
            if mode=="systematic":assert all(x in (d/"fixture-check.bbl").read_text() for x in expected_dois)
            if shutil.which("xelatex") and shutil.which("kpsewhich") and all(subprocess.run(["kpsewhich",x],capture_output=True).returncode==0 for x in ["article.cls","fontspec.sty","plain.bst"]):
                for cmd in [["xelatex","-no-shell-escape","-interaction=nonstopmode","-halt-on-error","manuscript-REVIEW-ONLY.tex"],["bibtex","manuscript-REVIEW-ONLY"],["xelatex","-no-shell-escape","-interaction=nonstopmode","-halt-on-error","manuscript-REVIEW-ONLY.tex"]]:
                    p=subprocess.run(cmd,cwd=d,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,timeout=30);assert p.returncode==0,p.stdout
                assert (d/"manuscript-REVIEW-ONLY.pdf").stat().st_size>0
                print("Actual local XeLaTeX compiled "+mode,flush=True)
            else:print("LaTeX structural validation only; local full TeX classes/packages unavailable",flush=True)
    check("actual "+mode+" review ZIP CRC, exact hashes, DOCX XML, BibTeX parse, LaTeX structure and governance Hold",True)
    return index
def verify_all_direct_formats(page,region,mode):
    import zipfile,io,xml.etree.ElementTree as ET
    with zipfile.ZipFile(OUT/f"{mode}-review-package.zip") as archive:
        cases=[("manuscript-REVIEW-ONLY.md","Download review manuscript (.md)"),("manifest-REVIEW-ONLY.json","Download review manifest (.json)"),("manuscript-REVIEW-ONLY.docx","Download review DOCX"),("references-REVIEW-ONLY.bib","Download review BibTeX"),("manuscript-REVIEW-ONLY.tex","Download review LaTeX"),("references-REVIEW-ONLY.ris","Download review RIS"),("references-CSL-REVIEW-ONLY.json","Download review CSL JSON"),("manuscript-REVIEW-ONLY.xml","Download review JATS XML")]
        for name,button in cases:
            with page.expect_download(timeout=60000) as item:region.get_by_role("button",name=button,exact=True).click()
            path=OUT/(mode+"-direct-"+name);item.value.save_as(str(path));actual=path.read_bytes();expected=archive.read(name)
            if name.endswith(".docx"):
                with zipfile.ZipFile(io.BytesIO(actual)) as doc,zipfile.ZipFile(io.BytesIO(expected)) as earlier:
                    assert doc.testzip() is None and ET.tostring(ET.fromstring(doc.read("word/document.xml")))==ET.tostring(ET.fromstring(earlier.read("word/document.xml")))
            else:assert actual==expected,(mode,name)
        check("actual "+mode+" all eight standalone non-PDF files match independently parsed archive content",True)

def check_export_receipt(page,project,archive_path,selected=False):
    import zipfile
    with zipfile.ZipFile(archive_path) as archive:
        manifest_bytes=archive.read("archive-manifest-REVIEW-ONLY.json");index=json.loads(manifest_bytes)
    receipt=api(page,project,"publication/export-job-inspect",{"exportId":index["exportId"]})
    job=receipt["job"]
    assert receipt["historicalOnly"] and not receipt["publicationReady"] and not job["deliveryConfirmed"] and job["status"]=="Generated review-only bytes"
    assert job["archive"]["sha256"]==hashlib.sha256(pathlib.Path(archive_path).read_bytes()).hexdigest() and job["archive"]["size"]==pathlib.Path(archive_path).stat().st_size
    assert job["archiveManifest"]["sha256"]==hashlib.sha256(manifest_bytes).hexdigest() and job["archiveManifest"]["size"]==len(manifest_bytes)
    assert all(job[k]==v for k,v in index.items()) and job["projectId"]==project and len(job["selectedArtifactIds"])==(1 if selected else 0)
    assert hashlib.sha256(json.dumps(job,sort_keys=True,ensure_ascii=False,separators=(",",":")).encode()).hexdigest()==receipt["jobDigest"]
    assert "contentBase64" not in json.dumps(receipt) and "score,group" not in json.dumps(receipt)
    check("actual immutable generated review archive receipt exact manifest and ZIP SHA/size",True)
    return index,receipt

def check_preflight(page,project,body,label,expected):
    report=api(page,project,"publication/submission-preflight",body)
    gates={g["category"]:g for g in report["gates"]}
    assert set(gates)=={"citation-validity","analysis-approval","applicable-ethics","author-reviewer-signoff","demo-contamination"}
    assert all(gates[k]["state"]==v for k,v in expected.items()),(label,gates)
    assert report["packageId"]==body["packageId"] and report["packageDigest"]==body["packageDigest"] and report["projectId"]==project
    assert report["publicationReady"] is False and report["submissionEnabled"] is False and report["releaseAuthorized"] is False and "files" not in report and "exactPassage" not in json.dumps(report)
    value={k:v for k,v in report.items() if k!="reportDigest"}
    assert hashlib.sha256(json.dumps(value,sort_keys=True,ensure_ascii=False,separators=(",",":")).encode()).hexdigest()==report["reportDigest"]
    denied=api(page,project,"publication/submission-export",body,403)
    assert "files" not in denied and "disabled" in denied["error"].lower()
    check(label,True)
    return report,gates

def version(page,project=OWNER):
    p=page.evaluate("""async id=>{const {getProjectById}=await import('/src/lib/projectService.ts');const p=await getProjectById(id,true);return p?{version:p.version||1,revision:p.trustedTransitionIntegrity?.revision||0}:null;}""",project)
    assert p
    return {"expectedVersion":p["version"],"expectedRevision":p["revision"]}
def await_saved_project(page,project_id,predicate):
    # Poll actual resolved SDK reads, not a Promise returned to JS waitForFunction.
    for attempt in range(60):
        current=page.evaluate("""async id=>{const {getProjectById}=await import('/src/lib/projectService.ts');return await getProjectById(id,true);}""",project_id)
        if current and predicate(current):return current
        page.wait_for_timeout(500)
    raise AssertionError("Exact saved project readback not observed")
def open_project(page,title):
    page.get_by_role("button",name="My Projects",exact=True).click()
    expect(page.get_by_role("heading",name=title,exact=True)).to_be_visible(timeout=20000)
    row=page.get_by_role("heading",name=title,exact=True).locator("xpath=../..").locator("xpath=..")
    # The fixture title is unique inside its project row.
    row.get_by_role("button",name="Open",exact=True).click(timeout=20000)
    expect(page.get_by_text(title,exact=True).first).to_be_visible(timeout=15000)
    page.wait_for_timeout(1500)
def signin(page,email,title):
    page.goto(BASE,wait_until="domcontentloaded")
    page.get_by_role("button",name="Sign In",exact=True).first.click(timeout=30000)
    dialog=page.get_by_role("dialog")
    dialog.get_by_placeholder("researcher@university.edu").fill(email)
    if email.startswith("uat-owner") and not os.environ.get("TEHQIQ_UAT_CONCURRENCY_ONLY"):
        dialog.locator("input[type=password]").fill("Synthetic-deliberately-invalid-password")
        dialog.get_by_role("button",name="Sign In",exact=True).click()
        expect(dialog.locator('[data-operation-state="Failed"]')).to_be_visible(timeout=30000)
        expect(dialog.locator('[data-operation-state="Completed"]')).to_have_count(0)
        check("actual emulator invalid sign-in displays failed, then permits authorized retry",True)
    dialog.locator("input[type=password]").fill("Synthetic-test-password-2026")
    dialog.get_by_role("button",name="Sign In",exact=True).click()
    expect(dialog).not_to_be_visible(timeout=30000)
    page.wait_for_function("""async()=>{const m=await import('/src/lib/firebase.ts');return !!m.getFirebaseServices().auth.currentUser;}""",timeout=20000)
    check("actual browser email/password sign-in "+email.split("@")[0],True)
    open_project(page,title)
def route_guard(route):
    u=urlparse(route.request.url)
    if u.scheme in ("http","https","ws","wss") and u.hostname not in ("127.0.0.1","localhost","::1"):
        blocked.append(u.hostname)
        route.abort()
    else: route.continue_()
def ui_literature(page,project,title,claims):
    page.goto(BASE+"/#step-1",wait_until="domcontentloaded");page.reload(wait_until="domcontentloaded")
    page.wait_for_function("""async()=>{const m=await import('/src/lib/firebase.ts');return !!m.getFirebaseServices().auth.currentUser;}""",timeout=20000)
    open_project(page,title);page.goto(BASE+"/#step-4",wait_until="domcontentloaded")
    panel=page.get_by_role("region",name="Governed manuscript drafting")
    expect(panel).to_be_visible(timeout=30000)
    for sid in ["sec-1","sec-3","sec-4","sec-5","sec-6"]:
        panel.get_by_label("Manuscript section").select_option(sid)
        expect(panel.get_by_text("Section not available in literature drafting:",exact=False)).to_be_visible()
        assert panel.get_by_role("button",name="Assemble exact draft").count()==0
    panel.get_by_label("Manuscript section").select_option("sec-2")
    expect(panel.get_by_role("button",name="Assemble exact draft")).to_be_disabled()
    for claim in claims:
        panel.get_by_text(claim,exact=True).locator("xpath=..").get_by_role("checkbox").check()
    expect(panel.get_by_role("button",name="Assemble exact draft")).to_be_disabled()
    panel.get_by_label("I selected exact approved claims",exact=False).check()
    panel.get_by_role("button",name="Assemble exact draft").click()
    expect(panel.get_by_text("Exact literature claim draft saved.",exact=False)).to_be_visible(timeout=30000)
    did=panel.get_by_label("Recover draft ID").input_value()
    panel.get_by_label("I independently reviewed the exact draft",exact=False).check()
    panel.get_by_label("Review rationale").fill("Synthetic exact literature source and draft reviewed.")
    failed_ui(page,panel,panel.get_by_role("button",name="Record independent review"),"manuscript/review",200,{"status":"ok"})
    panel.get_by_role("button",name="Record independent review").click()
    expect(panel.get_by_text("Disposition: Reviewed",exact=False)).to_be_visible(timeout=30000)
    result=api(page,project,"manuscript/inspect",{"draftId":did})
    check("actual "+title+" Introduction UI exact claims only; five other section selectors deny legacy literature injection",result["current"] and result["draft"]["claimIds"]==claims and result["review"]["manuscriptApproved"] is False)
    return result

def ui_results(page,project,approval):
    page.goto(BASE+"/#step-7",wait_until="domcontentloaded")
    panel=page.get_by_role("region",name="Governed Results drafting")
    expect(panel).to_be_visible(timeout=30000)
    expect(panel.get_by_role("button",name="Assemble Results draft")).to_be_disabled()
    panel.get_by_label("Recover approved wording ID").fill("resultapproval-"+"0"*48)
    panel.get_by_role("button",name="Recover wording").click()
    expect(panel.get_by_role("alert")).to_be_visible(timeout=30000)
    panel.get_by_label("Recover approved wording ID").fill(approval)
    panel.get_by_role("button",name="Recover wording").click()
    expect(panel.get_by_text("Exact approved wording recovered.",exact=True)).to_be_visible(timeout=30000)
    panel.get_by_label("Results section").select_option("sec-4")
    expect(panel.get_by_role("button",name="Assemble Results draft")).to_be_disabled()
    panel.get_by_label("I confirm exact approved analysis wording",exact=False).check()
    panel.get_by_role("button",name="Assemble Results draft").click()
    expect(panel.get_by_text("Literal Results draft saved.",exact=False)).to_be_visible(timeout=30000)
    did=panel.get_by_label("Recover Results draft ID").input_value()
    panel.get_by_label("I separately reviewed exact Results wording",exact=False).check()
    panel.get_by_label("Results review rationale").fill("Synthetic exact computed result and origin separately reviewed.")
    panel.get_by_role("button",name="Record Results review").click()
    expect(panel.get_by_text("Disposition: Reviewed",exact=False)).to_be_visible(timeout=30000)
    result=api(page,project,"analysis/result-inspect",{"draftId":did})
    check("actual Results UI rejects unknown approval, requires exact reviewed wording and synthetic label",result["current"] and result["draft"]["approvalIds"]==[approval] and "Synthetic input fixture only" in result["draft"]["text"] and result["review"]["manuscriptApproved"] is False)
    return result
def test_document_ingestion(a,b):
    import fitz
    a.goto(BASE+"/#step-5",wait_until="domcontentloaded")
    panel=a.get_by_role("region",name="Research document intake")
    d=fitz.open();p=d.new_page();p.insert_text((72,72),"Synthetic local document intake fixture.");pdf=d.tobytes();d.close()
    cases=[("paper.pdf","application/pdf",pdf,"PDF","Parsed"),("paper.docx","application/vnd.openxmlformats-officedocument.wordprocessingml.document",b"PK synthetic classification only","DOCX","Unsupported"),("slides.pptx","application/vnd.openxmlformats-officedocument.presentationml.presentation",b"PK synthetic classification only","PPTX","Unsupported"),("data.xls","application/vnd.ms-excel",b"synthetic classification only","Spreadsheet","Unsupported"),("data.xlsx","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",b"PK synthetic classification only","Spreadsheet","Unsupported"),("data.csv","text/csv",b"score,group\n1,A\n2,B","Delimited Data","Parsed"),("data.tsv","text/tab-separated-values",b"score\tgroup\n1\tA\n2\tB","Delimited Data","Parsed"),("data.json","application/json",b'[{"score":1,"group":"A"}]',"JSON","Parsed"),("note.txt","text/plain",b"Synthetic paragraph","Plain Text","Parsed"),("note.md","text/markdown",b"# Synthetic heading","Markdown","Parsed"),("paper.tex","application/x-tex",b"\\section{Synthetic}","TeX","Parsed"),("image.png","image/png",b"synthetic image classification only","Image","Unsupported"),("audio.wav","audio/wav",b"synthetic audio classification only","Audio","Unsupported"),("video.mp4","video/mp4",b"synthetic video classification only","Video","Unsupported"),("unknown.bin","application/octet-stream",b"synthetic unknown","Unsupported","Unsupported"),("broken.pdf","application/pdf",b"not a pdf","PDF","Failed"),("empty.txt","text/plain",b"","Plain Text","Requires Review")]
    for filename,mime,blob,category,status in cases:
        panel.get_by_label("Research document file").set_input_files({"name":filename,"mimeType":mime,"buffer":blob})
        button=panel.get_by_role("button",name="Route and preview file");expect(button).to_be_disabled()
        panel.get_by_role("checkbox").check();button.click()
        expect(panel.get_by_text(category+": "+status,exact=True)).to_be_visible(timeout=30000)
        expect(panel.get_by_text("SHA-256: "+hashlib.sha256(blob).hexdigest())).to_be_visible()
        expect(panel.get_by_text("source bytes not saved.",exact=False)).to_be_visible()
        check("actual owner file routing "+filename+" → "+status,True)
    body={"filename":"test.txt","mimeType":"text/plain","contentBase64":base64.b64encode(b"synthetic").decode(),"rightsConfirmed":True}
    api(b,OWNER,"document-ingestion",body,403);api(a,OWNER,"document-ingestion",dict(body,rightsConfirmed=False),400);api(a,OWNER,"document-ingestion",dict(body,mimeType="image/png"),415)
    a.goto(BASE+"/#step-1",wait_until="domcontentloaded")
def test_sensitive_integrity(a,b):
    probe="uat-integrity-probe";sealed="uat-concurrency-project"
    cases=[("SOURCE_VERIFIED","sources",[{"id":"probe-source","title":"Synthetic forged source","authors":["Fixture"],"year":2026,"journalOrVenue":"Fixture journal","documentType":"Article","peerReviewStatus":"Unknown","verificationState":"Verified","state":"Metadata Verified","tags":[]}]),("CLAIM_VERIFIED","claims",[{"id":"probe-claim","state":"Verified","verificationStatus":"Verified","isResearcherApproved":True}]),("DATASET_APPROVED","datasets",[{"id":"probe-dataset","state":"Approved for Analysis","fileHash":"a"*64}]),("ANALYSIS_APPROVED_FOR_MANUSCRIPT","analysisOutputs",[{"id":"probe-output","state":"Approved for Manuscript","isApproved":True}]),("MANUSCRIPT_LOCKED","sections",[{"id":"probe-section","state":"Locked","status":"Approved","title":"Synthetic"}]),("ETHICS_APPROVED","ethicsInfo",{"approvalState":"Approved","approvalRequired":True,"consentObtained":True}),("AUTHOR_SIGNED_OFF","authors",[{"id":"probe-author","finalApproval":True}]),("SUBMISSION_READY","submissionState","Submission Ready")]
    def direct(page,pid,field,value,restore=None):
        return page.evaluate("""async ({pid,field,value,restore})=>{const {getFirebaseServices}=await import('/src/lib/firebase.ts');const u=getFirebaseServices().auth.currentUser,headers={Authorization:'Bearer '+await u.getIdToken(),'Content-Type':'application/json'},base='http://127.0.0.1:8080/v1/projects/demo-tehqiq/databases/(default)/documents/projects/'+pid;const read=await fetch(base,{headers});if(!read.ok)throw Error('Synthetic probe read failed');const fields=(await read.json()).fields,v=Number(fields.version.integerValue);const val=x=>x===null?{nullValue:null}:typeof x==='boolean'?{booleanValue:x}:typeof x==='number'?(Number.isInteger(x)?{integerValue:String(x)}:{doubleValue:x}):typeof x==='string'?{stringValue:x}:Array.isArray(x)?{arrayValue:{values:x.map(val)}}:{mapValue:{fields:Object.fromEntries(Object.entries(x).map(([k,z])=>[k,val(z)]))}};const q=new URLSearchParams();q.append('updateMask.fieldPaths',field);q.append('updateMask.fieldPaths','version');const next={version:{integerValue:String(v+1)}};if(restore!==null){if(restore.present)next[field]=restore.raw;}else next[field]=val(value);const r=await fetch(base+'?'+q,{method:'PATCH',headers,body:JSON.stringify({fields:next})});return {status:r.status,previous:{present:Object.hasOwn(fields,field),raw:fields[field]??null},version:v};}""",{"pid":pid,"field":field,"value":value,"restore":restore})
    for kind,field,value in cases:
        for page in [a,b]:
            attempt=direct(page,sealed,field,value);assert attempt["status"]==403,(kind,attempt["status"])
        api(a,sealed,"transitions",{"transitionType":kind,"entityId":"probe","rationale":"Synthetic forged legacy action.","evidenceIds":[],"expectedRevision":1},409)
    check("actual sealed project owner/coauthor direct SDK/REST all eight privileged category attempts denied; legacy API all eight denied",True)
    api(b,probe,"trusted-integrity",None,403)
    open_project(a,"UAT Synthetic Integrity Probe");a.goto(BASE+"/#step-1",wait_until="domcontentloaded")
    diag=a.get_by_role("region",name="Current project integrity")
    diag.get_by_role("button",name="Check trusted integrity").click()
    expect(diag.get_by_text("Clean unsealed draft",exact=True)).to_be_visible(timeout=30000)
    for kind,field,value in cases:
        attempt=direct(a,probe,field,value)
        if kind in ["ETHICS_APPROVED","SUBMISSION_READY"]:
            assert attempt["status"]==403,(kind,attempt["status"])
            assert api(a,probe,"trusted-integrity")["assessment"]["valid"]
            continue
        # Firestore cannot iterate arbitrary legacy arrays. A permitted writer may
        # write a draft field; exact trusted server guard must detect and deny it.
        assert attempt["status"]==200,(kind,attempt["status"])
        result=api(a,probe,"trusted-integrity");assert result["assessment"]["valid"] is False and result["assessment"]["categories"]==[kind],(kind,result)
        failed=api(a,probe,"analysis/inspect",{"id":"analysis-"+"a"*48},403);assert "integrity" in failed["error"].lower()
        if kind=="SOURCE_VERIFIED":
            diag.get_by_role("button",name="Check trusted integrity").click()
            expect(diag.get_by_text("Server project version changed.",exact=False)).to_be_visible(timeout=30000)
            open_project(a,"UAT Owner Synthetic Research")
            open_project(a,"UAT Synthetic Integrity Probe");a.goto(BASE+"/#step-1",wait_until="domcontentloaded")
            diag=a.get_by_role("region",name="Current project integrity");diag.get_by_role("button",name="Check trusted integrity").click()
            expect(diag.get_by_text("Privileged history untrusted",exact=True)).to_be_visible(timeout=30000)
            expect(diag.get_by_text("Source/evidence verification: untrusted flag")).to_be_visible()
            expect(diag.get_by_text("Trusted operations are blocked.",exact=False)).to_be_visible()
            check("actual dashboard detects persisted unsealed direct forged source flag and warns before trusted operations",True)
        restored=direct(a,probe,field,None,attempt["previous"]);assert restored["status"]==200
        assert api(a,probe,"trusted-integrity")["assessment"]["valid"]
    check("actual unsealed six direct array flag mutations detectable across exact categories, protected routes fail; ethics and submission rejected at rules",True)
    open_project(a,"UAT Owner Synthetic Research")
def run_concurrency(a,b,browser):
    # Dedicated same-project two-tab owner and authorized collaborator autosave tests.
    CID="uat-concurrency-project";CT="UAT Shared Synthetic Concurrency"; topic="e.g., Application of Machine Learning in Academic Writing Verification"
    a.goto(BASE+"/#step-1",wait_until="domcontentloaded");open_project(a,CT)
    b.goto(BASE+"/#step-1",wait_until="domcontentloaded");open_project(b,CT)
    tabctx=browser.new_context(viewport={"width":1400,"height":1000});tabctx.route("**/*",route_guard);tab=tabctx.new_page();signin(tab,"uat-owner@example.invalid",CT)
    origin=await_saved_project(a,CID,lambda p:p.get("version")==1);seal=origin["trustedTransitionIntegrity"];locked=origin["sections"][0];dataset=origin["datasets"][0]
    a.get_by_placeholder(topic).fill("Owner first committed edit");expect(a.get_by_text("Saving...",exact=True)).to_be_visible()
    first=await_saved_project(a,CID,lambda p:p.get("canvas",{}).get("broadTopic")=="Owner first committed edit")
    expect(a.get_by_text(re.compile(r"^Saved \(")).first).to_be_visible(timeout=30000)
    tab.get_by_placeholder(topic).fill("Stale same-owner tab edit");expect(tab.get_by_text("Version Conflict",exact=True)).to_be_visible(timeout=30000)
    expect(tab.get_by_placeholder(topic)).to_have_value("Stale same-owner tab edit")
    assert await_saved_project(a,CID,lambda p:True)["version"]==first["version"]
    check("same-owner two live tabs conflict without overwrite, unsaved local edit retained",True)
    def reload_conflict(page,expected):
        page.once("dialog",lambda d:d.accept());page.get_by_role("button",name="Discard local edits and reload").click()
        expect(page.get_by_placeholder(topic)).to_have_value(expected,timeout=30000)
        expect(page.get_by_text(re.compile(r"^Saved \(")).first).to_be_visible(timeout=30000)
    reload_conflict(tab,"Owner first committed edit")
    tabctx.set_offline(True);tab.get_by_placeholder(topic).fill("Offline conflicting edit");expect(tab.get_by_text("Offline",exact=True)).to_be_visible(timeout=30000)
    a.get_by_placeholder(topic).fill("Owner newer online edit")
    second=await_saved_project(a,CID,lambda p:p.get("canvas",{}).get("broadTopic")=="Owner newer online edit")
    tabctx.set_offline(False);expect(tab.get_by_text("Version Conflict",exact=True)).to_be_visible(timeout=30000)
    expect(tab.get_by_placeholder(topic)).to_have_value("Offline conflicting edit")
    assert await_saved_project(a,CID,lambda p:True)["version"]==second["version"]
    check("actual browser offline/reconnect refuses blind overwrite of newer remote edit",True)
    reload_conflict(tab,"Owner newer online edit")
    tabctx.set_offline(True);tab.get_by_placeholder(topic).fill("Offline nonconflicting edit");expect(tab.get_by_text("Offline",exact=True)).to_be_visible(timeout=30000)
    tabctx.set_offline(False);third=await_saved_project(a,CID,lambda p:p.get("canvas",{}).get("broadTopic")=="Offline nonconflicting edit")
    expect(tab.get_by_text(re.compile(r"^Saved \(")).first).to_be_visible(timeout=30000)
    check("actual offline nonconflicting draft reconnects and server acknowledges exact next version",third["version"]==second["version"]+1)
    b.get_by_placeholder(topic).fill("Stale collaborator edit")
    expect(b.get_by_text("Version Conflict",exact=True)).to_be_visible(timeout=30000)
    reload_conflict(b,"Offline nonconflicting edit")
    b.get_by_placeholder(topic).fill("Coauthor saved edit")
    fourth=await_saved_project(a,CID,lambda p:p.get("canvas",{}).get("broadTopic")=="Coauthor saved edit")
    expect(b.get_by_text(re.compile(r"^Saved \(")).first).to_be_visible(timeout=30000)
    assert fourth["version"]==third["version"]+1 and fourth["trustedTransitionIntegrity"]==seal and fourth["sections"][0]==locked and fourth["datasets"][0]==dataset
    # Real browser SDK transaction/direct rules checks, no forged approvals or role.
    checks=b.evaluate("""async id=>{
      const {getFirebaseServices}=await import('/src/lib/firebase.ts');const {getProjectById,saveProjectToFirestore}=await import('/src/lib/projectService.ts');
      const u=getFirebaseServices().auth.currentUser,p=await getProjectById(id,true),stale=await saveProjectToFirestore({...p,version:p.version-1,title:"Stale service mutation"},u.uid,u.email,p.version-1);
      const locked=await saveProjectToFirestore({...p,sections:[{...p.sections[0],content:"Forged locked text"},...p.sections.slice(1)]},u.uid,u.email,p.version);
      const url="http://127.0.0.1:8080/v1/projects/demo-tehqiq/databases/(default)/documents/projects/"+id,headers={Authorization:"Bearer "+await u.getIdToken(),"Content-Type":"application/json"};
      const val=x=>x===null?{nullValue:null}:typeof x==="boolean"?{booleanValue:x}:typeof x==="number"?Number.isInteger(x)?{integerValue:String(x)}:{doubleValue:x}:typeof x==="string"?{stringValue:x}:Array.isArray(x)?{arrayValue:{values:x.map(val)}}:{mapValue:{fields:Object.fromEntries(Object.entries(x).filter(([k,v])=>v!==undefined).map(([k,v])=>[k,val(v)]))}};
      const denied=[];
      for(const patch of [{version:p.version,title:"Unversioned stale patch"},{version:p.version+1,members:{...p.members,[u.uid]:"Owner"}},{version:p.version+1,datasets:[{...p.datasets[0],fileHash:"forged"}]},{version:p.version+1,sections:[{...p.sections[0],content:"forged"},...p.sections.slice(1)]}]){
       const params=new URLSearchParams();Object.keys(patch).forEach(k=>params.append("updateMask.fieldPaths",k));
       const r=await fetch(url+"?"+params,{method:"PATCH",headers,body:JSON.stringify({fields:Object.fromEntries(Object.entries(patch).map(([k,v])=>[k,val(v)]))})});denied.push(r.status===403);
      }
      const h=await fetch(url+"/versions",{headers});if(!h.ok)throw Error("Authenticated version history unavailable: "+h.status);
      const docs=(await h.json()).documents||[];
      return {stale:stale.conflict,locked:locked.conflict,denied,versions:docs.map(x=>Number(x.fields.version.integerValue)).sort((a,b)=>a-b),actors:docs.map(x=>x.fields.createdByUid.stringValue)};
    }""",CID)
    check("authorized collaborator next version, immutable seal/dataset/section, stale/direct forged writes denied and exact monotonic version snapshots",checks["stale"] and checks["locked"] and all(checks["denied"]) and checks["versions"]==[2,3,4,5] and "uat-other-synthetic" in checks["actors"])
    tabctx.close()

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("TEHQIQ_UAT_CHROMIUM","/usr/bin/chromium"),headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(viewport={"width":1400,"height":1000},accept_downloads=True);ctx.route("**/*",route_guard)
    otherctx=browser.new_context(viewport={"width":1400,"height":1000},accept_downloads=True);otherctx.route("**/*",route_guard)
    a=ctx.new_page();b=otherctx.new_page()
    try:
        signin(a,"uat-owner@example.invalid","UAT Owner Synthetic Research")
        signin(b,"uat-other@example.invalid","UAT Other Synthetic Research")
        if os.environ.get("TEHQIQ_UAT_CONCURRENCY_ONLY")=="1":
            run_concurrency(a,b,browser)
            print("UAT_CONCURRENCY_ONLY_PASS",flush=True)
            raise SystemExit(0)

        test_sensitive_integrity(a,b)
        test_document_ingestion(a,b)
        # Actual offline project list is unknown, not an empty workspace; reconnect and retry.
        ctx.set_offline(True)
        a.get_by_role("button",name="My Projects",exact=True).click()
        pd=a.get_by_role("dialog")
        try:
            expect(pd.get_by_text("Current project list unavailable.",exact=False)).to_be_visible(timeout=30000)
            expect(pd.get_by_text("No active projects found",exact=False)).to_have_count(0)
        finally:ctx.set_offline(False)
        pd.get_by_role("button",name="Retry project list").click()
        expect(pd.get_by_text("UAT Owner Synthetic Research",exact=True).first).to_be_visible(timeout=30000)
        a.keyboard.press("Escape")
        check("actual offline project list unknown rather than no projects; reconnect exact readback",True)
        # The legacy synthetic demo preview is visible, but cannot advertise unsafe downloads.
        a.get_by_role("button",name="Demo Project",exact=True).click();a.goto(BASE+"/#step-10",wait_until="domcontentloaded")
        expect(a.get_by_text("Legacy demo downloads are unavailable",exact=False)).to_be_visible(timeout=30000)
        check("mounted demo export preview explicitly unavailable without trusted receipts",a.get_by_role("button",name=re.compile("Export (Genuine|PDF|JATS|BibTeX|RIS|CSL)|Download (DOCX|PDF)",re.I)).count()==0)
        blocked_demo=[]
        def no_legacy_model(route):
            blocked_demo.append(route.request.url);route.fulfill(status=409,content_type="application/json",body='{"status":"failed"}')
        legacy_url=re.compile(re.escape(BASE)+r"/api/gemini/.*")
        a.route(legacy_url,no_legacy_model)
        try:
            a.get_by_role("button",name="Run Separate Reviewer Calls").click()
            expect(a.get_by_text("Demo reviewer execution unavailable:",exact=False)).to_be_visible(timeout=30000)
            a.goto(BASE+"/#step-4",wait_until="domcontentloaded")
            a.get_by_role("button",name=re.compile("Draft Full Paper with Assistant")).click()
            expect(a.get_by_text(re.compile(r"Demo batch unavailable: 0 of \d+ requested sections generated"))).to_be_visible(timeout=30000)
            a.get_by_role("button",name=re.compile("Evidence-Grounded Section Draft")).click()
            expect(a.get_by_text("Demo section AI drafting is unavailable.",exact=False)).to_be_visible(timeout=30000)
            check("obsolete client AI proposal disposition dialog and acceptance controls absent after blocked demo actions",a.get_by_role("button",name=re.compile("Accept (AI )?Proposal|Edit then Accept|Edit & Accept",re.I)).count()==0 and a.get_by_role("dialog").count()==0)
            # Synthetic demonstration section state only, never a real manuscript approval.
            for target in ["Draft","Under Review"]:
                btn=a.get_by_role("button",name="Advance to '"+target+"'",exact=True)
                if btn.count():btn.click()
            btn=a.get_by_role("button",name="Advance to 'Approved'",exact=True)
            if btn.count():
                btn.click();demo_approval=a.get_by_role("dialog",name="Scholarly approval")
                demo_approval.get_by_role("button",name="Confirm & Record Approval").click()
                expect(demo_approval).not_to_be_visible(timeout=30000)
            a.get_by_role("button",name="Advance to 'Locked'",exact=True).click()
            demo_approval=a.get_by_role("dialog",name="Scholarly approval")
            demo_approval.get_by_role("button",name="Confirm & Record Approval").click()
            expect(demo_approval.locator('[data-operation-state="Not Configured"]')).to_be_visible(timeout=30000)
            expect(demo_approval).to_be_visible()
            demo_approval.get_by_role("button",name="Cancel",exact=True).click()
            expect(demo_approval).not_to_be_visible(timeout=30000)
            check("actual demo trusted lock denied and approval dialog remains open until deliberate cancel",True)

            a.goto(BASE+"/#step-1",wait_until="domcontentloaded")
            a.get_by_role("button",name="AI Refinement").click()
            expect(a.get_by_text("Demo AI refinement is Not Configured.",exact=False)).to_be_visible(timeout=30000)
            a.goto(BASE+"/#step-5",wait_until="domcontentloaded")
            demo_methods=a.get_by_test_id("methodology-workspace")
            demo_methods.get_by_role("button",name="Request AI proposal",exact=False).first.click()
            demo_methods.get_by_role("button",name="Request AI proposal",exact=True).last.click()
            expect(demo_methods.get_by_text("Demo AI methodology is Not Configured.",exact=False)).to_be_visible(timeout=30000)
            check("actual demo single/batch drafting, peer review, intake and methodology unavailable; no fake result or legacy model request",not blocked_demo)
        finally:a.unroute(legacy_url,no_legacy_model)
        open_project(a,"UAT Owner Synthetic Research")
        # Exercise each mounted workspace at real mobile width before any data mutation.
        for step in range(1,11):
            a.goto(BASE+f"/#step-{step}",wait_until="domcontentloaded")
            expect(a.get_by_role("region",name="What to do in this workspace")).to_be_visible(timeout=15000)
            a.set_viewport_size({"width":390,"height":844})
            a.wait_for_timeout(200)
            overflow=a.evaluate("""()=>({width:document.documentElement.scrollWidth,off:[...document.querySelectorAll('main *')].filter(x=>x.getBoundingClientRect().right>innerWidth+2&&x.getBoundingClientRect().width>0).slice(0,5).map(x=>[x.tagName,x.className?.baseVal||x.className])})""")
            check("390px workspace "+str(step)+" fits",overflow["width"]<=391)
            a.screenshot(path=str(OUT/f"novice-workspace-{step}-mobile.png"),full_page=False)
            a.set_viewport_size({"width":1400,"height":1000})
        a.goto(BASE+"/#step-2",wait_until="domcontentloaded")
        catalogue=a.get_by_label("Search journal and conference catalogue")
        expect(catalogue).to_be_visible(timeout=15000)
        catalogue.fill("unlikely-unmatched-synthetic-outlet")
        expect(a.get_by_text("No matches. Try another title, publisher or category.")).to_be_visible()
        catalogue.fill("")
        header=a.get_by_role("button",name="Choose target journal or conference")
        header.focus();header.press("Enter")
        picker=a.get_by_role("region",name="Choose an outlet")
        expect(picker.get_by_label("Search outlet catalogue")).to_be_focused()
        picker.get_by_label("Search outlet catalogue").fill("unmatched-synthetic-outlet")
        expect(picker.get_by_text("0 matches",exact=True)).to_be_visible()
        a.keyboard.press("Escape");expect(header).to_be_focused();expect(picker).not_to_be_visible()
        check("Keyboard outlet selection opens search and Escape restores trigger; unknown results honest",True)
        a.goto(BASE+"/#step-1",wait_until="domcontentloaded")
        op=a.get_by_role("region",name="Operational prerequisites")
        op.get_by_role("button",name="Check operational prerequisites").click()
        expect(op.get_by_text("Production release blocked",exact=True)).to_be_visible(timeout=30000)
        expect(op.locator('[data-operational-gate="Confidential storage"]')).to_contain_text("Blocked")
        expect(op.locator('[data-operational-gate="Recovery and rollback"]')).to_contain_text("Blocked")
        opdata=api(a,OWNER,"operational-readiness",None)
        assert not opdata["ready"] and all(g["status"] in ["configured-unverified","disabled","blocked"] for g in opdata["gates"]) and len(opdata["gates"])>=12
        assert "Synthetic-test-password" not in json.dumps(opdata) and "127.0.0.1:8080" not in json.dumps(opdata)
        api(b,OWNER,"operational-readiness",None,403)
        api(a,OWNER,"publication/not-a-route",None,404);api(a,OWNER,"publication/formats",None,404)
        check("actual owner configuration-only readiness, outsider denied and unknown/wrong-method API fail JSON instead of SPA success",True)
        # Project list and SDK read are genuinely protected by Firestore rules.
        other_list=b.evaluate("""async()=>{const {getUserProjects,getProjectById}=await import('/src/lib/projectService.ts');const {getFirebaseServices}=await import('/src/lib/firebase.ts');const u=getFirebaseServices().auth.currentUser;return {ids:(await getUserProjects(u.uid)).map(p=>p.id),owner:await getProjectById('uat-owner-project',true)};}""")
        check("other account lists own and explicitly assigned projects only and cannot read owner project",set(other_list["ids"])=={OTHER,REVIEW,"uat-concurrency-project"} and other_list["owner"] is None)
        api(b,OWNER,"publication/sections",{},403);api(a,OTHER,"publication/sections",{},403)
        check("two distinct authenticated HTTP users denied cross-project operations",True)
        check("demo-to-real switch shows blank current-project research canvas, no synthetic prior-demo text",a.get_by_placeholder("e.g., Application of Machine Learning in Academic Writing Verification").input_value()=="" and a.get_by_text("Synthetic demonstration suggestions",exact=True).count()==0)
        initial_progress=api(a,OWNER,"publication/progress",{})
        check("new project no reviewed sections despite saved question, publication hold",initial_progress["reviewed"]==0 and initial_progress["total"]==6 and not initial_progress["publicationReady"])
        api(b,OWNER,"publication/progress",{},403)
        a.get_by_role("button",name="Check saved progress",exact=True).click()
        expect(a.get_by_role("progressbar",name="Current reviewed manuscript sections")).to_be_visible(timeout=30000)
        expect(a.get_by_text("0 of 6 reviewed",exact=True)).to_be_visible(timeout=30000)
        a.screenshot(path=str(OUT/"novice-dashboard-desktop.png"),full_page=True)
        desktop=a.viewport_size
        a.set_viewport_size({"width":390,"height":844})
        expect(a.get_by_role("button",name="My Projects",exact=True)).to_be_visible()
        expect(a.get_by_role("button",name="New Project",exact=True)).to_be_visible()
        expect(a.get_by_label("Go to workspace")).to_be_visible()
        a.screenshot(path=str(OUT/"novice-dashboard-mobile.png"),full_page=True)
        print("Mobile overflow diagnostics",a.evaluate("""()=>({width:window.innerWidth,scroll:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll("body *")].filter(e=>e.getBoundingClientRect().right>innerWidth+1&&e.getBoundingClientRect().width>0).slice(0,15).map(e=>({tag:e.tagName,cls:String(e.className).slice(0,160),x:e.getBoundingClientRect().right,width:e.getBoundingClientRect().width}))})"""),flush=True)
        check("390px mobile dashboard fits page width",a.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1"))
        skip=a.get_by_role("link",name="Skip to research workspace");skip.focus();skip.press("Enter")
        check("keyboard skip link focuses research workspace",a.evaluate("document.activeElement.id")=="research-workspace")
        selector=a.get_by_label("Go to workspace");selector.focus();selector.press("Home");selector.press("ArrowDown")
        # Native selection is keyboard-operated; explicit route compatibility remains.
        expect(a.get_by_role("heading",name="Questions & Hypotheses",exact=True)).to_be_visible(timeout=15000)
        a.goto(BASE+"/#step-1",wait_until="domcontentloaded")
        a.set_viewport_size(desktop)
        check("mobile keyboard workspace selector navigates and restores desktop",True)
        base="agents/literature-retrieval"
        proposal=api(a,OWNER,base+"/propose",{"researchQuestionId":"rq-uat","expectedQuestionText":"What is the crop response to irrigation?","expectedApprovalDate":"2026-01-01T00:00:00Z","providers":["Crossref"],"filters":{"maxResultsPerProvider":5},"idempotencyKey":"uat-search-001","confirmedPublicModelProcessing":True})
        replay=api(a,OWNER,base+"/propose",{"researchQuestionId":"rq-uat","expectedQuestionText":"What is the crop response to irrigation?","expectedApprovalDate":"2026-01-01T00:00:00Z","providers":["Crossref"],"filters":{"maxResultsPerProvider":5},"idempotencyKey":"uat-search-001","confirmedPublicModelProcessing":True})
        check("actual durable proposal replay has no new model invocation",replay["orchestration"]["replayed"] is True and replay["proposal"]["proposalId"]==proposal["proposal"]["proposalId"])
        malformed_request={"researchQuestionId":"rq-uat","expectedQuestionText":"What is the crop response to irrigation?","expectedApprovalDate":"2026-01-01T00:00:00Z","providers":["Crossref"],"filters":{"maxResultsPerProvider":1},"idempotencyKey":"uat-search-malformed","confirmedPublicModelProcessing":True}
        malformed=api(a,OWNER,base+"/propose",malformed_request,409)
        recovery=malformed.get("recovery",{})
        assert malformed["status"]=="failed" and "proposal" not in malformed
        assert malformed["failureCode"]=="RUN_FAILED_REQUIRES_RESUME"
        assert recovery=={"operationId":recovery.get("operationId"),"projectId":OWNER,"actorUid":"uat-owner-synthetic","state":"Failed","attempt":1,"maxAttempts":3}
        assert re.fullmatch(r"wf-op:[a-f0-9]{48}",recovery["operationId"])
        repeated=api(a,OWNER,base+"/propose",malformed_request,409)
        assert repeated["failureCode"]=="RUN_FAILED_REQUIRES_RESUME" and repeated["recovery"]==recovery and "proposal" not in repeated
        # Fixture API allowlist does not expose generic run-status endpoints.
        # The repeated exact POST proves the persisted attempt did not advance;
        # the final Admin fixture call-count assertion independently checks no retry.
        denied=api(b,OWNER,base+"/propose",malformed_request,403)
        assert "recovery" not in denied and "proposal" not in denied
        check("actual malformed model output withheld; exact owner recovery bound to one failed attempt, no silent retry or outsider access",True)
        rejection_request={**malformed_request,"filters":{"maxResultsPerProvider":4},"idempotencyKey":"uat-search-rejected"}
        rejected_proposal=api(a,OWNER,base+"/propose",rejection_request)
        rejection_body={"proposalOperationId":rejected_proposal["orchestration"]["operationId"],"proposalId":rejected_proposal["proposal"]["proposalId"],"confirmedRejected":True,"rationale":"Exact synthetic search proposal rejected by owner."}
        api(b,OWNER,base+"/reject",rejection_body,403)
        api(a,OWNER,base+"/reject",{**rejection_body,"proposalId":"wrong-proposal"},403)
        api(a,OWNER,base+"/reject",rejection_body)
        api(a,OWNER,base+"/reject",rejection_body,403)
        api(a,OWNER,base+"/approve",{"proposalOperationId":rejection_body["proposalOperationId"],"proposalId":rejection_body["proposalId"],"confirmedReviewed":True,"confirmedPublicExternalSearch":True,"rationale":"Attempt to override rejection."},409)
        check("actual exact owner model proposal rejection durable, outsider, wrong ID, replay and override denied",True)
        op=proposal["orchestration"]["operationId"]
        api(a,OWNER,base+"/approve",{"proposalOperationId":op,"proposalId":proposal["proposal"]["proposalId"],"confirmedReviewed":True,"confirmedPublicExternalSearch":True,"rationale":"Synthetic UAT approved exact search terms"})
        retrieve=api(a,OWNER,base,{"proposalOperationId":op})
        check("fixture literature retrieval completed exactly one returned record",retrieve["status"]=="Completed" and len(retrieve["result"]["records"])==1)
        source=retrieve["result"]["records"][0]["sourceId"]
        again=api(a,OWNER,base,{"proposalOperationId":op});check("durable retrieval replay no duplicate call",again["orchestration"]["replayed"] is True)
        api(a,OWNER,base+"/review",{"proposalOperationId":op,"selectedSourceIds":[source],"rationale":"Review synthetic fixture metadata"})
        api(a,OWNER,base+"/import",{"proposalOperationId":op,"confirmedImport":True,**version(a)})
        doc=b"Irrigation improves crop yield in the experimental field.\n\nThe control group used no fertilizer.\n\nThe synthetic fixture recorded 12 plot labels."
        a.goto(BASE+"/#step-1",wait_until="domcontentloaded");a.reload(wait_until="domcontentloaded");open_project(a,"UAT Owner Synthetic Research");a.goto(BASE+"/#step-2",wait_until="domcontentloaded")
        # Empirical literature screening workbench is a reported researcher decision;
        # the separate authoritative retrieval/import and evidence receipts remain mandatory.
        screen=a.get_by_role("region",name="Literature Screening Workbench")
        screen.get_by_placeholder("Criterion description").fill("Relevant crop irrigation fixture title")
        screen.get_by_placeholder("Terms, comma separated").fill("irrigation")
        screen.get_by_role("button",name="Approve & add").click()
        expect(screen.get_by_text("Criterion explicitly approved",exact=False)).to_be_visible(timeout=30000)
        screen.get_by_role("button",name="Run suggestion").click()
        expect(screen.get_by_text("No researcher decision was made",exact=False)).to_be_visible(timeout=30000)
        screen.get_by_label("Decision rationale for UAT synthetic irrigation fixture").fill("Synthetic fixture title relevant, include for bounded review only.")
        screen.get_by_role("button",name="Record Included").click()
        screened=await_saved_project(a,OWNER,lambda p:any(x.get("sourceId")==source and x.get("researcherDecision",{}).get("decision")=="Included" for x in p.get("literatureScreening",[])))
        check("actual empirical screening criterion and researcher inclusion saved (not an independent source approval)",bool(screened.get("screeningCriteria")))
        a.set_viewport_size({"width":390,"height":844})
        search_ui=a.get_by_role("region",name="Governed literature workflow")
        search_ui.get_by_label("Approved Public question").select_option("rq-uat")
        search_ui.get_by_label("I confirm this saved question is public",exact=False).check()
        failed_ui(a,search_ui,search_ui.get_by_role("button",name="Create search proposal"),base+"/propose")
        a.get_by_label("Proposal operation ID (recover saved workflow)").fill(op)
        a.get_by_role("button",name="Check saved workflow",exact=True).click()
        evui=a.get_by_role("region",name="Governed text evidence");expect(evui).to_be_visible(timeout=30000)
        evui.get_by_label("Imported source").select_option(source)
        uploader=evui.get_by_role("button",name="Index lawful document")
        evui.get_by_label("Lawful text file").set_input_files({"name":"uat-fixture.txt","mimeType":"text/plain","buffer":doc})
        evui.get_by_label("Rights basis").fill("Synthetic fixture made for this test")
        expect(uploader).to_be_disabled();evui.get_by_label("I have the right to store",exact=False).check();expect(uploader).to_be_disabled()
        evui.get_by_label("I confirm this exact file matches",exact=False).check()
        failed_ui(a,evui,uploader,base+"/documents",415)
        uploader.click()
        expect(evui.get_by_text("Indexed 3 traceable text chunks",exact=False)).to_be_visible(timeout=30000)
        docid=evui.get_by_label("Indexed document IDs",exact=False).input_value()
        d=api(a,OWNER,base+"/document-inspect",{"proposalOperationId":op,"sourceId":source,"documentVersion":"v1"})
        check("actual mobile evidence upload lawful and exact immutable bytes",d["document"]["documentId"]==docid and d["document"]["documentHash"]==hashlib.sha256(doc).hexdigest())
        evui.get_by_label("Evidence query",exact=True).fill("irrigation crop yield")
        evui.get_by_role("button",name="Search indexed evidence (lexical)",exact=True).click()
        expect(evui.get_by_text("Irrigation improves crop yield in the experimental field.",exact=True)).to_be_visible(timeout=30000)
        found=api(a,OWNER,base+"/evidence-query",{"proposalOperationId":op,"documentIds":[docid],"query":"irrigation crop yield","limit":5})
        hit=found["results"][0]
        card=evui.locator("article").filter(has_text="Irrigation improves crop yield in the experimental field.")
        expect(card.get_by_role("button",name="Relevant",exact=True)).to_be_disabled()
        card.get_by_label("Relevance rationale for",exact=False).fill("Synthetic exact passage is relevant")
        card.get_by_role("button",name="Relevant",exact=True).click()
        expect(card.get_by_text("Relevance recorded: Relevant (unverified evidence).")).to_be_visible(timeout=30000)
        check("actual mobile lexical evidence locator and separate relevance control",card.get_by_text("paragraph:1",exact=False).is_visible() and a.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1"))
        check("mobile exact passage consent target at least 16px",card.get_by_label("I checked the exact passage",exact=False).evaluate("e=>e.getBoundingClientRect().width>=16"))
        card.scroll_into_view_if_needed();a.screenshot(path=str(OUT/"novice-mobile-evidence.png"),full_page=False)
        registry=evui.get_by_role("button",name="Check exact DOI registry");expect(registry).to_be_disabled()
        evui.get_by_label("I authorize sending the exact public DOI",exact=False).check();registry.click()
        expect(evui.get_by_text("Registry outcome: Match",exact=True)).to_be_visible(timeout=30000)
        approve=evui.get_by_role("button",name="Approve verified source metadata");expect(approve).to_be_disabled()
        evui.get_by_label("I reviewed the exact returned bibliographic identity",exact=False).check();evui.get_by_label("Source approval rationale").fill("Synthetic registry fixture exact identity reviewed");approve.click()
        expect(evui.get_by_text("Source metadata approved; passage evidence still requires separate review.")).to_be_visible(timeout=30000)
        expect(evui.get_by_text("Source metadata verified by exact registry",exact=False)).to_be_visible(timeout=30000)
        check("actual mobile separate source approval and registry consent",True)
        a.set_viewport_size({"width":1400,"height":1000})
        semantic_query={"proposalOperationId":op,"documentIds":[docid],"query":"water supply to plants","limit":5,"confirmedLocalProcessing":True}
        if os.environ.get("TEHQIQ_UAT_REAL_LOCAL_MODEL")=="1":
            semantic_query["filters"]={"yearFrom":2024,"yearTo":2024,"sourceVerification":"Registry verified"}
            real=api(a,OWNER,base+"/evidence-semantic",semantic_query)
            top=real["results"][0]
            check("actual pinned BGE CPU semantic retrieval ranks irrigation passage for paraphrased query",real["model"]["modelId"]=="BAAI/bge-small-en-v1.5" and real["model"]["dimension"]==384 and real["model"]["modelVersion"]=="5c38ec7c405ec4b44b94cc5a9bb96e735b38267a:828e1496d7fabb79cfa4dcd84fa38625c0d3d21da474a00f08db0f559940cf35" and top["chunkId"]==hit["chunkId"] and top["chunkHash"]==hit["chunkHash"] and top["verification"]=="Needs Review" and "evidenceId" not in top and top["publicationYear"]==2024)
            again=api(a,OWNER,base+"/evidence-semantic",semantic_query)
            check("actual model repeated retrieval retains stable original locators",again["results"]==real["results"] and again["modelKey"]==real["modelKey"] and real["externalCalls"]==0)
            excluded=api(a,OWNER,base+"/evidence-semantic",{**semantic_query,"filters":{"yearFrom":2026}})
            check("actual semantic source filter excludes 2024 paper despite current ingestion date",excluded["status"]=="No Results" and excluded["excludedDocumentCount"]==1)
            a.goto(BASE+"/#step-1",wait_until="domcontentloaded");a.reload(wait_until="domcontentloaded");open_project(a,"UAT Owner Synthetic Research");a.goto(BASE+"/#step-2",wait_until="domcontentloaded")
            a.get_by_label("Proposal operation ID (recover saved workflow)").fill(op)
            a.get_by_role("button",name="Check saved workflow",exact=True).click()
            evidence=a.get_by_role("region",name="Governed text evidence");expect(evidence).to_be_visible(timeout=30000)
            evidence.get_by_label("Indexed document IDs (up to 8, comma separated)").fill(docid)
            evidence.get_by_label("Evidence query",exact=True).fill("water supply to plants")
            evidence.get_by_label("Publication year from").fill("2024")
            evidence.get_by_label("Publication year to").fill("2024")
            btn=evidence.get_by_role("button",name="Search indexed evidence (local semantic)",exact=True);expect(btn).to_be_disabled()
            evidence.get_by_label("I authorize processing these exact documents and this query inside the configured local embedding service only.").check();btn.click()
            expect(evidence.get_by_text("Irrigation improves crop yield in the experimental field.",exact=True)).to_be_visible(timeout=30000)
            expect(evidence.get_by_text("Local model: BAAI/bge-small-en-v1.5",exact=False)).to_be_visible(timeout=30000)
            check("actual configured owner UI explicitly consents and receives real model-scored passage",True)
            if os.environ.get("TEHQIQ_UAT_REAL_LOCAL_SWAP")=="1":
                catalog=api(a,OWNER,base+"/evidence-semantic-models",{"proposalOperationId":op})
                assert catalog["availability"].startswith("Configured") and len(catalog["models"])==2 and catalog["defaultModelKey"]==real["modelKey"]
                othermodel=next(x for x in catalog["models"] if x["model"]["modelId"]=="intfloat/e5-small-v2")
                e5key=othermodel["modelKey"]
                assert othermodel["model"]["modelVersion"]=="ffb93f3bd4047442299a41ebb6fa998a38507c52:4b8205be2a3c5fc53c6534d76a2012064f7309c162b806f2889c6ec8ec4fdcba" and othermodel["model"]["dimension"]==384 and e5key!=real["modelKey"]
                assert not any("endpoint" in x["model"] for x in catalog["models"])
                api(b,OWNER,base+"/evidence-semantic-models",{"proposalOperationId":op},403)
                api(a,OWNER,base+"/evidence-semantic",{**semantic_query,"modelKey":"0"*64},403)
                api(a,OWNER,base+"/evidence-semantic",{**semantic_query,"modelKey":e5key,"confirmedLocalProcessing":False},400)
                evidence.get_by_role("button",name="Check configured local embedding models").click()
                expect(evidence.get_by_label("Local embedding model")).to_be_visible(timeout=30000)
                evidence.get_by_label("Local embedding model").select_option(e5key);expect(btn).to_be_disabled()
                expect(evidence.get_by_text("Irrigation improves crop yield in the experimental field.",exact=True)).to_have_count(0)
                evidence.get_by_label("I authorize processing these exact documents and this query inside the configured local embedding service only.").check();btn.click()
                expect(evidence.get_by_text("Local model: intfloat/e5-small-v2",exact=False)).to_be_visible(timeout=30000)
                e5=api(a,OWNER,base+"/evidence-semantic",{**semantic_query,"modelKey":e5key})
                e5top=e5["results"][0];lockeys=["sourceId","documentId","documentHash","documentVersion","chunkId","chunkHash","sourceLocation","characterStart","characterEnd","text","parserId","parserVersion"]
                assert all(top[k]==e5top[k] for k in lockeys) and abs(top["score"]-e5top["score"])>1e-6 and e5["modelKey"]==e5key and e5["externalCalls"]==0 and e5top["verification"]=="Needs Review"
                assert api(a,OWNER,base+"/evidence-semantic",{**semantic_query,"modelKey":e5key})["results"]==e5["results"]
                assert api(a,OWNER,base+"/evidence-semantic",{**semantic_query,"modelKey":real["modelKey"]})["results"]==real["results"]
                evidence.get_by_label("Local embedding model").select_option(real["modelKey"]);expect(btn).to_be_disabled()
                evidence.get_by_label("I authorize processing these exact documents and this query inside the configured local embedding service only.").check();btn.click()
                expect(evidence.get_by_text("Local model: BAAI/bge-small-en-v1.5",exact=False)).to_be_visible(timeout=30000)
                check("actual same-project BGE to E5 to BGE switch, separate model scores, exact unchanged source locators, consent and outsider denial",True)

        else:
            missing=api(a,OWNER,base+"/evidence-semantic",semantic_query,403)
            check("local model unavailable fails closed without semantic or lexical results","Not Configured" in missing.get("error","") and not missing.get("results"))
        api(b,OWNER,base+"/evidence-semantic",semantic_query,403)
        if os.environ.get("TEHQIQ_UAT_REAL_LOCAL_MODEL")=="1":
            ev=api(a,OWNER,base+"/evidence-approve",{"proposalOperationId":op,"documentId":docid,"chunkId":hit["chunkId"],"expectedDocumentHash":hit["documentHash"],"expectedChunkHash":hit["chunkHash"],"confirmedExactPassage":True,"rationale":"Synthetic exact passage and hash reviewed",**version(a)})
            eid=ev["evidence"]["evidenceId"]
        else:
            a.set_viewport_size({"width":390,"height":844})
            accept=card.get_by_role("button",name="Approve exact passage evidence");expect(accept).to_be_disabled()
            card.get_by_label("I checked the exact passage",exact=False).check();card.get_by_label("Passage approval rationale").fill("Synthetic exact passage and hash reviewed");accept.click()
            expect(card.get_by_text("Researcher Verified:",exact=False)).to_be_visible(timeout=30000)
            expect(evui.get_by_text("Researcher-verified evidence saved.",exact=False)).to_be_visible(timeout=30000)
            checked=api(a,OWNER,base+"/evidence-query",{"proposalOperationId":op,"documentIds":[docid],"query":"irrigation crop yield","limit":5})["results"][0]
            eid=checked["evidenceId"]
            check("actual mobile explicit passage approval has exact saved evidence and no claim",checked["verification"]=="Researcher Verified" and checked["documentHash"]==hit["documentHash"] and checked["chunkHash"]==hit["chunkHash"] and eid)
            a.set_viewport_size({"width":1400,"height":1000})
        if os.environ.get("TEHQIQ_UAT_REAL_LOCAL_MODEL")=="1":
            approved_hit=api(a,OWNER,base+"/evidence-semantic",semantic_query)["results"][0]
            check("semantic current evidence ID requires exact separate human approval",approved_hit["evidenceId"]==eid and approved_hit["verification"]=="Researcher Verified" and approved_hit["evidenceStatus"]=="Current exact approval")
            if os.environ.get("TEHQIQ_UAT_REAL_LOCAL_SWAP")=="1":
                e5approved=api(a,OWNER,base+"/evidence-semantic",{**semantic_query,"modelKey":e5key})["results"][0]
                assert e5approved["evidenceId"]==eid and all(approved_hit[k]==e5approved[k] for k in lockeys) and e5approved["verification"]=="Researcher Verified"
                check("actual two models preserve same separately approved evidence ID and every locator",True)

        cp=api(a,OWNER,base+"/claim-propose",{"proposalKey":"uat-claim-001","claimText":"The experiment concerns crop irrigation.","claimType":"Background fact","manuscriptSection":"Introduction","rationale":"Synthetic exact claim wording reviewed","evidenceLinks":[{"evidenceId":eid,"relationship":"Supports","rationale":"Synthetic direct support passage"}],**version(a)})
        c=api(a,OWNER,base+"/claim-decide",{"proposalId":cp["proposal"]["proposalId"],"decision":"Approve","confirmedExactClaim":True,"confirmedEvidenceAssessment":True,"rationale":"Synthetic exact claim and evidence separately reviewed",**version(a)})
        claim=c["disposition"]["claimId"]
        nfound=api(a,OWNER,base+"/evidence-query",{"proposalOperationId":op,"documentIds":[docid],"query":"plot labels","limit":5})
        nhit=nfound["results"][0]
        api(a,OWNER,base+"/passage-review",{"proposalOperationId":op,"documentId":docid,"chunkId":nhit["chunkId"],"decision":"Relevant","rationale":"Synthetic numeric sample exact passage"})
        ne=api(a,OWNER,base+"/evidence-approve",{"proposalOperationId":op,"documentId":docid,"chunkId":nhit["chunkId"],"expectedDocumentHash":nhit["documentHash"],"expectedChunkHash":nhit["chunkHash"],"confirmedExactPassage":True,"rationale":"Synthetic literal numeric context reviewed",**version(a)})
        numid=ne["evidence"]["evidenceId"]
        nc={"claimType":"Background fact","manuscriptSection":"Introduction","rationale":"Exact numerical context check","evidenceLinks":[{"evidenceId":numid,"relationship":"Supports","rationale":"Synthetic direct passage only"}]}
        bad=api(a,OWNER,base+"/claim-propose",{**nc,"proposalKey":"uat-numeric-context-forgery","claimText":"Crop yield increased by 12%.",**version(a)})
        api(a,OWNER,base+"/claim-decide",{"proposalId":bad["proposal"]["proposalId"],"decision":"Approve","confirmedExactClaim":True,"confirmedEvidenceAssessment":True,"rationale":"Same token is not same variable or unit",**version(a)},403)
        good=api(a,OWNER,base+"/claim-propose",{**nc,"proposalKey":"uat-numeric-literal-claim","claimText":"The synthetic fixture recorded 12 plot labels.",**version(a)})
        gooddec=api(a,OWNER,base+"/claim-decide",{"proposalId":good["proposal"]["proposalId"],"decision":"Approve","confirmedExactClaim":True,"confirmedEvidenceAssessment":True,"rationale":"Exact whole numeric source statement",**version(a)})
        numclaim=gooddec["disposition"]["claimId"]
        check("actual identical token wrong unit/context denied; exact literal synthetic statement approved",bool(numclaim))
        lrprop=api(a,OWNER,base+"/claim-propose",{"proposalKey":"uat-distinct-lit-review-claim","claimText":"Irrigation improves crop yield in the experimental field.","claimType":"Background fact","manuscriptSection":"Literature Review","rationale":"Synthetic source wording for distinct optional review only.","evidenceLinks":[{"evidenceId":eid,"relationship":"Supports","rationale":"Exact synthetic fixture direct support"},{"evidenceId":numid,"relationship":"Contextual","rationale":"Separate contextual fixture passage"}],**version(a)})
        lrc=api(a,OWNER,base+"/claim-decide",{"proposalId":lrprop["proposal"]["proposalId"],"decision":"Approve","confirmedExactClaim":True,"confirmedEvidenceAssessment":True,"rationale":"Separately reviewed exact optional literature claim and context.",**version(a)})
        lrclaim=lrc["disposition"]["claimId"];assert lrclaim!=claim and lrclaim!=numclaim
        lrnumprop=api(a,OWNER,base+"/claim-propose",{**nc,"manuscriptSection":"Literature Review","proposalKey":"uat-distinct-lit-review-numeric","claimText":"The synthetic fixture recorded 12 plot labels.",**version(a)})
        lrnumdec=api(a,OWNER,base+"/claim-decide",{"proposalId":lrnumprop["proposal"]["proposalId"],"decision":"Approve","confirmedExactClaim":True,"confirmedEvidenceAssessment":True,"rationale":"Separate exact numeric Literature Review statement reviewed.",**version(a)})
        lrnumclaim=lrnumdec["disposition"]["claimId"];assert lrnumclaim not in {claim,numclaim,lrclaim}

        a.goto(BASE+"/#step-1",wait_until="domcontentloaded");a.reload(wait_until="domcontentloaded");open_project(a,"UAT Owner Synthetic Research");a.goto(BASE+"/#step-2",wait_until="domcontentloaded")
        gap=a.get_by_role("region",name="Empirical gap and question review");gap.get_by_role("button",name="Load current reviewed empirical evidence").click()
        expect(gap.get_by_label("Empirical reviewed question")).to_be_visible(timeout=30000)
        gap.get_by_label("Empirical reviewed question").select_option("rq-uat");gap.get_by_label("Select empirical evidence "+eid).check()
        gap.get_by_label("I reviewed the selected evidence",exact=False).check();gap.get_by_label("I reaffirm the exact current approved question",exact=False).check();gap.get_by_label("Gap assessment rationale").fill("Synthetic bounded source evidence does not establish a novel gap; exact question reaffirmed.")
        es=api(a,OWNER,"empirical/gap-inspect",{});esbody={"questionId":"rq-uat","evidenceIds":[eid],"decision":"Not established","parentId":None,"rationale":"Synthetic bounded source evidence does not establish a novel gap; exact question reaffirmed.","confirmedEvidenceScope":True,"confirmedQuestionReaffirmation":True,"expectedVersion":es["projectVersion"],"expectedRevision":es["projectRevision"]}
        api(b,OWNER,"empirical/gap-save",esbody,403);api(a,OWNER,"empirical/gap-save",dict(esbody,evidenceIds=["evidence-"+"a"*48]),403);api(a,OWNER,"empirical/gap-save",dict(esbody,confirmedQuestionReaffirmation=False),400)
        gap.get_by_role("button",name="Record empirical gap and question review").click();expect(gap.get_by_text("Current reviewed decision: Not established.",exact=False)).to_be_visible(timeout=30000)
        gap_state=api(a,OWNER,"empirical/gap-inspect",{});gapid=gap_state["current"]["receipt"]["id"]
        check("actual empirical evidence-scoped no-established-gap decision and reaffirmed current question, exact source no raw passage",gapid.startswith("empgap-") and gap_state["current"]["receipt"]["assembly"]["evidence"][0]["evidenceId"]==eid and "exactPassage" not in json.dumps(gap_state))
        ld=ui_literature(a,OWNER,"UAT Owner Synthetic Research",[claim,numclaim])
        oldld=ld
        writer_panel=a.get_by_role("region",name="Governed manuscript drafting");writer_panel.get_by_role("button",name="Create separate revision").click()
        before=api(a,OWNER,"publication/sections",{})["sections"]
        local=writer_panel.get_by_role("region",name="Local evidence-bound writing proposal")
        expect(local.get_by_role("button",name="Request evidence-bound arrangement")).to_be_disabled()
        # Actual server dispatch succeeds, but the browser loses that exact response.
        # The opaque request key was persisted BEFORE dispatch, not inferred from output.
        lost_writer=[]
        writer_url=re.compile(re.escape(BASE)+r"/api/projects/[^/]+/manuscript/local-writer-generate$")
        def lose_writer_response(route):
            body=route.request.post_data_json
            actual=route.fetch()
            assert actual.status==200 and actual.json()["status"]=="proposed"
            lost_writer.append({"request":body,"responseId":actual.json()["id"],"proposalDigest":actual.json()["proposalDigest"]})
            route.abort()
        a.route(writer_url,lose_writer_response)
        try:
            local.get_by_label("I authorize local-only processing",exact=False).check();local.get_by_role("button",name="Request evidence-bound arrangement").click()
            expect(local.get_by_role("alert")).to_be_visible(timeout=30000)
            assert len(lost_writer)==1
        finally:a.unroute(writer_url,lose_writer_response)
        saved_key=lost_writer[0]["request"]["requestKey"]
        expect(local.get_by_text(saved_key,exact=True)).to_be_visible()
        expect(local.get_by_role("button",name="Request evidence-bound arrangement")).to_be_disabled()
        # Reload the actual authenticated browser, recover the previous reviewed draft and
        # explicit parent revision, then check the saved request instead of calling a model.
        a.goto(BASE+"/#step-1",wait_until="domcontentloaded");a.reload(wait_until="domcontentloaded");open_project(a,"UAT Owner Synthetic Research");a.goto(BASE+"/#step-4",wait_until="domcontentloaded")
        writer_panel=a.get_by_role("region",name="Governed manuscript drafting")
        writer_panel.get_by_label("Recover draft ID").fill(oldld["draft"]["id"]);writer_panel.get_by_role("button",name="Inspect saved draft").click()
        expect(writer_panel.get_by_role("button",name="Create separate revision")).to_be_visible(timeout=30000)
        writer_panel.get_by_role("button",name="Create separate revision").click()
        local=writer_panel.get_by_role("region",name="Local evidence-bound writing proposal")
        expect(local.get_by_text(saved_key,exact=True)).to_be_visible(timeout=30000)
        expect(local.get_by_role("button",name="Request evidence-bound arrangement")).to_be_disabled()
        local.get_by_role("button",name="Check saved local request").click()
        expect(local.get_by_text("Needs human disposition",exact=False)).to_be_visible(timeout=30000)
        recovered=api(a,OWNER,"local-proposal-recovery",{"domain":"writer","requestKey":saved_key,"action":"inspect"})
        assert recovered["id"]==lost_writer[0]["responseId"] and recovered["proposalDigest"]==lost_writer[0]["proposalDigest"] and recovered["state"]=="Proposed" and recovered["providerCalls"]==0
        api(b,OWNER,"local-proposal-recovery",{"domain":"writer","requestKey":saved_key,"action":"inspect"},403)
        api(a,OWNER,"manuscript/local-writer-generate",lost_writer[0]["request"],409)
        # Atomic abandon wins over a delayed new request without a provider invocation.
        cancel_key="uat-cancel-delayed-writer"
        cancel_req={"domain":"writer","requestKey":cancel_key,"action":"inspect"}
        assert api(a,OWNER,"local-proposal-recovery",cancel_req)["state"]=="Not claimed"
        canceled=api(a,OWNER,"local-proposal-recovery",{**cancel_req,"action":"abandon-unclaimed"})
        assert canceled["state"]=="Canceled before dispatch" and canceled["providerCalls"]==0
        api(a,OWNER,"manuscript/local-writer-generate",{**lost_writer[0]["request"],"requestKey":cancel_key},409)
        assert api(a,OWNER,"local-proposal-recovery",cancel_req)["claimDigest"]==canceled["claimDigest"]
        check("actual lost writer response survives reload, exact terminal recovery and no replay, delayed canceled request blocked",True)
        writer_id=local.get_by_label("Recover writing proposal ID").input_value();proposal=api(a,OWNER,"manuscript/local-writer-inspect",{"id":writer_id});asa=proposal["assembly"];assert proposal["current"] and set(asa["claimIds"])=={claim,numclaim} and all(asa["text"][sp["start"]:sp["end"]]==sp["text"] and sp["citationLabels"] and sp["directEvidence"] for sp in asa["spans"]) and "exactPassage" not in json.dumps(asa)
        assert "The experiment concerns crop irrigation." in asa["text"] and "The synthetic fixture recorded 12 plot labels." in asa["text"]
        writer_request={"draftKey":"uat-writer-unaccepted","sectionId":"sec-2","claimIds":asa["claimIds"],"parentDraftId":oldld["draft"]["id"],"confirmedExactAssembly":True,"writerProposalId":writer_id,"writerProposalDigest":proposal["proposalDigest"],**version(a)}
        api(a,OWNER,"manuscript/draft",writer_request,403)
        api(a,OWNER,"manuscript/local-writer-decide",{"id":writer_id,"proposalDigest":"0"*64,"decision":"Accepted","confirmedArrangementOnly":True,"rationale":"Synthetic exact claim arrangement."},403)
        local.get_by_label("I reviewed the exact claim arrangement only",exact=False).check();local.get_by_label("Arrangement disposition rationale").fill("Synthetic exact arranged claim order accepted; new draft still requires review.");local.get_by_role("button",name="Accept arrangement only").click();expect(local.get_by_text("· Accepted",exact=False)).to_be_visible(timeout=30000)
        assert api(a,OWNER,"publication/sections",{})["sections"]==before
        api(a,OWNER,"manuscript/draft",{**writer_request,"draftKey":"uat-writer-wrong-selection","claimIds":list(reversed(asa["claimIds"]))},403)
        api(a,OWNER,"manuscript/draft",{**writer_request,"draftKey":"uat-writer-forged-proof","writerProposalDigest":"0"*64},403)
        api(a,OWNER,"manuscript/draft",{**writer_request,"draftKey":"uat-writer-wrong-parent","parentDraftId":None},409)
        api(b,OWNER,"manuscript/draft",writer_request,403);api(b,OWNER,"manuscript/local-writer-inspect",{"id":writer_id},403)
        api(a,OWNER,"manuscript/local-writer-generate",{"sectionId":"optional-literature-review-v1","claimIds":[claim,numclaim],"requestKey":"uat-writer-wrong-section","confirmedLocalProcessing":True,**version(a)},403)
        local.get_by_role("button",name="Load accepted order for separate draft").click();expect(writer_panel.get_by_text("Selected accepted AI arrangement:",exact=False)).to_be_visible()
        expect(writer_panel.get_by_role("button",name="Assemble exact draft")).to_be_disabled()
        writer_panel.get_by_label("I selected exact approved claims",exact=False).check();writer_panel.get_by_role("button",name="Assemble exact draft").click();expect(writer_panel.get_by_text("AI arrangement use recorded",exact=False)).to_be_visible(timeout=30000)
        new_id=writer_panel.get_by_label("Recover draft ID").input_value();ld=api(a,OWNER,"manuscript/inspect",{"draftId":new_id});proof=ld["draft"]["localWriterProvenance"]
        assert ld["review"] is None and ld["current"] and ld["draft"]["parentDraftId"]==oldld["draft"]["id"] and ld["draft"]["claimIds"]==asa["claimIds"] and ld["draft"]["text"]==asa["text"] and proof["proposalId"]==writer_id and proof["proposalDigest"]==proposal["proposalDigest"] and proof["draftId"]==new_id and proof["gateway"]["promptVersion"]=="local-exact-claim-arrangement-v1" and proof["gateway"]["usage"]["totalTokens"]>0 and proof["scientificApproval"] is False
        api(a,OWNER,"manuscript/export-draft",{"draftId":new_id,"draftDigest":ld["draftDigest"]},403)
        consumed=api(a,OWNER,"manuscript/local-writer-inspect",{"id":writer_id});assert consumed["state"]=="Consumed" and consumed["current"] and consumed["usedDraftId"]==new_id and consumed["assembly"] is None
        writer_use_ledger=api(a,OWNER,"ai-ledger/inspect",{});assert any(x["agentId"]=="section-writer" and x["humanDecision"]["domain"]=="literature-arrangement" and x["humanDecision"]["decision"]=="Accepted" and x["humanDecision"]["current"] and x["humanDecision"]["usedDraftId"]==new_id and x["humanDecision"]["usedDraftDigest"]==ld["draftDigest"] for x in writer_use_ledger["rows"])
        writer_panel.get_by_label("I independently reviewed the exact draft",exact=False).check();writer_panel.get_by_label("Review rationale").fill("Synthetic AI order and literal evidence independently reviewed.");writer_panel.get_by_role("button",name="Record independent review").click();expect(writer_panel.get_by_text("Disposition: Reviewed",exact=False)).to_be_visible(timeout=30000)
        ld=api(a,OWNER,"manuscript/inspect",{"draftId":new_id});assert ld["review"]["manuscriptApproved"] is False and ld["draft"]["localWriterProvenance"]==proof
        reviewed_export=api(a,OWNER,"manuscript/export-draft",{"draftId":new_id,"draftDigest":ld["draftDigest"]});assert reviewed_export["export"]["draft"]["localWriterProvenance"]==proof
        api(a,OWNER,"manuscript/draft",{**writer_request,"draftKey":"uat-writer-reuse","parentDraftId":new_id},409)
        check("actual accepted local model arrangement one-use canonical revision, exact AI provenance, separate review/ledger and unaccepted/forged/changed selection/role/reuse denies",True)
        historical_ld=api(a,OWNER,"manuscript/inspect",{"draftId":oldld["draft"]["id"]})
        api(a,OWNER,"manuscript/draft",{"draftKey":"uat-stale-literature-revision","sectionId":"sec-2","claimIds":[claim,numclaim],"parentDraftId":oldld["draft"]["id"],"confirmedExactAssembly":True,**version(a)},409)
        check("actual concurrent stale manuscript parent denied, immutable old reviewed draft historical",historical_ld["current"] is False and historical_ld["draftDigest"]==oldld["draftDigest"] and ld["draft"]["parentDraftId"]==oldld["draft"]["id"])
        lrpanel=a.get_by_role("region",name="Governed manuscript drafting");lrpanel.get_by_role("button",name="Start separate draft").click()
        lrpanel.get_by_label("Manuscript section").select_option("optional-literature-review-v1");expect(lrpanel.get_by_text("Separate Literature Review:",exact=False)).to_be_visible(timeout=30000)
        api(a,OWNER,"manuscript/draft",{"draftKey":"uat-forged-intro-as-review","sectionId":"optional-literature-review-v1","claimIds":[claim],"parentDraftId":None,"confirmedExactAssembly":True,**version(a)},403)
        expect(lrpanel.get_by_text(claim,exact=True)).to_have_count(0)
        for c in [lrclaim,lrnumclaim]:lrpanel.get_by_text(c,exact=True).locator("xpath=..").get_by_role("checkbox").check()
        local=lrpanel.get_by_role("region",name="Local evidence-bound writing proposal")
        expect(local.get_by_text("Optional local LiteratureReviewWriter arrangement")).to_be_visible()
        # Prior Introduction request is terminal but must be checked and explicitly cleared.
        local.get_by_role("button",name="Check saved local request").click()
        expect(local.get_by_role("button",name="Clear terminal request for a different proposal")).to_be_visible(timeout=30000)
        local.get_by_role("button",name="Clear terminal request for a different proposal").click()
        expect(local.get_by_role("button",name="Request evidence-bound arrangement")).to_be_disabled()
        local.get_by_label("I authorize local-only processing",exact=False).check();local.get_by_role("button",name="Request evidence-bound arrangement").click()
        expect(local.get_by_text("Needs human disposition",exact=False)).to_be_visible(timeout=30000)
        lrwriterid=local.get_by_label("Recover writing proposal ID").input_value();lrproposal=api(a,OWNER,"manuscript/local-writer-inspect",{"id":lrwriterid});lrassembly=lrproposal["assembly"]
        assert lrproposal["current"] and lrassembly["sectionId"]=="optional-literature-review-v1" and set(lrassembly["claimIds"])=={lrclaim,lrnumclaim} and "exactPassage" not in json.dumps(lrassembly)
        assert all(lrassembly["text"][sp["start"]:sp["end"]]==sp["text"] and sp["directEvidence"] and sp["citationLabels"] for sp in lrassembly["spans"])
        lrrequest={"draftKey":"uat-lr-before-disposition","sectionId":"optional-literature-review-v1","claimIds":lrassembly["claimIds"],"parentDraftId":None,"confirmedExactAssembly":True,"writerProposalId":lrwriterid,"writerProposalDigest":lrproposal["proposalDigest"],**version(a)}
        api(a,OWNER,"manuscript/draft",lrrequest,403)
        api(b,OWNER,"manuscript/local-writer-inspect",{"id":lrwriterid},403)
        local.get_by_label("I reviewed the exact claim arrangement only",exact=False).check();local.get_by_label("Arrangement disposition rationale").fill("Synthetic exact Literature Review arrangement only.");local.get_by_role("button",name="Accept arrangement only").click()
        expect(local.get_by_text("· Accepted",exact=False)).to_be_visible(timeout=30000)
        local.get_by_role("button",name="Load accepted order for separate draft").click();expect(lrpanel.get_by_role("button",name="Assemble exact draft")).to_be_disabled()
        lrpanel.get_by_label("I selected exact approved claims",exact=False).check();lrpanel.get_by_role("button",name="Assemble exact draft").click();expect(lrpanel.get_by_text("AI arrangement use recorded",exact=False)).to_be_visible(timeout=30000)
        lrid=lrpanel.get_by_label("Recover draft ID").input_value();lr=api(a,OWNER,"manuscript/inspect",{"draftId":lrid});lrproof=lr["draft"]["localWriterProvenance"]
        assert lr["current"] and lr["draft"]["sectionId"]=="optional-literature-review-v1" and lr["review"] is None and lr["draft"]["claimIds"]==lrassembly["claimIds"] and lr["draft"]["text"]==lrassembly["text"]
        assert lrproof["proposalId"]==lrwriterid and lrproof["gateway"]["promptVersion"]=="local-literature-review-arrangement-v1" and lrproof["gateway"]["responseSchemaId"]=="local-literature-review-permutation-v1" and lrproof["gateway"]["usage"]["totalTokens"]>0 and lrproof["scientificApproval"] is False
        api(b,OWNER,"manuscript/inspect",{"draftId":lrid},403);api(a,OWNER,"manuscript/export-draft",{"draftId":lrid,"draftDigest":lr["draftDigest"]},403)
        lrpanel.get_by_label("I independently reviewed the exact draft",exact=False).check();lrpanel.get_by_label("Review rationale",exact=True).fill("Reviewed distinct synthetic Literature Review claims and provenance, not scientific approval.");lrpanel.get_by_role("button",name="Record independent review").click();expect(lrpanel.get_by_text("Disposition: Reviewed",exact=False)).to_be_visible(timeout=30000)
        lr=api(a,OWNER,"manuscript/inspect",{"draftId":lrid});assert lr["review"]["decision"]=="Reviewed" and any(sp["contextEvidence"] for sp in lr["draft"]["spans"]) and all(sp["directEvidence"] for sp in lr["draft"]["spans"])
        api(a,OWNER,"manuscript/draft",{**lrrequest,"draftKey":"uat-lr-reuse","parentDraftId":lrid},409)
        assert all(x["sectionId"]!="optional-literature-review-v1" for x in api(a,OWNER,"publication/sections",{})["sections"])
        check("actual distinct optional LiteratureReviewWriter model proposal, one-use draft, separate review, exact grounded citations, no canonical section mutation",True)
        # Exact primary empirical fixture is uploaded through the mounted picker, not a synthetic fallback.
        a.goto(BASE+"/#step-1",wait_until="domcontentloaded");a.reload(wait_until="domcontentloaded");open_project(a,"UAT Owner Synthetic Research");a.goto(BASE+"/#step-6",wait_until="domcontentloaded")
        stats=a.get_by_role("region",name="Governed statistics");csv="score,group\n1,A\n2,A\n3,A\n4,B\n5,B\n6,B";stats.get_by_label("Persisted analysis plan").select_option("plan-uat")
        api(a,OWNER,"analysis/propose",{"planId":"plan-uat","filename":"absent.csv","csv":"","dataKind":"Synthetic","confirmedDeidentified":True,"rationale":"No input rows; do not invent data."},400)
        stats.get_by_label("Reported unit for score",exact=True).fill("points")
        stats.get_by_label("I confirm these are exactly the original reported unit labels",exact=False).check()
        stats.get_by_label("CSV file").set_input_files({"name":"uat-fixture.csv","mimeType":"text/csv","buffer":csv.encode()});stats.get_by_label("Data origin").select_option("Synthetic");stats.get_by_label("I confirm lawful use",exact=False).check();stats.get_by_label("Dataset origin, measurement units and assumptions").fill("Synthetic arbitrary score units for fixture analysis");stats.get_by_role("button",name="Save exact inputs").click();expect(stats.get_by_text("Immutable input receipt")).to_be_visible(timeout=30000)
        aid=stats.get_by_label("Recover saved analysis ID").input_value();an=api(a,OWNER,"analysis/inspect",{"id":aid})["proposal"];assert an["datasetHash"]==hashlib.sha256(csv.encode()).hexdigest() and an["rowCount"]==6 and an["dataKind"]=="Synthetic"
        assert an["unitDeclaration"]["columns"]==[{"variableName":"score","unit":"points"}] and len(an["unitDeclarationDigest"])==64
        api(a,OWNER,"analysis/approve",{"id":an["id"],"datasetHash":an["datasetHash"],"planHash":an["planHash"],"confirmedExactInputs":True,"confirmedAssumptions":True,"rationale":"Synthetic missing unit acknowledgement."},403)
        api(a,OWNER,"analysis/approve",{"id":an["id"],"datasetHash":an["datasetHash"],"planHash":an["planHash"],"confirmedExactInputs":True,"confirmedAssumptions":True,"rationale":"Synthetic wrong unit digest.","unitDeclarationDigest":"f"*64,"confirmedReportedUnits":True},403)

        stats.get_by_label("I reviewed exact saved dataset",exact=False).check();stats.get_by_label("I assessed",exact=False).check();stats.get_by_label("Approval rationale").fill("Synthetic exact inputs and assumptions reviewed");stats.get_by_role("button",name="Approve exact inputs").click();expect(stats.get_by_role("button",name="Execute local test")).to_be_enabled(timeout=30000);stats.get_by_role("button",name="Execute local test").click();expect(stats.get_by_text("Completed — not manuscript approved")).to_be_visible(timeout=30000)
        ar=api(a,OWNER,"analysis/execute",{"id":aid});check("real local Welch fixture numerical result exact actual upload hash, no fallback rows",ar["replayed"] and abs(ar["result"]["numericResults"]["t"]+3.6742346141747673)<1e-9 and ar["result"]["rawObservationCount"]==6 and ar["result"]["datasetHash"]==an["datasetHash"] and ar["result"]["dataKind"]=="Synthetic" and ar["result"]["assumptionChecks"][-1]["met"] is True)
        stats.get_by_label("I reviewed exact numeric results",exact=False).check();stats.get_by_label("Independent review rationale").fill("Synthetic result explicitly reviewed");stats.get_by_role("button",name="Record review").click();expect(stats.get_by_text("Review: Reviewed. No manuscript approval.")).to_be_visible(timeout=30000)
        replacement=api(a,OWNER,"analysis/propose",{"planId":"plan-uat","filename":"uat-fixture-replacement.csv","csv":"score,group\n1,A\n2,A\n3,A\n5,B\n6,B\n7,B","dataKind":"Synthetic","confirmedDeidentified":True,"rationale":"Separate synthetic replacement input, original retained."})
        original_read=api(a,OWNER,"analysis/inspect",{"id":an["id"]})
        replacement_read=api(a,OWNER,"analysis/inspect",{"id":replacement["id"]})
        api(a,OWNER,"analysis/approve",{"id":replacement["id"],"datasetHash":an["datasetHash"],"planHash":an["planHash"],"confirmedExactInputs":True,"confirmedAssumptions":True,"rationale":"Incorrect previous dataset hash denied."},403)
        check("actual synthetic dataset replacement has independent immutable identity/hash, no copied approval",replacement["id"]!=an["id"] and replacement["datasetHash"]!=an["datasetHash"] and replacement_read["approval"] is None and original_read["stored"]["resultHash"]==ar["resultHash"])
        w=api(a,OWNER,"analysis/result-wording",{"analysisId":an["id"]})
        wa=api(a,OWNER,"analysis/result-approve",{"analysisId":an["id"],"wordingDigest":w["wordingDigest"],"resultHash":ar["resultHash"],"confirmedExactWording":True,"confirmedOriginAndLimits":True,"rationale":"Synthetic origin and uncertainty wording reviewed"})
        api(a,OWNER,"analysis/result-draft",{"draftKey":"uat-forged-results-draft","sectionId":"sec-4","approvalIds":["resultapproval-"+"0"*48],"parentDraftId":None,"confirmedExactAssembly":True,**version(a)},403)
        api(a,OWNER,"analysis/result-draft",{"draftKey":"uat-forged-number-in-results","sectionId":"sec-4","approvalIds":[wa["approval"]["approvalId"]],"parentDraftId":None,"confirmedExactAssembly":True,"text":"p = 0.000003",**version(a)},400)
        rd=ui_results(a,OWNER,wa["approval"]["approvalId"])
        api(b,OWNER,base+"/source-check",{"proposalOperationId":op,"sourceId":source,"checkKey":"uat-denied","confirmedPublicRegistryLookup":True},403)
        # Reload real project from browser rather than carrying stale client state across trusted mutations.
        a.goto(BASE+"/#step-1",wait_until="domcontentloaded")
        a.reload(wait_until="domcontentloaded");a.wait_for_function("""async()=>{const m=await import('/src/lib/firebase.ts');return !!m.getFirebaseServices().auth.currentUser;}""",timeout=20000)
        open_project(a,"UAT Owner Synthetic Research")
        a.goto(BASE+"/#step-10",wait_until="domcontentloaded")
        methods=a.get_by_role("region",name="Governed Methods drafting")
        expect(methods).to_be_visible(timeout=15000)
        methods.get_by_label("Methods section").select_option("sec-3")
        methods.get_by_label("Saved approved research question").select_option("rq-uat")
        methods.get_by_label("Reviewed analysis receipt ID").fill(an["id"])
        methods.get_by_role("button",name="Preview exact Methods inputs").click()
        expect(methods.get_by_text("Synthetic input only",exact=False).first).to_be_visible(timeout=30000)
        methods.get_by_label("I personally confirm the exact saved",exact=False).check()
        methods.get_by_label("I confirm protocol facts",exact=False).check()
        methods.get_by_label("Methods confirmation rationale").fill("Synthetic author-confirmed exact planned protocol and reviewed computation.")
        methods.get_by_role("button",name="Create Methods draft").click()
        expect(methods.get_by_label("I separately reviewed the exact Methods",exact=False)).to_be_visible(timeout=30000)
        methods.get_by_label("I separately reviewed the exact Methods",exact=False).check()
        methods.get_by_label("Methods review rationale").fill("Synthetic draft separately reviewed; planned procedures are not performance evidence.")
        methods.get_by_role("button",name="Record Methods review").click()
        expect(methods.get_by_text("Disposition: Reviewed.",exact=False)).to_be_visible(timeout=30000)
        check("actual owner Methods UI exact provenance and separate review",True)
        api(b,OWNER,"manuscript/methods-preview",{"sectionId":"sec-3","questionId":"rq-uat","analysisId":an["id"]},403)
        downstream=a.get_by_role("region",name="Governed downstream drafting")
        expect(downstream).to_be_visible(timeout=15000)
        downstream_used={}
        for kind,dep_names in [("Discussion",["Introduction","Methods","Results"]),("Conclusion",["Discussion","Results"]),("Abstract",["Introduction","Methods","Results","Discussion","Conclusion"])]:
            downstream.get_by_label("Downstream section",exact=True).select_option(kind)
            downstream.get_by_role("button",name="Load current reviewed source sections").click()
            for dep in dep_names:
                sel=downstream.get_by_label("Select reviewed "+dep+" excerpt",exact=True)
                expect(sel).to_be_visible(timeout=30000)
                opts=sel.locator("option").all()
                chosen=None
                for opt in opts[1:]:
                    label=opt.inner_text()
                    if dep=="Introduction" or (dep=="Methods" and label.startswith("Method:")) or (dep in ["Results","Discussion","Conclusion"] and "local Welch independent-samples comparison" in label):
                        chosen=opt.get_attribute("value");break
                if chosen is None:chosen=opts[1].get_attribute("value")
                sel.select_option(chosen)
            if kind=="Discussion":
                inp=api(a,OWNER,"manuscript/synthesis-inputs",{"kind":"Discussion"});context=[]
                for dep in inp["dependencies"]:
                    if dep["kind"]=="Introduction":continue
                    val=int(downstream.get_by_label("Select reviewed "+dep["kind"]+" excerpt").input_value());e=next(e for e in dep["excerpts"] if e["index"]==val);context.append({"sectionId":dep["sectionId"],"excerptIndex":val,"excerptDigest":e["digest"]})
                gen={"kind":"Discussion","contextSelections":context,"expectedVersion":inp["projectVersion"],"expectedRevision":inp["projectRevision"],"confirmedLocalProcessing":True,"requestKey":"uat-bad-discussion-framing"}
                api(b,OWNER,"manuscript/discussion-writer-generate",gen,403);api(a,OWNER,"manuscript/discussion-writer-generate",{**gen,"confirmedLocalProcessing":False},400)
                api(a,OWNER,"manuscript/discussion-writer-generate",{**gen,"contextSelections":[{**context[0],"excerptDigest":"f"*64},context[1]]},403)

                bad=api(a,OWNER,"manuscript/discussion-writer-generate",gen);assert bad["status"]=="failed" and bad["proposed"] is None;api(a,OWNER,"manuscript/discussion-writer-generate",gen,409)
                framing=downstream.get_by_role("region",name="Local Discussion framing");framing.get_by_label("I authorize local-only processing",exact=False).check();framing.get_by_role("button",name="Request local Discussion framing").click();expect(framing.get_by_text("AI Suggested—Needs Researcher Review",exact=False)).to_be_visible(timeout=60000)
                proposal_line=framing.get_by_text(re.compile(r"^Proposal writer-[a-f0-9]{48} · SHA-256 ")).inner_text();pid,pdigest=re.search(r"(writer-[a-f0-9]{48}) · SHA-256 ([a-f0-9]{64})",proposal_line).groups();prop=api(a,OWNER,"manuscript/discussion-writer-inspect",{"id":pid});assert prop["current"] and prop["proposed"]["selections"][1:]==context and prop["scientificApproval"] is False
                exactpreview=api(a,OWNER,"manuscript/synthesis-preview",{"kind":"Discussion","selections":prop["proposed"]["selections"]});use={"kind":"Discussion","selections":prop["proposed"]["selections"],"inputDigest":exactpreview["inputDigest"],"authorChoice":exactpreview["authorChoice"],"confirmedExactDraft":True,"confirmedNoNewFindings":True,"rationale":"Synthetic exact framing use.","draftKey":"uat-unaccepted-discussion","parentDraftId":None,"expectedVersion":inp["projectVersion"],"expectedRevision":inp["projectRevision"],"writerProposalId":pid,"writerProposalDigest":pdigest}
                api(a,OWNER,"manuscript/synthesis-draft",use,403);api(b,OWNER,"manuscript/discussion-writer-inspect",{"id":pid},403)
                framing.get_by_label("I separately reviewed the exact framing only",exact=False).check();framing.get_by_label("Discussion framing rationale").fill("Synthetic exact literature framing only. No new claim.");framing.get_by_role("button",name="Accept framing only").click();expect(framing.get_by_role("button",name="Load accepted Discussion framing for separate draft")).to_be_visible(timeout=30000)
                alt=next(e for e in inp["dependencies"][0]["excerpts"] if e["index"]!=prop["proposed"]["selections"][0]["excerptIndex"]);wrong=[{"sectionId":inp["dependencies"][0]["sectionId"],"excerptIndex":alt["index"],"excerptDigest":alt["digest"]},*context];wp=api(a,OWNER,"manuscript/synthesis-preview",{"kind":"Discussion","selections":wrong});api(a,OWNER,"manuscript/synthesis-draft",{**use,"draftKey":"uat-wrong-discussion-selection","selections":wrong,"inputDigest":wp["inputDigest"]},403)
                framing.get_by_role("button",name="Load accepted Discussion framing for separate draft").click()
                check("actual model Discussion exact evidence proposal, failed invented model output, consent/role and unaccepted use denied",True)
            if kind in ("Conclusion","Abstract"):
                sin=api(a,OWNER,"manuscript/synthesis-inputs",{"kind":kind});source=sin["localWriterSource"];expected_source="Discussion" if kind=="Conclusion" else "Introduction";assert source==expected_source;ctxsel=[]
                for dep in sin["dependencies"]:
                    if dep["kind"]==source:continue
                    val=int(downstream.get_by_label("Select reviewed "+dep["kind"]+" excerpt").input_value());e=next(e for e in dep["excerpts"] if e["index"]==val);ctxsel.append({"sectionId":dep["sectionId"],"excerptIndex":val,"excerptDigest":e["digest"]})
                route="manuscript/"+kind.lower()+"-writer-";g={"kind":kind,"contextSelections":ctxsel,"expectedVersion":sin["projectVersion"],"expectedRevision":sin["projectRevision"],"confirmedLocalProcessing":True,"requestKey":"uat-bad-"+kind.lower()+"-framing"}
                api(b,OWNER,route+"generate",g,403);api(a,OWNER,route+"generate",{**g,"kind":"Discussion"},400);api(a,OWNER,route+"inspect",{"id":pid},403);bad=api(a,OWNER,route+"generate",g);assert bad["status"]=="failed" and bad["proposed"] is None;api(a,OWNER,route+"generate",g,409)
                fr=downstream.get_by_role("region",name="Local "+kind+" framing");fr.get_by_label("I authorize local-only processing",exact=False).check();fr.get_by_role("button",name="Request local "+kind+" framing").click();expect(fr.get_by_text("AI Suggested—Needs Researcher Review",exact=False)).to_be_visible(timeout=60000)
                prline=fr.get_by_text(re.compile(r"^Proposal writer-[a-f0-9]{48} · SHA-256 ")).inner_text();pp,ppdigest=re.search(r"(writer-[a-f0-9]{48}) · SHA-256 ([a-f0-9]{64})",prline).groups();pr=api(a,OWNER,route+"inspect",{"id":pp});assert pr["current"] and pr["proposed"]["selections"][1:]==ctxsel and pr["proposed"]["assembly"]["kind"]==kind and pr["scientificApproval"] is False
                ep=api(a,OWNER,"manuscript/synthesis-preview",{"kind":kind,"selections":pr["proposed"]["selections"]});bu={"kind":kind,"selections":pr["proposed"]["selections"],"inputDigest":ep["inputDigest"],"authorChoice":ep["authorChoice"],"confirmedExactDraft":True,"confirmedNoNewFindings":True,"rationale":"Synthetic exact accepted framing use.","draftKey":"uat-unaccepted-"+kind.lower(),"parentDraftId":None,"expectedVersion":sin["projectVersion"],"expectedRevision":sin["projectRevision"],"writerProposalId":pp,"writerProposalDigest":ppdigest};api(a,OWNER,"manuscript/synthesis-draft",bu,403)
                fr.get_by_label("I separately reviewed the exact framing only",exact=False).check();fr.get_by_label(kind+" framing rationale").fill("Synthetic exact reviewed framing only. No new claim.");fr.get_by_role("button",name="Accept framing only").click();expect(fr.get_by_role("button",name="Load accepted "+kind+" framing for separate draft")).to_be_visible(timeout=30000);fr.get_by_role("button",name="Load accepted "+kind+" framing for separate draft").click();downstream_used[kind]={"id":pp,"route":route,"body":bu};check("actual "+kind+" model proposal, malicious fixture, wrong kind/role and unaccepted use denied",True)
            downstream.get_by_role("button",name="Preview exact downstream wording").click()
            expect(downstream.get_by_label("I confirm I selected the exact reviewed excerpts",exact=False)).to_be_visible(timeout=30000)
            downstream.get_by_label("I confirm I selected the exact reviewed excerpts",exact=False).check()
            downstream.get_by_label("I adopt the exact displayed author interpretation boundary",exact=False).check()
            downstream.get_by_label("Downstream wording rationale").fill("Synthetic exact reviewed excerpt wording confirmed; no new scientific claims.")
            downstream.get_by_role("button",name="Create downstream draft").click()
            expect(downstream.get_by_label("I separately reviewed exact downstream wording",exact=False)).to_be_visible(timeout=30000)
            if kind in ("Conclusion","Abstract"):
                expect(downstream.get_by_text("Exact accepted local "+kind+" framing:",exact=False)).to_be_visible();dinfo=downstream_used[kind];dcons=api(a,OWNER,dinfo["route"]+"inspect",{"id":dinfo["id"]});assert dcons["state"]=="Consumed" and dcons["current"] and dcons["usedDraftId"];dinfo["usedDraftId"]=dcons["usedDraftId"];check("actual accepted "+kind+" model used once and separate review required",True)
            if kind=="Discussion":
                expect(downstream.get_by_text("Exact accepted local Discussion framing:",exact=False)).to_be_visible();used=api(a,OWNER,"manuscript/discussion-writer-inspect",{"id":pid});assert used["state"]=="Consumed" and used["current"] and used["usedDraftId"];api(a,OWNER,"manuscript/synthesis-draft",{**use,"draftKey":"uat-repeat-discussion"},403);check("actual accepted model Discussion used once, current/source-bound and separate canonical review required",True)

            downstream.get_by_label("I separately reviewed exact downstream wording",exact=False).check()
            downstream.get_by_label("Downstream review rationale").fill("Synthetic separately reviewed exact excerpt logic and limitations.")
            downstream.get_by_role("button",name="Record downstream review").click()
            expect(downstream.get_by_text("Disposition: Reviewed.",exact=False)).to_be_visible(timeout=30000)
            check("actual owner "+kind+" UI exact excerpt and separate review",True)
            if kind=="Discussion":
                repeat=api(a,OWNER,"manuscript/synthesis-preview",{"kind":"Discussion","selections":prop["proposed"]["selections"]});api(a,OWNER,"manuscript/synthesis-draft",{**use,"draftKey":"uat-repeat-current-discussion","inputDigest":repeat["inputDigest"],"parentDraftId":used["usedDraftId"],"expectedVersion":repeat["projectVersion"],"expectedRevision":repeat["projectRevision"]},403)

            if kind in ("Conclusion","Abstract"):
                dinfo=downstream_used[kind];rpt=api(a,OWNER,"manuscript/synthesis-preview",{"kind":kind,"selections":dinfo["body"]["selections"]});api(a,OWNER,"manuscript/synthesis-draft",{**dinfo["body"],"draftKey":"uat-repeat-current-"+kind.lower(),"inputDigest":rpt["inputDigest"],"parentDraftId":dinfo["usedDraftId"],"expectedVersion":rpt["projectVersion"],"expectedRevision":rpt["projectRevision"]},403)
            downstream.get_by_role("button",name="Prepare next section or explicit revision").click()
        api(b,OWNER,"manuscript/synthesis-inputs",{"kind":"Abstract"},403)
        # Actual generic editor checks every current section without creating new factual text.
        es=api(a,OWNER,"publication/sections",{})["sections"];current_sections=[x for x in es if x.get("head")]
        assert len(current_sections)==6
        ds=next(x for x in current_sections if x["title"]=="Discussion");assert ds["head"]["draftId"]==used["usedDraftId"]

        for x in current_sections:
            ep=api(a,OWNER,"publication/editorial-preview",{"sectionId":x["sectionId"]});assert ep["binding"]["draftDigest"]==x["head"]["draftDigest"] and ep["comparison"]["factChange"] is False and ep["publicationReady"] is False
        ed=a.get_by_role("region",name="Evidence-bound editorial review");expect(ed).to_be_visible(timeout=15000)
        methods_section=next(x["sectionId"] for x in current_sections if x["title"]=="Methods")
        methods_source=api(a,OWNER,"publication/editorial-preview",{"sectionId":methods_section})
        ed.get_by_label("Editorial source section").select_option(methods_section);ed.get_by_role("button",name="Check reviewed section and prepare copy").click()
        mw=ed.get_by_role("region",name="Local model structural editorial proposal");expect(mw.get_by_text("Optional MethodsWriter structural proposal")).to_be_visible(timeout=30000)
        expect(mw.get_by_role("button",name="Request structural edit")).to_be_disabled()
        mw.get_by_label("I authorize local-only processing of these Public structural options.").check();mw.get_by_role("button",name="Request structural edit").click()
        expect(mw.get_by_text("Needs structural review",exact=False)).to_be_visible(timeout=45000)
        mid=mw.get_by_label("Recover structural edit ID").input_value();mr=api(a,OWNER,"publication/editorial-critic-inspect",{"id":mid})
        assert mr["mode"]=="methods-structure" and mr["state"]=="Proposed" and mr["methodsContract"]["validation"]["valid"] is False and any("actualEthicsInformation" in x for x in mr["methodsContract"]["validation"]["missingInformation"])
        mt=methods_source["sourceText"];restored=mr["structureCopy"]["candidateText"]
        for change in reversed(mr["structureCopy"]["changes"]):assert restored[change["candidateStart"]:change["candidateEnd"]]==change["inserted"];restored=restored[:change["candidateStart"]]+restored[change["candidateEnd"]:]
        assert restored==mt and "not independently verified as performed" in restored and "Synthetic input only" in restored
        api(b,OWNER,"publication/editorial-critic-inspect",{"id":mid},403);api(a,OWNER,"publication/editorial-structure-export",{"proposalId":mid,"proposalDigest":mr["proposalDigest"]},403)
        mw.get_by_label("I reviewed each structural insertion",exact=False).check();mw.get_by_label("Structural review rationale").fill("Reviewed neutral Methods organization only; no performed protocol or ethics assertion.");mw.get_by_role("button",name="Accept structural review copy").click();expect(mw.get_by_role("button",name="Download reviewed structural copy")).to_be_enabled(timeout=30000)
        with a.expect_download(timeout=30000) as mdl:mw.get_by_role("button",name="Download reviewed structural copy").click()
        mdl.value.save_as(str(OUT/"methods-structure-REVIEW-ONLY.txt"));assert (OUT/"methods-structure-REVIEW-ONLY.txt").read_text().endswith(mr["structureCopy"]["candidateText"])
        mreq={"sectionId":methods_section,"draftDigest":methods_source["binding"]["draftDigest"],"reviewDigest":methods_source["binding"]["reviewDigest"],"expectedVersion":methods_source["projectVersion"],"expectedRevision":methods_source["projectRevision"],"requestKey":"uat-bad-methods-structure","confirmedLocalProcessing":True,"mode":"methods-structure"}
        api(a,OWNER,"publication/editorial-critic-generate",{**mreq,"confirmedLocalProcessing":False},400)
        mf=api(a,OWNER,"publication/editorial-critic-generate",mreq);assert mf["status"]=="failed" and mf["candidate"] is None and mf["structureCopy"] is None
        api(a,OWNER,"publication/editorial-critic-generate",mreq,409)
        ml=api(a,OWNER,"ai-ledger/inspect",{});assert any(x["promptVersion"]=="local-methods-structure-v1" and x["status"]=="Failed" and x["failureCode"]=="SCHEMA_VALIDATION_FAILED" for x in ml["rows"]) and any(x["promptVersion"]=="local-methods-structure-v1" and x.get("humanDecision") and x["humanDecision"]["domain"]=="methods-structure" and x["humanDecision"]["current"] for x in ml["rows"])
        check("actual MethodsWriter local neutral headings, exact original reported/performed distinctions, unknown ethics retained, separate accepted review-copy, invented IRB blocked and ledger proof",True)
        ed.get_by_label("Editorial source section").select_option(next(x["sectionId"] for x in current_sections if x["title"]=="Results"));ed.get_by_role("button",name="Check reviewed section and prepare copy").click()
        candidate=ed.get_by_label("Editorial candidate (spacing and line wrapping only)");expect(candidate).to_be_visible(timeout=30000);original_copy=candidate.input_value()
        priority=ed.get_by_role("region",name="Local model checklist priority");expect(priority).to_be_visible()
        priority.get_by_label("I authorize local-only processing",exact=False).check();priority.get_by_role("button",name="Request model priority").click();expect(priority.get_by_text("Needs human disposition",exact=False)).to_be_visible(timeout=30000)
        priority.get_by_role("button",name="Check saved local request").click();expect(priority.get_by_text("Exact terminal receipt found",exact=False)).to_be_visible(timeout=30000)
        cid=priority.get_by_label("Recover model priority ID").input_value();cr=api(a,OWNER,"publication/editorial-critic-inspect",{"id":cid});assert cr["state"]=="Proposed" and cr["scientificApproval"] is False and cr["sourceMutation"] is False and cr["candidate"]["priorityCheckIds"]
        api(b,OWNER,"publication/editorial-critic-inspect",{"id":cid},403)
        api(a,OWNER,"publication/editorial-critic-decide",{"id":cid,"proposalDigest":"0"*64,"decision":"Accepted","confirmedPriorityOnly":True,"rationale":"Synthetic priority only verified."},403)
        priority.get_by_label("I reviewed checklist priority only",exact=False).check();priority.get_by_label("Priority disposition rationale").fill("Synthetic priority ordering reviewed only.");priority.get_by_role("button",name="Accept checklist priority").click();expect(priority.get_by_text("· Accepted",exact=False)).to_be_visible(timeout=30000)
        priority.get_by_role("button",name="Recover model priority").click();expect(priority.get_by_text("· Accepted",exact=False)).to_be_visible(timeout=30000)
        model_read=api(a,OWNER,"ai-ledger/inspect",{});assert any(x["agentId"]=="manuscript-editor" and x["humanDecision"]["domain"]=="editorial-priority" and x["humanDecision"]["decision"]=="Accepted" and x["humanDecision"]["current"] for x in model_read["rows"])
        check("actual mounted local-loopback priority proposal, separate owner disposition, exact ledger and outsider/forged digest denial",True)
        pr_source=api(a,OWNER,"publication/editorial-preview",{"sectionId":next(x["sectionId"] for x in current_sections if x["title"]=="Results")})
        pr_request={"sectionId":pr_source["binding"]["sectionId"],"draftDigest":pr_source["binding"]["draftDigest"],"reviewDigest":pr_source["binding"]["reviewDigest"],"expectedVersion":pr_source["projectVersion"],"expectedRevision":pr_source["projectRevision"],"requestKey":"uat-unavailable-local","confirmedLocalProcessing":True}
        api(a,OWNER,"publication/editorial-critic-generate",{**pr_request,"confirmedLocalProcessing":False},400)
        failed_critic=api(a,OWNER,"publication/editorial-critic-generate",pr_request);assert failed_critic["status"]=="failed" and failed_critic["candidate"] is None and "Not Configured" in failed_critic["failure"]
        failed_read=api(a,OWNER,"publication/editorial-critic-inspect",{"id":failed_critic["id"]});assert failed_read["state"]=="Failed" and failed_read["candidate"] is None
        api(a,OWNER,"publication/editorial-critic-generate",pr_request,409)
        check("actual local unavailable failure persisted, recoverable and duplicate not dispatched",True)
        structure=ed.get_by_role("region",name="Local model structural editorial proposal");expect(structure).to_be_visible(timeout=15000)
        expect(structure.get_by_role("button",name="Request structural edit")).to_be_disabled();structure.get_by_label("I authorize local-only processing of these Public structural options.").check();structure.get_by_role("button",name="Request structural edit").click()
        expect(structure.get_by_text("Needs structural review",exact=False)).to_be_visible(timeout=45000)
        sid=structure.get_by_label("Recover structural edit ID").input_value();st=api(a,OWNER,"publication/editorial-critic-inspect",{"id":sid});assert st["mode"]=="structure" and st["state"]=="Proposed" and st["structureCopy"]["comparison"]["originalBytesPreserved"] and st["structureCopy"]["comparison"]["beforeSha256"]==st["structureCopy"]["comparison"]["restoredSourceSha256"]
        source_text=pr_source["sourceText"];restored=st["structureCopy"]["candidateText"]
        for change in reversed(st["structureCopy"]["changes"]):assert restored[change["candidateStart"]:change["candidateEnd"]]==change["inserted"];restored=restored[:change["candidateStart"]]+restored[change["candidateEnd"]:]
        assert restored==source_text and hashlib.sha256(source_text.encode()).hexdigest()==st["structureCopy"]["comparison"]["beforeSha256"]
        api(b,OWNER,"publication/editorial-critic-inspect",{"id":sid},403);api(a,OWNER,"publication/editorial-structure-export",{"proposalId":sid,"proposalDigest":st["proposalDigest"]},403)
        api(a,OWNER,"publication/editorial-critic-decide",{"id":sid,"proposalDigest":st["proposalDigest"],"decision":"Accepted","confirmedPriorityOnly":True,"rationale":"Wrong review mode for structural candidate."},403)
        structure.get_by_role("button",name="Check saved local request").click();expect(structure.get_by_text("Exact terminal receipt found",exact=False)).to_be_visible(timeout=30000)
        structure.get_by_label("I reviewed each structural insertion",exact=False).check();structure.get_by_label("Structural review rationale").fill("Synthetic exact non-inventive signposts separately reviewed.");structure.get_by_role("button",name="Accept structural review copy").click();expect(structure.get_by_role("button",name="Download reviewed structural copy")).to_be_enabled(timeout=30000)
        with a.expect_download(timeout=30000) as dl:structure.get_by_role("button",name="Download reviewed structural copy").click()
        dl.value.save_as(str(OUT/"section-structure-REVIEW-ONLY.txt"));assert (OUT/"section-structure-REVIEW-ONLY.txt").read_text().endswith(st["structureCopy"]["candidateText"])
        unsupported=api(a,OWNER,"publication/editorial-critic-generate",{**pr_request,"mode":"structure","requestKey":"uat-unsupported-editor-output"});assert unsupported["status"]=="failed" and unsupported["candidate"] is None and unsupported["structureCopy"] is None and "Invalid bounded model output" in unsupported["failure"]
        api(a,OWNER,"publication/editorial-critic-generate",{**pr_request,"mode":"structure","requestKey":"uat-unsupported-editor-output"},409)
        exact_ledger=api(a,OWNER,"ai-ledger/inspect",{});assert any(x["promptVersion"]=="editorial-structure-v1" and x["status"]=="Failed" and x["failureCode"]=="SCHEMA_VALIDATION_FAILED" and x["outputArtifactId"] is None for x in exact_ledger["rows"]) and any(x.get("humanDecision") and x["humanDecision"]["domain"]=="editorial-structure" and x["humanDecision"]["current"] for x in exact_ledger["rows"])
        check("actual genuine model structural edit, exact insertion-only source restoration, separate acceptance, review-only export and unsupported model-introduced factual claim blocked with failed ledger",True)


        candidate.fill(original_copy+"\nInvented unsupported scientific claim.");ed.get_by_label("I compared the exact source",exact=False).check();ed.get_by_label("Editorial proposal rationale").fill("Synthetic exact source editorial copy review.");ed.get_by_role("button",name="Save editorial proposal").click();expect(ed.get_by_role("alert")).to_contain_text("Unsupported edit",timeout=30000)
        candidate.fill(original_copy);ed.get_by_label("I compared the exact source",exact=False).check();ed.get_by_role("button",name="Save editorial proposal").click();expect(ed.get_by_text("Needs separate human review · review-only",exact=True)).to_be_visible(timeout=30000)
        editorial_id=ed.get_by_label("Recover editorial proposal ID").input_value();erd=api(a,OWNER,"publication/editorial-inspect",{"proposalId":editorial_id});editor_req={"proposalId":editorial_id,"proposalDigest":erd["proposalDigest"]};api(b,OWNER,"publication/editorial-inspect",{"proposalId":editorial_id},403);api(a,OWNER,"publication/editorial-export",editor_req,403)
        ed.get_by_label("I reviewed this exact copy",exact=False).check();ed.get_by_label("Editorial review rationale").fill("Exact reviewed source words, numbers, and qualification retained.");ed.get_by_role("button",name="Record editorial review").click();expect(ed.get_by_role("button",name="Download reviewed editorial copy")).to_be_enabled(timeout=30000)
        with a.expect_download(timeout=30000) as dl:ed.get_by_role("button",name="Download reviewed editorial copy").click()
        dl.value.save_as(str(OUT/"section-editorial-REVIEW-ONLY.txt"));edit_bytes=(OUT/"section-editorial-REVIEW-ONLY.txt").read_bytes();assert edit_bytes.endswith(original_copy.encode()) and edit_bytes.startswith(b"EDITORIAL REVIEW COPY ONLY")
        ed.get_by_label("I reviewed this exact copy",exact=False).check();ed.get_by_label("Editorial review rationale").fill("Withdraw exact review-only copy now.");ed.get_by_role("button",name="Withdraw editorial review").click();expect(ed.get_by_text("Withdrawn · review-only",exact=True)).to_be_visible(timeout=30000);api(a,OWNER,"publication/editorial-export",editor_req,403)
        check("actual six quantitative reviewed sections and editorial proposal, unsupported claim blocked, owner review/download/withdraw with no source change",True)
        pub=a.get_by_role("region",name="Governed publication package")
        expect(pub).to_be_visible(timeout=15000)
        pub.get_by_role("button",name="Load latest section drafts").click()
        expect(pub.get_by_label("Introduction",exact=True)).to_be_enabled(timeout=15000)
        for title in ["Abstract","Introduction","Methods","Results","Discussion","Conclusion"]:pub.get_by_label(title,exact=True).check()
        pub.get_by_label("I selected the exact latest reviewed drafts",exact=False).check()
        pub.get_by_role("button",name="Assemble review package").click()
        expect(pub.get_by_text("Incomplete review package — not for submission",exact=True)).to_be_visible(timeout=30000)
        pub.get_by_label("I reviewed the exact package",exact=False).check();pub.get_by_label("I acknowledge this package is NOT",exact=False).check()
        pub.get_by_label("Full package review rationale").fill("Synthetic complete UAT package review; publication remains blocked.")
        failed_ui(a,pub,pub.get_by_role("button",name="Record package review"),"publication/review",200,{"status":"ok"})
        pub.get_by_role("button",name="Record package review").click()
        expect(pub.get_by_role("button",name="Download review manuscript (.md)")).to_be_enabled(timeout=30000)
        for ext,button in [("md","Download review manuscript (.md)"),("json","Download review manifest (.json)")]:
            with a.expect_download(timeout=30000) as item:pub.get_by_role("button",name=button).click()
            download=item.value;download.save_as(str(OUT/("synthetic-review."+ext)))
        manifest=json.loads((OUT/"synthetic-review.json").read_text())
        check("actual browser downloaded review Markdown and manifest, verified hashes and selected sections",manifest["publicationReady"] is False and [x["kind"] for x in manifest["selectedSections"]]==["Abstract","Literature","Methods","Results","Discussion","Conclusion"] and hashlib.sha256((OUT/"synthetic-review.md").read_bytes()).hexdigest()==manifest["manuscriptSha256"])
        assert next(x for x in manifest["selectedSections"] if x["kind"]=="Literature")["localWriterProvenance"]==proof
        check("actual downloaded review manifest carries exact AI writer use proof, prompt and token usage",True)
        check("package avoids raw fixture dataset and passage and binds author-reviewed empirical gap", "score,group" not in json.dumps(manifest) and "exactPassage" not in json.dumps(manifest) and gapid in json.dumps(manifest) and "not established from the selected bounded source evidence" in (OUT/"synthetic-review.md").read_text())
        pub.screenshot(path=str(OUT/"publication-review.png"))
        # Authenticated server-only private file path: real Firebase browser token and Admin GCS emulator.
        content="Synthetic fixture confidential storage content"
        upload=a.evaluate("""async content=>{const {uploadProjectFile}=await import('/src/lib/storageService.ts');const {getFirebaseServices}=await import('/src/lib/firebase.ts');try{return {ok:true,meta:await uploadProjectFile('uat-owner-project',new File([content],'uat-storage.txt',{type:'text/plain'}),getFirebaseServices().auth.currentUser.uid)}}catch(e){return {ok:false,error:String(e),cause:String(e.cause||'')}}}""",content)
        assert upload["ok"],upload
        meta=upload["meta"];fid=meta["id"]
        check("actual private upload receipt exact hash, no URL/path/token",meta["sha256"]==hashlib.sha256(content.encode()).hexdigest() and meta["accessMode"]=="Authenticated Server" and not any(x in meta for x in ["downloadUrl","storagePath","generation","token"]))
        read_js="""async id=>{const {readPrivateProjectFile}=await import('/src/lib/storageService.ts');try{const x=await readPrivateProjectFile('uat-owner-project',id);return {ok:true,text:new TextDecoder().decode(x.bytes)}}catch(e){return {ok:false,error:String(e)}}}"""
        check("actual authenticated server read of exact private bytes",a.evaluate(read_js,fid)=={"ok":True,"text":content})
        check("actual outsider server private read denied",not b.evaluate(read_js,fid)["ok"])
        api(b,OWNER,"private-files",{"filename":"x.txt","mimeType":"text/plain","contentBase64":"YWJj"},403)
        api(a,OWNER,"private-files",{"filename":"x.txt","mimeType":"text/plain","contentBase64":"YWJj","downloadUrl":"fixture"},400)
        api(a,OWNER,"private-files",{"filename":"oversized.txt","mimeType":"text/plain","contentBase64":base64.b64encode(b"x"*2049).decode()},413)
        api(a,OWNER,"private-files",{"filename":"bad.pdf","mimeType":"application/pdf","contentBase64":"YWJj"},415)
        check("actual configured private upload cap and malformed MIME fail before storage",True)
        # Direct client metadata access and new private object paths fail even for owner.
        direct_js="""async id=>{const {getFirebaseServices}=await import('/src/lib/firebase.ts');const u=getFirebaseServices().auth.currentUser;const r=await fetch('http://127.0.0.1:8080/v1/projects/demo-tehqiq/databases/(default)/documents/projects/uat-owner-project/privateFiles/'+id,{headers:{Authorization:'Bearer '+await u.getIdToken()}});return r.status;}"""
        check("private metadata is not accessible through client Firestore",a.evaluate(direct_js,fid)==403)
        public_probe="""async id=>{const r=await fetch('http://127.0.0.1:9199/v0/b/demo-tehqiq.appspot.com/o/'+encodeURIComponent('private-project-files/uat-owner-project/'+id)+'?alt=media');return r.status;}"""
        check("anonymous direct Storage object request denied",a.evaluate(public_probe,fid) in [401,403])
        # Legacy records remain readable only via previous authenticated-scoped helper, never URL.
        legacy_js="""async()=>{const {readVerifiedProjectFile}=await import('/src/lib/storageService.ts');try{const x=await readVerifiedProjectFile('uat-owner-project','legacy-fixture');return {ok:true,text:new TextDecoder().decode(x.bytes),legacy:x.legacyTokenReviewRequired}}catch(e){return {ok:false,error:String(e)}}}"""
        check("legacy owner file preserved with review flag",a.evaluate(legacy_js)=={"ok":True,"text":"Legacy synthetic fixture","legacy":True})
        check("legacy outsider access denied",not b.evaluate(legacy_js)["ok"])
        direct_legacy="""async()=>{const {getFirebaseServices}=await import('/src/lib/firebase.ts');const u=getFirebaseServices().auth.currentUser;const headers={Authorization:'Bearer '+await u.getIdToken()};const base='http://127.0.0.1:9199/v0/b/demo-tehqiq.appspot.com/o/'+encodeURIComponent('projects/uat-owner-project/files/legacy-fixture_fixture.txt');const object=await fetch(base+'?alt=media',{headers});const meta=await fetch(base,{headers});const firestore=await fetch('http://127.0.0.1:8080/v1/projects/demo-tehqiq/databases/(default)/documents/projects/uat-owner-project/files/legacy-fixture',{headers});const wrong=await fetch(base+'?alt=media&token=wrong-synthetic-token');const known=await fetch(base+'?alt=media&token=00000000-0000-4000-8000-000000000021');return {object:object.status,meta:meta.status,firestore:firestore.status,wrong:wrong.status,known:known.status}}"""
        for page in [a,b]:
            probe=page.evaluate(direct_legacy)
            assert all(probe[k] in [401,403] for k in ["object","meta","firestore","wrong"]),(probe)
            assert probe["known"] in [200,401,403],probe
            print("Synthetic historical bearer probe status (not live Firebase):",probe["known"],flush=True)
        check("actual even authorized owner raw legacy object and metadata denied; wrong bearer denied, known historical token behavior measured",True)
        scoped_legacy="""async project=>{const {readVerifiedProjectFile}=await import('/src/lib/storageService.ts');try{const x=await readVerifiedProjectFile(project,'legacy-fixture');return {ok:true,text:new TextDecoder().decode(x.bytes)}}catch(e){return {ok:false}}}"""
        check("actual two projects same ID resolves exact scoped bytes and existing Reviewer retains legitimate access; outsider denied",b.evaluate(scoped_legacy,OTHER)=={"ok":True,"text":"Other project synthetic legacy fixture"} and a.evaluate(scoped_legacy,OTHER)=={"ok":True,"text":"Other project synthetic legacy fixture"} and a.evaluate(scoped_legacy,OWNER)=={"ok":True,"text":"Legacy synthetic fixture"} and not b.evaluate(scoped_legacy,OWNER)["ok"])
        check("actual existing Reviewer can read scoped legacy bytes, not another project",b.evaluate(scoped_legacy,REVIEW)=={"ok":True,"text":"Reviewer scoped synthetic legacy fixture"} and not b.evaluate(scoped_legacy,OWNER)["ok"])

        # Actual existing verified account role grant; no fixture Admin membership bypass.
        from urllib.request import Request, urlopen
        from urllib.parse import urlencode
        project_url="http://127.0.0.1:8080/v1/projects/demo-tehqiq/databases/(default)/documents/projects/"+OWNER
        admin={"Authorization":"Bearer owner"}
        role_body={"email":"uat-other@example.invalid","role":"Co-author","expectedVersion":version(a)["expectedVersion"],"rationale":"Synthetic existing registered coauthor authorized to participate in review."}
        api(b,OWNER,"membership/role",role_body,403)
        api(a,OWNER,"membership/role",{**role_body,"email":"nonexistent@example.invalid"},403)
        api(a,OWNER,"membership/role",{**role_body,"uid":"invented"},400)
        api(a,OWNER,"audit-events",{"action":"ROLE_CHANGED","entityType":"ProjectMember","entityId":"uat-other-synthetic","rationale":"Forged history request","evidenceIds":[]},409)
        # Actual mounted Project Team form; recover current project before submitting.
        package_id=pub.get_by_label("Recover review package ID").input_value()
        a.reload(wait_until="domcontentloaded");a.wait_for_function("""async()=>{const m=await import('/src/lib/firebase.ts');return !!m.getFirebaseServices().auth.currentUser;}""",timeout=20000)
        open_project(a,"UAT Owner Synthetic Research")
        a.get_by_role("button",name="My Projects",exact=True).click()
        a.get_by_role("button",name="Project Team",exact=True).click()
        a.get_by_label("Existing verified account email").fill(role_body["email"])
        a.get_by_label("Project member role").select_option("Co-author")
        a.get_by_label("Role-change rationale").fill(role_body["rationale"])
        a.get_by_role("button",name="Grant verified account role").click()
        saved=await_saved_project(a,OWNER,lambda p:p["members"].get("uat-other-synthetic")=="Co-author")
        assert saved["version"]==role_body["expectedVersion"]+1
        expect(a.get_by_text("uat-other@example.invalid",exact=True)).to_be_visible(timeout=20000)
        a.get_by_role("button",name="Close modal",exact=True).click()
        audit=api(a,OWNER,"trusted-audit")
        assert audit["historicalComplete"] is False and any(e["action"]=="ROLE_CHANGED" and e["actor"]["uid"]=="uat-owner-synthetic" and e["entityId"]=="uat-other-synthetic" and e["rationale"]==role_body["rationale"] and e["before"] and e["after"] for e in audit["events"])
        api(b,OWNER,"trusted-audit",None,403)
        check("actual mounted verified membership update atomic version and trusted audit; legacy/forged/outsider denied",True)
        check("actual authorized coauthor legacy bytes via server, private owner-only remains denied",b.evaluate(legacy_js)=={"ok":True,"text":"Legacy synthetic fixture","legacy":True} and not b.evaluate(read_js,fid)["ok"])
        # Recover real package ID captured before membership UI.
        a.goto(BASE+"/#step-1",wait_until="domcontentloaded")
        a.reload(wait_until="domcontentloaded");a.wait_for_function("""async()=>{const m=await import('/src/lib/firebase.ts');return !!m.getFirebaseServices().auth.currentUser;}""",timeout=20000)
        open_project(a,"UAT Owner Synthetic Research")
        a.goto(BASE+"/#step-10",wait_until="domcontentloaded")
        dec=a.get_by_role("region",name="Governed author declarations")
        expect(dec).to_be_visible(timeout=30000)
        dec.get_by_label("Exact reviewed package ID").fill(package_id)
        dec.get_by_role("button",name="Load exact package references").click()
        expect(dec.get_by_label("Ethics reviewed section reference")).to_be_visible(timeout=30000)
        dec.get_by_label("Ethics reviewed section reference").select_option(index=1)
        for email,name in [("uat-owner@example.invalid","Synthetic UAT Owner"),("uat-other@example.invalid","Synthetic UAT Other")]:
            dec.get_by_label(email,exact=False).first.check()
            dec.get_by_label("Publication name for "+email).fill(name)
            dec.get_by_label("Contribution for "+email).fill("Synthetic fixture research contribution, author reported only.")
            dec.get_by_label("Affiliation for "+email).fill("Synthetic reported affiliation "+name)
            if email=="uat-owner@example.invalid":
                dec.get_by_label("Corresponding author designation for "+email,exact=False).check()
                dec.get_by_label("Optional ORCID for "+email).fill("0000-0000-0000-0002")
                expect(dec.get_by_text("ORCID checksum or format invalid",exact=False)).to_be_visible()
                dec.get_by_label("Optional ORCID for "+email).fill("0000-0000-0000-0001")
            cr=dec.get_by_text("CRediT roles for "+email+" (optional)",exact=True);cr.click();cr.locator("xpath=..").get_by_label("Validation",exact=True).check()
        for category in ["Conflicts","Funding","Data availability","AI disclosure","Ethics","Consent"]:
            dec.get_by_label(category+" status").select_option("Unknown")
            dec.get_by_label(category+" rationale").fill("Synthetic fixture status unknown, no independent verification.")
        dec.get_by_label("I confirm this exact Public draft",exact=False).check()
        dec.get_by_role("button",name="Save reported declarations").click()
        expect(dec.get_by_text("Immutable declaration version saved",exact=False)).to_be_visible(timeout=30000)
        expect(dec.get_by_text("Formal author metadata: Reported complete",exact=False)).to_be_visible()
        roster=api(a,OWNER,"publication/declarations-inspect",{})
        assert roster["declaration"]["authorSchemaVersion"]==2 and roster["authorMetadataComplete"] and not roster["attestations"]
        assert roster["declaration"]["authors"][0]["correspondingAuthor"] and roster["declaration"]["authors"][0]["orcid"]=="0000-0000-0000-0001" and roster["declaration"]["authors"][1]["creditRoles"]==["Validation"]
        forged_att={"declarationDigest":roster["declarationDigest"],"decision":"Reviewed","personalConflict":"Synthetic reported conflicts unknown.","rationale":"Synthetic personal exact manuscript review.","confirmedOwnIdentity":True,"confirmedReviewOnly":True}
        api(a,OWNER,"publication/declarations-attest",{**forged_att,"actorUid":"uat-other-synthetic"},400)
        api(b,OWNER,"publication/declarations-attest",{**forged_att,"declarationDigest":"f"*64},403)
        check("formal author profile fields, corresponding designation independent of role, no auto-signature and forged actor denied",True)
        def attest_ui(view):
            view.get_by_label("My personal conflict disclosure").fill("Synthetic fixture only, no conflicts independently verified.")
            view.get_by_label("My decision").select_option("Reviewed")
            view.get_by_label("My review rationale").fill("Personally reviewed exact synthetic declaration and package.")
            view.get_by_label("I personally reviewed this exact version",exact=False).check()
            view.get_by_role("button",name="Record my attestation").click()
            expect(view.get_by_text("Own personal attestation recorded.")).to_be_visible(timeout=30000)
        attest_ui(dec)
        adigest=roster["declarationDigest"];projectDigest=hashlib.sha256(json.dumps(OWNER,separators=(",",":")).encode()).hexdigest()
        otherDigest=hashlib.sha256(json.dumps("uat-other-synthetic",separators=(",",":")).encode()).hexdigest()
        fpath="workflowOrchestrationProjects/"+projectDigest+"/declarationRegister/current/versions/"+adigest+"/attestations/"+otherDigest
        forged_direct=a.evaluate("""async path=>{const {getFirebaseServices}=await import('/src/lib/firebase.ts');const u=getFirebaseServices().auth.currentUser;const r=await fetch('http://127.0.0.1:8080/v1/projects/demo-tehqiq/databases/(default)/documents/'+path,{method:'PATCH',headers:{Authorization:'Bearer '+await u.getIdToken(),'Content-Type':'application/json'},body:JSON.stringify({fields:{immutable:{booleanValue:true}}})});return r.status;}""",fpath)
        check("actual owner SDK/REST cannot forge another author's immutable attestation",forged_direct==403)
        b.goto(BASE+"/#step-1",wait_until="domcontentloaded");open_project(b,"UAT Owner Synthetic Research");b.goto(BASE+"/#step-10",wait_until="domcontentloaded")
        co=b.get_by_role("region",name="Governed author declarations")
        expect(co).to_be_visible(timeout=30000);co.get_by_role("button",name="Inspect current declarations").click()
        expect(co.get_by_text("All listed authors reviewed: No.",exact=False)).to_be_visible(timeout=30000)
        attest_ui(co)
        expect(co.get_by_text("All listed authors reviewed: Yes.",exact=False)).to_be_visible(timeout=30000)
        with b.expect_download(timeout=30000) as item:co.get_by_role("button",name="Download declarations review-only JSON").click()
        item.value.save_as(str(OUT/"declarations-review-only.json"))
        declaration=json.loads((OUT/"declarations-review-only.json").read_text())
        check("actual two personally authenticated authors attest exact reviewed package; still Hold",declaration["publicationReady"] is False and len(declaration["attestations"])==2 and declaration["declaration"]["officialEthicsVerified"] is False and declaration["allAuthorsAttested"] is True and declaration["authorMetadataComplete"] and all(x["attestation"]["identityBasis"]=="Verified Firebase account; personal reported review only" and x["attestation"]["manuscriptSha256"]==declaration["declaration"]["manuscriptSha256"] and x["attestation"]["reviewedAt"] for x in declaration["attestations"]))
        co.get_by_label("Withdrawal rationale").fill("Withdraw my synthetic attestation for regression.")
        co.get_by_role("button",name="Withdraw my attestation").click()
        expect(co.get_by_text("My attestation: Withdrawn")).to_be_visible(timeout=30000)
        expect(co.get_by_text("All listed authors reviewed: No.",exact=False)).to_be_visible(timeout=30000)
        check("actual author withdraws own immutable attestation",True)
        # A distinct third emulator-only identity preserves the author roles and
        # provides an actual independent scoped empirical specialist review.
        reviewer_role={"email":"uat-specialist@example.invalid","role":"Reviewer","expectedVersion":version(a)["expectedVersion"],"rationale":"Synthetic verified separate reviewer for exact scoped quantitative package."}
        api(a,OWNER,"membership/role",reviewer_role)
        current_package=api(a,OWNER,"publication/inspect",{"packageId":package_id})
        avail=api(a,OWNER,"publication/specialist-availability",{"packageId":package_id,"packageDigest":current_package["packageDigest"]})
        assert len(avail["reviewers"])==6 and all(x["status"]=="Reviewer Unavailable" and not x["issues"] for x in avail["reviewers"]) and not avail["publicationReady"]
        api(a,OWNER,"publication/specialist-availability",{"packageId":package_id,"packageDigest":"0"*64},403)
        availability_panel=a.get_by_role("region",name="Specialist review and owner response")
        availability_panel.get_by_label("Exact reviewed package ID").fill(package_id)
        availability_panel.get_by_role("button",name="Check six AI specialist reviewers").click()
        expect(availability_panel.get_by_text("StatisticalReviewAgent: Reviewer Unavailable")).to_be_visible(timeout=30000)
        check("actual exact six AI specialist statuses unavailable, no substitute comments or approval",True)
        api(a,OWNER,"publication/specialist-model-generate",{"packageId":package_id,"packageDigest":current_package["packageDigest"],"requestKey":"no-consent-specialist",**version(a),"confirmedLocalProcessing":False},400)
        availability_panel.get_by_label("I authorize local-only processing",exact=False).check()
        availability_panel.get_by_role("button",name="Generate local specialist priorities").click()
        expect(availability_panel.get_by_text("AI suggested — needs researcher review",exact=True)).to_be_visible(timeout=30000)
        availability_panel.get_by_role("button",name="Check saved local request").click();expect(availability_panel.get_by_text("Exact terminal receipt found",exact=False)).to_be_visible(timeout=30000)
        spid=availability_panel.get_by_label("Recover specialist proposal ID").input_value()
        sp=api(a,OWNER,"publication/specialist-model-inspect",{"id":spid})
        assert len(sp["checks"])==6 and sp["candidate"]["priorityCheckIds"] and all(q["severity"]=="Recommendation" and q["provenanceDigests"] for q in sp["checks"]) and not sp["scientificApproval"]
        api(a,OWNER,"publication/specialist-model-decide",{"id":spid,"proposalDigest":"0"*64,"decision":"Accepted","confirmedPriorityOnly":True,"rationale":"Synthetic forged package proposal."},403)
        availability_panel.get_by_label("Priority-only disposition rationale").fill("Synthetic priority-only review, no scientific approval.")
        availability_panel.get_by_role("button",name="Accept priority only").click()
        expect(availability_panel.get_by_text("Priority disposition: Accepted; no scientific approval.")).to_be_visible(timeout=30000)
        spl=api(a,OWNER,"ai-ledger/inspect",{})
        assert any(x["agentId"]=="peer-review" and x["humanDecision"]["domain"]=="specialist-priority" and x["humanDecision"]["current"] for x in spl["rows"])
        check("actual local six-category checklist priority and separate owner disposition",True)
        badscope={"packageId":package_id,"packageDigest":current_package["packageDigest"],"requestKey":"uat-unavailable-local",**version(a),"confirmedLocalProcessing":True}
        badsp=api(a,OWNER,"publication/specialist-model-generate",badscope)
        assert badsp["status"]=="failed" and badsp["candidate"] is None
        badinspect=api(a,OWNER,"publication/specialist-model-inspect",{"id":badsp["id"]})
        assert badinspect["state"]=="Failed" and badinspect["candidate"] is None and "Not Configured" in badinspect["failure"]
        api(a,OWNER,"publication/specialist-model-generate",badscope,409)
        api(a,OWNER,"publication/specialist-model-decide",{"id":spid,"proposalDigest":sp["proposalDigest"],"decision":"Accepted","confirmedPriorityOnly":True,"rationale":"Duplicate synthetic disposition."},403)
        check("actual unavailable specialist receipt recoverable and replay denied",True)
        availability_panel.get_by_text("Six independent local model specialist proposals",exact=True).click()
        category_specs=[("methods","MethodologicalReviewAgent"),("statistics","StatisticalReviewAgent"),("domain","DomainReviewAgent"),("citations","CitationAuditAgent"),("journal","JournalEditorReviewAgent"),("language","LanguageClarityReviewAgent")]
        cat_ids=[]
        for key,name in category_specs:
            card=availability_panel.get_by_role("region",name=name+" local scoped proposal");expect(card).to_be_visible();expect(card.get_by_role("button",name="Generate category proposal")).to_be_disabled()
            card.get_by_label("Allow this category's Public issue-key processing locally.").check();card.get_by_role("button",name="Generate category proposal").click();expect(card.get_by_text("AI Suggested—Needs Researcher Review",exact=True)).to_be_visible(timeout=45000)
            rid=card.get_by_label("Recover category proposal ID").input_value();cat_ids.append(rid);rec=api(a,OWNER,"publication/specialist-model-inspect",{"id":rid});assert rec["reviewerKey"]==key and rec["reviewerStatus"]=="AI Suggested—Needs Researcher Review" and rec["state"]=="Proposed" and len(rec["checks"])==1 and rec["checks"][0]["reviewer"]==name and not rec["scientificApproval"] and all(i["key"].startswith(key+"-") and i["manuscriptLocation"]==rec["checks"][0]["sectionId"] and i["sectionTextSha256"]==rec["checks"][0]["sectionTextSha256"] and i["evidenceOrResultIds"] and i["confidenceBasis"].endswith("scientific validity not established.") for i in rec["issues"])
            if key=="methods":
                api(b,OWNER,"publication/specialist-model-inspect",{"id":rid},403);api(a,OWNER,"publication/specialist-model-decide",{"id":rid,"proposalDigest":rec["proposalDigest"],"decision":"Accepted","confirmedPriorityOnly":True,"rationale":"Wrong category review mode."},403)
                card.get_by_role("button",name="Check saved local request").click();expect(card.get_by_text("Exact terminal receipt found",exact=False)).to_be_visible(timeout=30000)
            card.get_by_label("Category-only disposition rationale").fill("Synthetic exact metadata issue selection reviewed; no scientific approval.");card.get_by_role("button",name="Accept scoped issue selection").click();expect(card.get_by_text("Category disposition: Accepted; no scientific approval.",exact=True)).to_be_visible(timeout=30000)
        assert len(set(cat_ids))==6
        cateledger=api(a,OWNER,"ai-ledger/inspect",{});catrows=[r for r in cateledger["rows"] if r["promptVersion"]=="specialist-category-v1" and r["status"]=="Succeeded"];assert len(catrows)==6 and len({r["feature"] for r in catrows})==6 and len({r["traceId"] for r in catrows})==6 and all(r["humanDecision"]["domain"]=="specialist-category" and r["humanDecision"]["current"] and not r["humanDecision"]["scientificApproval"] for r in catrows)
        cross=api(a,OWNER,"publication/specialist-model-generate",{**badscope,"reviewerKey":"statistics","requestKey":"uat-cross-category-specialist"});assert cross["status"]=="failed" and cross["reviewerStatus"]=="Reviewer Unavailable" and not cross["issues"] and cross["candidate"] is None
        api(a,OWNER,"publication/specialist-model-generate",{**badscope,"reviewerKey":"statistics","requestKey":"uat-cross-category-specialist"},409)
        unavailable=api(a,OWNER,"publication/specialist-model-generate",{**badscope,"reviewerKey":"journal"});assert unavailable["status"]=="failed" and unavailable["reviewerStatus"]=="Reviewer Unavailable" and not unavailable["issues"]
        api(a,OWNER,"publication/specialist-model-generate",{**badscope,"reviewerKey":"invented"},400)
        check("actual six independent configured model specialist category calls, exact structured issue/source receipts, separate human dispositions, cross-category invented issue and unavailable reviewer yield no issues or approval",True)



        assignment=api(a,OWNER,"publication/specialist-assign",{"packageId":package_id,"packageDigest":current_package["packageDigest"],"reviewerUid":"uat-specialist-synthetic","previousAssignmentId":None,"confirmedScopedPublicDisclosure":True,"rationale":"Synthetic exact Public quantitative package only."})
        revctx=browser.new_context(viewport={"width":1400,"height":1000});revctx.route("**/*",route_guard);revpage=revctx.new_page();signin(revpage,"uat-specialist@example.invalid","UAT Owner Synthetic Research");revpage.goto(BASE+"/#step-10",wait_until="domcontentloaded")
        api(revpage,OWNER,"publication/specialist-model-inspect",{"id":spid},403)
        api(revpage,OWNER,"publication/declarations-attest",forged_att,403)
        revpanel=revpage.get_by_role("region",name="Independent manuscript reviewer");revpanel.get_by_role("button",name="Load assigned manuscript").click();expect(revpanel.get_by_text("Exact review-only manuscript",exact=True)).to_be_visible(timeout=30000)
        for category,sid,decision in [("Originality","sec-2","Hold"),("Evidence","sec-2","Pass"),("Methods","sec-3","Pass"),("Analysis","sec-4","Pass"),("Limitations","sec-5","Pass"),("Compliance","sec-6","Hold")]:
            revpanel.get_by_label(category+" section reference").select_option(sid);revpanel.get_by_label(category+" disposition").select_option(decision);revpanel.get_by_label(category+" critique").fill("Synthetic bounded empirical reviewer assessment; no independent scientific certification.")
            if decision!="Pass":
                revpanel.get_by_label(category+" severity").select_option("Major");revpanel.get_by_label(category+" rationale").fill("Synthetic exact section/provenance review rationale.");revpanel.get_by_label(category+" suggested correction").fill("Address the specific reported issue and obtain independent review.");revpanel.get_by_label(category+" confidence").select_option("Medium")
        revpanel.get_by_label("I am the separately authenticated human Reviewer",exact=False).check();revpanel.get_by_label("I acknowledge this does not establish publication readiness",exact=False).check();revpanel.get_by_role("button",name="Record specialist critique").click();expect(revpanel.get_by_text("Reviewer disposition: Hold")).to_be_visible(timeout=30000)
        reviewer=api(a,OWNER,"publication/specialist-owner-inspect",{"assignmentId":assignment["assignment"]["id"]});assert all(x["issue"]["severity"]=="Major" and x["issue"]["confidence"]=="Medium" and x["issue"]["evidenceOrResultIds"]==[x["provenanceDigest"]] for x in reviewer["review"]["review"]["checks"] if x["decision"]!="Pass");check("actual third synthetic Reviewer independently reviewed exact empirical package, unresolved originality/compliance Hold",reviewer["current"] and reviewer["review"]["review"]["overall"]=="Hold" and not reviewer["readiness"]["publicationReady"])
        revctx.close();a.goto(BASE+"/#step-1",wait_until="domcontentloaded");a.reload(wait_until="domcontentloaded");open_project(a,"UAT Owner Synthetic Research");a.goto(BASE+"/#step-10",wait_until="domcontentloaded")
        lg=a.get_by_role("region",name="Server AI assistance ledger")
        lg.get_by_text("Agent availability and limitations",exact=True).click()
        lg.get_by_role("button",name="Check registered agent availability").click()
        expect(lg.get_by_text("21 registered agents · provider availability not established")).to_be_visible(timeout=30000)
        expect(lg.get_by_text("section-writer · Model proposal — configured provider required",exact=True)).to_be_visible()
        expect(lg.get_by_text("research-intake · Model proposal — configured provider required",exact=True)).to_be_visible()
        check("actual mounted owner agent availability labels configured-only and unavailable honestly",True)
        lg.get_by_role("button",name="Refresh server AI ledger").click()
        expect(lg.get_by_text("search-planning · Succeeded",exact=True).first).to_be_visible(timeout=30000)
        ledger_read=api(a,OWNER,"ai-ledger/inspect",{})
        assert ledger_read["historyCompleteness"]=="Unknown/Incomplete" and ledger_read["rows"] and any(x["status"]=="Succeeded" and x["disposition"]=="Proposed" for x in ledger_read["rows"]) and any(x["status"]=="Failed" and x["failureCode"]=="SCHEMA_VALIDATION_FAILED" and x["outputArtifactId"] is None for x in ledger_read["rows"])
        assert any(x.get("humanDecision") and x["humanDecision"]["decision"]=="Accepted" and x["humanDecision"]["current"] for x in ledger_read["rows"]) and any(x.get("humanDecision") and x["humanDecision"]["decision"]=="Rejected" and x["humanDecision"]["current"] for x in ledger_read["rows"])
        expect(lg.get_by_text("Human: Accepted · Current exact domain decision",exact=False)).to_have_count(13)
        expect(lg.get_by_text("Used once in draft "+lrid,exact=False)).to_be_visible()
        lrrows=[x for x in ledger_read["rows"] if x["promptVersion"]=="local-literature-review-arrangement-v1"];assert len(lrrows)==1 and lrrows[0]["feature"]=="LiteratureReviewWriter" and lrrows[0]["section"]=="Literature Review" and lrrows[0]["humanDecision"]["usedDraftId"]==lrid and lrrows[0]["humanDecision"]["current"]
        expect(lg.get_by_text("Used once in draft "+new_id,exact=False)).to_be_visible()
        expect(lg.get_by_text("Used once in draft "+used["usedDraftId"],exact=False)).to_be_visible();drs=[x for x in ledger_read["rows"] if x["promptVersion"]=="local-discussion-framing-v1"];assert len(drs)==2 and any(x["status"]=="Failed" and x["failureCode"]=="SCHEMA_VALIDATION_FAILED" and x["outputArtifactId"] is None for x in drs) and any(x["status"]=="Succeeded" and x["feature"]=="DiscussionWriter" and x["section"]=="Discussion" and x["humanDecision"]["domain"]=="discussion-framing" and x["humanDecision"]["current"] and x["humanDecision"]["usedDraftId"]==used["usedDraftId"] for x in drs)
        for k,dinfo in downstream_used.items():
            expect(lg.get_by_text("Used once in draft "+dinfo["usedDraftId"],exact=False)).to_be_visible();rows=[r for r in ledger_read["rows"] if r["promptVersion"]=="local-"+k.lower()+"-framing-v1"];assert len(rows)==2 and any(r["status"]=="Failed" and r["failureCode"]=="SCHEMA_VALIDATION_FAILED" and r["outputArtifactId"] is None for r in rows) and any(r["status"]=="Succeeded" and r["feature"]==k+"Writer" and r["section"]==k and r["humanDecision"]["domain"]==k.lower()+"-framing" and r["humanDecision"]["current"] and r["humanDecision"]["usedDraftId"]==dinfo["usedDraftId"] for r in rows)


        expect(lg.get_by_text("Human: Rejected · Current exact domain decision",exact=False)).to_be_visible()
        assert all(x["traceId"] and x["requestDigest"] and x["attemptDigest"] for x in ledger_read["rows"]) and "researchQuestion" not in json.dumps(ledger_read)
        api(b,OWNER,"ai-ledger/inspect",{},403);api(a,OWNER,"ai-ledger/inspect",{"forged":True},400)
        api(a,OWNER,"agents/search-strategy",{},409)
        path="projects/"+OWNER+"/aiGatewayAttempts/"+ledger_read["rows"][0]["traceId"]
        client_denied=a.evaluate("""async path=>{const {getFirebaseServices}=await import('/src/lib/firebase.ts');const r=await fetch('http://127.0.0.1:8080/v1/projects/demo-tehqiq/databases/(default)/documents/'+path,{headers:{Authorization:'Bearer '+await getFirebaseServices().auth.currentUser.getIdToken()}});return r.status;}""",path)
        check("actual server AI ledger bound trace/readback, proposal-only, legacy consent bypass closed and direct client denied",client_denied==403)
        if os.environ.get("TEHQIQ_UAT_REAL_LOCAL_SWAP")=="1":
            erows=ledger_read["embeddingRows"];assert len(erows)>=2 and {r["model"] for r in erows}=={"BAAI/bge-small-en-v1.5","intfloat/e5-small-v2"} and all(r["status"]=="Succeeded" and not r["scientificApproval"] and r["usage"]["totalTokens"] is None and r["outputArtifactId"] for r in erows) and "water supply to plants" not in json.dumps(erows)
            lg.get_by_text("Local semantic model calls (",exact=False).click();expect(lg.get_by_text("intfloat/e5-small-v2 · document · Succeeded",exact=True)).to_be_visible();expect(lg.get_by_text("BAAI/bge-small-en-v1.5 · document · Succeeded",exact=True)).to_be_visible()
            for col in ["aiEmbeddingAttempts","aiEmbeddingEvents"]:
                ep="projects/"+OWNER+"/"+col+"/"+erows[0]["traceId"]
                assert a.evaluate("""async path=>{const {getFirebaseServices}=await import('/src/lib/firebase.ts');const r=await fetch('http://127.0.0.1:8080/v1/projects/demo-tehqiq/databases/(default)/documents/'+path,{headers:{Authorization:'Bearer '+await getFirebaseServices().auth.currentUser.getIdToken()}});return r.status;}""",ep)==403
            check("actual two local semantic providers separately attributed in owner ledger without invented token usage or scientific approval; raw client receipt denied",True)

        pub=a.get_by_role("region",name="Governed publication package")
        pub.get_by_label("Recover review package ID").fill(package_id)
        pub.get_by_role("button",name="Inspect package").click()
        expect(pub.get_by_role("button",name="Download review ZIP package")).to_be_enabled(timeout=30000)
        expect(a.get_by_text("Historical client-side checks are not authoritative",exact=False)).to_be_visible()
        expect(a.get_by_text("Overall Status",exact=True)).to_have_count(0)
        jc=pub.get_by_role("region",name="Computed journal compliance");jc.get_by_role("button",name="Calculate current journal compliance").click()
        expect(jc.get_by_text("Computed review-only compliance",exact=True)).to_be_visible(timeout=60000)
        expect(jc.locator('[data-compliance-row="outlet-source"]')).to_contain_text("NOT VERIFIED")
        expect(jc.locator('[data-compliance-row="canonical-sections"]')).to_contain_text("PASS")
        expect(jc.locator('[data-compliance-row="figureLimit"]')).to_contain_text("0 explicitly selected reviewed figure files")
        failed_ui(a,pub,jc.get_by_role("button",name="Calculate current journal compliance"),"publication/journal-compliance",503)
        expect(jc.get_by_text("Computed review-only compliance",exact=True)).to_have_count(0)
        check("actual absent outlet, actual section and zero selected figure count, server failure clears cached compliance",True)
        failed_ui(a,pub,pub.get_by_role("button",name="Download review ZIP package"),"publication/formats",503)
        with a.expect_download(timeout=30000) as item:pub.get_by_role("button",name="Download review ZIP package").click()
        item.value.save_as(str(OUT/"quantitative-review-package.zip"))
        stale_method=api(a,OWNER,"publication/editorial-critic-inspect",{"id":mid});assert stale_method["current"] is False and stale_method["structureCopy"] is None
        api(a,OWNER,"publication/editorial-structure-export",{"proposalId":mid,"proposalDigest":mr["proposalDigest"]},403)
        stale_ml=api(a,OWNER,"ai-ledger/inspect",{});assert any(x["promptVersion"]=="local-methods-structure-v1" and x.get("humanDecision") and x["humanDecision"]["domain"]=="methods-structure" and x["humanDecision"]["current"] is False for x in stale_ml["rows"])
        check("actual later project revision makes accepted MethodsWriter review copy historical; export withheld, history retained",True)
        verify_review_archive(OUT/"quantitative-review-package.zip","quantitative")
        first_index,first_receipt=check_export_receipt(a,OWNER,OUT/"quantitative-review-package.zip")
        expect(pub.get_by_label("Recover export job ID")).to_have_value(first_index["exportId"])
        pub.get_by_role("button",name="Inspect generated archive receipt").click();expect(pub.get_by_text(first_receipt["jobDigest"],exact=False)).to_be_visible(timeout=30000)
        api(b,OWNER,"publication/export-job-inspect",{"exportId":first_index["exportId"]},403)
        job_path="workflowOrchestrationProjects/"+hashlib.sha256(json.dumps(OWNER,separators=(",",":")).encode()).hexdigest()+"/reviewExportJobs/"+first_index["exportId"]
        job_client=a.evaluate("""async path=>{const {getFirebaseServices}=await import('/src/lib/firebase.ts');const r=await fetch('http://127.0.0.1:8080/v1/projects/demo-tehqiq/databases/(default)/documents/'+path,{headers:{Authorization:'Bearer '+await getFirebaseServices().auth.currentUser.getIdToken()}});return r.status;}""",job_path)
        check("actual export-job metadata is server-only even for owner SDK/REST",job_client==403)

        preview_identity={"packageId":first_index["packageId"],"packageDigest":first_index["packageDigest"]}
        pub.get_by_role("combobox",name="Citation style preview").select_option("chicago-author-date")
        pub.get_by_role("button",name="Render citation style preview").click()
        expect(pub.get_by_text("Rendered review-only CSL",exact=True)).to_be_visible(timeout=30000)
        author_preview=api(a,OWNER,"publication/citation-style-preview",{**preview_identity,"styleId":"chicago-author-date"})["preview"]
        assert author_preview["style"]["format"]=="author-date" and author_preview["inText"] and author_preview["bibliography"] and author_preview["officialOutletVerified"] is False
        pub.get_by_role("combobox",name="Citation style preview").select_option("ieee")
        pub.get_by_role("button",name="Render citation style preview").click()
        expect(pub.get_by_text("Rendered review-only CSL",exact=True)).to_be_visible(timeout=30000)
        numeric_preview=api(a,OWNER,"publication/citation-style-preview",{**preview_identity,"styleId":"http://www.zotero.org/styles/ieee"})["preview"]
        assert numeric_preview["style"]["format"]=="numeric" and numeric_preview["inText"][0]["text"]=="[1]"
        assert api(a,OWNER,"publication/citation-style-preview",{**preview_identity,"styleId":"unknown custom journal"})["preview"]["status"]=="Unavailable"
        assert api(a,OWNER,"publication/citation-style-preview",{**preview_identity,"styleId":None})["preview"]["status"]=="Unavailable"
        api(b,OWNER,"publication/citation-style-preview",{**preview_identity,"styleId":"ieee"},403)
        api(a,OWNER,"publication/citation-style-preview",{**preview_identity,"styleId":"ieee","styleXml":"forged"},400)
        check("actual mounted author-date and numeric CSL previews, unknown target/style, forged XML and outsider denied",True)
        with a.expect_download(timeout=60000) as item:pub.get_by_role("button",name="Download review PDF",exact=True).click()
        item.value.save_as(str(OUT/"quantitative-review.pdf"));verify_standalone_pdf(OUT/"quantitative-review.pdf",OUT/"quantitative-review-package.zip","quantitative")
        verify_all_direct_formats(a,pub,"quantitative")
        pub.get_by_role("button",name="Check optional reviewed artifacts").click();optional_label="Separately owner-reviewed Literature Review (JSON supplement)";expect(pub.get_by_label(optional_label)).to_be_visible(timeout=30000)
        lropts=api(a,OWNER,"publication/format-options",{"packageId":first_index["packageId"],"packageDigest":first_index["packageDigest"]});lr_option=next(x for x in lropts["options"] if x["label"]==optional_label);pub.get_by_label(optional_label).check()
        with a.expect_download(timeout=60000) as item:pub.get_by_role("button",name="Download review ZIP package").click()
        item.value.save_as(str(OUT/"quantitative-literature-review.zip"));
        with zipfile.ZipFile(OUT/"quantitative-literature-review.zip") as archive:
            assert archive.testzip() is None;ix=json.loads(archive.read("archive-manifest-REVIEW-ONLY.json"));bs=archive.read("literature-review-REVIEW-ONLY.json");obj=json.loads(bs);core=json.loads(archive.read("manifest-REVIEW-ONLY.json"));assert len(core["selectedSections"])==6 and core["manuscriptSha256"]==first_index["sourceManuscriptSha256"] and ix["selectedArtifactIds"]==[lr_option["id"]] and ix["selectedArtifactBindings"][0]==obj["binding"] and obj["binding"]["draftId"]==lrid and obj["binding"]["textSha256"]==hashlib.sha256(obj["text"].encode()).hexdigest() and obj["citations"] and {sp["claimId"] for sp in obj["spans"]}=={lrclaim,lrnumclaim} and obj["localWriterProvenance"]==lrproof and obj["binding"]["localWriterProvenanceDigest"]==hashlib.sha256(json.dumps(lrproof,sort_keys=True,ensure_ascii=False,separators=(",",":")).encode()).hexdigest() and "exactPassage" not in bs.decode() and hashlib.sha256(bs).hexdigest()==next(x["sha256"] for x in ix["files"] if x["filename"]=="literature-review-REVIEW-ONLY.json")
            cov=obj["numericEvidence"]["coverageAudit"];raw=obj["text"].encode("utf-16-le");assert cov["version"]=="numeric-occurrence-coverage-v1" and cov["issueCount"]==len(cov["issues"]) and all(raw[x["start"]*2:x["end"]*2].decode("utf-16-le")==x["rawToken"] for x in cov["issues"])
        pub.get_by_label(optional_label).uncheck()
        pub.get_by_role("button",name="Check optional reviewed artifacts").click();expect(pub.get_by_label("Reviewed Results provenance (JSON supplement)")).to_be_visible(timeout=30000)
        expect(pub.get_by_text("Comparison table and interval figure · Needs separate review",exact=False)).to_be_visible()
        v=api(a,OWNER,"publication/format-options",{"packageId":first_index["packageId"],"packageDigest":first_index["packageDigest"]})["visual"]
        expect(pub.get_by_role("img",name="Mean difference and method-specific uncertainty interval")).to_be_visible()
        pub.get_by_role("img",name="Mean difference and method-specific uncertainty interval").screenshot(path=str(OUT/"comparison-figure-preview.png"))
        vb={"packageId":first_index["packageId"],"packageDigest":first_index["packageDigest"],"artifactId":v["id"],"artifactDigest":v["artifactDigest"],"confirmedExact":True,"decision":"Reviewed","rationale":"Checked exact synthetic comparison summary and preview."}
        api(b,OWNER,"publication/visual-review",vb,403)
        api(a,OWNER,"publication/formats",{"packageId":vb["packageId"],"packageDigest":vb["packageDigest"],"selectedArtifactIds":[v["id"]]},403)
        api(a,OWNER,"publication/journal-compliance",{"packageId":vb["packageId"],"packageDigest":vb["packageDigest"],"selectedArtifactIds":[v["id"]]},403)
        check("actual withdrawn figure/table cannot enter computed compliance",True)
        pub.get_by_label("I reviewed the exact summary and file hashes.").check()
        pub.get_by_label("Artifact review rationale").fill(vb["rationale"])
        pub.get_by_role("button",name="Record comparison artifact review").click()
        expect(pub.get_by_text("Comparison artifact disposition recorded.",exact=False)).to_be_visible(timeout=30000)
        pub.get_by_role("button",name="Check optional reviewed artifacts").click();expect(pub.get_by_label("Reviewed comparison table and interval figure")).to_be_visible(timeout=30000)
        pub.get_by_label("Reviewed comparison table and interval figure").check()
        jc.get_by_role("button",name="Calculate current journal compliance").click();expect(jc.get_by_text("Computed review-only compliance",exact=True)).to_be_visible(timeout=60000)
        expect(jc.locator('[data-compliance-row="figureLimit"]')).to_contain_text("1 explicitly selected reviewed figure files")
        expect(jc.locator('[data-compliance-row="tableLimit"]')).to_contain_text("1 explicitly selected reviewed table files")

        with a.expect_download(timeout=60000) as item:pub.get_by_role("button",name="Download review ZIP package").click()
        item.value.save_as(str(OUT/"quantitative-visuals.zip"))
        import zipfile,xml.etree.ElementTree as ET
        with zipfile.ZipFile(OUT/"quantitative-visuals.zip") as visual_archive:
            ix=json.loads(visual_archive.read("archive-manifest-REVIEW-ONLY.json"));assert visual_archive.testzip() is None and ix["selectedArtifactIds"]==[v["id"]]
            for f in v["files"]:assert hashlib.sha256(visual_archive.read(f["filename"])).hexdigest()==f["sha256"]
            table=json.loads(visual_archive.read("table-comparison-REVIEW-ONLY.json"));assert table==v["summary"] and table["publicationReady"] is False; assert table["rows"][0][1]==ar["result"]["numericResults"]["meanDifference"] and table["rows"][1][1]==ar["result"]["numericResults"]["ciLower"] and table["rows"][2][1]==ar["result"]["numericResults"]["ciUpper"]
            svg=ET.fromstring(visual_archive.read("figure-comparison-REVIEW-ONLY.svg"));assert svg.tag.endswith("svg") and len(svg.findall(".//{http://www.w3.org/2000/svg}circle"))==1
            for record in table["numericProvenance"]:
                assert record["analysisRunId"]==ar["id"] and record["algorithmVersion"]==ar["result"]["engineVersion"]
                assert record["value"]==ar["result"]["numericResults"][record["fieldPath"].split(".")[1]]
                assert record["datasetHash"]==ar["result"]["datasetHash"] and record["planHash"]==ar["result"]["planHash"]
            assert table["numericProvenance"][0]["unit"]=="points" and table["numericProvenance"][0]["unitBasis"]=="Researcher-reported" and table["numericProvenance"][0]["unitDeclarationDigest"]==an["unitDeclarationDigest"]
            assert next(r for r in table["numericProvenance"] if r["fieldPath"]=="numericResults.n1")["unitBasis"]=="Method-defined"
        api(a,OWNER,"publication/visual-review",{**vb,"unit":"invented volts"},403)
        check("actual table/caption exact field, dataset, plan, method and unit provenance; forged field denied",True)
        check("actual reviewed numerical summary and SVG hashes, exact archive, prior unreviewed and outsider denied",True)
        # Exhaust each actual eligible combination for this current canonical package (three kinds, 2^3 cases).
        opts_all=api(a,OWNER,"publication/format-options",preview_identity);avail=opts_all["availability"]
        assert [r["state"] for r in avail]==["Eligible","Eligible","Unavailable","Eligible"] and all(not r["selected"] for r in avail)
        choices=[(r["id"],next(o["label"] for o in opts_all["options"] if o["id"]==r["id"]),r["filenames"]) for r in avail if r["state"]=="Eligible"]
        for mask in range(8):
            for i,(_,label,_) in enumerate(choices):
                pub.get_by_label(label).set_checked(bool(mask&(1<<i)))
            expected_ids={id for i,(id,_,_) in enumerate(choices) if mask&(1<<i)}
            expected_files={name for i,(_,_,names) in enumerate(choices) if mask&(1<<i) for name in names}
            optional_names={name for _,_,names in choices for name in names}
            with a.expect_download(timeout=60000) as item:pub.get_by_role("button",name="Download review ZIP package").click()
            path=OUT/f"quantitative-selection-{mask}.zip";item.value.save_as(str(path))
            with zipfile.ZipFile(path) as z:
                ix=json.loads(z.read("archive-manifest-REVIEW-ONLY.json"));assert z.testzip() is None and len(z.namelist())==len(set(z.namelist())) and set(z.namelist())=={r["filename"] for r in ix["files"]}|{"archive-manifest-REVIEW-ONLY.json"}
                assert set(ix["selectedArtifactIds"])==expected_ids and {r["id"] for r in ix["optionalArtifactAvailability"] if r["selected"]}==expected_ids and set(z.namelist())&optional_names==expected_files and ix["publicationReady"] is False
                for f in ix["files"]:
                    bs=z.read(f["filename"]);assert bs and len(bs)==f["size"] and hashlib.sha256(bs).hexdigest()==f["sha256"] and f["mime"]
                rec=api(a,OWNER,"publication/export-job-inspect",{"exportId":ix["exportId"]});assert rec["job"]["archive"]["sha256"]==hashlib.sha256(path.read_bytes()).hexdigest() and rec["job"]["archiveManifest"]["sha256"]==hashlib.sha256(z.read("archive-manifest-REVIEW-ONLY.json")).hexdigest()
            check(f"actual optional selection mask {mask} exact files/hash/size/MIME, no placeholders",True)
        for _,label,_ in choices:pub.get_by_label(label).uncheck()
        lrpanel=a.get_by_role("region",name="Governed manuscript drafting");lrpanel.get_by_label("Recover draft ID").fill(lrid);lrpanel.get_by_role("button",name="Inspect saved draft").click();expect(lrpanel.get_by_role("button",name="Withdraw Literature Review")).to_be_visible(timeout=30000);lrpanel.get_by_label("Withdraw this exact optional Literature Review",exact=False).check();lrpanel.get_by_label("Literature Review withdrawal rationale").fill("Withdraw exact optional review artifact from future archives.");lrpanel.get_by_role("button",name="Withdraw Literature Review").click();expect(lrpanel.get_by_text("Optional Literature Review withdrawn",exact=False)).to_be_visible(timeout=30000)
        lrbody={"packageId":first_index["packageId"],"packageDigest":first_index["packageDigest"],"selectedArtifactIds":[lr_option["id"]]};api(a,OWNER,"publication/formats",lrbody,403);api(a,OWNER,"publication/journal-compliance",lrbody,403);assert all(x["id"]!=lr_option["id"] for x in api(a,OWNER,"publication/format-options",{"packageId":first_index["packageId"],"packageDigest":first_index["packageDigest"]})["options"])
        assert not api(a,OWNER,"manuscript/local-writer-inspect",{"id":lrwriterid})["current"]
        check("actual explicitly selected distinct Literature Review ZIP supplement exact source, claim, hash and six-section compatibility; withdrawal blocks reuse",True)
        pub.get_by_label("I reviewed the exact summary and file hashes.").check();pub.get_by_label("Artifact review rationale").fill("Withdraw synthetic artifact review for regression.")
        pub.get_by_role("button",name="Withdraw comparison artifact review").click()
        expect(pub.get_by_text("Comparison artifact disposition recorded.",exact=False)).to_be_visible(timeout=30000)
        api(a,OWNER,"publication/formats",{"packageId":vb["packageId"],"packageDigest":vb["packageDigest"],"selectedArtifactIds":[v["id"]]},403)
        pub.get_by_role("button",name="Check optional reviewed artifacts").click();expect(pub.get_by_label("Reviewed Results provenance (JSON supplement)")).to_be_visible(timeout=30000)
        check("withdrawn visual cannot be included",True)
        pub.get_by_label("Reviewed Results provenance (JSON supplement)").check()
        with a.expect_download(timeout=60000) as item:pub.get_by_role("button",name="Download review ZIP package").click()
        item.value.save_as(str(OUT/"quantitative-selected-package.zip"));selected_index=verify_review_archive(OUT/"quantitative-selected-package.zip","quantitative",selected=True)
        selected_job,_=check_export_receipt(a,OWNER,OUT/"quantitative-selected-package.zip",selected=True);selected_artifact=selected_index["selectedArtifactIds"][0]
        assert selected_job["exportId"]!=first_index["exportId"]
        api(a,OWNER,"publication/formats",{"packageId":first_index["packageId"],"packageDigest":first_index["packageDigest"],"selectedArtifactIds":["reviewresults-"+"f"*48]},403)

        qp0=api(a,OWNER,"publication/inspect",{"packageId":package_id});quant_body={"packageId":package_id,"packageDigest":qp0["packageDigest"]}
        eth=a.get_by_role("region",name="Ethics scope workspace");expect(eth).to_be_visible(timeout=30000)
        eth.get_by_label("Exact reviewed package ID for ethics").fill(package_id);eth.get_by_role("button",name="Load reviewed package for ethics").click()
        expect(eth.get_by_label("Ethics applicability")).to_be_visible(timeout=30000);assert eth.get_by_label("Ethics applicability").locator("option[value='Not applicable']").evaluate("e=>e.disabled===true")
        eth.get_by_label("Ethics applicability").select_option("Required");eth.get_by_label("Actual study and data scope").select_option("Primary human participants or identifiable records")
        eth.get_by_label("Applicability rationale").fill("Synthetic test of reported required scope; no actual participant records.")
        eth.get_by_label("Committee name (reported, optional)").fill("Synthetic reported committee")
        eth.get_by_label("Institution (reported, optional)").fill("Synthetic reported institution")
        eth.get_by_label("Consent status").select_option("Unknown");eth.get_by_label("Waiver status").select_option("Unknown")
        eth.get_by_label("Privacy considerations").fill("Synthetic fixture only; no identifiable information or actual approval.")
        eth.get_by_label("I personally confirm the exact reviewed manuscript",exact=False).check();eth.get_by_role("button",name="Record reported ethics scope").click()
        expect(eth.get_by_text("Current reported ethics scope: Required",exact=True)).to_be_visible(timeout=30000)
        er=api(a,OWNER,"publication/ethics-inspect",{});assert er["receipt"]["approvalId"] is None and er["receipt"]["officialEthicsVerified"] is False and er["receipt"]["packageId"]==package_id
        api(b,OWNER,"publication/ethics-inspect",{},403)
        erbody={"packageId":package_id,"packageDigest":quant_body["packageDigest"],"priorDigest":er["receiptDigest"],"applicability":"Required","scope":"Primary human participants or identifiable records","rationale":"Synthetic required scope only.","committeeName":None,"institution":None,"approvalId":"synthetic-reference","approvalDate":"2099-01-01","consentStatus":"Unknown","waiverStatus":"Unknown","waiverReference":None,"registrationId":None,"protocolId":None,"privacyRationale":"Synthetic fixture no personal data.","confirmedExactPackage":True,"confirmedReportedOnly":True,"confirmedNoPrimaryOrIdentifiableData":False}
        api(a,OWNER,"publication/ethics-save",erbody,400);api(a,OWNER,"publication/ethics-save",{**erbody,"approvalDate":None,"officialEthicsVerified":True},400)
        check_preflight(a,OWNER,quant_body,"actual required ethics reported with missing approval remains blocked",{"applicable-ethics":"Blocked"})
        eth.get_by_label("Ethics withdrawal rationale").fill("Withdraw synthetic reported ethics scope for regression.");eth.get_by_role("button",name="Withdraw reported ethics scope").click();expect(eth.get_by_text("Prior ethics scope withdrawn; final release remains Hold.")).to_be_visible(timeout=30000)
        check("actual required ethics workspace immutable report, missing/invalid/forged approval and withdrawal blocked",True)
        pre=pub.get_by_role("region",name="Submission preflight checklist");pre.get_by_role("button",name="Check submission preflight").click()
        expect(pre.get_by_text("Publication on Hold — no final file authorized.")).to_be_visible(timeout=60000)
        expect(pre.get_by_text("Applicable ethics and consent",exact=True)).to_be_visible()
        check("actual authenticated preflight UI shows five categories and no final release control",pre.locator("li").count()==5 and pre.get_by_role("button",name=re.compile("submit manuscript|download final",re.I)).count()==0)
        report,gates=check_preflight(a,OWNER,quant_body,"actual missing applicable ethics, withdrawn author and synthetic inputs each block final export",{"citation-validity":"Current review evidence","analysis-approval":"Current review evidence","applicable-ethics":"Blocked","author-reviewer-signoff":"Blocked","demo-contamination":"Blocked"})
        assert report["packageCurrent"] and "applicable ethics approval" in gates["applicable-ethics"]["reason"] and report["outlet"]["state"]=="Blocked"
        api(b,OWNER,"publication/submission-preflight",quant_body,403);api(b,OWNER,"publication/submission-export",quant_body,403)
        api(a,OWNER,"publication/submission-preflight",{**quant_body,"publicationReady":True},400)
        api(a,OWNER,"publication/submission-preflight",{**quant_body,"packageDigest":"f"*64},403)
        partial=api(a,OWNER,"publication/package",{"packageKey":"uat-preflight-partial","selections":[x for x in qp0["package"]["selections"] if x["kind"]=="Literature"],"profileId":qp0["package"]["profileId"],"confirmedDraftOnly":True,**version(a)})
        partial_body={"packageId":partial["package"]["id"],"packageDigest":partial["packageDigest"]}
        api(a,OWNER,"publication/review",{**partial_body,"confirmedExactPackage":True,"confirmedNotReady":True,"decision":"Reviewed","rationale":"Synthetic partial review, no missing analysis approval assumed.",**version(a)})
        check_preflight(a,OWNER,partial_body,"actual missing reviewed Methods/Results blocks final export independently",{"analysis-approval":"Blocked","citation-validity":"Unknown"})

        api(b,OWNER,"publication/formats",{"packageId":package_id,"packageDigest":"f"*64},403)
        # Two new real browser numerical methods, explicit saved plan, exact
        # synthetic inputs, individual approvals, execution/download/review.
        a.goto(BASE+"/#step-6",wait_until="domcontentloaded")
        stats=a.get_by_role("region",name="Governed statistics")
        expect(stats).to_be_visible(timeout=30000)
        assert stats.get_by_label("Persisted analysis plan").locator("option[value=plan-unsupported-uat]").evaluate("e=>e.disabled===true")
        comparison_runs=[]
        for planid,csv,stat,value,pval,word in [
            ("plan-paired-uat","first,second\n8,6\n12,9\n7,8\n15,11\n9,6","t",2.5574480523640246,.06280761100070112,"first minus second measurement"),
            ("plan-anova-uat","score,group\n2,A\n3,A\n4,A\n6,A\n5,B\n6,B\n7,B\n9,B\n10,B\n8,C\n9,C\n11,C\n14,C","f",9.729253706889486,.004507609728796469,"omnibus"),
            ("plan-mann-uat","score,group\n1,A\n2,A\n2,A\n4,A\n2,B\n3,B\n3,B\n5,B","u1",4,.2857142857142857,"Mann"),
            ("plan-wilcoxon-uat","first,second\n0,0\n1,0\n0,1\n2,0\n0,2\n3,0","w",5,.6875,"Wilcoxon"),
            ("plan-kruskal-uat","score,group\n1,A\n2,A\n3,A\n4,A\n5,A\n4,B\n5,B\n6,B\n7,B\n8,B\n6,C\n7,C\n8,C\n9,C\n10,C","h",9.641081081081081,.008062427891900086,"Kruskal"),
            ("plan-repeated-uat","c1,c2,c3\n2,4,8\n3,5,9\n4,5,7\n5,9,12\n6,8,10\n5,7,14\n4,8,11","f",46.439306358381494,3.2222470005770324e-05,"Greenhouse–Geisser"),
            ("plan-linear-uat","y,x\n2,1\n5,2\n4,3\n8,4\n9,5\n10,6\n15,7\n14,8","slope",1.8214285714285714,.00011154473548546526,"ordinary least squares"),
            ("plan-logistic-uat","y,x\n0,0\n0,1\n1,2\n0,3\n1,4\n1,5\n0,6\n1,7","slope",.4332014766600124,.2478375309823757,"binary logistic regression")]:
            stats.get_by_label("Persisted analysis plan").select_option(planid)
            if planid=="plan-paired-uat":
                api(a,OWNER,"analysis/propose",{"planId":planid,"filename":"bad-units.csv","csv":csv,"dataKind":"Synthetic","confirmedDeidentified":True,"rationale":"Synthetic different matched units denied.","measurementUnits":[{"variableName":"first","unit":"kg"},{"variableName":"second","unit":"g"}],"confirmedReportedUnits":True},400)
                stats.get_by_label("Reported unit for first",exact=True).fill("mm")
                stats.get_by_label("Reported unit for second",exact=True).fill("mm")
                stats.get_by_label("I confirm these are exactly the original reported unit labels",exact=False).check()
            stats.get_by_label("CSV file").set_input_files({"name":planid+".csv","mimeType":"text/csv","buffer":csv.encode()})
            stats.get_by_label("Data origin").select_option("Synthetic")
            stats.get_by_label("I confirm lawful use",exact=False).check()
            stats.get_by_label("Dataset origin, measurement units and assumptions").fill("Synthetic reference fixture only, arbitrary units, reviewed method-specific assumptions.")
            stats.get_by_role("button",name="Save exact inputs").click()
            expect(stats.get_by_text("Immutable input receipt")).to_be_visible(timeout=30000)
            run_id=stats.get_by_label("Recover saved analysis ID").input_value()
            stats.get_by_label("I reviewed exact saved dataset",exact=False).check()
            stats.get_by_label("I assessed",exact=False).check()
            stats.get_by_label("Approval rationale").fill("Synthetic exact input and method-specific assumptions reviewed.")
            stats.get_by_role("button",name="Approve exact inputs").click()
            expect(stats.get_by_role("button",name="Execute local test")).to_be_enabled(timeout=30000)
            if planid=="plan-paired-uat":failed_ui(a,stats,stats.get_by_role("button",name="Execute local test"),"analysis/execute",200,{"status":"failed"})
            stats.get_by_role("button",name="Execute local test").click()
            expect(stats.get_by_text("Completed — not manuscript approved")).to_be_visible(timeout=30000)
            with a.expect_download(timeout=30000) as item:stats.get_by_role("button",name="Download result JSON").click()
            item.value.save_as(str(OUT/(planid+".json")))
            nr=json.loads((OUT/(planid+".json")).read_text())["result"]
            assert abs(nr["result"]["numericResults"][stat]-value)<1e-10 and abs(nr["result"]["numericResults"]["pValue"]-pval)<1e-10 and nr["result"]["dataKind"]=="Synthetic"
            stats.get_by_label("I reviewed exact numeric results",exact=False).check()
            stats.get_by_label("Independent review rationale").fill("Synthetic exact numerical results and limitations reviewed, no empirical conclusion.")
            stats.get_by_role("button",name="Record review").click()
            expect(stats.get_by_text("Review: Reviewed. No manuscript approval.")).to_be_visible(timeout=30000)
            w=api(a,OWNER,"analysis/result-wording",{"analysisId":run_id})
            assert word in w["wording"]["text"] and "Synthetic input fixture only" in w["wording"]["text"]
            mp=api(a,OWNER,"manuscript/methods-preview",{"sectionId":"sec-3","questionId":"rq-uat","analysisId":run_id})
            assert ("second matched measurement" in mp["assembly"]["text"])==(stat in ["t","w"])
            if planid=="plan-repeated-uat":
                assert "ordered repeated condition columns" in mp["assembly"]["text"] and "sphericity not independently verified" in mp["assembly"]["text"]
                assert abs(nr["result"]["numericResults"]["epsilon"]-.751135650646254)<1e-10 and nr["result"]["numericResults"]["contrastRank"]==2 and nr["result"]["numericResults"]["measurementCount"]==21 and abs(nr["result"]["numericResults"]["contrastCovariance"][0]["values"][0]-.6428571428571429)<1e-10
            if planid=="plan-linear-uat":
                assert "numeric predictor (intercept included)" in mp["assembly"]["text"] and "grouping variable" not in mp["assembly"]["text"]
                assert abs(nr["result"]["numericResults"]["coefficients"]["slope"]["ciLower"]-1.3211060572260465)<1e-9
            if planid=="plan-logistic-uat":
                assert "numeric predictor (intercept included)" in mp["assembly"]["text"] and "grouping variable" not in mp["assembly"]["text"]
                assert abs(nr["result"]["numericResults"]["coefficients"]["slope"]["oddsRatio"]-1.5421869040684044)<1e-9
            api(b,OWNER,"analysis/execute",{"id":run_id},403)
            check("actual owner "+planid+" UI exact golden result, separate review, Methods and wording lineage",True)
            exact_approval=api(a,OWNER,"analysis/result-approve",{"analysisId":run_id,"wordingDigest":w["wordingDigest"],"resultHash":nr["resultHash"],"confirmedExactWording":True,"confirmedOriginAndLimits":True,"rationale":"Synthetic exact named result field wording and limitations reviewed."})
            comparison_runs.append({"plan":planid,"run":run_id,"wording":w["wording"],"resultHash":nr["resultHash"],"approval":exact_approval["approval"]["approvalId"]})

            stats.get_by_role("button",name="Start separate proposal").click()
        # Revoke the exact original quantitative receipt only after all numerical UAT checks.
        api(a,OWNER,"analysis/revoke",{"id":an["id"],"rationale":"Synthetic original analysis withdrawn to verify final gate."})
        stale_discussion=api(a,OWNER,"manuscript/discussion-writer-inspect",{"id":pid});assert stale_discussion["state"]=="Consumed" and not stale_discussion["current"] and stale_discussion["proposed"] is None and stale_discussion["usedDraftId"]==used["usedDraftId"];assert api(a,OWNER,"manuscript/synthesis-inspect",{"draftId":used["usedDraftId"]})["current"] is False;check("actual revoked original result invalidates Discussion model use current scope",True)
        for k,dinfo in downstream_used.items():
            stale=api(a,OWNER,dinfo["route"]+"inspect",{"id":dinfo["id"]});assert stale["state"]=="Consumed" and not stale["current"] and stale["proposed"] is None and stale["usedDraftId"]==dinfo["usedDraftId"];assert api(a,OWNER,"manuscript/synthesis-inspect",{"draftId":dinfo["usedDraftId"]})["current"] is False;check("actual revoked original result invalidates "+k+" model use",True)


        check_preflight(a,OWNER,quant_body,"actual revoked original analysis blocks final export independently",{"analysis-approval":"Blocked","citation-validity":"Unknown"})
        api(a,OWNER,"publication/formats",{**quant_body,"selectedArtifactIds":[selected_artifact]},403)
        historical=api(a,OWNER,"publication/export-job-inspect",{"exportId":selected_job["exportId"]});check("actual revoked package cannot regenerate selected supplement; historical receipt only",historical["historicalOnly"] and "files" not in historical)

        # Isolated admin emulator fixture marks the project as demo, then restores the exact flag.
        # This never modifies real cloud data or bypasses the actual authenticated route.
        demo_patch=project_url+"?"+urlencode([("updateMask.fieldPaths","isDemoProject")])
        def fixture_demo_flag(value):
            req=Request(demo_patch,headers={**admin,"Content-Type":"application/json"},data=json.dumps({"fields":{"isDemoProject":{"booleanValue":value}}}).encode(),method="PATCH")
            with urlopen(req,timeout=10) as response:assert response.status==200
        fixture_demo_flag(True)
        try:
            demo,_=check_preflight(a,OWNER,quant_body,"actual persisted demo project flag independently blocks final export",{"demo-contamination":"Blocked"})
            assert demo["packageIdentityVerified"] is False and demo["manifestSha256"] is None
        finally:fixture_demo_flag(False)
        # Run full real authenticated partial-package exports for each newly mapped method.
        # The original full package has already been revoked and tested; revisions are deliberate.
        a.goto(BASE+"/#step-1",wait_until="domcontentloaded")
        parent_id=rd["draft"]["id"]
        expected_fields={
            "plan-paired-uat":["nPairs","mean1","mean2","meanDifference","t","df","pValue","ciLower","ciUpper","cohensDz"],
            "plan-anova-uat":["groups.0.n","groups.1.mean","groups.2.variance","f","dfBetween","dfWithin","pValue","etaSquared","omegaSquared"],
            "plan-mann-uat":["n1","n2","u1","pValue","rankBiserial","probabilityOfSuperiority"],
            "plan-wilcoxon-uat":["nPairs","nNonzero","zeroDifferences","w","pValue","rankBiserial"],
            "plan-kruskal-uat":["groups.0.n","groups.1.meanRank","groups.2.n","h","df","pValue","rankAdjustedEffect"],
            "plan-repeated-uat":["subjects","conditionCount","conditions.0.mean","conditions.1.mean","conditions.2.mean","epsilon","correctedDfCondition","correctedDfError","f","pValue","partialEtaSquared"],
            "plan-linear-uat":["n","df","rSquared","rmse","coefficients.intercept.estimate","coefficients.slope.estimate","coefficients.slope.standardError","coefficients.slope.t","coefficients.slope.pValue","coefficients.slope.ciLower","coefficients.slope.ciUpper"],
            "plan-logistic-uat":["n","events","nonEvents","logLikelihood","mcfaddenPseudoRSquared","coefficients.intercept.estimate","coefficients.slope.estimate","coefficients.slope.standardError","coefficients.slope.z","coefficients.slope.pValue","coefficients.slope.ciLower","coefficients.slope.ciUpper","coefficients.slope.oddsRatio","coefficients.slope.oddsRatioCiLower","coefficients.slope.oddsRatioCiUpper"]}
        previous=None
        for group_id,chosen in enumerate([comparison_runs[:4],comparison_runs[4:]]):
            d=api(a,OWNER,"analysis/result-draft",{"draftKey":"uat-named-methods-"+str(group_id),"sectionId":"sec-4","approvalIds":[x["approval"] for x in chosen],"parentDraftId":parent_id,"confirmedExactAssembly":True,**version(a)})
            parent_id=d["draft"]["id"]
            api(a,OWNER,"analysis/result-review",{"draftId":parent_id,"draftDigest":d["draftDigest"],"confirmedExactDraft":True,"decision":"Reviewed","rationale":"Synthetic exact named method result revision, no new scientific interpretation.",**version(a)})
            result_pkg=api(a,OWNER,"publication/package",{"packageKey":"uat-named-methods-package-"+str(group_id),"selections":[{"sectionId":"sec-4","kind":"Results","draftId":parent_id,"draftDigest":d["draftDigest"]}],"profileId":None,"confirmedDraftOnly":True,**version(a)})
            body={"packageId":result_pkg["package"]["id"],"packageDigest":result_pkg["packageDigest"]}
            api(a,OWNER,"publication/review",{**body,"confirmedExactPackage":True,"confirmedNotReady":True,"decision":"Reviewed","rationale":"Synthetic partial Results numeric manifest review; not final.",**version(a)})
            a.goto(BASE+"/#step-10",wait_until="domcontentloaded")
            panel=a.get_by_role("region",name="Governed publication package")
            panel.get_by_label("Recover review package ID").fill(body["packageId"])
            panel.get_by_role("button",name="Inspect package").click()
            expect(panel.get_by_role("button",name="Download review manifest (.json)")).to_be_enabled(timeout=30000)
            with a.expect_download(timeout=30000) as item:panel.get_by_role("button",name="Download review manifest (.json)").click()
            file=OUT/("named-methods-manifest-"+str(group_id)+".json");item.value.save_as(str(file))
            downloaded=json.loads(file.read_bytes());assert hashlib.sha256(file.read_bytes()).hexdigest()==result_pkg["package"]["manifestSha256"] and downloaded["publicationReady"] is False
            section=downloaded["selectedSections"][0];evidence=section["numericEvidence"];assert evidence["schemaVersion"]==5 and evidence["coverageAudit"]["version"]=="numeric-occurrence-coverage-v1" and len(section["evidenceLinks"])==4
            raw=d["draft"]["text"].encode("utf-16-le")
            for c in chosen:
                records=[x for x in evidence["records"] if x["analysisRunId"]==c["run"]]
                paths={x["fieldPath"] for x in records if x["fieldPath"]}
                assert set("numericResults."+field for field in expected_fields[c["plan"]])<=paths,c["plan"]
                for record in records:
                    assert raw[record["start"]*2:record["end"]*2].decode("utf-16-le")==record["rawToken"]
                    if not record["fieldPath"]:
                        assert record["verificationState"]=="Unverified"
                        continue
                    value=c["wording"]
                    for component in record["fieldPath"].split("."):value=value[int(component)] if isinstance(value,list) else value[component]
                    if record["fieldPath"]=="parameters.interval":value=float(value.split("%")[0])
                    if record["fieldPath"] in ["parameters.event","parameters.nonEvent"]:value=int(value)
                    assert record["value"]==value and record["verificationState"]=="Verified" and record["receiptDigest"]==c["resultHash"] and record["planHash"]==c["wording"]["planHash"] and record["datasetHash"]==c["wording"]["datasetHash"] and record["measure"] and record["unit"],c["plan"]
                if c["plan"]=="plan-paired-uat":
                    paired_diff=next(x for x in records if x.get("fieldPath")=="numericResults.meanDifference")
                    assert paired_diff["unit"]=="mm" and paired_diff["unitBasis"]=="Researcher-reported" and len(paired_diff["unitInputs"])==2
                if c["plan"]=="plan-linear-uat":
                    slope=next(x for x in records if x.get("fieldPath")=="numericResults.coefficients.slope.estimate")
                    assert slope["unitBasis"]=="Unknown" and "not independently established" in slope["unit"]
                check("actual review-only downloaded manifest exact named numeric field and current receipt mapping "+c["plan"],True)
            api(b,OWNER,"publication/export",body,403)
            if previous:api(a,OWNER,"publication/export",previous,403)
            previous=body
        api(a,OWNER,"analysis/revoke",{"id":comparison_runs[-1]["run"],"rationale":"Withdraw synthetic exact numeric field evidence after verified export."})
        api(a,OWNER,"publication/export",previous,403)
        check("actual newer Results package revocation blocks named field export; prior superseded package already blocked",True)
        api(a,OWNER,"agents/literature-retrieval/revoke",{"proposalOperationId":op,"reason":"Synthetic source access withdrawn after review export."})
        consumed_stale=api(a,OWNER,"manuscript/local-writer-inspect",{"id":writer_id});assert consumed_stale["state"]=="Consumed" and not consumed_stale["current"] and consumed_stale["assembly"] is None and consumed_stale["usedDraftId"]==new_id
        assert api(a,OWNER,"manuscript/inspect",{"draftId":new_id})["current"] is False
        api(a,OWNER,"manuscript/export-draft",{"draftId":new_id,"draftDigest":ld["draftDigest"]},403)
        check("actual revoked source invalidates AI-linked current draft and future export while retaining historical use receipt",True)
        stale_sp=api(a,OWNER,"publication/specialist-model-inspect",{"id":spid})
        assert not stale_sp["current"] and stale_sp["candidate"] is None and stale_sp["checks"]==[] and stale_sp["decision"]=="Accepted"
        api(a,OWNER,"publication/specialist-model-decide",{"id":spid,"proposalDigest":sp["proposalDigest"],"decision":"Rejected","confirmedPriorityOnly":True,"rationale":"Stale synthetic specialist decision."},403)
        check("actual source revocation invalidates specialist priority and preserves historical disposition",True)
        if os.environ.get("TEHQIQ_UAT_REAL_LOCAL_SWAP")=="1":
            for modelkey in [real["modelKey"],e5key]:api(a,OWNER,"agents/literature-retrieval/evidence-semantic",{**semantic_query,"modelKey":modelkey},403)
            api(a,OWNER,"agents/literature-retrieval/evidence-semantic-models",{"proposalOperationId":op},403)
            check("actual revoked source prevents both model indexes and new catalogue access",True)



        api(b,OWNER,"publication/declarations-save",{},403)
        b.goto(BASE+"/#step-1",wait_until="domcontentloaded");open_project(b,"UAT Other Synthetic Research")
        # Actual second-owner qualitative workspace: exact corpus input, explicit human coding/review.
        b.goto(BASE+"/#step-6",wait_until="domcontentloaded")
        b.set_viewport_size({"width":390,"height":844})
        qual=b.get_by_role("region",name="Governed qualitative coding")
        expect(qual).to_be_visible(timeout=20000)
        expect(b.get_by_role("region",name="Current project").get_by_text("UAT Other Synthetic Research",exact=True)).to_be_visible()
        check("actual mobile qualitative workspace width and current project",b.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1"))
        expect(b.get_by_role("region",name="Governed statistics")).not_to_be_visible()
        qual.get_by_label("Approved research question").select_option("rq-uat")
        corpus="Synthetic supportive tool statement.\nSynthetic contradictory tool statement."
        qual.get_by_label("Corpus TXT file").set_input_files({"name":"qualitative-fixture.txt","mimeType":"text/plain","buffer":corpus.encode()})
        qual.get_by_label("I confirm lawful use",exact=False).check()
        qual.get_by_label("Corpus provenance").fill("Fictional fixture lines, no participants or identifying details.")
        qual.get_by_label("Researcher-described coding method").fill("Human thematic reading of the exact synthetic lines.")
        qual.get_by_label("Code 1 label").fill("Tool experience")
        qual.get_by_label("Code 1 definition").fill("Fictional tool statements")
        qual.get_by_role("button",name="Save exact corpus and codebook").click()
        expect(qual.get_by_text("Immutable corpus / codebook receipt")).to_be_visible(timeout=30000)
        qid=qual.get_by_label("Saved qualitative receipt ID").input_value()
        check("actual qualitative owner UI created exact receipt, no numerical analysis",qid.startswith("qual-"))
        qual.get_by_text("Immutable corpus / codebook receipt").scroll_into_view_if_needed();b.screenshot(path=str(OUT/"novice-mobile-qualitative.png"),full_page=False)
        check("actual mobile qualitative receipt fits",b.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1"))
        b.set_viewport_size({"width":1400,"height":1000})
        qual.get_by_label("I reviewed the exact corpus",exact=False).check()
        qual.get_by_label("Qualitative approval rationale").fill("Reviewed exact fictional corpus, codebook and limits.")
        qual.get_by_role("button",name="Approve qualitative inputs").click()
        expect(qual.get_by_label("p1 code Tool experience")).to_be_visible(timeout=30000)
        qual.get_by_label("I confirm exact synthetic Public input and optional local-only suggestions.",exact=True).check()
        qual.get_by_role("button",name="Request optional code suggestions").click()
        expect(qual.get_by_label("Suggestion decision 1")).to_be_visible(timeout=30000)
        qual.get_by_label("Suggestion decision 1").select_option("Accept")
        qual.get_by_label("Suggestion decision 2").select_option("Reject")
        qual.get_by_label("Suggestion review rationale").fill("Synthetic candidate reviewed; no auto coding.")
        qual.get_by_role("button",name="Record suggestion dispositions").click()
        expect(qual.get_by_text("Suggestion dispositions recorded; no automatic coding.")).to_be_visible(timeout=30000)
        check("actual local-gateway fixture suggestion separately disposed, no auto assignment",not qual.get_by_label("p1 code Tool experience").is_checked())
        qledger=api(b,OTHER,"ai-ledger/inspect",{});assert any(x.get("humanDecision") and x["humanDecision"]["decision"]=="Edited & Accepted" and x["humanDecision"]["current"] for x in qledger["rows"])
        api(a,OTHER,"ai-ledger/inspect",{},403);check("actual mixed candidate review attributed without automatic coding",True)

        theme_panel=qual.get_by_role("region",name="Optional qualitative theme proposal")
        theme_panel.get_by_label("I confirm exact synthetic Public input and optional theme proposal.").check()
        theme_panel.get_by_role("button",name="Request optional theme proposal").click()
        expect(theme_panel.get_by_text("Proposed label: Fictional tool feedback")).to_be_visible(timeout=30000)
        expect(theme_panel.get_by_text("Proposed support p1: Synthetic supportive tool statement.")).to_be_visible()
        expect(theme_panel.get_by_text("Proposed negative case p2: Synthetic contradictory tool statement.")).to_be_visible()
        tstate=api(b,OTHER,"qualitative/inspect",{"id":qid});tr=tstate["themeSuggestion"];td=tstate["themeSuggestionDigest"];assert tr["state"]=="Completed" and tr["output"]["themes"][0]["negativePassageIds"]==["p2"]
        treplay=api(b,OTHER,"qualitative/theme-suggest",{"id":qid,"confirmedSyntheticPublicLocal":True});check("theme fixture durable replay no duplicate invocation",treplay["replayed"] is True)
        api(b,OTHER,"qualitative/code",{"id":qid,"assignments":[{"passageId":"p1","codeIds":["c1"]},{"passageId":"p2","codeIds":["c1"]}],"themes":[{"label":"Fictional tool feedback","interpretation":"Fictional contrasting descriptions.","supportingPassageIds":["p1"],"negativePassageIds":["p2"],"negativeCaseRationale":"Both retained."}],"reflexiveMemo":"Fictional memo.","limitations":"Synthetic fixture.","confirmedHumanCoding":True},403)
        api(a,OTHER,"qualitative/theme-suggest",{"id":qid,"confirmedSyntheticPublicLocal":True},403)
        api(b,OTHER,"qualitative/theme-review",{"id":qid,"resultDigest":td,"decisions":[{"label":"Fictional tool feedback","supportingPassageIds":["p2"],"negativePassageIds":["p1"],"decision":"Accept"}],"rationale":"Forged passage decision.","confirmedNoAutomaticAdoption":True},403)
        theme_panel.get_by_label("Theme candidate disposition").select_option("Accept")
        theme_panel.get_by_label("Theme adjudication rationale").fill("Reviewed exact supportive and contradictory fictional passages; provisional label only.")
        theme_panel.get_by_role("button",name="Record theme adjudication").click()
        expect(theme_panel.get_by_text("Theme adjudication recorded; no automatic adoption.")).to_be_visible(timeout=30000)
        check("actual optional model fixture theme accepted separately with exact supporting/negative passages; no auto coding or label adoption",qual.get_by_label("Theme label").input_value()=="" and not qual.get_by_label("p1 code Tool experience").is_checked())
        theme_ledger=api(b,OTHER,"ai-ledger/inspect",{});check("actual local theme fixture model and human disposition attributable",any(x.get("agentId")=="qualitative-theme-suggestion" and x.get("humanDecision") and x["humanDecision"]["current"] and x["humanDecision"]["decision"]=="Accepted" for x in theme_ledger["rows"]))
        qual.get_by_label("p1 code Tool experience").check()
        qual.get_by_label("p2 code Tool experience").check()
        qual.get_by_label("Theme label").fill("Fictional tool feedback")
        qual.get_by_label("Researcher interpretation").fill("Fictional contrasting descriptions; no empirical finding.")
        qual.get_by_label("p1 supports theme").check()
        qual.get_by_label("p2 negative case").check()
        qual.get_by_label("Negative-case review rationale").fill("Retained the fictional contradictory line.")
        qual.get_by_label("Reflexive memo").fill("Researcher-selected labels on synthetic statements.")
        qual.get_by_label("Research limitations").fill("Synthetic fixture, no inference or population claims.")
        qual.get_by_label("I confirm these exact assignments",exact=False).check()
        qual.get_by_role("button",name="Save researcher coding").click()
        expect(qual.get_by_text("Researcher coding — not manuscript approved")).to_be_visible(timeout=30000)
        # Actual separate authenticated reviewer, not owner impersonation. Reviewer sees only synthetic Public pilot.
        a.goto(BASE+"/#step-1",wait_until="domcontentloaded")
        open_project(a,"UAT Other Synthetic Research")
        a.goto(BASE+"/#step-6",wait_until="domcontentloaded")
        independent=a.get_by_role("region",name="Separate qualitative coder comparison")
        expect(independent).to_be_visible(timeout=20000)
        independent.get_by_label("Qualitative receipt ID").fill(qid)
        independent.get_by_role("button",name="Inspect reviewer coding").click()
        expect(independent.get_by_label("Select exact coded passage")).to_be_visible(timeout=30000)
        independent.get_by_label("Select exact coded passage").select_option("p2")
        independent.get_by_label("Reviewer comparison rationale").fill("Separate fictional comparison: prefer uncoded negative line.")
        independent.get_by_label("I independently compared",exact=False).check()
        independent.get_by_role("button",name="Record separate coder comparison").click()
        expect(independent.get_by_text("Comparison recorded: Disagreement.",exact=False)).to_be_visible(timeout=30000)
        check("actual different authenticated Reviewer filed immutable disagreement",True)
        qual.get_by_role("button",name="Inspect qualitative receipt").click()
        expect(qual.get_by_text("Independent coder comparison: Disagreement")).to_be_visible(timeout=30000)
        qual.get_by_label("Coder resolution rationale").fill("Owner retains exact coding after separate consideration of negative case; no automatic changes.")
        qual.get_by_role("button",name="Retain coding").click()
        expect(qual.get_by_text("Owner resolution: Retain coding")).to_be_visible(timeout=30000)
        check("actual owner separately resolved comparison without changing coding",True)

        qual.get_by_label("I reviewed the exact coded passages",exact=False).check()
        qual.get_by_label("Qualitative review rationale").fill("Separate human review of synthetic coding and limits.")
        failed_ui(b,qual,qual.get_by_role("button",name="Record qualitative review"),"qualitative/review",409)
        qual.get_by_role("button",name="Record qualitative review").click()
        expect(qual.get_by_text("Qualitative disposition: Reviewed. No manuscript approval.")).to_be_visible(timeout=30000)
        qr=api(b,OTHER,"qualitative/inspect",{"id":qid})
        check("actual qualitative result exact hash, supporting and negative text, no fabricated numeric results",qr["receipt"]["corpusHash"]==hashlib.sha256(corpus.encode()).hexdigest() and qr["result"]["result"]["themes"][0]["negativePassages"][0]["text"]=="Synthetic contradictory tool statement." and qr["review"]["manuscriptApproved"] is False and "pValue" not in qr["result"]["result"])
        qquote=qual.get_by_role("region",name="Synthetic qualitative quote disclosure")
        expect(qquote).to_be_visible(timeout=30000)
        qquote.get_by_label("Select exact reviewed quote").select_option("Q1:Support:p1")
        qb={"id":qid,"themeId":"Q1","role":"Support","passageId":"p1","expectedPassageHash":hashlib.sha256(corpus.splitlines()[0].encode()).hexdigest(),"expectedResultHash":qr["result"]["resultHash"],"confirmedExactQuote":True,"confirmedSyntheticPublicDisclosureRights":True,"rationale":"Synthetic Public fixture only, authorize this exact supporting line."}
        api(a,OTHER,"qualitative/quote-approve",qb,403);api(b,OTHER,"qualitative/quote-approve",dict(qb,expectedPassageHash="a"*64),403);api(b,OTHER,"qualitative/quote-approve",dict(qb,passageId="p2"),403);api(b,OTHER,"qualitative/quote-approve",dict(qb,confirmedSyntheticPublicDisclosureRights=False),400)
        qquote.get_by_label("I confirm the exact synthetic Public quotation",exact=False).check()
        qquote.get_by_label("Quote disclosure rationale").fill(qb["rationale"])
        qquote.get_by_role("button",name="Authorize exact synthetic quote").click()
        expect(qquote.get_by_text("Approved synthetic quotation: Synthetic supportive tool statement.")).to_be_visible(timeout=30000)
        quoteid=qquote.get_by_label("Approved quote ID").input_value();assert quoteid.startswith("qualquote-")
        qreplay=api(b,OTHER,"qualitative/quote-approve",qb);check("actual explicit quote authorization exact synthetic passage/hash and separately scoped immutable approval replay",qreplay["replayed"] and qreplay["approval"]["id"]==quoteid and qreplay["approval"]["quoteHash"]==qb["expectedPassageHash"] and qreplay["approval"]["scientificApproval"] is False)
        api(a,OTHER,"qualitative/inspect",{"id":qid},403)
        qpath="workflowOrchestrationProjects/"+hashlib.sha256(json.dumps(OTHER).encode()).hexdigest()+"/governedQualitative/"+qid
        qp=b.evaluate("""async path=>{const {getFirebaseServices}=await import('/src/lib/firebase.ts');const u=getFirebaseServices().auth.currentUser;const r=await fetch('http://127.0.0.1:8080/v1/projects/demo-tehqiq/databases/(default)/documents/'+path,{headers:{Authorization:'Bearer '+await u.getIdToken()}});return r.status;}""",qpath)
        check("actual owner cannot directly read server-only qualitative raw receipt",qp==403)
        check("current qualitative receipt recovery by question",api(b,OTHER,"qualitative/current",{"questionId":"rq-uat"})["receipt"]["id"]==qid)

        api(b,OTHER,"analysis/propose",{"planId":"plan-uat","filename":"fixture.csv","csv":"score,group\n1,A\n2,A\n3,B\n4,B","dataKind":"Synthetic","confirmedDeidentified":True,"rationale":"Synthetic fixture"},403)
        # Actual separate qualitative project literature/evidence/claim/Introduction.
        base="agents/literature-retrieval"
        proposal=api(b,OTHER,base+"/propose",{"researchQuestionId":"rq-uat","expectedQuestionText":"What is the crop response to irrigation?","expectedApprovalDate":"2026-01-01T00:00:00Z","providers":["Crossref"],"filters":{"maxResultsPerProvider":5},"idempotencyKey":"uat-search-001","confirmedPublicModelProcessing":True})
        op=proposal["orchestration"]["operationId"]
        api(b,OTHER,base+"/approve",{"proposalOperationId":op,"proposalId":proposal["proposal"]["proposalId"],"confirmedReviewed":True,"confirmedPublicExternalSearch":True,"rationale":"Synthetic UAT approved exact search terms"})
        retrieve=api(b,OTHER,base,{"proposalOperationId":op})
        check("qualitative fixture literature retrieval completed exactly one returned record",retrieve["status"]=="Completed" and len(retrieve["result"]["records"])==1)
        source=retrieve["result"]["records"][0]["sourceId"]
        again=api(b,OTHER,base,{"proposalOperationId":op});check("qualitative durable retrieval replay no duplicate call",again["orchestration"]["replayed"] is True)
        api(b,OTHER,base+"/review",{"proposalOperationId":op,"selectedSourceIds":[source],"rationale":"Review synthetic fixture metadata"})
        api(b,OTHER,base+"/import",{"proposalOperationId":op,"confirmedImport":True,**version(b,OTHER)})
        doc=b"Irrigation improves crop yield in the experimental field.\n\nThe control group used no fertilizer."
        d=api(b,OTHER,base+"/documents",{"proposalOperationId":op,"sourceId":source,"documentVersion":"v1","filename":"uat-fixture.txt","fileBase64":base64.b64encode(doc).decode(),"expectedHash":hashlib.sha256(doc).hexdigest(),"rightsBasis":"Synthetic UAT document created for testing","confirmedRights":True,"confirmedSourceMatch":True})
        docid=d["document"]["documentId"]
        found=api(b,OTHER,base+"/evidence-query",{"proposalOperationId":op,"documentIds":[docid],"query":"irrigation crop yield","limit":5})
        hit=found["results"][0]
        api(b,OTHER,base+"/passage-review",{"proposalOperationId":op,"documentId":docid,"chunkId":hit["chunkId"],"decision":"Relevant","rationale":"Synthetic exact passage is relevant"})
        reg=api(b,OTHER,base+"/source-check",{"proposalOperationId":op,"sourceId":source,"checkKey":"uat-registry-001","confirmedPublicRegistryLookup":True})
        check("qualitative fixture registry exact match",reg["result"]["status"]=="Match")
        api(b,OTHER,base+"/source-approve",{"proposalOperationId":op,"sourceId":source,"checkId":reg["checkId"],"confirmedIdentity":True,"rationale":"Synthetic registry fixture exact identity reviewed",**version(b,OTHER)})
        ev=api(b,OTHER,base+"/evidence-approve",{"proposalOperationId":op,"documentId":docid,"chunkId":hit["chunkId"],"expectedDocumentHash":hit["documentHash"],"expectedChunkHash":hit["chunkHash"],"confirmedExactPassage":True,"rationale":"Synthetic exact passage and hash reviewed",**version(b,OTHER)})
        eid=ev["evidence"]["evidenceId"]
        cp=api(b,OTHER,base+"/claim-propose",{"proposalKey":"uat-claim-001","claimText":"The experiment concerns crop irrigation.","claimType":"Background fact","manuscriptSection":"Introduction","rationale":"Synthetic exact claim wording reviewed","evidenceLinks":[{"evidenceId":eid,"relationship":"Supports","rationale":"Synthetic direct support passage"}],**version(b,OTHER)})
        c=api(b,OTHER,base+"/claim-decide",{"proposalId":cp["proposal"]["proposalId"],"decision":"Approve","confirmedExactClaim":True,"confirmedEvidenceAssessment":True,"rationale":"Synthetic exact claim and evidence separately reviewed",**version(b,OTHER)})
        claim=c["disposition"]["claimId"]
        ld=ui_literature(b,OTHER,"UAT Other Synthetic Research",[claim])
        b.goto(BASE+"/#step-1",wait_until="domcontentloaded");b.reload(wait_until="domcontentloaded");b.wait_for_function("""async()=>{const m=await import('/src/lib/firebase.ts');return !!m.getFirebaseServices().auth.currentUser;}""",timeout=20000)
        open_project(b,"UAT Other Synthetic Research")
        # Actual qualitative manuscript Methods and Findings from the same reviewed receipt.
        b.goto(BASE+"/#step-10",wait_until="domcontentloaded")
        qdraft=b.get_by_role("region",name="Governed qualitative manuscript drafting")
        expect(qdraft).to_be_visible(timeout=20000)
        expect(b.get_by_role("region",name="Governed Methods drafting")).not_to_be_visible()
        for k,sid in [("Methods","sec-3"),("Results","sec-4")]:
            qdraft.get_by_label("Qualitative draft kind").select_option(k)
            qdraft.get_by_label("Qualitative manuscript section").select_option(sid)
            qdraft.get_by_label("Reviewed qualitative receipt ID").fill(qid)
            if k=="Results":
                qdraft.get_by_label("Optional approved synthetic quote ID").fill(quoteid)
                api(b,OTHER,"manuscript/qualitative-preview",{"kind":"Results","sectionId":"sec-4","receiptId":qid,"quoteId":"qualquote-"+"a"*48},403)
            qdraft.get_by_role("button",name="Preview qualitative manuscript inputs").click()
            expect(qdraft.get_by_text("Synthetic corpus only; no real participants",exact=False).first).to_be_visible(timeout=30000)
            qdraft.get_by_label("I confirm exact reviewed coding",exact=False).check()
            qdraft.get_by_label("I confirm no identifying details",exact=False).check()
            if k=="Results":
                expect(qdraft.get_by_text("Synthetic Public fixture quotation (Support; not observed participant data)",exact=False).first).to_be_visible(timeout=30000)
                qdraft.get_by_label("I confirm the exact separately approved synthetic quote",exact=False).check()
            qdraft.get_by_label("Qualitative draft confirmation rationale").fill("Exact synthetic coding and protocol reviewed; no quotation or new findings.")
            qdraft.get_by_role("button",name="Create qualitative section draft").click()
            expect(qdraft.get_by_label("I separately reviewed the exact qualitative section",exact=False)).to_be_visible(timeout=30000)
            qdraft.get_by_label("I separately reviewed the exact qualitative section",exact=False).check()
            qdraft.get_by_label("Qualitative draft review rationale").fill("Synthetic section separately reviewed as draft only.")
            qdraft.get_by_role("button",name="Record qualitative draft review").click()
            expect(qdraft.get_by_text("Qualitative draft disposition: Reviewed. Not final approval.")).to_be_visible(timeout=30000)
            check("actual qualitative owner "+k+" exact draft and separate review",True)
            qdraft.get_by_role("button",name="Prepare next qualitative section or revision").click()
        api(a,OTHER,"manuscript/qualitative-preview",{"kind":"Results","sectionId":"sec-4","receiptId":qid},403)
        downstream=b.get_by_role("region",name="Governed downstream drafting")
        expect(downstream).to_be_visible(timeout=15000)
        for kind,dep_names in [("Discussion",["Introduction","Methods","Results"]),("Conclusion",["Discussion","Results"]),("Abstract",["Introduction","Methods","Results","Discussion","Conclusion"])]:
            downstream.get_by_label("Downstream section",exact=True).select_option(kind)
            downstream.get_by_role("button",name="Load current reviewed source sections").click()
            for dep in dep_names:
                sel=downstream.get_by_label("Select reviewed "+dep+" excerpt",exact=True)
                expect(sel).to_be_visible(timeout=30000)
                opts=sel.locator("option").all()
                chosen=None
                for opt in opts[1:]:
                    label=opt.inner_text()
                    if dep=="Introduction" or (dep=="Methods" and label.startswith("Researcher-described coding method:")) or (dep in ["Results","Discussion","Conclusion"] and "Researcher interpretation:" in label):
                        chosen=opt.get_attribute("value");break
                if chosen is None:chosen=opts[1].get_attribute("value")
                sel.select_option(chosen)
            downstream.get_by_role("button",name="Preview exact downstream wording").click()
            expect(downstream.get_by_label("I confirm I selected the exact reviewed excerpts",exact=False)).to_be_visible(timeout=30000)
            downstream.get_by_label("I confirm I selected the exact reviewed excerpts",exact=False).check()
            downstream.get_by_label("I adopt the exact displayed author interpretation boundary",exact=False).check()
            downstream.get_by_label("Downstream wording rationale").fill("Synthetic exact reviewed excerpt wording confirmed; no new scientific claims.")
            downstream.get_by_role("button",name="Create downstream draft").click()
            expect(downstream.get_by_label("I separately reviewed exact downstream wording",exact=False)).to_be_visible(timeout=30000)
            downstream.get_by_label("I separately reviewed exact downstream wording",exact=False).check()
            downstream.get_by_label("Downstream review rationale").fill("Synthetic separately reviewed exact excerpt logic and limitations.")
            downstream.get_by_role("button",name="Record downstream review").click()
            expect(downstream.get_by_text("Disposition: Reviewed.",exact=False)).to_be_visible(timeout=30000)
            check("actual qualitative owner "+kind+" UI exact excerpt and separate review",True)
            downstream.get_by_role("button",name="Prepare next section or explicit revision").click()
        qedit=api(b,OTHER,"publication/sections",{})["sections"];qcurrent=[x for x in qedit if x.get("head")];assert len(qcurrent)==6
        for x in qcurrent:
            ep=api(b,OTHER,"publication/editorial-preview",{"sectionId":x["sectionId"]});assert ep["binding"]["draftDigest"]==x["head"]["draftDigest"] and not ep["comparison"]["factChange"]
        check("actual six qualitative current section editor previews preserve exact source and evidence",True)
        qpub=b.get_by_role("region",name="Governed publication package")
        for label,value in [("Outlet title","Synthetic outlet excerpt test only"),("Publisher / society","Synthetic fixture"),("Guideline source date","2026-01-01"),("Official guideline source URL (HTTPS)","https://www.nature.com/nature/for-authors"),("Manuscript word limit","100"),("Outlet review rationale","Synthetic excerpt fixture; no actual journal reviewed.")]:qpub.get_by_label(label,exact=True).fill(value)
        qpub.get_by_text("Optional exact public guideline excerpts",exact=True).click()
        qpub.get_by_label("Manuscript word limit exact source excerpt").fill("Synthetic fixture maximum 100 words.")
        qpub.get_by_label("I confirm these are exact public source excerpts",exact=False).check();qpub.get_by_label("I reviewed the actual guideline source",exact=False).check()
        qpub.get_by_role("button",name="Save author-reviewed outlet").click()
        expect(qpub.get_by_text("Researcher-supplied literal excerpt; not independently retrieved or interpreted",exact=False)).to_be_visible(timeout=30000)
        oid=qpub.get_by_label("Recover outlet profile ID").input_value();oo=api(b,OTHER,"publication/outlet-inspect",{"profileId":oid});assert oo["profile"]["version"]==2 and not oo["profile"]["verifiedSource"] and oo["profile"]["sourceExcerpts"][0]["quoteSha256"]==hashlib.sha256(b"Synthetic fixture maximum 100 words.").hexdigest()
        api(a,OTHER,"publication/outlet-inspect",{"profileId":oid},403)
        qpub.get_by_role("button",name="Do not select an outlet yet").click();qpub.get_by_label("Recover outlet profile ID").fill(oid);qpub.get_by_role("button",name="Recover outlet profile").click();expect(qpub.get_by_text("Synthetic fixture maximum 100 words.",exact=True)).to_be_visible(timeout=30000);qpub.get_by_role("button",name="Do not select an outlet yet").click()
        check("actual owner saves and recovers immutable exact public excerpt, outsider denied; no official verification",True)
        qpub.get_by_role("button",name="Load latest section drafts").click()
        expect(qpub.get_by_label("Methods",exact=True)).to_be_enabled(timeout=15000)
        for title in ["Abstract","Introduction","Methods","Results","Discussion","Conclusion"]:qpub.get_by_label(title,exact=True).check()
        qpub.get_by_label("I selected the exact latest reviewed drafts",exact=False).check()
        qpub.get_by_role("button",name="Assemble review package").click()
        expect(qpub.get_by_text("Incomplete review package — not for submission",exact=True)).to_be_visible(timeout=30000)
        qpkgid=qpub.get_by_label("Recover review package ID").input_value()
        qpub.get_by_label("I reviewed the exact package",exact=False).check()
        qpub.get_by_label("I acknowledge this package is NOT",exact=False).check()
        qpub.get_by_label("Full package review rationale").fill("Synthetic qualitative review-only package, not final publication.")
        qpub.get_by_role("button",name="Record package review").click()
        expect(qpub.get_by_role("button",name="Download review manuscript (.md)")).to_be_enabled(timeout=30000)
        for ext,button in [("md","Download review manuscript (.md)"),("json","Download review manifest (.json)")]:
            with b.expect_download(timeout=30000) as item:qpub.get_by_role("button",name=button).click()
            item.value.save_as(str(OUT/("synthetic-qualitative-review."+ext)))
        qm=json.loads((OUT/"synthetic-qualitative-review.json").read_text());qmd=(OUT/"synthetic-qualitative-review.md").read_text()
        check("actual qualitative six-section package valid hashes, one authorized synthetic quote, no other raw corpus or numbers",qm["publicationReady"] is False and [x["kind"] for x in qm["selectedSections"]]==["Abstract","Literature","Methods","Results","Discussion","Conclusion"] and hashlib.sha256((OUT/"synthetic-qualitative-review.md").read_bytes()).hexdigest()==qm["manuscriptSha256"] and corpus.splitlines()[0] in qmd and corpus.splitlines()[1] not in qmd and all(s not in json.dumps(qm) for s in corpus.splitlines()) and next(x for x in qm["selectedSections"] if x["kind"]=="Results")["evidenceLinks"][0]["syntheticQuote"]["approvalId"]==quoteid and "pValue" not in json.dumps(qm) and next(x for x in qm["selectedSections"] if x["kind"]=="Results")["evidenceLinks"][0]["themes"][0]["negative"][0]["sha256"])
        qp=api(b,OTHER,"publication/inspect",{"packageId":qpkgid})
        qpkgdigest=qp["packageDigest"]
        # Explicit assignment of exact review-only Public package to the existing separate Reviewer.
        ownerReview=b.get_by_role("region",name="Specialist review and owner response")
        expect(ownerReview).to_be_visible(timeout=20000)
        ownerReview.get_by_label("Exact reviewed package ID").fill(qpkgid)
        ownerReview.get_by_label("Existing Reviewer",exact=True).select_option("uat-owner-synthetic")
        ownerReview.get_by_label("I authorize this existing Reviewer",exact=False).check()
        ownerReview.get_by_label("Scoped assignment rationale").fill("Synthetic Public review-only package scoped to existing distinct Reviewer.")
        ownerReview.get_by_role("button",name="Assign current reviewed package").click()
        expect(ownerReview.get_by_text("Existing reviewer assigned exact Public review package",exact=False)).to_be_visible(timeout=30000)
        aid=ownerReview.get_by_label("Specialist assignment ID").input_value()
        a.goto(BASE+"/#step-10",wait_until="domcontentloaded")
        independentReview=a.get_by_role("region",name="Independent manuscript reviewer")
        expect(independentReview).to_be_visible(timeout=20000)
        independentReview.get_by_role("button",name="Load assigned manuscript").click()
        expect(independentReview.get_by_text("Exact review-only manuscript",exact=True)).to_be_visible(timeout=30000)
        def record_specialist(resolved_limitations=False):
            for category,sid,decision in [("Originality","sec-2","Hold"),("Evidence","sec-2","Pass"),("Methods","sec-3","Revise"),("Analysis","sec-4","Pass"),("Limitations","sec-6","Pass" if resolved_limitations else "Revise"),("Compliance","sec-6","Hold")]:
                independentReview.get_by_label(category+" section reference").select_option(sid)
                independentReview.get_by_label(category+" disposition").select_option(decision)
                independentReview.get_by_label(category+" critique").fill("Synthetic section-specific "+category+" structural critique; no independent scientific certification.")
                if decision!="Pass":
                    independentReview.get_by_label(category+" severity").select_option("Major");independentReview.get_by_label(category+" rationale").fill("Synthetic exact section/provenance review rationale.");independentReview.get_by_label(category+" suggested correction").fill("Address the specific reported issue and obtain independent review.");independentReview.get_by_label(category+" confidence").select_option("Medium")
            independentReview.get_by_label("I am the separately authenticated human Reviewer",exact=False).check()
            independentReview.get_by_label("I acknowledge this does not establish publication readiness",exact=False).check()
            independentReview.get_by_role("button",name="Record specialist critique").click()
            expect(independentReview.get_by_text("Reviewer disposition: Hold")).to_be_visible(timeout=30000)
        record_specialist()
        check("actual distinct authenticated specialist reviewer critiques exact six-section package",True)
        revision=b.get_by_role("region",name="Governed revision workspace")
        def load_revision(scope):
            revision.get_by_label("Exact revision package ID").fill(scope["packageId"])
            revision.get_by_role("button",name="Inspect revision findings").click()
            expect(revision.get_by_text("Exact current human findings recovered",exact=False)).to_be_visible(timeout=30000)
            return api(b,OTHER,"publication/revision-inspect",scope)
        def record_revision_ui(finding,state):
            row=revision.locator('[data-finding-id="'+finding["id"]+'"]')
            row.get_by_label("Revision decision "+finding["id"]).select_option(state)
            row.get_by_label("Decision rationale "+finding["id"]).fill("Synthetic exact researcher decision, evidence and limitations reviewed; no publication approval.")
            row.get_by_label("Review-only decision",exact=False).check()
            row.get_by_role("button",name="Record revision decision").click()
            expect(revision.get_by_text("Immutable owner decision recorded",exact=False)).to_be_visible(timeout=30000)
            expect(row.get_by_text(state,exact=False).first).to_be_visible()
        firstscope={"packageId":qpkgid,"packageDigest":qpkgdigest}
        firstrev=load_revision(firstscope);assert len(firstrev["rows"])==4 and len(firstrev["groups"])==5
        firstmethod=next(r for r in firstrev["rows"] if r["category"]=="Methods")
        p0=next(r for r in firstrev["rows"] if r["severity"]=="P0")
        baddecision={**firstscope,"findingId":p0["id"],"state":"Rejected Suggestion","rationale":"Synthetic attempted unsupported P0 closure.","confirmedReviewOnly":True}
        api(a,OTHER,"publication/revision-decide",baddecision,403);api(b,OTHER,"publication/revision-decide",baddecision,403)
        record_revision_ui(firstmethod,"Accepted Risk")
        assert next(r for r in api(b,OTHER,"publication/revision-inspect",firstscope)["rows"] if r["id"]==firstmethod["id"])["recordedState"]=="Accepted Risk"
        check("actual revision synthesis preserves P0 Hold and separately documented nonblocking accepted risk, reviewer/P0 closure denied",True)
        ownerReview.get_by_role("button",name="Inspect specialist assignment").click()
        expect(ownerReview.get_by_text("Reviewer disposition: Hold")).to_be_visible(timeout=30000)
        for k in ["Originality","Methods","Limitations","Compliance"]:
            ownerReview.get_by_label(k+" response action").select_option("Will revise")
            ownerReview.get_by_label(k+" response comment").fill("Owner acknowledges synthetic unresolved issue; no automatic closure.")
        ownerReview.get_by_label("I confirm these responses do not close reviewer issues",exact=False).check()
        ownerReview.get_by_role("button",name="Record owner responses").click()
        expect(ownerReview.get_by_text("Owner response recorded. Issues remain open",exact=False)).to_be_visible(timeout=30000)
        check("actual owner responds to every unresolved specialist issue without auto-closure",True)
        # New package with changed researcher-reported outlet profile; actual revised compliance context, not official verification.
        profile=api(b,OTHER,"publication/outlet-save",{"title":"Synthetic fixture outlet","type":"Journal","publisher":"Synthetic fixture publisher","sourceUrl":"https://www.nature.com/nature/for-authors","sourceDate":"2026-01-01","requiredSections":["Methods","Results"],"requirements":{"articleType":"Synthetic fixture only","manuscriptWordLimit":1,"abstractWordLimit":100000,"abstractStructure":None,"referenceStyle":"IEEE","referenceLimit":0,"figureLimit":0,"tableLimit":0,"supplements":None,"titlePage":None,"authors":"Synthetic formal author declaration requirement","aiPolicy":"Synthetic disclosure required","ethics":"Synthetic ethics declaration required","dataSharing":"Synthetic data availability required","apc":None,"conferenceDeadline":None,"conferenceTemplate":None,"conferenceFileRequirements":None},"confirmedReviewedSource":True,"rationale":"Synthetic reported requirements, no live guideline verification.","sourceExcerpts":[{"field":"referenceLimit","quote":"Synthetic fixture permits 0 references."}],"confirmedPublicExcerpts":True})
        newer=api(b,OTHER,"publication/package",{"packageKey":"uat-qualitative-specialist-rereview","selections":qp["package"]["selections"],"profileId":profile["profile"]["id"],"confirmedDraftOnly":True,**version(b,OTHER)})
        assert newer["package"]["manifest"]["outlet"]["sourceExcerptBindings"][0]["quoteSha256"]==hashlib.sha256(b"Synthetic fixture permits 0 references.").hexdigest() and "quote" not in newer["package"]["manifest"]["outlet"]["sourceExcerptBindings"][0]
        api(b,OTHER,"publication/review",{"packageId":newer["package"]["id"],"packageDigest":newer["packageDigest"],"confirmedExactPackage":True,"confirmedNotReady":True,"decision":"Reviewed","rationale":"Synthetic changed outlet profile; no publication readiness.",**version(b,OTHER)})
        ncbody={"packageId":newer["package"]["id"],"packageDigest":newer["packageDigest"]}
        nc=api(b,OTHER,"publication/journal-compliance",ncbody);nrows={r["id"]:r for r in nc["rows"]}
        assert nrows["manuscriptWordLimit"]["state"]=="BLOCKER" and nrows["abstractWordLimit"]["state"]=="WARNING" and nrows["referenceLimit"]["state"]=="BLOCKER" and nrows["figureLimit"]["state"]=="WARNING" and nrows["referenceStyle"]["state"]=="WARNING" and nrows["outlet-source"]["state"]=="NOT VERIFIED" and nrows["dataSharing"]["state"]=="BLOCKER" and nrows["aiPolicy"]["state"]=="BLOCKER"
        assert nrows["referenceLimit"]["source"]["version"]==1 and nrows["referenceLimit"]["source"]["date"]=="2026-01-01" and nrows["referenceLimit"]["source"]["state"]=="Unverified" and not nc["officialOutletVerified"] and not nc["publicationReady"]
        api(a,OTHER,"publication/journal-compliance",ncbody,403);api(b,OTHER,"publication/journal-compliance",{**ncbody,"wordCount":0},400)
        # Actual opened review-only report for the newly selected immutable profile.
        qpub=b.get_by_role("region",name="Governed publication package");qpub.get_by_label("Recover review package ID").fill(newer["package"]["id"]);qpub.get_by_role("button",name="Inspect package").click()
        qjc=qpub.get_by_role("region",name="Computed journal compliance");qjc.get_by_role("button",name="Calculate current journal compliance").click();expect(qjc.get_by_text("Computed review-only compliance",exact=True)).to_be_visible(timeout=60000)
        expect(qjc.locator('[data-compliance-row="referenceLimit"]')).to_contain_text("BLOCKER");expect(qjc.locator('[data-compliance-row="abstractWordLimit"]')).to_contain_text("WARNING");expect(qjc.locator('[data-compliance-row="outlet-source"]')).to_contain_text("NOT VERIFIED")
        with b.expect_download(timeout=60000) as dl:qjc.get_by_role("button",name="Download current review compliance report").click()
        dl.value.save_as(str(OUT/"synthetic-journal-compliance.json"));jr=json.loads((OUT/"synthetic-journal-compliance.json").read_text());jd=jr.pop("reportDigest");assert hashlib.sha256(json.dumps(jr,sort_keys=True,ensure_ascii=False,separators=(",",":")).encode()).hexdigest()==jd and jr["packageDigest"]==newer["packageDigest"]
        check("actual computed reported profile compliance limits, citation style, ethics/data/AI unknowns, source date and verified report download",True)
        # Explicit author-selected review DOCX derivative, never automatic outlet style.
        layout=qpub.get_by_role("region",name="Researcher review layout")
        layout.get_by_role("button",name="Inspect review layout policy").click()
        expect(layout.get_by_text("Current layout policy inspected",exact=False)).to_be_visible(timeout=30000)
        lp=api(b,OTHER,"publication/review-layout-policy",ncbody)
        assert len(lp["rows"])==11 and all(x["requirementState"] in ["Unverified","Unavailable"] for x in lp["rows"]) and not lp["officialOutletVerified"]
        api(a,OTHER,"publication/review-layout-policy",ncbody,403)
        first=lp["sections"][0];layout.get_by_role("button",name="Move "+first["title"]+" down",exact=True).click()
        layout.get_by_label("Review DOCX line spacing").select_option("2")
        layout.get_by_label("Reported title metadata").select_option("Omit")
        layout.get_by_label("Explicit local citation layout preview").select_option("ieee")
        layout.get_by_label("Researcher layout rationale").fill("Synthetic explicit owner-selected review spacing and order; no actual outlet formatting.")
        layout.get_by_label("I explicitly select this exact review-only derivative",exact=False).check()
        ordered=[lp["sections"][1],lp["sections"][0],*lp["sections"][2:]]
        layoutbody={**ncbody,"choice":{"sectionOrder":[x["id"] for x in ordered],"spacing":2,"titleMetadata":"Omit","styleId":"ieee"},"rationale":"Synthetic explicit layout override.","confirmedReviewOnly":True}
        api(b,OTHER,"publication/review-layout-export",{**layoutbody,"choice":{**layoutbody["choice"],"titleMetadata":"Blinded"}},400)
        api(a,OTHER,"publication/review-layout-export",layoutbody,403)
        with b.expect_download(timeout=60000) as dl:layout.get_by_role("button",name="Download researcher review layout DOCX").click()
        dl.value.save_as(str(OUT/"researcher-layout-REVIEW-ONLY.docx"))
        import zipfile
        with zipfile.ZipFile(OUT/"researcher-layout-REVIEW-ONLY.docx") as z:
            assert z.testzip() is None
            lx=z.read("word/document.xml").decode()
            assert 'w:line="480"' in lx and "NOT VERIFIED" in lx and "anonymity is NOT established" in lx and "Explicit CSL citation" in lx
            positions=[lx.index(x["textSha256"]) for x in ordered];assert positions==sorted(positions) and all(v>0 for v in positions)
            assert "uat-other@example.invalid" not in lx and "uat-owner@example.invalid" not in lx
        expect(layout.get_by_text("Immutable generation receipt",exact=False)).to_be_visible(timeout=30000)
        check("actual downloaded researcher-defined double spacing, explicit section order, author metadata omission, genuine CSL preview and no outlet/anonymity claim",True)

        ownerReview.get_by_label("Exact reviewed package ID").fill(newer["package"]["id"])
        expect(ownerReview.get_by_label("Previous assignment ID",exact=False)).to_have_value(aid)
        ownerReview.get_by_role("button",name="Assign current reviewed package").click()
        expect(ownerReview.get_by_text("Existing reviewer assigned exact Public review package",exact=False)).to_be_visible(timeout=30000)
        newaid=ownerReview.get_by_label("Specialist assignment ID").input_value()
        check("new specialist assignment refers to genuinely changed reviewed package",newaid!=aid)
        independentReview.get_by_label("Specialist assignment ID",exact=False).fill("")
        independentReview.get_by_role("button",name="Load assigned manuscript").click()
        expect(independentReview.get_by_text("Previous reviewer critique and owner response")).to_be_visible(timeout=30000)
        record_specialist()
        check("actual same reviewer explicitly re-reviews changed package; unresolved hold remains",True)
        secondrev=load_revision(ncbody)
        earlier_method=next(r for r in secondrev["rows"] if r["id"]==firstmethod["id"])
        assert earlier_method["historicalDecisions"][0]["state"]=="Accepted Risk" and earlier_method["recordedState"]=="Open"
        previous_lim=next(r for r in secondrev["rows"] if r["category"]=="Limitations" and r["scope"]=="Prior");assert previous_lim["revisionEvidence"] is None and not previous_lim["available"]
        secondmethod=next(r for r in secondrev["rows"] if r["category"]=="Methods" and r["scope"]=="Current")
        record_revision_ui(secondmethod,"Rejected Suggestion")
        check("actual unchanged section cannot be revalidated merely by changing outlet; historical risk retained, documented rejection separate",True)
        api(a,OTHER,"publication/specialist-reviewer-inspect",{"assignmentId":aid},403)

        qpub=b.get_by_role("region",name="Governed publication package")
        qpub.get_by_label("Recover review package ID").fill(newer["package"]["id"])
        qpub.get_by_role("button",name="Inspect package").click()
        expect(qpub.get_by_role("button",name="Download review ZIP package")).to_be_enabled(timeout=30000)
        with b.expect_download(timeout=30000) as item:qpub.get_by_role("button",name="Download review ZIP package").click()
        item.value.save_as(str(OUT/"qualitative-review-package.zip"))
        verify_review_archive(OUT/"qualitative-review-package.zip","qualitative")
        qi,_=check_export_receipt(b,OTHER,OUT/"qualitative-review-package.zip")
        api(b,OTHER,"publication/formats",{"packageId":qi["packageId"],"packageDigest":qi["packageDigest"],"selectedArtifactIds":[selected_artifact]},403)
        check("actual mixed-project optional artifact denied",True)

        with b.expect_download(timeout=60000) as item:qpub.get_by_role("button",name="Download review PDF",exact=True).click()
        item.value.save_as(str(OUT/"qualitative-review.pdf"));verify_standalone_pdf(OUT/"qualitative-review.pdf",OUT/"qualitative-review-package.zip","qualitative")
        verify_all_direct_formats(b,qpub,"qualitative")
        # Optional actual factual cover draft: exact title+reported outlet,
        # independent owner review, express selection, immutable archive and revocation.
        qpub.get_by_role("button",name="Check optional reviewed artifacts").click()
        coverpanel=qpub.get_by_role("region",name="Factual cover-letter draft")
        expect(coverpanel.get_by_text("Factual unsigned cover-letter draft · Needs separate review")).to_be_visible(timeout=30000)
        opt=api(b,OTHER,"publication/format-options",ncbody);cover=opt["cover"]
        assert not cover["reviewed"] and not cover["withdrawn"] and cover["file"]["sha256"]==hashlib.sha256(cover["content"].encode()).hexdigest()
        assert not any(x["id"]==cover["id"] for x in opt["options"])
        cb={**ncbody,"artifactId":cover["id"],"artifactDigest":cover["artifactDigest"],"confirmedExact":True,"decision":"Reviewed","rationale":"Synthetic exact factual cover draft reviewed; no publication authorized."}
        api(a,OTHER,"publication/cover-review",cb,403);api(b,OTHER,"publication/cover-review",{**cb,"artifactDigest":"0"*64},403)
        api(b,OTHER,"publication/formats",{**ncbody,"selectedArtifactIds":[cover["id"]]},403)
        coverpanel.get_by_label("I reviewed the exact factual cover draft",exact=False).check()
        coverpanel.get_by_label("Cover draft review rationale").fill("Synthetic exact factual unsigned draft reviewed; no sending or approval.")
        coverpanel.get_by_role("button",name="Record cover draft review").click();expect(qpub.get_by_text("Factual cover draft disposition recorded",exact=False)).to_be_visible(timeout=30000)
        qpub.get_by_role("button",name="Check optional reviewed artifacts").click();expect(coverpanel.get_by_text("Factual unsigned cover-letter draft · Reviewed")).to_be_visible(timeout=30000)
        qpub.get_by_label("Reviewed factual cover-letter draft",exact=True).check()
        with b.expect_download(timeout=60000) as cdl:qpub.get_by_role("button",name="Download review ZIP package").click()
        cdl.value.save_as(str(OUT/"qualitative-selected-cover.zip"))
        import zipfile
        with zipfile.ZipFile(OUT/"qualitative-selected-cover.zip") as z:
            names=z.namelist();assert z.testzip() is None and len(names)==len(set(names))==16
            ci=json.loads(z.read("archive-manifest-REVIEW-ONLY.json"));assert ci["selectedArtifactIds"]==[cover["id"]] and not ci["publicationReady"]
            body=z.read(cover["file"]["filename"]);assert body.decode()==cover["content"] and hashlib.sha256(body).hexdigest()==cover["file"]["sha256"]
            assert b"NOT FOR SUBMISSION" in body and b"researcher-reported intended outlet" in body and b"uat-other@example.invalid" not in body and b"Synthetic supportive tool statement." not in body
            bind=ci["selectedArtifactBindings"][0];assert bind["packageDigest"]==ncbody["packageDigest"] and not bind["outlet"]["verifiedSource"] and bind["file"]==cover["file"] and bind["reviewReceiptDigest"]
            assert set(names)=={f["filename"] for f in ci["files"]}|{"archive-manifest-REVIEW-ONLY.json"}
            assert all(len(z.read(f["filename"]))==f["size"] and hashlib.sha256(z.read(f["filename"])).hexdigest()==f["sha256"] for f in ci["files"])
        check_export_receipt(b,OTHER,OUT/"qualitative-selected-cover.zip",True)
        check("actual explicit reviewed cover draft only, exact current profile/title/hash, ZIP16 actual files with no placeholders or raw data",True)
        coverpanel.get_by_label("I reviewed the exact factual cover draft",exact=False).check()
        coverpanel.get_by_label("Cover draft review rationale").fill("Synthetic independent withdrawal of cover draft review; no sending.")
        coverpanel.get_by_role("button",name="Withdraw cover draft review").click();expect(qpub.get_by_text("Factual cover draft disposition recorded",exact=False)).to_be_visible(timeout=30000)
        qpub.get_by_role("button",name="Check optional reviewed artifacts").click();expect(coverpanel.get_by_text("Factual unsigned cover-letter draft · Withdrawn")).to_be_visible(timeout=30000)
        expect(qpub.get_by_label("Reviewed factual cover-letter draft",exact=True)).to_have_count(0)
        api(b,OTHER,"publication/formats",{**ncbody,"selectedArtifactIds":[cover["id"]]},403)
        check("actual cover review withdrawal blocks selection and cannot fake a placeholder",True)
        # Real changed Conclusion source excerpt and rebuilt Abstract, followed by distinct
        # exact same-reviewer re-check of the affected section. Other P0 issues stay Hold.
        ownerReview.get_by_role("button",name="Inspect specialist assignment").click()
        expect(ownerReview.get_by_text("Reviewer disposition: Hold")).to_be_visible(timeout=30000)
        for k in ["Originality","Methods","Limitations","Compliance"]:
            ownerReview.get_by_label(k+" response action").select_option("Will revise" if k!="Methods" else "Clarify")
            ownerReview.get_by_label(k+" response comment").fill("Synthetic documented reviewer response; no automatic closure.")
        ownerReview.get_by_label("I confirm these responses do not close reviewer issues",exact=False).check()
        ownerReview.get_by_role("button",name="Record owner responses").click();expect(ownerReview.get_by_text("Owner response recorded. Issues remain open",exact=False)).to_be_visible(timeout=30000)
        changed_selections=list(newer["package"]["selections"])
        old_versions={kind:api(b,OTHER,"manuscript/synthesis-inspect",{"draftId":next(x for x in changed_selections if x["kind"]==kind)["draftId"]})["draft"] for kind in ["Conclusion","Abstract"]}
        for kind in ["Conclusion","Abstract"]:
            org=next(x for x in changed_selections if x["kind"]==kind)
            old=old_versions[kind]
            ins=api(b,OTHER,"manuscript/synthesis-inputs",{"kind":kind})
            sel=[]
            for dep in ins["dependencies"]:
                oldsel=next(x for x in old["selections"] if x["sectionId"]==dep["sectionId"])
                alternatives=[e for e in dep["excerpts"] if e["digest"]!=oldsel["excerptDigest"]]
                picked=alternatives[0] if kind=="Conclusion" and alternatives else next((e for e in dep["excerpts"] if e["digest"]==oldsel["excerptDigest"]),dep["excerpts"][0])
                sel.append({"sectionId":dep["sectionId"],"excerptIndex":picked["index"],"excerptDigest":picked["digest"]})
            pv=api(b,OTHER,"manuscript/synthesis-preview",{"kind":kind,"selections":sel})
            d=api(b,OTHER,"manuscript/synthesis-draft",{"kind":kind,"selections":sel,"inputDigest":pv["inputDigest"],"authorChoice":pv["authorChoice"],"confirmedExactDraft":True,"confirmedNoNewFindings":True,"rationale":"Synthetic author consciously selected revised exact reviewed excerpts.","draftKey":"uat-revision-"+kind,"parentDraftId":org["draftId"],**version(b,OTHER)})
            api(b,OTHER,"manuscript/synthesis-review",{"draftId":d["draft"]["id"],"draftDigest":d["draftDigest"],"confirmedExactDraft":True,"decision":"Reviewed","rationale":"Synthetic independently reviewed exact revised wording.",**version(b,OTHER)})
            changed_selections=[{"sectionId":d["draft"]["sectionId"],"kind":kind,"draftId":d["draft"]["id"],"draftDigest":d["draftDigest"]} if x["kind"]==kind else x for x in changed_selections]
        changed=api(b,OTHER,"publication/package",{"packageKey":"uat-qualitative-actual-section-revision","selections":changed_selections,"profileId":profile["profile"]["id"],"confirmedDraftOnly":True,**version(b,OTHER)})
        changedscope={"packageId":changed["package"]["id"],"packageDigest":changed["packageDigest"]}
        api(b,OTHER,"publication/review",{**changedscope,"confirmedExactPackage":True,"confirmedNotReady":True,"decision":"Reviewed","rationale":"Synthetic exact genuinely revised package; no publication readiness.",**version(b,OTHER)})
        api(b,OTHER,"publication/specialist-assign",{**changedscope,"reviewerUid":"uat-owner-synthetic","previousAssignmentId":newaid,"confirmedScopedPublicDisclosure":True,"rationale":"Exact changed synthetic section and current package only."})
        changed_rows=load_revision(changedscope);revised_limit=next(r for r in changed_rows["rows"] if r["category"]=="Limitations" and r["assignmentId"]==newaid)
        assert revised_limit["revisionEvidence"]["sectionTextSha256"]!=revised_limit["sectionTextSha256"] and not revised_limit["revisionEvidence"]["reviewPass"]
        record_revision_ui(revised_limit,"Addressed—Needs Recheck")
        prem={**changedscope,"findingId":revised_limit["id"],"state":"Verified Resolved","rationale":"Premature synthetic resolution blocked.","confirmedReviewOnly":True}
        api(b,OTHER,"publication/revision-decide",prem,403)
        independentReview.get_by_label("Specialist assignment ID",exact=False).fill("")
        independentReview.get_by_role("button",name="Load assigned manuscript").click();expect(independentReview.get_by_text("Previous reviewer critique and owner response")).to_be_visible(timeout=30000)
        record_specialist(True)
        resolved_rows=load_revision(changedscope);revised_limit=next(r for r in resolved_rows["rows"] if r["id"]==revised_limit["id"])
        assert revised_limit["recordedState"]=="Addressed—Needs Recheck" and revised_limit["revisionEvidence"]["reviewPass"]
        record_revision_ui(revised_limit,"Verified Resolved")
        closure=api(b,OTHER,"publication/revision-inspect",changedscope);assert next(r for r in closure["rows"] if r["id"]==revised_limit["id"])["recordedState"]=="Verified Resolved" and not closure["publicationReady"] and any(r["severity"]=="P0" and r["recordedState"]=="Open" for r in closure["rows"])
        api(b,OTHER,"publication/revision-inspect",ncbody,403)
        api(b,OTHER,"publication/review-layout-export",layoutbody,403)
        api(b,OTHER,"publication/cover-review",cb,403)
        check("actual owner changed Conclusion and dependent Abstract, recorded addressed, distinct reviewer rechecked exact section, owner verified resolved; stale/P0 remain blocked",True)
        b.goto(BASE+"/#step-6",wait_until="domcontentloaded")
        qual=b.get_by_role("region",name="Governed qualitative coding")
        expect(qual).to_be_visible(timeout=20000)
        qual.get_by_label("Saved qualitative receipt ID").fill(qid)
        qual.get_by_role("button",name="Inspect qualitative receipt").click()
        expect(qual.get_by_text("Qualitative disposition: Reviewed. No manuscript approval.")).to_be_visible(timeout=30000)
        qquote=qual.get_by_role("region",name="Synthetic qualitative quote disclosure")
        qquote.get_by_label("Approved quote ID").fill(quoteid)
        qquote.get_by_label("Quote disclosure rationale").fill("Synthetic quote permission withdrawn; preserve historical receipt only.")
        qquote.get_by_role("button",name="Revoke quote disclosure").click()
        expect(qquote.get_by_text("Quote revoked; no new disclosure.")).to_be_visible(timeout=30000)
        api(b,OTHER,"manuscript/qualitative-preview",{"kind":"Results","sectionId":"sec-4","receiptId":qid,"quoteId":quoteid},403)
        api(b,OTHER,"publication/export",{"packageId":qpkgid,"packageDigest":qpkgdigest},403)
        api(b,OTHER,"qualitative/quote-approve",qb,403)
        check("actual separate quote revocation blocks prior current reviewed package before corpus revocation",True)
        qual.get_by_label("Revocation rationale").fill("Synthetic coding exercise completed; revoke for regression.")
        qual.get_by_role("button",name="Revoke qualitative approval").click()
        expect(qual.get_by_text("Historical only; new coding and review blocked.")).to_be_visible(timeout=30000)
        qr=api(b,OTHER,"qualitative/inspect",{"id":qid})
        check("actual qualitative approval revoked, immutable output retained",qr["current"] is False and qr["result"]["result"]["manuscriptApproved"] is False)
        api(b,OTHER,"qualitative/theme-suggest",{"id":qid,"confirmedSyntheticPublicLocal":True},403)
        revoked_theme=api(b,OTHER,"ai-ledger/inspect",{});check("revoked theme disposition is historical and not current",any(x.get("agentId")=="qualitative-theme-suggestion" and x.get("humanDecision") and not x["humanDecision"]["current"] for x in revoked_theme["rows"]))
        qledger=api(b,OTHER,"ai-ledger/inspect",{});check("actual revoked qualitative human disposition remains historical only",any(x.get("humanDecision") and x["humanDecision"]["decision"]=="Edited & Accepted" and not x["humanDecision"]["current"] for x in qledger["rows"]))
        api(b,OTHER,"publication/export",{"packageId":qpkgid,"packageDigest":qpkgdigest},403)
        api(b,OTHER,"publication/formats",{"packageId":newer["package"]["id"],"packageDigest":newer["packageDigest"]},403)
        api(b,OTHER,"publication/citation-style-preview",{"packageId":newer["package"]["id"],"packageDigest":newer["packageDigest"],"styleId":"ieee"},403)
        check_preflight(b,OTHER,{"packageId":newer["package"]["id"],"packageDigest":newer["packageDigest"]},"actual revoked qualitative coding independently blocks final export",{"analysis-approval":"Blocked"})
        api(b,OTHER,"publication/journal-compliance",{"packageId":newer["package"]["id"],"packageDigest":newer["packageDigest"]},403)

        check("actual qualitative revoked input blocks previously reviewed package export",True)
        api(a,OTHER,"publication/specialist-reviewer-inspect",{"assignmentId":newaid},403)
        check("actual revoked package blocks scoped independent reviewer access",True)
        owner_audit=api(a,OWNER,"trusted-audit");all_audits=list(owner_audit["events"]);cursor=owner_audit.get("nextCursor");assert cursor and len(all_audits)==100
        api(b,OWNER,"trusted-audit?cursor="+cursor,None,403);api(a,OWNER,"trusted-audit?cursor=bad",None,400);api(a,OWNER,"trusted-audit?cursor=00000000-0000-4000-8000-000000000000",None,503)
        for _ in range(5):
            if not cursor:break
            page_audit=api(a,OWNER,"trusted-audit?cursor="+cursor);assert page_audit["historicalComplete"] is False and page_audit["projectId"]==OWNER and len(page_audit["events"])<=100
            all_audits.extend(page_audit["events"]);cursor=page_audit.get("nextCursor")
        assert cursor is None and len(all_audits)>100 and len({e["id"] for e in all_audits})==len(all_audits)
        owner_audit["events"]=all_audits
        actions={e["action"] for e in owner_audit["events"]}
        assert {"ROLE_CHANGED","SEARCH_PLAN_APPROVED","SOURCE_VERIFICATION_CHANGED","CLAIM_VERIFICATION_CHANGED","DATASET_AND_ANALYSIS_PLAN_APPROVED","ANALYSIS_REVIEWED","ANALYSIS_APPROVED_FOR_DRAFT","ARTIFACT_REVIEWED","AUTHOR_SIGNED_OFF_REVIEW_ONLY","AUTHOR_ETHICS_DECLARATIONS_RECORDED","EXPORT_RECORDED"}.issubset(actions),actions
        assert any(e["action"]=="AUTHOR_SIGNED_OFF_REVIEW_ONLY" and e["actor"]["uid"]=="uat-other-synthetic" for e in owner_audit["events"])
        assert all(e["trustedServerCreated"] and e["immutable"] and e["projectId"]==OWNER and e["eventDigest"] and e["actor"]["uid"] and e["timestamp"] and e["rationale"] for e in owner_audit["events"])
        check("actual owner role/source/claim/dataset/result/author/export committed audit events with attributable distinct actor",True)
        # Actual systematic review: two provider fixture, immutable dedup cohort, two authenticated reviewers.
        a.goto(BASE+"/#step-1",wait_until="domcontentloaded");open_project(a,"UAT Systematic Synthetic Review")
        proposal=api(a,REVIEW,base+"/propose",{"researchQuestionId":"rq-review","expectedQuestionText":"What is the synthetic review screening process?","expectedApprovalDate":"2026-01-01T00:00:00Z","providers":["Crossref","OpenAlex"],"filters":{"maxResultsPerProvider":5},"idempotencyKey":"uat-systematic-001","confirmedPublicModelProcessing":True})
        review_op=proposal["orchestration"]["operationId"]
        api(a,REVIEW,base+"/approve",{"proposalOperationId":review_op,"proposalId":proposal["proposal"]["proposalId"],"confirmedReviewed":True,"confirmedPublicExternalSearch":True,"rationale":"Synthetic exact review search approved"})
        retrieved=api(a,REVIEW,base,{"proposalOperationId":review_op})
        check("actual systematic two-provider synthetic retrieval",retrieved["status"]=="Completed" and len(retrieved["result"]["records"])==5)
        a.goto(BASE+"/#step-2",wait_until="domcontentloaded")
        a.set_viewport_size({"width":390,"height":844})
        sr=a.get_by_role("region",name="Governed systematic review");expect(sr).to_be_visible(timeout=30000)
        expect(a.get_by_role("region",name="Current project").get_by_text("UAT Systematic Synthetic Review",exact=True)).to_be_visible()
        sr.get_by_text("Create or revise screening cohort").click()
        check("actual mobile systematic cohort form width and project",a.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1"))
        sr.get_by_text("Create or revise screening cohort").scroll_into_view_if_needed();a.screenshot(path=str(OUT/"novice-mobile-systematic.png"),full_page=False)
        sr.get_by_label("Completed proposal operation IDs",exact=False).fill(review_op)
        sr.get_by_label("Independent existing Reviewer").select_option("uat-other-synthetic")
        sr.get_by_label("Title screening inclusion criterion").fill("Relevant synthetic review title")
        sr.get_by_label("Title screening exclusion criterion").fill("Unrelated synthetic review title")
        sr.get_by_label("I reviewed exact bounded search scope",exact=False).check()
        sr.get_by_role("button",name="Create immutable cohort").click()
        expect(sr.get_by_text("Recorded flow (not full PRISMA)")).to_be_visible(timeout=30000)
        review_id=sr.get_by_label("Review cohort ID").input_value()
        st=api(a,REVIEW,"systematic-review/inspect",{"id":review_id})
        ids=[c["id"] for c in st["receipt"]["candidates"]]
        check("actual mobile systematic saved cohort fits",a.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1"));a.set_viewport_size({"width":1400,"height":1000})
        check("actual systematic cohort five records deduplicate to four candidates",st["flow"]["duplicatesRemoved"]==1 and len(ids)==4 and st["flow"]["includedStudies"] is None)
        for n,i in enumerate(ids):
            sr.get_by_label("Decision "+i).select_option("Advance" if n<2 else "Exclude")
            sr.get_by_label("Criterion "+i).select_option("criterion-1" if n<2 else "criterion-2")
            sr.get_by_label("Reason "+i).fill("Owner independently reviewed synthetic metadata")
        sr.get_by_label("I independently reviewed exact returned",exact=False).check()
        sr.get_by_role("button",name="Submit independent screening").click()
        expect(sr.get_by_text("Your immutable screening is recorded.",exact=False)).to_be_visible(timeout=30000)
        b.goto(BASE+"/#step-1",wait_until="domcontentloaded");open_project(b,"UAT Systematic Synthetic Review")
        b.goto(BASE+"/#step-2",wait_until="domcontentloaded");br=b.get_by_role("region",name="Governed systematic review");expect(br).to_be_visible(timeout=30000)
        br.get_by_label("Review cohort ID").fill(review_id);br.get_by_role("button",name="Inspect current or exact cohort").click()
        expect(br.get_by_text("Recorded flow (not full PRISMA)")).to_be_visible(timeout=30000)
        blinded=api(b,REVIEW,"systematic-review/inspect",{"id":review_id})
        check("actual independent reviewer blind to first decision",blinded["ownDecision"] is None and blinded["comparison"] is None)
        for n,i in enumerate(ids):
            br.get_by_label("Decision "+i).select_option("Advance" if n<3 else "Exclude")
            br.get_by_label("Criterion "+i).select_option("criterion-1" if n<3 else "criterion-2")
            br.get_by_label("Reason "+i).fill("Reviewer independently reviewed synthetic metadata")
        br.get_by_label("I independently reviewed exact returned",exact=False).check()
        br.get_by_role("button",name="Submit independent screening").click()
        expect(br.get_by_text("Your immutable screening is recorded.",exact=False)).to_be_visible(timeout=30000)
        api(b,REVIEW,"systematic-review/resolve",{"id":review_id},403)
        sr.get_by_role("button",name="Inspect current or exact cohort").click()
        expect(sr.get_by_text("Independent comparison: 3 agreements, 1 requiring resolution")).to_be_visible(timeout=30000)
        sr.get_by_label("Decision "+ids[2]).select_option("Advance");sr.get_by_label("Criterion "+ids[2]).select_option("criterion-1");sr.get_by_label("Reason "+ids[2]).fill("Owner resolved reviewed discrepancy")
        sr.get_by_label("I reviewed both independent decisions",exact=False).check();sr.get_by_role("button",name="Finalize title screening").click()
        expect(sr.get_by_text("Title screening finalized.",exact=False)).to_be_visible(timeout=30000)
        final=api(a,REVIEW,"systematic-review/inspect",{"id":review_id})
        check("actual systematic final metadata flow, no invented fulltext inclusion",final["flow"]["independentlyScreened"]==4 and final["flow"]["finalTitleExcluded"]==1 and final["flow"]["eligibleForFullTextAssessment"]==3 and final["flow"]["fullTextAssessed"] is None and final["publicationReady"] is False)
        # Exact imported lawful synthetic document, separate unavailable report and blinded full-text UI.
        record=next(c for c in final["receipt"]["candidates"] if c["id"]==ids[0])["records"][0]
        source=record["sourceId"]
        record2=next(c for c in final["receipt"]["candidates"] if c["id"]==ids[1])["records"][0];source2=record2["sourceId"]
        api(a,REVIEW,base+"/review",{"proposalOperationId":review_op,"selectedSourceIds":[source,source2],"rationale":"Exact synthetic report selected"})
        api(a,REVIEW,base+"/import",{"proposalOperationId":review_op,"confirmedImport":True,**version(a,REVIEW)})
        doc=b"Synthetic systematic review report. This test document is not real scientific research. Fixture A describes an increase."
        d=api(a,REVIEW,base+"/documents",{"proposalOperationId":review_op,"sourceId":source,"documentVersion":"v1","filename":"review-fixture.txt","fileBase64":base64.b64encode(doc).decode(),"expectedHash":hashlib.sha256(doc).hexdigest(),"rightsBasis":"Synthetic fixture created for testing","confirmedRights":True,"confirmedSourceMatch":True})
        doc2=b"Second synthetic systematic review report. Fixture B describes no increase. This test document is not real scientific research."
        d2=api(a,REVIEW,base+"/documents",{"proposalOperationId":review_op,"sourceId":source2,"documentVersion":"v1","filename":"review-fixture-second.txt","fileBase64":base64.b64encode(doc2).decode(),"expectedHash":hashlib.sha256(doc2).hexdigest(),"rightsBasis":"Second synthetic fixture created for testing","confirmedRights":True,"confirmedSourceMatch":True})
        query={"proposalOperationId":review_op,"documentIds":[d["document"]["documentId"]],"query":"synthetic systematic review report","limit":5}
        api(a,REVIEW,base+"/evidence-query",query,403)
        a.goto(BASE+"/#step-2",wait_until="domcontentloaded");sr=a.get_by_role("region",name="Governed systematic review");expect(sr).to_be_visible(timeout=30000)
        sr.get_by_label("Review cohort ID").fill(review_id);sr.get_by_role("button",name="Inspect current or exact cohort").click()
        ft=sr.get_by_role("region",name="Full-text report assessment");expect(ft).to_be_visible(timeout=30000)
        ft.get_by_label("Proposal operation ID "+ids[0]).fill(review_op);ft.get_by_label("Imported source ID "+ids[0]).fill(source);ft.get_by_label("Indexed document ID "+ids[0]).fill(d["document"]["documentId"])
        ft.get_by_label("Proposal operation ID "+ids[1]).fill(review_op);ft.get_by_label("Imported source ID "+ids[1]).fill(source2);ft.get_by_label("Indexed document ID "+ids[1]).fill(d2["document"]["documentId"])
        ft.get_by_label("Report not retrieved "+ids[2]).check();ft.get_by_label("Not retrieved reason "+ids[2]).fill("No lawful copy available")
        ft.get_by_label("I confirm exact lawfully held copies",exact=False).check();ft.get_by_role("button",name="Prepare full-text stage").click()
        expect(ft.get_by_text("Exact version v1",exact=False).first).to_be_visible(timeout=30000)
        ft.get_by_label("Full-text decision "+ids[0]).select_option("Advance");ft.get_by_label("Full-text criterion "+ids[0]).select_option("criterion-1");ft.get_by_label("Full-text reason "+ids[0]).fill("Owner exact synthetic document review")
        ft.get_by_label("Full-text decision "+ids[1]).select_option("Advance");ft.get_by_label("Full-text criterion "+ids[1]).select_option("criterion-1");ft.get_by_label("Full-text reason "+ids[1]).fill("Owner reviewed second exact synthetic document")
        ft.get_by_label("I independently assessed",exact=False).check();ft.get_by_role("button",name="Submit independent full-text screening").click()
        expect(ft.get_by_text("Owner full-text: Recorded",exact=False)).to_be_visible(timeout=30000)
        br.get_by_role("button",name="Inspect current or exact cohort").click();bt=br.get_by_role("region",name="Full-text report assessment");expect(bt.get_by_text("Exact version v1",exact=False).first).to_be_visible(timeout=30000)
        blinded=api(b,REVIEW,"systematic-review/inspect",{"id":review_id})
        check("full-text reviewer blind and raw fixture not exposed",blinded["fullText"]["ownDecision"] is None and blinded["fullText"]["comparison"] is None and doc.decode() not in json.dumps(blinded))
        bt.get_by_label("Full-text decision "+ids[0]).select_option("Exclude");bt.get_by_label("Full-text criterion "+ids[0]).select_option("criterion-2");bt.get_by_label("Full-text reason "+ids[0]).fill("Reviewer exact synthetic document exclusion")
        bt.get_by_label("Full-text decision "+ids[1]).select_option("Advance");bt.get_by_label("Full-text criterion "+ids[1]).select_option("criterion-1");bt.get_by_label("Full-text reason "+ids[1]).fill("Reviewer independently reviewed second exact document")
        bt.get_by_label("I independently assessed",exact=False).check();bt.get_by_role("button",name="Submit independent full-text screening").click()
        expect(bt.get_by_text("Reviewer full-text: Recorded",exact=False)).to_be_visible(timeout=30000)
        sr.get_by_role("button",name="Inspect current or exact cohort").click();expect(ft.get_by_text("Full-text discrepancies: 1")).to_be_visible(timeout=30000)
        ft.get_by_label("Full-text decision "+ids[0]).select_option("Advance");ft.get_by_label("Full-text criterion "+ids[0]).select_option("criterion-1");ft.get_by_label("Full-text reason "+ids[0]).fill("Owner resolved exact full-text disagreement")
        ft.get_by_label("I explicitly resolve",exact=False).check();ft.get_by_role("button",name="Finalize full-text screening").click()
        expect(ft.get_by_text("Full-text report screening finalized",exact=False)).to_be_visible(timeout=30000)
        assessed=api(a,REVIEW,"systematic-review/inspect",{"id":review_id})
        check("actual full-text flow includes two reports, one unavailable, no fabricated study grouping",assessed["flow"]["reportsSought"]==3 and assessed["flow"]["reportsNotRetrieved"]==1 and assessed["flow"]["fullTextAssessed"]==2 and assessed["flow"]["includedReports"]==2 and assessed["flow"]["includedStudies"] is None)
        api(a,REVIEW,base+"/evidence-query",query,403)
        cov=api(a,REVIEW,"systematic-review/evidence-coverage",{})
        check("systematic included-report workflow gap before registry/evidence",cov["uncoveredReportCount"]==2 and cov["unlinkedReportCount"]==2)
        reg=api(a,REVIEW,base+"/source-check",{"proposalOperationId":review_op,"sourceId":source,"checkKey":"uat-systematic-registry","confirmedPublicRegistryLookup":True})
        check("systematic exact synthetic registry matched",reg["result"]["status"]=="Match")
        api(a,REVIEW,base+"/source-approve",{"proposalOperationId":review_op,"sourceId":source,"checkId":reg["checkId"],"confirmedIdentity":True,"rationale":"Exact synthetic report identity reviewed",**version(a,REVIEW)})
        found=api(a,REVIEW,base+"/evidence-query",query);hit=found["results"][0]
        api(b,REVIEW,base+"/evidence-query",query,403)
        api(a,REVIEW,base+"/passage-review",{"proposalOperationId":review_op,"documentId":d["document"]["documentId"],"chunkId":hit["chunkId"],"decision":"Relevant","rationale":"Included report exact synthetic passage"})
        ev=api(a,REVIEW,base+"/evidence-approve",{"proposalOperationId":review_op,"documentId":d["document"]["documentId"],"chunkId":hit["chunkId"],"expectedDocumentHash":hit["documentHash"],"expectedChunkHash":hit["chunkHash"],"confirmedExactPassage":True,"rationale":"Exact passage and inclusion reviewed",**version(a,REVIEW)})
        reg2=api(a,REVIEW,base+"/source-check",{"proposalOperationId":review_op,"sourceId":source2,"checkKey":"uat-systematic-registry-second","confirmedPublicRegistryLookup":True})
        check("second distinct synthetic registry exact match",reg2["result"]["status"]=="Match")
        api(a,REVIEW,base+"/source-approve",{"proposalOperationId":review_op,"sourceId":source2,"checkId":reg2["checkId"],"confirmedIdentity":True,"rationale":"Exact second synthetic source identity",**version(a,REVIEW)})
        found2=api(a,REVIEW,base+"/evidence-query",{"proposalOperationId":review_op,"documentIds":[d2["document"]["documentId"]],"query":"synthetic report no increase","limit":5});hit2=found2["results"][0]
        api(a,REVIEW,base+"/passage-review",{"proposalOperationId":review_op,"documentId":d2["document"]["documentId"],"chunkId":hit2["chunkId"],"decision":"Relevant","rationale":"Exact second included report passage"})
        ev2=api(a,REVIEW,base+"/evidence-approve",{"proposalOperationId":review_op,"documentId":d2["document"]["documentId"],"chunkId":hit2["chunkId"],"expectedDocumentHash":hit2["documentHash"],"expectedChunkHash":hit2["chunkHash"],"confirmedExactPassage":True,"rationale":"Exact second passage and inclusion reviewed",**version(a,REVIEW)})
        contradiction=api(a,REVIEW,base+"/claim-propose",{"proposalKey":"uat-systematic-cross-source-conflict","claimText":"The synthetic fixtures agree on an increase.","claimType":"Background fact","manuscriptSection":"Results","rationale":"Explicit comparison of differently stated synthetic effects only","evidenceLinks":[{"evidenceId":ev["evidence"]["evidenceId"],"relationship":"Supports","rationale":"Fixture A explicitly describes an increase"},{"evidenceId":ev2["evidence"]["evidenceId"],"relationship":"Contradicts","rationale":"Fixture B explicitly describes no increase"}],**version(a,REVIEW)})
        check("actual distinct included report evidence comparison flags contradiction",contradiction["proposal"]["assessment"]["status"]=="Contradiction reported" and len(set(x["binding"]["sourceId"] for x in contradiction["proposal"]["links"]))==2)
        api(a,REVIEW,base+"/claim-decide",{"proposalId":contradiction["proposal"]["proposalId"],"decision":"Approve","confirmedExactClaim":True,"confirmedEvidenceAssessment":True,"rationale":"Must block contradicted claim",**version(a,REVIEW)},403)
        cp=api(a,REVIEW,base+"/claim-propose",{"proposalKey":"uat-systematic-claim","claimText":"The synthetic review fixtures describe test reports.","claimType":"Background fact","manuscriptSection":"Introduction","rationale":"Exact test wording","evidenceLinks":[{"evidenceId":ev["evidence"]["evidenceId"],"relationship":"Supports","rationale":"Direct fixture passage"},{"evidenceId":ev2["evidence"]["evidenceId"],"relationship":"Supports","rationale":"Second fixture confirms synthetic report"}],**version(a,REVIEW)})
        check("claim binds exact included report and document hash",all(x["binding"]["systematicProof"]["reviewId"]==review_id for x in cp["proposal"]["links"]) and {x["binding"]["systematicProof"]["documentHash"] for x in cp["proposal"]["links"]}=={hit["documentHash"],hit2["documentHash"]})
        introclaim=api(a,REVIEW,base+"/claim-decide",{"proposalId":cp["proposal"]["proposalId"],"decision":"Approve","confirmedExactClaim":True,"confirmedEvidenceAssessment":True,"rationale":"Separate exact human claim review",**version(a,REVIEW)})
        cov=api(a,REVIEW,"systematic-review/evidence-coverage",{})
        check("systematic current coverage includes verified evidence and approved claim",cov["uncoveredReportCount"]==0 and cov["unlinkedReportCount"]==0)
        a.goto(BASE+"/#step-2",wait_until="domcontentloaded");sr=a.get_by_role("region",name="Governed systematic review");expect(sr).to_be_visible(timeout=30000)
        sr.get_by_label("Review cohort ID").fill(review_id);sr.get_by_role("button",name="Inspect current or exact cohort").click()
        sr.get_by_role("button",name="Inspect included-report evidence coverage").click()
        expect(sr.get_by_text("0 included report(s) without current verified evidence",exact=False)).to_be_visible(timeout=30000)
        a.goto(BASE+"/#step-6",wait_until="domcontentloaded")
        expect(a.get_by_text("Systematic review evidence pathway",exact=True)).to_be_visible(timeout=30000)
        check("systematic no empirical dataset UI forced",not a.get_by_text("Governed local statistical analysis",exact=True).count())
        cp2=api(a,REVIEW,base+"/claim-propose",{"proposalKey":"uat-systematic-findings","claimText":"The included synthetic reports are test fixtures.","claimType":"Background fact","manuscriptSection":"Results","rationale":"Exact test finding wording","evidenceLinks":[{"evidenceId":ev["evidence"]["evidenceId"],"relationship":"Supports","rationale":"Direct fixture passage"},{"evidenceId":ev2["evidence"]["evidenceId"],"relationship":"Supports","rationale":"Second fixture confirms synthetic report"}],**version(a,REVIEW)})
        rc=api(a,REVIEW,base+"/claim-decide",{"proposalId":cp2["proposal"]["proposalId"],"decision":"Approve","confirmedExactClaim":True,"confirmedEvidenceAssessment":True,"rationale":"Separate exact human finding review",**version(a,REVIEW)})
        a.goto(BASE+"/#step-1",wait_until="domcontentloaded");a.reload(wait_until="domcontentloaded");open_project(a,"UAT Systematic Synthetic Review")
        a.goto(BASE+"/#step-4",wait_until="domcontentloaded")
        sys=a.get_by_role("region",name="Governed systematic manuscript drafting");expect(sys).to_be_visible(timeout=30000)
        draftids=[]
        for kind,section in [("Methods","sec-3"),("Results","sec-4")]:
            sys.get_by_label("Systematic draft kind").select_option(kind)
            sys.get_by_label("Systematic manuscript section").select_option(section)
            sys.get_by_label("Finalized systematic review cohort ID").fill(review_id)
            if kind=="Results":sys.get_by_label("The included synthetic reports are test fixtures.",exact=True).check()
            sys.get_by_role("button",name="Preview systematic manuscript inputs").click()
            expect(sys.get_by_text("Input SHA-256",exact=False)).to_be_visible(timeout=30000)
            if kind=="Results":
                expect(sys.get_by_text("Unique study count: not established",exact=False)).to_be_visible(timeout=30000)
            sys.get_by_label("I confirm exact reviewed search",exact=False).check();sys.get_by_label("I confirm the explicit limitations",exact=False).check()
            sys.get_by_label("Systematic draft confirmation rationale").fill("Exact synthetic review wording and limitations")
            sys.get_by_role("button",name="Create systematic section draft").click()
            expect(sys.get_by_label("Systematic draft review rationale")).to_be_visible(timeout=30000)
            draftid=sys.get_by_label("Recover systematic draft ID").input_value()
            draftids.append(draftid)
            sys.get_by_label("I separately reviewed",exact=False).check();sys.get_by_label("Systematic draft review rationale").fill("Separate synthetic section review")
            sys.get_by_role("button",name="Record systematic draft review").click()
            expect(sys.get_by_text("Systematic draft disposition: Reviewed",exact=False)).to_be_visible(timeout=30000)
            reviewed=api(a,REVIEW,"manuscript/systematic-inspect",{"draftId":draftid})
            check("systematic "+kind+" actual reviewed draft with current cohort, no raw fixture",reviewed["current"] and reviewed["draft"]["assembly"]["links"]["reviewId"]==review_id and doc.decode() not in json.dumps(reviewed) and reviewed["review"]["publicationReady"] is False)
            sys.get_by_role("button",name="Prepare next systematic section or revision").click()
        api(b,REVIEW,"manuscript/systematic-inspect",{"draftId":draftids[1]},403)
        intro=ui_literature(a,REVIEW,"UAT Systematic Synthetic Review",[introclaim["disposition"]["claimId"]])
        gp=api(a,REVIEW,base+"/claim-propose",{"proposalKey":"uat-systematic-gap-claim","claimText":"The synthetic report is a test fixture and supplies no real research observations.","claimType":"Limitation","manuscriptSection":"Discussion","rationale":"Exact source-scoped limitation","evidenceLinks":[{"evidenceId":ev["evidence"]["evidenceId"],"relationship":"Supports","rationale":"Exact fixture limitation"}],**version(a,REVIEW)})
        api(a,REVIEW,base+"/claim-decide",{"proposalId":gp["proposal"]["proposalId"],"decision":"Approve","confirmedExactClaim":True,"confirmedEvidenceAssessment":True,"rationale":"Separate scoped limitation review",**version(a,REVIEW)})
        a.goto(BASE+"/#step-1",wait_until="domcontentloaded");a.reload(wait_until="domcontentloaded");open_project(a,"UAT Systematic Synthetic Review");a.goto(BASE+"/#step-4",wait_until="domcontentloaded")
        gap=a.get_by_role("region",name="Systematic gap and reporting");expect(gap).to_be_visible(timeout=30000)
        gap.get_by_role("button",name="Inspect current scientific gap").click()
        gap.get_by_label("Scientific gap decision").select_option("Evidence-limited gap")
        gap.get_by_label("The synthetic report is a test fixture and supplies no real research observations.",exact=True).check()
        gap.get_by_label("Scientific gap assessment rationale").fill("Exact bounded synthetic limitation, no novelty assertion")
        gap.get_by_label("I reviewed the bounded evidence",exact=False).check()
        gap.get_by_role("button",name="Record author-reviewed scientific gap").click()
        expect(gap.get_by_text("Author-qualified limitation/gap",exact=False)).to_be_visible(timeout=30000)
        syn=a.get_by_role("region",name="Governed downstream drafting")
        synthids=[]
        for kind in ("Discussion","Conclusion","Abstract"):
            syn.get_by_label("Downstream section").select_option(kind);syn.get_by_role("button",name="Load current reviewed source sections").click()
            needs={"Discussion":["Introduction","Methods","Results"],"Conclusion":["Discussion","Results"],"Abstract":["Introduction","Methods","Results","Discussion","Conclusion"]}[kind]
            for dep in needs:
                select=syn.get_by_label("Select reviewed "+dep+" excerpt");expect(select).to_be_visible(timeout=30000)
                val=select.locator("option").nth(1).get_attribute("value");select.select_option(val)
            syn.get_by_role("button",name="Preview exact downstream wording").click()
            expect(syn.get_by_text("Exact input digest",exact=False)).to_be_visible(timeout=30000)
            syn.get_by_label("I confirm I selected",exact=False).check();syn.get_by_label("I adopt the exact displayed",exact=False).check()
            syn.get_by_label("Downstream wording rationale").fill("Exact author-reviewed systematic source excerpts")
            syn.get_by_role("button",name="Create downstream draft").click()
            expect(syn.get_by_label("Downstream review rationale")).to_be_visible(timeout=30000)
            sid=syn.get_by_label("Recover downstream draft ID").input_value();synthids.append(sid)
            syn.get_by_label("I separately reviewed exact downstream",exact=False).check();syn.get_by_label("Downstream review rationale").fill("Separate exact systematic downstream review")
            syn.get_by_role("button",name="Record downstream review").click()
            expect(syn.get_by_text("Disposition: Reviewed. Draft only.")).to_be_visible(timeout=30000)
            dd=api(a,REVIEW,"manuscript/synthesis-inspect",{"draftId":sid})
            check("actual systematic "+kind+" reviewed with gap and report proof",dd["current"] and any(x["kind"]=="Gap" for x in dd["draft"]["assembly"]["basis"]) and dd["review"]["publicationReady"] is False)
            syn.get_by_role("button",name="Prepare next section or explicit revision").click()
        gap.get_by_role("button",name="Check current reporting and citations").click()
        expect(gap.get_by_text("Unique study grouping: Not established",exact=True)).to_be_visible(timeout=30000)
        reporting=api(a,REVIEW,"systematic-review/reporting",{})
        check("actual six systematic reviewed sections and reporting checklist, no publication readiness",len(reporting["sections"])==6 and all(x["status"]=="Current reviewed" for x in reporting["sections"]) and not reporting["publicationReady"] and reporting["flow"]["includedStudies"] is None)
        api(b,REVIEW,"systematic-review/reporting",{},403)
        a.goto(BASE+"/#step-10",wait_until="domcontentloaded")
        sedit=api(a,REVIEW,"publication/sections",{})["sections"];scurrent=[x for x in sedit if x.get("head")];assert len(scurrent)==6
        for x in scurrent:
            ep=api(a,REVIEW,"publication/editorial-preview",{"sectionId":x["sectionId"]});assert ep["binding"]["draftDigest"]==x["head"]["draftDigest"] and not ep["comparison"]["factChange"]
        check("actual six systematic current section editor previews preserve exact source and evidence",True)
        spub=a.get_by_role("region",name="Governed publication package");expect(spub).to_be_visible(timeout=30000)
        spub.get_by_role("button",name="Load latest section drafts").click();expect(spub.get_by_label("Methods",exact=True)).to_be_enabled(timeout=20000)
        for title in ["Abstract","Introduction","Methods","Results","Discussion","Conclusion"]:spub.get_by_label(title,exact=True).check()
        spub.get_by_label("I selected the exact latest reviewed drafts",exact=False).check();spub.get_by_role("button",name="Assemble review package").click()
        expect(spub.get_by_text("Incomplete review package — not for submission",exact=True)).to_be_visible(timeout=60000)
        spkgid=spub.get_by_label("Recover review package ID").input_value()
        spub.get_by_label("I reviewed the exact package",exact=False).check();spub.get_by_label("I acknowledge this package is NOT",exact=False).check();spub.get_by_label("Full package review rationale").fill("Exact systematic review-only synthetic package, no publication readiness.")
        spub.get_by_role("button",name="Record package review").click();expect(spub.get_by_role("button",name="Download review ZIP package")).to_be_enabled(timeout=60000)
        sp=api(a,REVIEW,"publication/inspect",{"packageId":spkgid});spkgdigest=sp["packageDigest"]
        check("actual systematic full package includes exact reporting and gap audit",sp["current"] and sp["package"]["manifest"]["systematicReview"]["gap"]["decision"]=="Evidence-limited gap" and sp["package"]["manifest"]["publicationReady"] is False)
        se=a.get_by_role("region",name="Ethics scope workspace");se.get_by_label("Exact reviewed package ID for ethics").fill(spkgid);se.get_by_role("button",name="Load reviewed package for ethics").click();expect(se.get_by_label("Ethics applicability")).to_be_visible(timeout=30000)
        se.get_by_label("Ethics applicability").select_option("Not applicable");se.get_by_label("Actual study and data scope").select_option("Public secondary literature only")
        se.get_by_label("Applicability rationale").fill("Exact synthetic secondary report review only; no primary human/animal participants or individual records.")
        se.get_by_label("Consent status").select_option("Not applicable");se.get_by_label("Waiver status").select_option("Not applicable")
        se.get_by_label("Privacy considerations").fill("Only synthetic public report-level evidence, no identifiable records.")
        se.get_by_label("I personally confirm the exact reviewed manuscript",exact=False).check();expect(se.get_by_role("button",name="Record reported ethics scope")).to_be_disabled()
        se.get_by_label("I confirm this exact secondary public report scope",exact=False).check();se.get_by_role("button",name="Record reported ethics scope").click();expect(se.get_by_text("Current reported ethics scope: Not applicable",exact=True)).to_be_visible(timeout=30000)
        ser=api(a,REVIEW,"publication/ethics-inspect",{});assert ser["receipt"]["officialEthicsVerified"] is False and ser["receipt"]["manuscriptSha256"]==sp["package"]["manuscriptSha256"]
        check_preflight(a,REVIEW,{"packageId":spkgid,"packageDigest":spkgdigest},"actual reviewed secondary report study has explicit not-applicable ethics scope without independent ethics blocker; final release still Hold",{"applicable-ethics":"Current review evidence","author-reviewer-signoff":"Blocked"})
        api(b,REVIEW,"publication/ethics-inspect",{},403);api(b,REVIEW,"publication/ethics-withdraw",{"receiptDigest":ser["receiptDigest"],"rationale":"Unauthorized synthetic reviewer withdrawal.","confirmedWithdrawal":True},403)

        own=a.get_by_role("region",name="Specialist review and owner response");expect(own).to_be_visible(timeout=30000)
        own.get_by_label("Exact reviewed package ID").fill(spkgid);own.get_by_label("Existing Reviewer",exact=True).select_option("uat-other-synthetic")
        own.get_by_label("I authorize this existing Reviewer",exact=False).check();own.get_by_label("Scoped assignment rationale").fill("Exact Public synthetic review-only systematic manuscript scoped to existing reviewer.")
        own.get_by_role("button",name="Assign current reviewed package").click();expect(own.get_by_text("Existing reviewer assigned exact Public review package",exact=False)).to_be_visible(timeout=60000)
        said=own.get_by_label("Specialist assignment ID").input_value()
        b.goto(BASE+"/#step-10",wait_until="domcontentloaded");ind=b.get_by_role("region",name="Independent manuscript reviewer");expect(ind).to_be_visible(timeout=30000)
        ind.get_by_role("button",name="Load assigned manuscript").click();expect(ind.get_by_text("Exact review-only manuscript",exact=True)).to_be_visible(timeout=60000)
        for category,sid,decision in [("Originality","sec-2","Hold"),("Evidence","sec-2","Pass"),("Methods","sec-3","Revise"),("Analysis","sec-4","Pass"),("Limitations","sec-5","Revise"),("Compliance","sec-6","Hold")]:
            ind.get_by_label(category+" section reference").select_option(sid);ind.get_by_label(category+" disposition").select_option(decision);ind.get_by_label(category+" critique").fill("Synthetic section-specific systematic reviewer critique; no scientific certification.")
            if decision!="Pass":
                ind.get_by_label(category+" severity").select_option("Major");ind.get_by_label(category+" rationale").fill("Synthetic exact section/provenance review rationale.");ind.get_by_label(category+" suggested correction").fill("Address the specific reported issue and obtain independent review.");ind.get_by_label(category+" confidence").select_option("Medium")
        ind.get_by_label("I am the separately authenticated human Reviewer",exact=False).check();ind.get_by_label("I acknowledge this does not establish publication readiness",exact=False).check()
        ind.get_by_role("button",name="Record specialist critique").click();expect(ind.get_by_text("Reviewer disposition: Hold")).to_be_visible(timeout=60000)
        check("actual separate systematic reviewer critique on exact package",True)
        api(b,REVIEW,"publication/formats",{"packageId":spkgid,"packageDigest":spkgdigest},403)
        with a.expect_download(timeout=60000) as item:spub.get_by_role("button",name="Download review ZIP package").click()
        item.value.save_as(str(OUT/"systematic-review-package.zip"));verify_review_archive(OUT/"systematic-review-package.zip","systematic")
        check_export_receipt(a,REVIEW,OUT/"systematic-review-package.zip")
        with a.expect_download(timeout=60000) as item:spub.get_by_role("button",name="Download review PDF",exact=True).click()
        item.value.save_as(str(OUT/"systematic-review.pdf"));verify_standalone_pdf(OUT/"systematic-review.pdf",OUT/"systematic-review-package.zip","systematic")
        verify_all_direct_formats(a,spub,"systematic")


        full_progress=api(a,REVIEW,"publication/progress",{})
        check("all six actually reviewed systematic sections counted, publication remains Hold",full_progress["reviewed"]==6 and not full_progress["publicationReady"])
        a.goto(BASE+"/#step-1",wait_until="domcontentloaded");a.reload(wait_until="domcontentloaded");open_project(a,"UAT Systematic Synthetic Review")
        a.get_by_role("button",name="Check saved progress",exact=True).click()
        expect(a.get_by_text("6 of 6 reviewed",exact=True)).to_be_visible(timeout=60000)
        expect(a.get_by_text("Publication on Hold.",exact=True)).to_be_visible()
        a.screenshot(path=str(OUT/"novice-complete-sections-desktop.png"),full_page=True)
        a.set_viewport_size({"width":390,"height":844})
        check("390px reviewed dashboard remains within viewport",a.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1"))
        a.screenshot(path=str(OUT/"novice-complete-sections-mobile.png"),full_page=True)
        a.set_viewport_size(desktop)
        api(a,REVIEW,base+"/revoke",{"proposalOperationId":review_op,"reason":"Synthetic review scope withdrawn"})
        rledger=api(a,REVIEW,"ai-ledger/inspect",{});check("actual revoked search human disposition remains historical only",any(x.get("humanDecision") and x["humanDecision"]["decision"]=="Accepted" and not x["humanDecision"]["current"] for x in rledger["rows"]))
        api(b,REVIEW,"systematic-review/inspect",{"id":review_id},403)
        stale=api(a,REVIEW,"manuscript/systematic-inspect",{"draftId":draftids[1]});check("systematic draft held after search revocation",stale["current"] is False and "assembly" not in stale["draft"])
        stale_syn=api(a,REVIEW,"manuscript/synthesis-inspect",{"draftId":synthids[2]});check("systematic Abstract held after search revocation",stale_syn["current"] is False and "assembly" not in stale_syn["draft"])
        withdrawn_progress=api(a,REVIEW,"publication/progress",{})
        check("revoked source invalidates checked six-section progress rather than retaining 100 percent",withdrawn_progress["reviewed"]<6 and withdrawn_progress["publicationReady"] is False)
        api(b,REVIEW,"publication/progress",{},403)

        api(a,REVIEW,"publication/formats",{"packageId":spkgid,"packageDigest":spkgdigest},403)
        check("actual revoked source invalidates ethics scope bound to exact package",api(a,REVIEW,"publication/ethics-inspect",{})["status"]=="stale")
        check_preflight(a,REVIEW,{"packageId":spkgid,"packageDigest":spkgdigest},"actual revoked literature receipt independently blocks final export",{"citation-validity":"Blocked","analysis-approval":"Blocked"})

        api(b,REVIEW,"publication/specialist-reviewer-inspect",{"assignmentId":said},403)
        # Real project creation through the second authenticated browser's UI.
        b.get_by_role("button",name="My Projects",exact=True).click()
        b.get_by_role("button",name="Create New Project",exact=True).click()
        b.get_by_placeholder("e.g. Neuromuscular Adaptations to High-Intensity Interval Sprinting").fill("UAT browser-created synthetic project")
        b.locator("select").filter(has=b.locator("option[value=\"Original quantitative research\"]")).select_option("Original quantitative research")
        b.get_by_role("button",name="Create Project Workspace").click()
        b.get_by_role("button",name="Dashboard - Idea & Title").click()
        expect(b.get_by_text("UAT browser-created synthetic project",exact=True).first).to_be_visible(timeout=20000)
        created=b.evaluate("""async()=>{const {getUserProjects}=await import('/src/lib/projectService.ts');const {getFirebaseServices}=await import('/src/lib/firebase.ts');return (await getUserProjects(getFirebaseServices().auth.currentUser.uid)).filter(p=>p.title==='UAT browser-created synthetic project').map(p=>({id:p.id,owner:p.ownerUid}));}""")
        check("actual second-user UI creates and persists owned project",len(created)==1 and created[0]["owner"]=="uat-other-synthetic")
        api(a,created[0]["id"],"publication/sections",{},403)
        newid=created[0]["id"]
        b.goto(BASE+"/#step-2",wait_until="domcontentloaded")
        header=b.get_by_role("button",name="Choose target journal or conference")
        header.focus();header.press("Enter")
        picker=b.get_by_role("region",name="Choose an outlet")
        query=picker.get_by_label("Search outlet catalogue");query.fill("Nature")
        choice=picker.get_by_role("button",name=re.compile(r"^Nature\b")).first
        expect(choice).to_be_visible();expect(choice.get_by_text("Margins Unverified",exact=False)).to_be_visible()
        choice.focus();choice.press("Enter");expect(header).to_be_focused();expect(picker).not_to_be_visible()
        saved_project=await_saved_project(b,newid,lambda p:(p.get("selectedTargetOutlet") or {}).get("title","").startswith("Nature"))
        outlet=saved_project["selectedTargetOutlet"]
        check("actual keyboard outlet selection saved identity; no invented format",outlet["title"].startswith("Nature") and outlet["citationStyle"]=="Unverified" and not outlet.get("pageMargins") and not outlet.get("columnLayout"))
        b.goto(BASE+"/#step-5",wait_until="domcontentloaded");b.set_viewport_size({"width":390,"height":844})
        methods=b.get_by_test_id("methodology-workspace");expect(methods).to_be_visible()
        expect(b.get_by_role("main").get_by_text("Nature",exact=True).first).to_be_visible()
        check("selected catalogue outlet title remains visible on mobile across workspaces",True)
        expect(b.get_by_role("region",name="Current project").get_by_text("UAT browser-created synthetic project",exact=True)).to_be_visible()
        methods.get_by_role("button",name="Enter existing methodology",exact=False).click()
        methods.get_by_label("Design",exact=True).fill("Synthetic researcher-entered design")
        await_saved_project(b,newid,lambda p:(p.get("methodologyWorkspace") or {}).get("fields",{}).get("design")=="Synthetic researcher-entered design")
        check("actual mobile methodology manual draft saves exact researcher text",True)
        methods.get_by_role("button",name="Upload existing protocol",exact=False).click()
        methods.get_by_label("Upload methodology protocol").set_input_files({"name":"no-labels.txt","mimeType":"text/plain","buffer":b"Synthetic unlabelled text with no recognized field."})
        expect(methods.locator('[data-operation-state="Failed"]')).to_be_visible(timeout=30000)
        expect(methods.locator('[data-operation-state="Completed"]')).to_have_count(0)
        check("actual protocol parser no labelled fields fails without fabricated extraction",True)
        methods.get_by_label("Upload methodology protocol").set_input_files({"name":"synthetic-protocol.txt","mimeType":"text/plain","buffer":b"Design: Synthetic uploaded study design\nData source: Synthetic fixture only\nUnlabelled invented 300 participants must not be extracted."})
        expect(methods.get_by_text("Extracted 2 explicitly labelled field(s). Every field remains Needs Review.")).to_be_visible(timeout=30000)
        saved=await_saved_project(b,newid,lambda p:(p.get("methodologyWorkspace") or {}).get("fields",{}).get("design")=="Synthetic uploaded study design")["methodologyWorkspace"]
        check("actual protocol upload exact labelled fields, missing retained, needs review",saved["reviewState"]=="Needs Review" and not saved.get("researcherApproval") and saved["fields"]["sampling"]=="" and "300 participants" not in json.dumps(saved))
        methods.get_by_role("button",name="Approve as researcher",exact=True).click()
        await_saved_project(b,newid,lambda p:(p.get("methodologyWorkspace") or {}).get("reviewState")=="Researcher Approved")
        check("actual distinct methodology human approval server readback",True)
        methods.get_by_role("button",name="Request AI proposal",exact=False).first.click()
        local_methods=methods.get_by_role("region",name="Governed local methodology proposal");expect(local_methods).to_be_visible()
        expect(local_methods.get_by_text("Current saved Public project and authenticated owner required.")).to_be_visible()
        check("unclassified real methodology local proposal fails closed without replacing manual approval",True)
        b.goto(BASE+"/#step-2",wait_until="domcontentloaded")
        b.get_by_text("Owner data-classification controls",exact=True).click()
        b.get_by_label("I reviewed the entire project and confirm its content is suitable for public disclosure, with no confidential or restricted material.").check()
        b.get_by_role("button",name="Mark project Public").click()
        await_saved_project(b,newid,lambda p:p.get("dataSensitivity")=="Public")
        b.goto(BASE+"/#step-1",wait_until="domcontentloaded")
        b.get_by_placeholder("e.g., Application of Machine Learning in Academic Writing Verification").fill("Synthetic planning topic")
        await_saved_project(b,newid,lambda p:p.get("canvas",{}).get("broadTopic")=="Synthetic planning topic")
        b.get_by_role("button",name="AI Refinement").click()
        intake=b.get_by_role("region",name="Governed local intake proposal")
        intake.get_by_label("I confirm local processing of the exact saved Public project inputs.").check()
        expect(intake.get_by_role("button",name="Generate local intake proposal")).to_be_enabled(timeout=30000)
        failed_ui(b,intake,intake.get_by_role("button",name="Generate local intake proposal"),"ai-proposals/generate",500)
        expect(intake.get_by_role("button",name="Generate local intake proposal")).to_be_disabled()
        intake.get_by_role("button",name="Check saved local request").click()
        expect(intake.get_by_text("Not claimed.",exact=False)).to_be_visible(timeout=30000)
        intake.get_by_role("button",name="Cancel unclaimed request").click()
        expect(intake.get_by_text("Canceled before dispatch.",exact=False)).to_be_visible(timeout=30000)
        intake.get_by_role("button",name="Clear terminal request for a different proposal").click()
        intake.get_by_label("I confirm local processing",exact=False).check()
        intake.get_by_role("button",name="Generate local intake proposal").click()
        expect(intake.get_by_label("Planning summary")).to_have_value("Synthetic planning topic",timeout=30000)
        intake_id=intake.get_by_label("Recover intake proposal ID").input_value()
        intake.get_by_label("Planning summary").fill("Researcher-edited synthetic planning note only.")
        intake.get_by_label("I reviewed the exact model proposal and any human edits.").check()
        intake.get_by_label("I confirm this is researcher-reported planning only, not performed work or verified research.").check()
        intake.get_by_label("Human review rationale").fill("Exact synthetic intake planning note reviewed and edited.")
        intake.get_by_role("button",name="Adopt reviewed planning proposal").click()
        expect(intake.get_by_text("Human disposition: Edited & Accepted · planning only")).to_be_visible(timeout=30000)
        intake_inspected=api(b,newid,"ai-proposals/inspect",{"id":intake_id});assert intake_inspected["decision"]["adopted"]["summary"]=="Researcher-edited synthetic planning note only." and not intake_inspected["scientificApproval"]
        check("actual numeric-loopback intake proposal exact human edit persisted without canvas mutation",await_saved_project(b,newid,lambda p:p.get("canvas",{}).get("broadTopic")=="Synthetic planning topic")["canvas"]["broadTopic"]=="Synthetic planning topic")
        b.goto(BASE+"/#step-5",wait_until="domcontentloaded")
        methods=b.get_by_test_id("methodology-workspace");methods.get_by_role("button",name="Request AI proposal",exact=False).first.click();local_methods=methods.get_by_role("region",name="Governed local methodology proposal")
        local_methods.get_by_label("I confirm local processing of the exact saved Public project inputs.").check()
        expect(local_methods.get_by_role("button",name="Generate local methodology proposal")).to_be_enabled(timeout=30000)
        local_methods.get_by_role("button",name="Generate local methodology proposal").click()
        expect(local_methods.get_by_label("Design proposal")).to_have_value("Synthetic uploaded study design",timeout=30000)
        expect(local_methods.get_by_label("Sampling proposal")).to_have_value("Researcher input required")
        method_id=local_methods.get_by_label("Recover methodology proposal ID").input_value()
        existing=api(b,newid,"ai-proposals/inspect",{"id":method_id});assert existing["current"] and existing["proposal"]["sampling"]=="Researcher input required"
        local_methods.get_by_label("Analysis plan proposal").fill("Synthetic researcher-reported planned comparison; not performed.")
        local_methods.get_by_label("I reviewed the exact model proposal and any human edits.").check()
        local_methods.get_by_label("I confirm this is researcher-reported planning only, not performed work or verified research.").check()
        local_methods.get_by_label("Human review rationale").fill("Checked exact source fields and edited reported planning only.")
        methodbody={"id":method_id,"proposalDigest":"f"*64,"decision":"Adopt","adopted":existing["proposal"],"confirmedExact":True,"confirmedReportedOnly":True,"rationale":"Forged proposal hash denial.",**version(b,newid)}
        api(a,newid,"ai-proposals/decide",methodbody,403);api(b,newid,"ai-proposals/decide",methodbody,409)
        local_methods.get_by_role("button",name="Adopt reviewed planning proposal").click()
        expect(local_methods.get_by_text("Human disposition: Edited & Accepted · planning only")).to_be_visible(timeout=30000)
        adopted=await_saved_project(b,newid,lambda p:(p.get("methodologyWorkspace") or {}).get("aiProposal",{}).get("receiptId")==method_id)
        assert api(b,newid,"ai-proposals/inspect",{"id":method_id})["current"]
        w=adopted["methodologyWorkspace"];assert w["reviewState"]=="Researcher Approved" and w["fields"]["analysisPlan"]=="Synthetic researcher-reported planned comparison; not performed." and w["aiProposal"]["proposalDigest"]==existing["proposalDigest"]
        check("actual local methodology byte-bound human adoption, forged digest and outsider denied",True)
        api(b,newid,"ai-proposals/decide",{**methodbody,"proposalDigest":existing["proposalDigest"],**version(b,newid)},409)
        runtime=api(b,newid,"agent-runtime/inspect",{})
        assert runtime["status"]=="server-agent-runtime" and len(runtime["agents"])==21 and runtime["providerAvailability"]=="Not established by inventory"
        byid={r["id"]:r for r in runtime["agents"]};assert len(byid)==21 and byid["research-intake"]["status"].startswith("Model proposal") and byid["section-writer"]["status"].startswith("Model proposal") and byid["qualitative-code-suggestion"]["status"].startswith("Fixture-tested")
        api(a,newid,"agent-runtime/inspect",{},403);api(b,newid,"agent-runtime/inspect",{"agentId":"section-writer"},400)
        check("actual authenticated agent inventory identifies available scoped and unavailable routes without model call or auto approval",all(r["scientificApproval"] is False and r["automaticNextAgent"] is None for r in runtime["agents"]))
        lg_read=api(b,newid,"ai-ledger/inspect",{});assert sum(1 for x in lg_read["rows"] if x.get("humanDecision") and x["humanDecision"]["decision"]=="Edited & Accepted" and x["humanDecision"]["current"])==2
        reject_request={"kind":"intake","requestKey":"uat-local-reject","confirmedLocalProcessing":True,**version(b,newid)}
        rejected_local=api(b,newid,"ai-proposals/generate",reject_request);assert rejected_local["status"]=="proposed"
        api(b,newid,"ai-proposals/generate",reject_request,409)
        rejected_decision=api(b,newid,"ai-proposals/decide",{"id":rejected_local["id"],"proposalDigest":rejected_local["proposalDigest"],"decision":"Reject","adopted":None,"confirmedExact":True,"confirmedReportedOnly":True,"rationale":"Synthetic planning proposal rejected.",**version(b,newid)})
        assert rejected_decision["decision"]=="Rejected"
        unavailable=api(b,newid,"ai-proposals/generate",{"kind":"intake","requestKey":"uat-unavailable-local","confirmedLocalProcessing":True,**version(b,newid)})
        check("actual unconfigured local model fails truthfully without fallback or proposal",unavailable["status"]=="failed" and unavailable["proposal"] is None)
        b.goto(BASE+"/#step-1",wait_until="domcontentloaded")
        b.get_by_role("button",name="AI Refinement").click();recovery=b.get_by_role("region",name="Governed local intake proposal")
        recovery.get_by_label("Recover intake proposal ID").fill(unavailable["id"])
        recovery.get_by_role("button",name="Inspect local proposal").click()
        expect(recovery.locator('[data-operation-state="Not Configured"]')).to_be_visible(timeout=30000)
        expect(recovery.get_by_label("Planning summary")).to_have_count(0)
        expect(recovery.get_by_role("button",name="Adopt reviewed planning proposal")).to_have_count(0)
        check("actual durable failed local proposal reinspection preserves failure reason and never fabricates output",True)
        failed_ui(b,recovery,recovery.get_by_role("button",name="Inspect local proposal"),"ai-proposals/inspect",200,{"status":"ok","id":unavailable["id"],"kind":"intake","scientificApproval":False})
        recovery.get_by_role("button",name="Inspect local proposal").click()
        expect(recovery.locator('[data-operation-state="Not Configured"]')).to_be_visible(timeout=30000)
        stale_local=api(b,newid,"ai-proposals/generate",{"kind":"intake","requestKey":"uat-local-stale","confirmedLocalProcessing":True,**version(b,newid)})
        assert stale_local["status"]=="proposed"
        b.goto(BASE+"/#step-1",wait_until="domcontentloaded")
        b.get_by_placeholder("e.g., Application of Machine Learning in Academic Writing Verification").fill("Changed synthetic topic")
        await_saved_project(b,newid,lambda p:p.get("canvas",{}).get("broadTopic")=="Changed synthetic topic")
        api(b,newid,"ai-proposals/decide",{"id":stale_local["id"],"proposalDigest":stale_local["proposalDigest"],"decision":"Adopt","adopted":stale_local["proposal"],"confirmedExact":True,"confirmedReportedOnly":True,"rationale":"Stale proposal denied after exact saved context changed.",**version(b,newid)},409)
        stale_view=b.get_by_role("region",name="Governed local intake proposal")
        if not stale_view.count():b.get_by_role("button",name="AI Refinement").click()
        stale_view.get_by_label("Recover intake proposal ID").fill(stale_local["id"])
        stale_view.get_by_role("button",name="Inspect local proposal").click()
        expect(stale_view.get_by_text("Historical only; current saved inputs changed.",exact=True)).to_be_visible(timeout=30000)
        expect(stale_view.get_by_label("Planning summary")).to_have_count(0)
        check("actual stale receipt reinspection does not display adoptable proposal",True)
        stale_read=api(b,newid,"ai-ledger/inspect",{});check("changed saved scope holds earlier AI adoptions as historical and rejects stale candidate",any(x.get("humanDecision") and x["humanDecision"]["decision"]=="Edited & Accepted" and not x["humanDecision"]["current"] for x in stale_read["rows"]))
        b.set_viewport_size({"width":1400,"height":1000})

        # The same genuinely browser-created project gains its first approved question and exact linked plan.
        b.goto(BASE+"/#step-3",wait_until="domcontentloaded")
        b.get_by_role("button",name="Add research question").click()
        b.get_by_placeholder("Write the question your study will answer...").fill("What is the synthetic irrigation group score difference?")
        for criterion in ["Feasible","Interesting","Novel","Ethical","Relevant"]:
            b.get_by_label(criterion+" FINER score").fill("4")
        b.get_by_role("button",name="Approve as researcher",exact=True).click()
        qproject=await_saved_project(b,newid,lambda p:any(q.get("isApproved") and q.get("approvedByUid")=="uat-other-synthetic" for q in p.get("researchQuestions",[])))
        qnew=next(q for q in qproject["researchQuestions"] if q.get("isApproved"));qid=qnew["id"]
        b.goto(BASE+"/#step-6",wait_until="domcontentloaded")
        st=b.get_by_role("region",name="Governed statistics")
        st.get_by_text("Create a researcher-draft statistical plan",exact=True).click()
        expect(st.get_by_role("button",name="Save draft plan")).to_be_disabled()
        st.get_by_label("Approved research question").select_option(qid)
        st.get_by_label("Plan title").fill("Browser-created synthetic Welch plan")
        st.get_by_label("Numeric outcome column").fill("score");st.get_by_label("Group column").fill("group")
        st.get_by_role("button",name="Save draft plan").click()
        pnew=await_saved_project(b,newid,lambda p:any(x.get("title")=="Browser-created synthetic Welch plan" for x in p.get("analysisPlans",[])))
        plannew=next(x for x in pnew["analysisPlans"] if x.get("title")=="Browser-created synthetic Welch plan")
        assert plannew["researchQuestionId"]==qid and plannew["researchQuestionSnapshot"]=={"question":qnew["question"],"approvalDate":qnew["approvalDate"],"approvedByUid":"uat-other-synthetic"}
        st.get_by_label("Persisted analysis plan").select_option(plannew["id"])
        rawcsv="score,group\n1,A\n2,A\n3,A\n4,B\n5,B\n6,B"
        st.get_by_label("CSV file").set_input_files({"name":"blank-project-exact.csv","mimeType":"text/csv","buffer":rawcsv.encode()});st.get_by_label("Data origin").select_option("Synthetic");st.get_by_label("I confirm lawful use",exact=False).check();st.get_by_label("Dataset origin, measurement units and assumptions").fill("Explicit synthetic supplied score units; no generated observations.")
        st.get_by_role("button",name="Save exact inputs").click();expect(st.get_by_text("Immutable input receipt")).to_be_visible(timeout=30000)
        anid=st.get_by_label("Recover saved analysis ID").input_value();apnew=api(b,newid,"analysis/inspect",{"id":anid})["proposal"];assert apnew["datasetHash"]==hashlib.sha256(rawcsv.encode()).hexdigest() and apnew["rowCount"]==6
        st.get_by_label("I reviewed exact saved dataset",exact=False).check();st.get_by_label("I assessed",exact=False).check();st.get_by_label("Approval rationale").fill("Explicit approval of exact synthetic linked plan and dataset.");st.get_by_role("button",name="Approve exact inputs").click();expect(st.get_by_role("button",name="Execute local test")).to_be_enabled(timeout=30000)
        st.get_by_role("button",name="Execute local test").click();expect(st.get_by_text("Completed — not manuscript approved")).to_be_visible(timeout=30000)
        st.get_by_label("I reviewed exact numeric results",exact=False).check();st.get_by_label("Independent review rationale").fill("Exact computation independently checked for synthetic fixture.");st.get_by_role("button",name="Record review").click();expect(st.get_by_text("Review: Reviewed. No manuscript approval.")).to_be_visible(timeout=30000)
        check("actual blank-created project owner question, exact linked draft plan, uploaded input approval, local result and review",True)
        api(a,newid,"analysis/inspect",{"id":anid},403)
        # Continue the exact same new blank project, never an admin-seeded research project.
        b.goto(BASE+"/#step-2",wait_until="domcontentloaded");search=b.get_by_role("region",name="Governed literature workflow")
        search.get_by_text("Owner data-classification controls",exact=True).click()
        search.get_by_label("Saved question to classify").select_option(qid)
        search.get_by_label("I reviewed this exact question",exact=False).check()
        search.get_by_role("button",name="Mark question Public").click()
        qnew=next(q for q in await_saved_project(b,newid,lambda p:any(q["id"]==qid and q.get("dataSensitivity")=="Public" for q in p["researchQuestions"]))["researchQuestions"] if q["id"]==qid)
        pnew=api(b,newid,base+"/propose",{"researchQuestionId":qid,"expectedQuestionText":qnew["question"],"expectedApprovalDate":qnew["approvalDate"],"providers":["Crossref"],"filters":{"maxResultsPerProvider":5},"idempotencyKey":"uat-blank-literature","confirmedPublicModelProcessing":True})
        nop=pnew["orchestration"]["operationId"]
        search.get_by_label("Proposal operation ID (recover saved workflow)").fill(nop);search.get_by_role("button",name="Check saved workflow",exact=True).click()
        combo=search.get_by_role("button",name="Approve and run retrieval now");expect(combo).to_be_visible(timeout=30000);expect(combo).to_be_disabled()
        combined={"proposalOperationId":nop,"proposalId":pnew["proposal"]["proposalId"],"confirmedReviewed":True,"confirmedPublicExternalSearch":True,"rationale":"Exact synthetic public irrigation search plan reviewed.","confirmedRunNow":True}
        api(a,newid,base+"/approve-and-run",combined,403);api(b,newid,base+"/approve-and-run",{**combined,"confirmedRunNow":False},400)
        search.get_by_label("I reviewed these exact proposed terms",exact=False).check();search.get_by_label("I confirm these terms are public",exact=False).check();search.get_by_label("Approval rationale").fill(combined["rationale"])
        lost_checkpoint=[];combo_url=re.compile(re.escape(BASE)+r"/api/projects/[^/]+/agents/literature-retrieval/approve-and-run$")
        def lose_checkpoint(route):
            actual=route.fetch();assert actual.status==200 and actual.json()["checkpoint"]=="Needs source disposition"
            lost_checkpoint.append(actual.json());route.abort()
        b.route(combo_url,lose_checkpoint)
        try:
            combo.click();expect(search.get_by_role("alert")).to_be_visible(timeout=30000);assert len(lost_checkpoint)==1
        finally:b.unroute(combo_url,lose_checkpoint)
        b.goto(BASE+"/#step-1",wait_until="domcontentloaded");b.reload(wait_until="domcontentloaded");open_project(b,"UAT browser-created synthetic project");b.goto(BASE+"/#step-2",wait_until="domcontentloaded")
        search=b.get_by_role("region",name="Governed literature workflow");search.get_by_label("Proposal operation ID (recover saved workflow)").fill(nop);search.get_by_role("button",name="Check saved workflow",exact=True).click()
        expect(search.get_by_text("Durable run: Completed",exact=False)).to_be_visible(timeout=30000)
        nr=api(b,newid,base+"/approve-and-run",combined)["workflow"]["retrieval"];ns=nr["result"]["records"][0]["sourceId"]
        assert nr==lost_checkpoint[0]["workflow"]["retrieval"] and nr["result"]["status"]=="Completed" and len(nr["result"]["records"])==1 and lost_checkpoint[0]["workflow"]["disposition"] is None and lost_checkpoint[0]["workflow"]["importReceipt"] is None
        api(b,newid,base+"/approve-and-run",{**combined,"rationale":"Changed approval intent denied."},409)
        check("actual blank-created owner's compound approval and retrieval completed, lost response recovered after reload, replay no provider repeat, no automatic source import",True)
        api(b,newid,base+"/review",{"proposalOperationId":nop,"selectedSourceIds":[ns],"rationale":"Exact synthetic fixture source candidate reviewed."})
        api(b,newid,base+"/import",{"proposalOperationId":nop,"confirmedImport":True,**version(b,newid)})
        # Actual screening and document picker on the new project.
        b.goto(BASE+"/#step-1",wait_until="domcontentloaded");b.reload(wait_until="domcontentloaded");open_project(b,"UAT browser-created synthetic project");b.goto(BASE+"/#step-2",wait_until="domcontentloaded")
        screen=b.get_by_role("region",name="Literature Screening Workbench")
        screen.get_by_placeholder("Criterion description").fill("Synthetic irrigation topic relevance")
        screen.get_by_placeholder("Terms, comma separated").fill("irrigation")
        screen.get_by_role("button",name="Approve & add").click();expect(screen.get_by_text("Criterion explicitly approved",exact=False)).to_be_visible(timeout=30000)
        await_saved_project(b,newid,lambda p:bool(p.get("screeningCriteria")))
        b.get_by_label("Proposal operation ID (recover saved workflow)").fill(nop);b.get_by_role("button",name="Check saved workflow",exact=True).click()
        scpanel=b.get_by_role("region",name="Imported title screening checkpoint");expect(scpanel).to_be_visible(timeout=30000)
        scpanel.get_by_role("button",name="Load exact imported screening scope").click();expect(scpanel.get_by_text("Synthetic irrigation topic relevance",exact=False)).to_be_visible(timeout=30000)
        pre=api(b,newid,base+"/screening-preview",{"proposalOperationId":nop});assert pre["run"] is None and len(pre["scope"]["sources"])==1 and pre["scope"]["sources"][0]["sourceId"]==ns
        scbody={"proposalOperationId":nop,"expectedInputDigest":pre["inputDigest"],"confirmedExactCriteriaAndTitles":True,"rationale":"Exact synthetic title and criterion reviewed for provisional screening only."}
        api(a,newid,base+"/screening-prepare",scbody,403);api(b,newid,base+"/screening-prepare",{**scbody,"expectedInputDigest":"0"*64},409);api(b,newid,base+"/screening-prepare",{**scbody,"confirmedExactCriteriaAndTitles":False},400)
        scpanel.get_by_label("I personally confirm these exact",exact=False).check();scpanel.get_by_label("Screening checkpoint rationale").fill(scbody["rationale"])
        lost_screen=[];screen_url=re.compile(re.escape(BASE)+r"/api/projects/[^/]+/agents/literature-retrieval/screening-prepare$")
        def lose_screen(route):
            actual=route.fetch();assert actual.status==200 and actual.json()["run"]["state"]=="Completed"
            lost_screen.append(actual.json());route.abort()
        b.route(screen_url,lose_screen)
        try:
            scpanel.get_by_role("button",name="Prepare imported title screening").click();expect(scpanel.get_by_role("alert")).to_be_visible(timeout=30000);assert len(lost_screen)==1
        finally:b.unroute(screen_url,lose_screen)
        b.goto(BASE+"/#step-1",wait_until="domcontentloaded");b.reload(wait_until="domcontentloaded");open_project(b,"UAT browser-created synthetic project");b.goto(BASE+"/#step-2",wait_until="domcontentloaded")
        b.get_by_label("Proposal operation ID (recover saved workflow)").fill(nop);b.get_by_role("button",name="Check saved workflow",exact=True).click()
        scpanel=b.get_by_role("region",name="Imported title screening checkpoint");scpanel.get_by_role("button",name="Load exact imported screening scope").click();expect(scpanel.get_by_text("Suggested Include · needs researcher review",exact=True)).to_be_visible(timeout=30000)
        sread=api(b,newid,base+"/screening-preview",{"proposalOperationId":nop});assert sread["run"]==lost_screen[0]["run"] and sread["run"]["output"]["providerCalls"]==0 and sread["run"]["output"]["screeningDecisionMade"] is False
        sr=api(b,newid,base+"/screening-prepare",scbody);assert sr["replayed"] and sr["run"]==sread["run"]
        api(b,newid,base+"/screening-prepare",{**scbody,"rationale":"Different exact confirmation denied."},409)
        assert not await_saved_project(b,newid,lambda p:True).get("literatureScreening")
        check("actual imported title-only durable screening checkpoint, lost response/reload exact recovery, no repeat/no automatic decisions, actual human review separate",True)
        screen=b.get_by_role("region",name="Literature Screening Workbench")
        screen.get_by_role("button",name="Run suggestion").click();expect(screen.get_by_text("No researcher decision was made",exact=False)).to_be_visible(timeout=30000)
        screen.get_by_label("Decision rationale for UAT synthetic irrigation fixture").fill("Exact fixture title included for bounded review only.")
        screen.get_by_role("button",name="Record Included").click()
        await_saved_project(b,newid,lambda p:any(x.get("sourceId")==ns and x.get("researcherDecision",{}).get("decision")=="Included" for x in p.get("literatureScreening",[])))
        b.get_by_label("Proposal operation ID (recover saved workflow)").fill(nop);b.get_by_role("button",name="Check saved workflow",exact=True).click()
        nev=b.get_by_role("region",name="Governed text evidence");expect(nev).to_be_visible(timeout=30000)
        ndoc=b"Irrigation improves crop yield in the experimental field."
        nev.get_by_label("Imported source").select_option(ns)
        nev.get_by_label("Lawful text file").set_input_files({"name":"blank-project-lawful-fixture.txt","mimeType":"text/plain","buffer":ndoc})
        nev.get_by_label("Rights basis").fill("Local synthetic document expressly created for this test.")
        nev.get_by_label("I have the right to store",exact=False).check();nev.get_by_label("I confirm this exact file matches",exact=False).check()
        nev.get_by_role("button",name="Index lawful document").click();expect(nev.get_by_text("Indexed 1 traceable text chunks",exact=False)).to_be_visible(timeout=30000)
        ndid=nev.get_by_label("Indexed document IDs",exact=False).input_value()
        nev.get_by_label("Evidence query",exact=True).fill("irrigation crop yield");nev.get_by_role("button",name="Search indexed evidence (lexical)",exact=True).click();expect(nev.get_by_text(ndoc.decode(),exact=True)).to_be_visible(timeout=30000)
        ndhit=api(b,newid,base+"/evidence-query",{"proposalOperationId":nop,"documentIds":[ndid],"query":"irrigation crop yield","limit":5})["results"][0]
        eb={"proposalOperationId":nop,"question":"irrigation crop yield","terms":["irrigation","crop yield"],"match":"All","selections":[{"documentId":ndid,"chunkId":ndhit["chunkId"],"documentHash":ndhit["documentHash"],"chunkHash":ndhit["chunkHash"]}]}
        api(b,newid,base+"/extraction-preview",eb,403)
        nev.get_by_label("I authorize sending the exact public DOI",exact=False).check();nev.get_by_role("button",name="Check exact DOI registry").click();expect(nev.get_by_text("Registry outcome: Match",exact=True)).to_be_visible(timeout=30000)
        nev.get_by_label("I reviewed the exact returned bibliographic identity",exact=False).check();nev.get_by_label("Source approval rationale").fill("Exact synthetic fixture registry identity reviewed.");nev.get_by_role("button",name="Approve verified source metadata").click()
        expect(nev.get_by_text("Source metadata verified by exact registry",exact=False)).to_be_visible(timeout=30000)
        epanel=nev.get_by_role("region",name="Literal evidence extraction checkpoint");expect(epanel).to_be_visible(timeout=30000)
        epanel.get_by_label("Literal extraction terms (comma separated)").fill("irrigation, crop yield");epanel.get_by_label("Select extraction passage "+ndhit["chunkId"],exact=False).check();epanel.get_by_role("button",name="Load exact extraction scope").click()
        expect(epanel.get_by_label("I confirm the exact verified source passages",exact=False)).to_be_visible(timeout=30000)
        epre=api(b,newid,base+"/extraction-preview",eb);assert epre["run"] is None and epre["passages"][0]["text"]==ndoc.decode()
        ereq={**eb,"expectedInputDigest":epre["inputDigest"],"confirmedExactExtraction":True,"rationale":"Exact synthetic passage and literal extraction criteria reviewed."}
        api(a,newid,base+"/extraction-prepare",ereq,403);api(b,newid,base+"/extraction-prepare",{**ereq,"expectedInputDigest":"0"*64},409);api(b,newid,base+"/extraction-prepare",{**ereq,"confirmedExactExtraction":False},400)
        epanel.get_by_label("I confirm the exact verified source passages",exact=False).check();epanel.get_by_label("Extraction checkpoint rationale").fill(ereq["rationale"])
        lost_extract=[];extract_url=re.compile(re.escape(BASE)+r"/api/projects/[^/]+/agents/literature-retrieval/extraction-prepare$")
        def lose_extract(route):
            actual=route.fetch();assert actual.status==200 and actual.json()["run"]["state"]=="Completed"
            lost_extract.append(actual.json());route.abort()
        b.route(extract_url,lose_extract)
        try:
            epanel.get_by_role("button",name="Prepare exact evidence extraction").click();expect(epanel.get_by_role("alert")).to_be_visible(timeout=30000);assert len(lost_extract)==1
        finally:b.unroute(extract_url,lose_extract)
        b.goto(BASE+"/#step-1",wait_until="domcontentloaded");b.reload(wait_until="domcontentloaded");open_project(b,"UAT browser-created synthetic project");b.goto(BASE+"/#step-2",wait_until="domcontentloaded")
        b.get_by_label("Proposal operation ID (recover saved workflow)").fill(nop);b.get_by_role("button",name="Check saved workflow",exact=True).click()
        nev=b.get_by_role("region",name="Governed text evidence");expect(nev).to_be_visible(timeout=30000);nev.get_by_label("Indexed document IDs",exact=False).fill(ndid);nev.get_by_label("Evidence query",exact=True).fill("irrigation crop yield");nev.get_by_role("button",name="Search indexed evidence (lexical)",exact=True).click()
        epanel=nev.get_by_role("region",name="Literal evidence extraction checkpoint");expect(epanel).to_be_visible(timeout=30000)
        epanel.get_by_label("Literal extraction terms (comma separated)").fill("irrigation, crop yield");epanel.get_by_label("Select extraction passage "+ndhit["chunkId"],exact=False).check();epanel.get_by_role("button",name="Load exact extraction scope").click()
        expect(epanel.get_by_text("Proposals · needs researcher review",exact=True)).to_be_visible(timeout=30000)
        er=api(b,newid,base+"/extraction-preview",eb)["run"];assert er==lost_extract[0]["run"] and er["output"]["exactPassages"][0]["exactPassage"]==ndoc.decode() and er["output"]["providerCalls"]==0 and er["output"]["evidenceApproved"] is False
        again=api(b,newid,base+"/extraction-prepare",ereq);assert again["replayed"] and again["run"]==er
        api(b,newid,base+"/extraction-prepare",{**ereq,"rationale":"Different exact extraction confirmation denied."},409)
        assert not await_saved_project(b,newid,lambda p:True).get("evidenceRecords")
        check("actual registered literal extraction checkpoint verified source/locator, deliberate loss/reload recovery, exact one run and no automatic evidence approval",True)
        ncard=nev.locator("article").filter(has_text=ndoc.decode())
        ncard.get_by_label("Relevance rationale for",exact=False).fill("Synthetic exact passage reviewed for topic relevance.");ncard.get_by_role("button",name="Relevant",exact=True).click()
        expect(ncard.get_by_text("Relevance recorded: Relevant (unverified evidence).")).to_be_visible(timeout=30000)
        ncard.get_by_label("I checked the exact passage",exact=False).check();ncard.get_by_label("Passage approval rationale").fill("Exact synthetic source passage and hash reviewed.");ncard.get_by_role("button",name="Approve exact passage evidence").click()
        expect(ncard.get_by_text("Researcher Verified:",exact=False)).to_be_visible(timeout=30000)
        nh=api(b,newid,base+"/evidence-query",{"proposalOperationId":nop,"documentIds":[ndid],"query":"irrigation crop yield","limit":5})["results"][0];neid=nh["evidenceId"]
        assert nh["documentHash"]==hashlib.sha256(ndoc).hexdigest() and nh["verification"]=="Researcher Verified"
        ncp=api(b,newid,base+"/claim-propose",{"proposalKey":"uat-new-claim","claimText":"The experiment concerns crop irrigation.","claimType":"Background fact","manuscriptSection":"Introduction","rationale":"Synthetic exact source topic claim.","evidenceLinks":[{"evidenceId":neid,"relationship":"Supports","rationale":"Exact approved source passage"}],**version(b,newid)})
        ncd=api(b,newid,base+"/claim-decide",{"proposalId":ncp["proposal"]["proposalId"],"decision":"Approve","confirmedExactClaim":True,"confirmedEvidenceAssessment":True,"rationale":"Synthetic source topic claim separately reviewed.",**version(b,newid)})
        nclaim=ncd["disposition"]["claimId"]
        b.goto(BASE+"/#step-1",wait_until="domcontentloaded");b.reload(wait_until="domcontentloaded");open_project(b,"UAT browser-created synthetic project");b.goto(BASE+"/#step-9",wait_until="domcontentloaded")
        sy=b.get_by_role("region",name="Reviewed literature synthesis checkpoint");expect(sy).to_be_visible(timeout=30000)
        sy.get_by_label("Select reviewed synthesis claim "+nclaim,exact=False).check();sy.get_by_role("button",name="Load exact synthesis scope").click();expect(sy.get_by_text("Input SHA-256:",exact=False)).to_be_visible(timeout=30000)
        syids={"claimIds":[nclaim]};sypre=api(b,newid,base+"/synthesis-preview",syids);assert sypre["run"] is None
        syr={**syids,"expectedInputDigest":sypre["inputDigest"],"confirmedExactSynthesis":True,"rationale":"Exact synthetic reviewed claim relationship scope."}
        api(a,newid,base+"/synthesis-prepare",syr,403);api(b,newid,base+"/synthesis-prepare",{**syr,"confirmedExactSynthesis":False},400)
        sy.get_by_label("I confirm exact reviewed claim relationships",exact=False).check();sy.get_by_label("Synthesis checkpoint rationale").fill(syr["rationale"])
        lost_synthesis=[];synthesis_url=re.compile(re.escape(BASE)+r"/api/projects/[^/]+/agents/literature-retrieval/synthesis-prepare$")
        def lose_synthesis(route):
            actual=route.fetch();assert actual.status==200 and actual.json()["run"]["state"]=="Completed"
            lost_synthesis.append(actual.json());route.abort()
        b.route(synthesis_url,lose_synthesis)
        try:
            sy.get_by_role("button",name="Prepare exact literature synthesis").click();expect(sy.get_by_role("alert")).to_be_visible(timeout=30000);assert len(lost_synthesis)==1
        finally:b.unroute(synthesis_url,lose_synthesis)
        b.goto(BASE+"/#step-1",wait_until="domcontentloaded");b.reload(wait_until="domcontentloaded");open_project(b,"UAT browser-created synthetic project");b.goto(BASE+"/#step-9",wait_until="domcontentloaded")
        sy=b.get_by_role("region",name="Reviewed literature synthesis checkpoint");sy.get_by_label("Select reviewed synthesis claim "+nclaim,exact=False).check();sy.get_by_role("button",name="Load exact synthesis scope").click()
        expect(sy.get_by_text("Synthesis checkpoint: Completed",exact=True)).to_be_visible(timeout=30000)
        syread=api(b,newid,base+"/synthesis-preview",syids)["run"];assert syread==lost_synthesis[0]["run"] and syread["review"] is None and syread["output"]["themes"][0]["Supports"][0]["evidenceId"]==neid and syread["output"]["themes"][0]["Contradicts"]==[] and syread["output"]["scientificApproval"] is False and syread["output"]["providerCalls"]==0
        assert api(b,newid,base+"/synthesis-prepare",syr)["replayed"]
        sy.get_by_label("I separately reviewed exact relationship table",exact=False).check();sy.get_by_label("Synthesis review rationale").fill("Separate synthetic relationship table review, not scientific approval.");sy.get_by_role("button",name="Record synthesis review").click();expect(sy.get_by_text("Synthesis review recorded: Reviewed",exact=False)).to_be_visible(timeout=30000)
        syrd=api(b,newid,base+"/synthesis-preview",syids)["run"];assert syrd["review"]["decision"]=="Reviewed" and syrd["review"]["scientificApproval"] is False
        check("actual registered synthesis relationship table, lost response recovery/replay, independent owner review and no new claims",True)
        b.goto(BASE+"/#step-1",wait_until="domcontentloaded");b.reload(wait_until="domcontentloaded");open_project(b,"UAT browser-created synthetic project");b.goto(BASE+"/#step-2",wait_until="domcontentloaded")
        ng=b.get_by_role("region",name="Empirical gap and question review");ng.get_by_role("button",name="Load current reviewed empirical evidence").click();expect(ng.get_by_label("Empirical reviewed question")).to_be_visible(timeout=30000)
        ng.get_by_label("Empirical reviewed question").select_option(qid);ng.get_by_label("Select empirical evidence "+neid).check()
        ng.get_by_label("I reviewed the selected evidence",exact=False).check();ng.get_by_label("I reaffirm the exact current approved question",exact=False).check();ng.get_by_label("Gap assessment rationale").fill("Bounded synthetic source does not establish novelty; exact irrigation question reaffirmed.");ng.get_by_role("button",name="Record empirical gap and question review").click();expect(ng.get_by_text("Current reviewed decision: Not established.",exact=False)).to_be_visible(timeout=30000)
        ngap=api(b,newid,"empirical/gap-inspect",{})["current"]["receipt"]["id"]
        check("actual newly created project fixture search, source import, title screening, exact verified passage and gap/question review",True)
        # Explicitly review new manual methodology AFTER literature/gap. Earlier generic AI planning is not treated as scientific evidence.
        b.goto(BASE+"/#step-5",wait_until="domcontentloaded");nm=b.get_by_test_id("methodology-workspace")
        nm.get_by_role("button",name="Enter existing methodology",exact=False).click()
        nm.get_by_label("Design",exact=True).fill("Synthetic planned independent irrigation score comparison.")
        nm.get_by_label("Population or data source",exact=True).fill("Explicit synthetic supplied CSV fixture; not real observations.")
        nm.get_by_label("Analysis plan",exact=True).fill("Independent groups Welch comparison planned; actual governed computation separately recorded.")
        nm.get_by_role("button",name="Approve as researcher",exact=True).click()
        await_saved_project(b,newid,lambda p:p.get("methodologyWorkspace",{}).get("reviewState")=="Researcher Approved" and p["methodologyWorkspace"].get("sourceMode")=="Researcher Entered")
        # Re-upload actual unchanged bytes after the gap/methodology review as a separate exact receipt.
        b.goto(BASE+"/#step-6",wait_until="domcontentloaded");st=b.get_by_role("region",name="Governed statistics")
        st.get_by_label("Persisted analysis plan").select_option(plannew["id"])
        st.get_by_label("CSV file").set_input_files({"name":"blank-empirical-after-gap.csv","mimeType":"text/csv","buffer":rawcsv.encode()});st.get_by_label("Data origin").select_option("Synthetic");st.get_by_label("I confirm lawful use",exact=False).check();st.get_by_label("Dataset origin, measurement units and assumptions").fill("Explicit synthetic supplied irrigation score units; no generated observations.");st.get_by_role("button",name="Save exact inputs").click();expect(st.get_by_text("Immutable input receipt")).to_be_visible(timeout=30000)
        runid=st.get_by_label("Recover saved analysis ID").input_value();nap=api(b,newid,"analysis/inspect",{"id":runid})["proposal"];assert nap["datasetHash"]==hashlib.sha256(rawcsv.encode()).hexdigest() and nap["rowCount"]==6 and nap["plan"]["researchQuestionId"]==qid
        st.get_by_label("I reviewed exact saved dataset",exact=False).check();st.get_by_label("I assessed",exact=False).check();st.get_by_label("Approval rationale").fill("Exact supplied six-row dataset and linked plan reviewed after protocol.");st.get_by_role("button",name="Approve exact inputs").click();expect(st.get_by_role("button",name="Execute local test")).to_be_enabled(timeout=30000)
        st.get_by_role("button",name="Execute local test").click();expect(st.get_by_text("Completed — not manuscript approved")).to_be_visible(timeout=30000)
        nar=api(b,newid,"analysis/execute",{"id":runid});assert nar["result"]["rawObservationCount"]==6 and nar["result"]["datasetHash"]==nap["datasetHash"] and nar["result"]["dataKind"]=="Synthetic" and abs(nar["result"]["numericResults"]["t"]+3.6742346141747673)<1e-9 and nar["result"]["assumptionChecks"][-1]["met"]
        st.get_by_label("I reviewed exact numeric results",exact=False).check();st.get_by_label("Independent review rationale").fill("Exact local synthetic result and quality checks reviewed.");st.get_by_role("button",name="Record review").click();expect(st.get_by_text("Review: Reviewed. No manuscript approval.")).to_be_visible(timeout=30000)
        nw=api(b,newid,"analysis/result-wording",{"analysisId":runid})
        nwa=api(b,newid,"analysis/result-approve",{"analysisId":runid,"wordingDigest":nw["wordingDigest"],"resultHash":nar["resultHash"],"confirmedExactWording":True,"confirmedOriginAndLimits":True,"rationale":"Exact synthetic origin, numeric results and limits reviewed."})
        ui_literature(b,newid,"UAT browser-created synthetic project",[nclaim]);ui_results(b,newid,nwa["approval"]["approvalId"])
        b.goto(BASE+"/#step-10",wait_until="domcontentloaded")
        nmv=b.get_by_role("region",name="Governed Methods drafting");nmv.get_by_label("Methods section").select_option("sec-3");nmv.get_by_label("Saved approved research question").select_option(qid);nmv.get_by_label("Reviewed analysis receipt ID").fill(runid)
        nmv.get_by_role("button",name="Preview exact Methods inputs").click();expect(nmv.get_by_text("Synthetic input only",exact=False).first).to_be_visible(timeout=30000)
        nmv.get_by_label("I personally confirm the exact saved",exact=False).check();nmv.get_by_label("I confirm protocol facts",exact=False).check();nmv.get_by_label("Methods confirmation rationale").fill("Exact planned protocol and synthetic computation verified.");nmv.get_by_role("button",name="Create Methods draft").click();expect(nmv.get_by_label("I separately reviewed the exact Methods",exact=False)).to_be_visible(timeout=30000)
        nmv.get_by_label("I separately reviewed the exact Methods",exact=False).check();nmv.get_by_label("Methods review rationale").fill("Exact protocol and result sourcing reviewed.");nmv.get_by_role("button",name="Record Methods review").click();expect(nmv.get_by_text("Disposition: Reviewed.",exact=False)).to_be_visible(timeout=30000)
        nd=b.get_by_role("region",name="Governed downstream drafting")
        for kind,deps in [("Discussion",["Introduction","Methods","Results"]),("Conclusion",["Discussion","Results"]),("Abstract",["Introduction","Methods","Results","Discussion","Conclusion"])]:
            nd.get_by_label("Downstream section",exact=True).select_option(kind);nd.get_by_role("button",name="Load current reviewed source sections").click()
            for dep in deps:
                sel=nd.get_by_label("Select reviewed "+dep+" excerpt",exact=True);expect(sel).to_be_visible(timeout=30000)
                opts=sel.locator("option").all();chosen=next((o.get_attribute("value") for o in opts[1:] if (dep=="Introduction" or (dep=="Methods" and o.inner_text().startswith("Method:")) or (dep in ["Results","Discussion","Conclusion"] and "local Welch independent-samples comparison" in o.inner_text()))),opts[1].get_attribute("value"));sel.select_option(chosen)
            nd.get_by_role("button",name="Preview exact downstream wording").click();expect(nd.get_by_label("I confirm I selected the exact reviewed excerpts",exact=False)).to_be_visible(timeout=30000)
            nd.get_by_label("I confirm I selected the exact reviewed excerpts",exact=False).check();nd.get_by_label("I adopt the exact displayed author interpretation boundary",exact=False).check();nd.get_by_label("Downstream wording rationale").fill("Synthetic bounded wording only; no new result or causal claim.");nd.get_by_role("button",name="Create downstream draft").click();expect(nd.get_by_label("I separately reviewed exact downstream wording",exact=False)).to_be_visible(timeout=30000)
            nd.get_by_label("I separately reviewed exact downstream wording",exact=False).check();nd.get_by_label("Downstream review rationale").fill("Exact dependency wording and limits reviewed.");nd.get_by_role("button",name="Record downstream review").click();expect(nd.get_by_text("Disposition: Reviewed.",exact=False)).to_be_visible(timeout=30000);nd.get_by_role("button",name="Prepare next section or explicit revision").click()
        npub=b.get_by_role("region",name="Governed publication package");npub.get_by_role("button",name="Load latest section drafts").click();expect(npub.get_by_label("Introduction",exact=True)).to_be_enabled(timeout=30000)
        for title in ["Abstract","Introduction","Methods","Results","Discussion","Conclusion"]:npub.get_by_label(title,exact=True).check()
        npub.get_by_label("I selected the exact latest reviewed drafts",exact=False).check();npub.get_by_role("button",name="Assemble review package").click();expect(npub.get_by_text("Incomplete review package — not for submission",exact=True)).to_be_visible(timeout=30000)
        npkgid=npub.get_by_label("Recover review package ID").input_value();npub.get_by_label("I reviewed the exact package",exact=False).check();npub.get_by_label("I acknowledge this package is NOT",exact=False).check();npub.get_by_label("Full package review rationale").fill("Exact six synthetic sections reviewed, final submission blocked.");npub.get_by_role("button",name="Record package review").click();expect(npub.get_by_role("button",name="Download review ZIP package")).to_be_enabled(timeout=30000)
        npi=api(b,newid,"publication/inspect",{"packageId":npkgid});nb={"packageId":npkgid,"packageDigest":npi["packageDigest"]}
        assert npi["current"] and len(npi["package"]["selections"])==6 and ngap in json.dumps(npi["package"]["manifest"])
        # One actual author separately attests, and a different authenticated reviewer records independent Hold.
        api(b,newid,"membership/role",{"email":"uat-specialist@example.invalid","role":"Reviewer","expectedVersion":version(b,newid)["expectedVersion"],"rationale":"Exact scoped synthetic review-only project reviewer."})
        b.goto(BASE+"/#step-1",wait_until="domcontentloaded");b.reload(wait_until="domcontentloaded");open_project(b,"UAT browser-created synthetic project");b.goto(BASE+"/#step-10",wait_until="domcontentloaded")
        ndec=b.get_by_role("region",name="Governed author declarations");ndec.get_by_label("Exact reviewed package ID").fill(npkgid);ndec.get_by_role("button",name="Load exact package references").click();expect(ndec.get_by_label("Ethics reviewed section reference")).to_be_visible(timeout=30000);ndec.get_by_label("Ethics reviewed section reference").select_option(index=1)
        ndec.get_by_label("uat-other@example.invalid",exact=False).first.check();ndec.get_by_label("Publication name for uat-other@example.invalid").fill("Synthetic independent author");ndec.get_by_label("Contribution for uat-other@example.invalid").fill("Synthetic fixture design and interpretation; author reported only.");ndec.get_by_label("Affiliation for uat-other@example.invalid").fill("Synthetic reported institution");ndec.get_by_label("Corresponding author designation for uat-other@example.invalid",exact=False).check()
        for category in ["Conflicts","Funding","Data availability","AI disclosure","Ethics","Consent"]:
            ndec.get_by_label(category+" status").select_option("Unknown");ndec.get_by_label(category+" rationale").fill("Synthetic fixture only; no official certification.")
        ndec.get_by_label("I confirm this exact Public draft",exact=False).check();ndec.get_by_role("button",name="Save reported declarations").click();expect(ndec.get_by_text("Immutable declaration version saved",exact=False)).to_be_visible(timeout=30000)
        attest_ui(ndec);expect(ndec.get_by_text("All listed authors reviewed: Yes.",exact=False)).to_be_visible(timeout=30000)
        assign=api(b,newid,"publication/specialist-assign",{**nb,"reviewerUid":"uat-specialist-synthetic","previousAssignmentId":None,"confirmedScopedPublicDisclosure":True,"rationale":"Exact synthetic reviewed package only; no private material."})
        nx=browser.new_context(viewport={"width":1400,"height":1000});nx.route("**/*",route_guard);np=nx.new_page();signin(np,"uat-specialist@example.invalid","UAT browser-created synthetic project");np.goto(BASE+"/#step-10",wait_until="domcontentloaded")
        rv=np.get_by_role("region",name="Independent manuscript reviewer");rv.get_by_role("button",name="Load assigned manuscript").click();expect(rv.get_by_text("Exact review-only manuscript",exact=True)).to_be_visible(timeout=30000)
        for category,sid,decision in [("Originality","sec-2","Hold"),("Evidence","sec-2","Pass"),("Methods","sec-3","Pass"),("Analysis","sec-4","Pass"),("Limitations","sec-5","Pass"),("Compliance","sec-6","Hold")]:
            rv.get_by_label(category+" section reference").select_option(sid);rv.get_by_label(category+" disposition").select_option(decision);rv.get_by_label(category+" critique").fill("Synthetic bounded section assessment; no official or independent scientific certification.")
            if decision!="Pass":
                rv.get_by_label(category+" severity").select_option("Major");rv.get_by_label(category+" rationale").fill("Synthetic exact section/provenance review rationale.");rv.get_by_label(category+" suggested correction").fill("Address the specific reported issue and obtain independent review.");rv.get_by_label(category+" confidence").select_option("Medium")
        rv.get_by_label("I am the separately authenticated human Reviewer",exact=False).check();rv.get_by_label("I acknowledge this does not establish publication readiness",exact=False).check();rv.get_by_role("button",name="Record specialist critique").click();expect(rv.get_by_text("Reviewer disposition: Hold")).to_be_visible(timeout=30000);nx.close()
        nrev=api(b,newid,"publication/specialist-owner-inspect",{"assignmentId":assign["assignment"]["id"]});assert nrev["current"] and not nrev["readiness"]["publicationReady"] and nrev["review"]["review"]["overall"]=="Hold"
        report,gates=check_preflight(b,newid,nb,"actual newly created empirical package source/analysis exact, ethics/reviewer/synthetic contamination Hold",{"citation-validity":"Current review evidence","analysis-approval":"Current review evidence","applicable-ethics":"Blocked","author-reviewer-signoff":"Blocked","demo-contamination":"Blocked"})
        api(a,newid,"publication/formats",nb,403)
        npub=b.get_by_role("region",name="Governed publication package");npub.get_by_label("Recover review package ID").fill(npkgid);npub.get_by_role("button",name="Inspect package").click();expect(npub.get_by_role("button",name="Download review ZIP package")).to_be_enabled(timeout=30000)
        with b.expect_download(timeout=60000) as dl:npub.get_by_role("button",name="Download review ZIP package").click()
        dl.value.save_as(str(OUT/"blank-empirical-review.zip"))
        import zipfile,io,xml.etree.ElementTree as ET
        with zipfile.ZipFile(OUT/"blank-empirical-review.zip") as z:
            assert z.testzip() is None
            idx=json.loads(z.read("archive-manifest-REVIEW-ONLY.json"));mf=json.loads(z.read("manifest-REVIEW-ONLY.json"));go=json.loads(z.read("governance-REVIEW-ONLY.json"))
            assert idx["packageId"]==npkgid and idx["packageDigest"]==nb["packageDigest"] and mf["projectId"]==newid and len(mf["selectedSections"])==6 and not idx["publicationReady"] and not mf["publicationReady"]
            for f in idx["files"]:assert hashlib.sha256(z.read(f["filename"])).hexdigest()==f["sha256"] and len(z.read(f["filename"]))==f["size"]
            assert go["declarations"]["allAuthorsAttested"] and go["declarations"]["authorMetadataComplete"] and go["declarations"]["authors"][0]["identityVerified"] and go["specialist"]["reviews"][0]["overall"]=="Hold"
            with zipfile.ZipFile(io.BytesIO(z.read("manuscript-REVIEW-ONLY.docx"))) as dz:
                assert dz.testzip() is None
                dt=" ".join(n.text or "" for n in ET.fromstring(dz.read("word/document.xml")).iter() if n.tag.endswith("}t"))
                assert "REVIEW ONLY" in dt and "10.1234/uat-fixture" in dt and "score,group" not in dt
            bib=z.read("references-REVIEW-ONLY.bib").decode();tex=z.read("manuscript-REVIEW-ONLY.tex").decode()
            assert "10.1234/uat-fixture" in bib and tex.count("\\begin{document}")==tex.count("\\end{document}")==1 and "\\bibliography{references-REVIEW-ONLY}" in tex
            assert "score,group" not in json.dumps(mf) and "exactPassage" not in json.dumps(mf) and ngap in json.dumps(mf) and "Synthetic input fixture only" in z.read("manuscript-REVIEW-ONLY.md").decode()
        check("actual SAME blank-created empirical project full six-section reviewed manuscript with fixture citation/numeric provenance, author attestation, independent reviewer Hold, valid DOCX/BibTeX/LaTeX/ZIP hashes and no fallback",True)

        b.goto(BASE+"/#step-2",wait_until="domcontentloaded")
        manual=b.get_by_role("region",name="Manual discovery search")
        manual.get_by_label("Search context").fill("Synthetic failed provider coverage")
        manual.get_by_label("Concepts and synonyms").fill("Synthetic fixture")
        manual.get_by_role("button",name="Design provider queries").click()
        manual.get_by_label("Manual discovery only:",exact=False).check()
        path=re.compile(re.escape(BASE)+r"/api/projects/[^/]+/search-executions$")
        def manual_failure(route):
            q=route.request.post_data_json
            execution={**q,"status":"Failed","providerSyntax":{p:"Synthetic query" for p in q["providers"]},"providerExecutions":[{"provider":p,"status":"Error","count":0,"warnings":[],"errors":["Synthetic provider timeout"],"returnedSourceIds":[]} for p in q["providers"]],"results":[],"returnedSourceIds":[],"counts":{"total":0,"byProvider":{p:0 for p in q["providers"]}},"warnings":[],"errors":["Synthetic failure"],"designedAt":"2026-01-01T00:00:00.000Z","executedAt":"2026-01-01T00:00:01.000Z"}
            execution.pop("confirmedPublicExternalSearch",None)
            route.fulfill(status=200,content_type="application/json",body=json.dumps({"status":"failed","outcome":"Failed","execution":execution}))
        b.route(path,manual_failure)
        try:
            manual.get_by_role("button",name="Execute 1 provider(s)").click()
            expect(manual.locator('[data-operation-state="Failed"]')).to_be_visible(timeout=30000)
            expect(manual.get_by_text("Status: Failed")).to_be_visible()
            expect(manual.get_by_text("All selected providers failed; no records available.",exact=False)).to_be_visible()
            check("actual manual discovery all-provider failed receipt never displays successful empty execution",True)
        finally:b.unroute(path,manual_failure)
        manual.get_by_role("button",name="Crossref",exact=True).click()
        manual.get_by_role("button",name="Design provider queries").click()
        manual.get_by_label("Manual discovery only:",exact=False).check()
        def manual_partial(route):
            q=route.request.post_data_json
            execution={**q,"status":"Review","providerSyntax":{p:"Synthetic query" for p in q["providers"]},"providerExecutions":[{"provider":p,"status":"Completed" if p=="Crossref" else "Error","count":0,"warnings":[],"errors":[] if p=="Crossref" else ["Synthetic provider timeout"],"returnedSourceIds":[]} for p in q["providers"]],"results":[],"returnedSourceIds":[],"counts":{"total":0,"byProvider":{p:0 for p in q["providers"]}},"warnings":[],"errors":["Synthetic failure"],"designedAt":"2026-01-01T00:00:00.000Z","executedAt":"2026-01-01T00:00:01.000Z"}
            execution.pop("confirmedPublicExternalSearch",None)
            route.fulfill(status=200,content_type="application/json",body=json.dumps({"status":"partial","outcome":"Partial","execution":execution}))
        b.route(path,manual_partial)
        try:
            manual.get_by_role("button",name="Execute 2 provider(s)").click()
            expect(manual.locator('[data-operation-state="Partial"]')).to_be_visible(timeout=30000)
            expect(manual.locator('[data-operation-state="Completed"]')).to_have_count(0)
            check("actual mixed provider partial search never claims successful complete coverage",True)
        finally:b.unroute(path,manual_partial)
        lib=b.get_by_role("region",name="Literature source library")
        lib.get_by_placeholder("e.g. 10.1016/j.jbiomech.2023.102345...").fill("10.1234/synthetic-missing")
        doi_url=BASE+"/api/sources/doi"
        def doi_failure(route):route.fulfill(status=404,content_type="application/json",body=json.dumps({"error":"Synthetic DOI not found."}))
        b.route(doi_url,doi_failure)
        try:
            lib.get_by_role("button",name="Import DOI").click()
            expect(lib.locator('[data-operation-state="Failed"]')).to_be_visible(timeout=30000)
            expect(lib.get_by_text("Synthetic DOI not found.")).to_be_visible()
            check("actual DOI lookup failure no green success or imported source",True)
        finally:b.unroute(doi_url,doi_failure)
        lib.get_by_role("button",name="Candidate Search").click()
        expect(lib.locator('[data-operation-state="Not Configured"]')).to_be_visible()
        lib.get_by_role("button",name="Go to authenticated manual discovery").click()
        check("actual duplicate browser-direct candidate search unavailable with authenticated alternative",True)
        lib.get_by_role("button",name="Import BibTeX / RIS / CSL").click()
        lib.get_by_placeholder("Paste raw BIBTEX reference string here...").fill("This is not BibTeX")
        lib.get_by_role("button",name="Parse & Add to Library").click()
        expect(lib.locator('[data-operation-state="Failed"]')).to_be_visible(timeout=30000)
        lib.get_by_role("button",name="Cancel").click()
        check("actual invalid reference parser displays failure, not imported references",True)
        run_concurrency(a,b,browser)
        check("browser external network blocked by route guard",True)
        print("UAT_BROWSER_PASS",flush=True)
    except Exception:
        a.screenshot(path=str(OUT/"failure-owner.png"),full_page=False)
        b.screenshot(path=str(OUT/"failure-other.png"),full_page=False)
        raise
    finally:
        (OUT/"ledger.json").write_text(json.dumps({"checks":ledger,"blockedExternalHosts":sorted(set(blocked))},indent=2))
        browser.close()
