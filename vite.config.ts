import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import {clientBuildBinding} from './src/server/deploymentContract';

export default defineConfig(() => {
  let resolvedBuildConfig:import("vite").ResolvedConfig;
  return {
    plugins: [react(), tailwindcss(), {
      name: "tehqiq-public-build-binding",apply:"build",
      configResolved(config){resolvedBuildConfig=config;clientBuildBinding(config.env,config.mode);},
      generateBundle(){const config=resolvedBuildConfig;this.emitFile({type:"asset",fileName:"client-config-binding.json",source:JSON.stringify(clientBuildBinding(config.env,config.mode),null,2)+"\n"});},
    }],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
