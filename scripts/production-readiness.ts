import {productionReadiness} from "../src/server/productionReadiness";
const result=productionReadiness(process.env);
console.log(JSON.stringify(result,null,2));
process.exitCode=result.ready?0:1;
