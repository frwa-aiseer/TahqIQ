"""Reproduce the bundled, redistributable TehqIQ Review Sans glyph subset locally.
No downloads; supply an authorized DejaVuSans TrueType source and the accompanying license.
"""
import base64, hashlib, pathlib, sys
from fontTools import subset
from fontTools.ttLib import TTFont
source=pathlib.Path(sys.argv[1])
out=pathlib.Path(sys.argv[2])
font=TTFont(source,recalcTimestamp=False)
source_sha=hashlib.sha256(source.read_bytes()).hexdigest()
ranges=[(0x20,0x24f),(0x370,0x52f),(0x1e00,0x1eff),(0x2000,0x206f),(0x2070,0x209f),(0x20a0,0x20cf),(0x2100,0x214f),(0x2190,0x22ff),(0x25a0,0x25ff)]
points={n for a,b in ranges for n in range(a,b+1)}
opts=subset.Options()
opts.recalc_timestamp=False
opts.layout_features=[]
opts.name_IDs=["*"]
opts.name_legacy=True
opts.name_languages=["*"]
sub=subset.Subsetter(options=opts);sub.populate(unicodes=points);sub.subset(font)
# Rename the modified font; retain copyright/license records.
names=font["name"]
for r in list(names.names):
    value={1:"TehqIQ Review Sans",2:"Regular",3:"TehqIQ Review Sans Subset 1",4:"TehqIQ Review Sans",6:"TehqIQReviewSans",16:"TehqIQ Review Sans",17:"Regular"}.get(r.nameID)
    if value is not None:names.setName(value,r.nameID,r.platformID,r.platEncID,r.langID)
import io
buf=io.BytesIO();font.save(buf,reorderTables=True);data=buf.getvalue()
sha=hashlib.sha256(data).hexdigest()
out.write_text('// Licensed DejaVu Sans subset, reproducible with scripts/build-review-font.py. See REVIEW_SANS_LICENSE.txt.\nexport const REVIEW_FONT_SOURCE_SHA256 = "'+source_sha+'";\nexport const REVIEW_FONT_SHA256 = "'+sha+'";\nexport const REVIEW_FONT_BASE64 = "'+base64.b64encode(data).decode()+'";\n')
print("Subset bytes",len(data),"source SHA",source_sha,"subset SHA",sha)
