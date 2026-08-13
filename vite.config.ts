import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import packageJson from './package.json' with { type: 'json' };

/** Adjust Vite's generated HTML for Power Platform ToolBox's IIFE webview. */
function fixHtmlForPptb(): Plugin {
  return {
    name: 'fix-html-for-pptb',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml(html) {
      let output = html.replace(/\s*type="module"/g, '').replace(/\s*crossorigin/g, '');
      output = output.replace(/\s+>/g, '>');

      const scripts: string[] = [];
      output = output.replace(/(<script[^>]*src="[^"]*"[^>]*><\/script>)/g, (script) => {
        scripts.push(script);
        return '';
      });

      if (scripts.length > 0) {
        output = output.replace('</body>', `\n    ${scripts.join('\n    ')}\n  </body>`);
      }

      return output;
    },
  };
}

export default defineConfig({
  plugins: [react(), fixHtmlForPptb()],
  base: './',
  publicDir: 'public',
  define: {
    __APP_VERSION__: JSON.stringify(packageJson.version),
  },
  build: {
    target: 'es2020',
    cssCodeSplit: false,
    outDir: 'dist',
    assetsDir: 'assets',
    rollupOptions: {
      output: {
        format: 'iife',
        inlineDynamicImports: true,
        manualChunks: undefined,
        entryFileNames: 'assets/app.js',
        assetFileNames: 'assets/[name][extname]',
      },
    },
  },
});
