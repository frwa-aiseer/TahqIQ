import {writeFileSync} from "node:fs";
import {createReleaseArtifactManifest} from "../src/server/deploymentContract";
const manifest=createReleaseArtifactManifest();
writeFileSync("dist/release-artifact.json",JSON.stringify(manifest,null,2)+"\n",{mode:0o644});
console.log("Compiled release artifact manifest:",manifest.artifactDigest,"files:",manifest.files.length);
