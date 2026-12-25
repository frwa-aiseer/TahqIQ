#!/usr/bin/env python3
"""Opt-in pinned local CPU BGE-small or E5-small English embeddings. No downloads/network clients/logged input.
Pinned official BAAI ONNX bytes, tokenizer and config; numeric loopback only.
"""
import argparse, hashlib, json, pathlib, sys
from http.server import BaseHTTPRequestHandler, HTTPServer

MODEL="BAAI/bge-small-en-v1.5"
REV="5c38ec7c405ec4b44b94cc5a9bb96e735b38267a"
WEIGHTS="828e1496d7fabb79cfa4dcd84fa38625c0d3d21da474a00f08db0f559940cf35"
VERSION=REV+":"+WEIGHTS
HASHES={"model.onnx":WEIGHTS,"tokenizer.json":"d241a60d5e8f04cc1b2b3e9ef7a4921b27bf526d9f6050ab90f9267a1f9e5c66","config.json":"094f8e891b932f2000c92cfc663bac4c62069f5d8af5b5278c4306aef3084750"}
PREFIX="Represent this sentence for searching relevant passages: "

class LocalBGE:
    model_id=MODEL
    model_version=VERSION
    hashes=HASHES
    query_prefix=PREFIX
    document_prefix=""
    pooling="cls"
    def __init__(self,cache):
        # Hash all pinned artifacts before import/load. No pickle, trust_remote_code or dynamic model fetching.
        for name,expected in self.hashes.items():
            with (cache/name).open("rb") as fh:
                if hashlib.file_digest(fh,"sha256").hexdigest()!=expected:
                    raise ValueError("Pinned model artifact digest mismatch: "+name)
        import numpy as np
        import onnxruntime as ort
        from tokenizers import Tokenizer
        self.np=np
        self.tokenizer=Tokenizer.from_file(str(cache/"tokenizer.json"))
        self.tokenizer.no_truncation()
        self.tokenizer.enable_padding(pad_id=0,pad_token="[PAD]")
        options=ort.SessionOptions()
        options.intra_op_num_threads=2
        options.inter_op_num_threads=1
        self.session=ort.InferenceSession(str(cache/"model.onnx"),sess_options=options,providers=["CPUExecutionProvider"])
        if self.session.get_providers()!=["CPUExecutionProvider"]:
            raise ValueError("Required CPU-only runtime unavailable")
        if {x.name for x in self.session.get_inputs()}!={"input_ids","attention_mask","token_type_ids"}:
            raise ValueError("Unexpected pinned model inputs")
        if [x.name for x in self.session.get_outputs()]!=["last_hidden_state"]:
            raise ValueError("Unexpected pinned model outputs")
    def embed(self,texts,mode):
        if mode not in ("query","document") or not isinstance(texts,list) or not 1<=len(texts)<=16 or any(not isinstance(t,str) or not t.strip() or len(t)>2000 for t in texts):
            raise ValueError("Bounded input required")
        encoded=self.tokenizer.encode_batch([(self.query_prefix if mode=="query" else self.document_prefix)+t for t in texts])
        # Unseen truncation would break chunk provenance. Reject instead.
        if max(len(x.ids) for x in encoded)>512:
            raise ValueError("Token limit exceeded; select shorter documents or query")
        np=self.np
        inputs={"input_ids":np.asarray([x.ids for x in encoded],dtype=np.int64),"attention_mask":np.asarray([x.attention_mask for x in encoded],dtype=np.int64),"token_type_ids":np.asarray([x.type_ids for x in encoded],dtype=np.int64)}
        hidden=self.session.run(["last_hidden_state"],inputs)[0]
        if hidden.ndim!=3 or hidden.shape[0]!=len(texts) or hidden.shape[2]!=384:
            raise ValueError("Unexpected embedding shape")
        # BGE official model card uses first-token (CLS) pooling and L2 normalization.
        if self.pooling=="cls":
            vectors=hidden[:,0,:].astype(np.float64)
        elif self.pooling=="masked-mean":
            # E5 official model card: attention-mask weighted mean, then L2 normalization.
            mask=inputs["attention_mask"][:,:,None].astype(np.float64)
            vectors=(hidden.astype(np.float64)*mask).sum(axis=1)/mask.sum(axis=1)
        else:
            raise ValueError("Unsupported pinned pooling")
        norms=np.linalg.norm(vectors,axis=1,keepdims=True)
        if not np.all(np.isfinite(vectors)) or not np.all(np.isfinite(norms)) or np.any(norms<1e-12):
            raise ValueError("Invalid embedding")
        return (vectors/norms).tolist()

E5_MODEL="intfloat/e5-small-v2"
E5_REV="ffb93f3bd4047442299a41ebb6fa998a38507c52"
E5_WEIGHTS="4b8205be2a3c5fc53c6534d76a2012064f7309c162b806f2889c6ec8ec4fdcba"
E5_VERSION=E5_REV+":"+E5_WEIGHTS
class LocalE5(LocalBGE):
    model_id=E5_MODEL
    model_version=E5_VERSION
    hashes={"model.onnx":E5_WEIGHTS,"tokenizer.json":"d241a60d5e8f04cc1b2b3e9ef7a4921b27bf526d9f6050ab90f9267a1f9e5c66","config.json":"5dfb0363cd0243be179c03bcaafd1542d0fbb95e8cbcf575fff3e229342adc2f"}
    query_prefix="query: "
    document_prefix="passage: "
    pooling="masked-mean"

def serve(model,port):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args): pass
        def do_POST(self):
            try:
                if self.path!="/embeddings" or self.headers.get_content_type()!="application/json": raise ValueError()
                size=int(self.headers.get("Content-Length","0"))
                if not 1<=size<=160000: raise ValueError()
                self.connection.settimeout(20)
                payload=json.loads(self.rfile.read(size))
                if set(payload)!={"model","version","input","inputType"} or payload["model"]!=model.model_id or payload["version"]!=model.model_version: raise ValueError()
                vectors=model.embed(payload["input"],payload["inputType"])
                body=json.dumps({"model":model.model_id,"version":model.model_version,"vectors":vectors},allow_nan=False).encode("utf-8")
                self.send_response(200);self.send_header("Content-Type","application/json");self.send_header("Content-Length",str(len(body)));self.end_headers();self.wfile.write(body)
            except Exception:
                # No query/text/model error details logged or echoed.
                try:self.send_error(400,"Local embedding request rejected")
                except OSError:pass
    with HTTPServer(("127.0.0.1",port),Handler) as server:
        print("Pinned local "+model.model_id+" English CPU model ready on numeric loopback",flush=True)
        server.serve_forever()

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--cache",required=True,type=pathlib.Path)
    parser.add_argument("--port",type=int,default=17891)
    parser.add_argument("--model",choices=["bge","e5"],default="bge")
    args=parser.parse_args()
    if not 1024<=args.port<=65535:parser.error("Unprivileged port required")
    serve((LocalBGE if args.model=="bge" else LocalE5)(args.cache),args.port)
if __name__=="__main__": main()
